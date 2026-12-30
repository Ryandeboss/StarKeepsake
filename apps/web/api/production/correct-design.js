import {list} from '@vercel/blob';
import {authorizeOwner,DESIGN_RE,NUMBER_RE,frozenPath,readBoundedJson,responseJson,errorResponse} from '../../server/archiveAccess.js';
async function handler(request){
  if(request.method!=='POST')return responseJson({error:'Method not allowed.'},405);
  try{
    await authorizeOwner(request);
    const body=await readBoundedJson(request,4096);
    const {receiptId,transactionId,designId,proof,buyerConfirmed}=body||{};
    if(typeof receiptId!=='string'||typeof transactionId!=='string'||!NUMBER_RE.test(receiptId)||!NUMBER_RE.test(transactionId)||
      typeof designId!=='string'||!DESIGN_RE.test(designId)||typeof proof!=='string'||proof.length>160||buyerConfirmed!==true)
      return responseJson({error:'Valid receipt, item and buyer confirmation required.'},400);
    const path=frozenPath(designId),found=await list({prefix:path,limit:5});
    if(!found.blobs.some(blob=>blob.pathname===path&&blob.size>0&&blob.size<=150*1024*1024))
      return responseJson({error:'The corrected design has no private manufacturing archive. Ask the buyer to prepare the order first.'},409);
    const base=new URL(process.env.VITE_API_BASE_URL||'');
    if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)throw Error('Invalid backend');
    const result=await fetch(base.toString().replace(/\/$/,'')+'/api/admin/production/jobs/'+receiptId+'/'+transactionId+'/correct-design',{
      method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000),
      headers:{'Content-Type':'application/json','X-Starkeepsake-Admin-Key':request.headers.get('x-starkeepsake-admin-key')||''},
      body:JSON.stringify({designId,proof,buyerConfirmed:true})
    });
    if(!result.ok)return responseJson({error:result.status===400?'Invalid or expired buyer confirmation code.':
      result.status===409?'Correction held: verify payment, quantity and previous work.':'Correction service unavailable; refresh before retrying.'},result.status);
    const data=await result.json();
    if(data.corrected!==true||data.designId!==designId)throw Error('Unexpected correction receipt');
    return responseJson({corrected:true,designId});
  }catch(error){return errorResponse(error);}
}
export default {fetch:handler};
