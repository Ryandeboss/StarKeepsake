// Private server-issued integrity receipt, not physical approval.
// The customer upload token is scoped only to the frozen ZIP.
import {createHash} from 'node:crypto';
import {get,put,list} from '@vercel/blob';
import {frozenPath,DESIGN_RE,PrivateAccessError} from './archiveAccess.js';
const VERSION='maker-source-registration-v1';
export const verificationPath=id=>'production/verification/'+id+'/'+VERSION+'.json';
const identity=blob=>({path:blob.pathname,size:blob.size,uploadedAt:new Date(blob.uploadedAt).toISOString()});
export function validVerification(record,id,blob){
  try{
    const i=identity(blob);
    return record?.version===VERSION&&record.designId===id&&i.path===frozenPath(id)&&
      Number.isSafeInteger(i.size)&&i.size>0&&i.size<=150*1024*1024&&record.path===i.path&&record.size===i.size&&
      record.uploadedAt===i.uploadedAt&&typeof record.sha256==='string'&&/^[a-f0-9]{64}$/.test(record.sha256);
  }catch{return false}
}
async function exactBlob(path){
  const result=await list({prefix:path,limit:5});
  return result.blobs.find(blob=>blob.pathname===path)||null;
}
export async function findFrozenBlob(id){
  if(!DESIGN_RE.test(id))throw new PrivateAccessError('Invalid saved design.',400);
  return exactBlob(frozenPath(id));
}
export async function findVerification(id,blob){
  if(!blob)return null;
  const path=verificationPath(id),marker=await exactBlob(path);
  if(!marker||marker.size<1||marker.size>4096)return null;
  const object=await get(path,{access:'private',useCache:false});
  if(!object||object.statusCode!==200||!object.stream)return null;
  const reader=object.stream.getReader(),decoder=new TextDecoder();let total=0,text='';
  try{
    while(true){const {done,value}=await reader.read();if(done)break;
      total+=value.byteLength;
      if(total>4096){await reader.cancel().catch(()=>{});return null}
      text+=decoder.decode(value,{stream:true});
    }
    const record=JSON.parse(text+decoder.decode());
    return validVerification(record,id,blob)?record:null;
  }catch{return null}finally{reader.releaseLock()}
}
export async function recordVerification(id,blob,bytes){
  const record={version:VERSION,designId:id,...identity(blob),
    sha256:createHash('sha256').update(bytes).digest('hex')};
  if(!validVerification(record,id,blob)||bytes.length!==blob.size)
    throw new PrivateAccessError('Manufacturing archive identity changed.',409);
  await put(verificationPath(id),JSON.stringify(record),{access:'private',addRandomSuffix:false,allowOverwrite:true,contentType:'application/json'});
  return record;
}
