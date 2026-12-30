import {useState} from 'react'
export function EtsyOrderCorrection({adminKey,receiptId,transactionId,onCorrected}:{adminKey:string;receiptId:number;transactionId:number;onCorrected:()=>void}){
  const [proof,setProof]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const id=proof.trim().split('.')[0]
  async function correct(){
    setBusy(true);setError('')
    try{
      const response=await fetch('/api/production/correct-design',{method:'POST',cache:'no-store',
        headers:{'Content-Type':'application/json','X-Starkeepsake-Admin-Key':adminKey},
        body:JSON.stringify({receiptId:String(receiptId),transactionId:String(transactionId),designId:id,proof:proof.trim(),buyerConfirmed:confirmed}),signal:AbortSignal.timeout(55000)})
      const result=await response.json()
      if(!response.ok||result.corrected!==true)throw Error(result.error||'Correction unavailable. Refresh before retrying.')
      setProof('');setConfirmed(false);onCorrected()
    }catch(e){setError(e instanceof Error?e.message:'Correction unavailable.')}
    finally{setBusy(false)}
  }
  return <details className="studio-recovery-message">
    <summary>Confirm corrected Design ID</summary>
    <p>After receiving the confirmation code through the buyer's Etsy order conversation, paste it here. This cannot change the design of an existing manufacturing job.</p>
    <label>Buyer confirmation code<textarea rows={3} value={proof} maxLength={160} autoComplete="off" onChange={e=>{setProof(e.target.value);setConfirmed(false)}}/></label>
    <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I confirmed this correction with the buyer through Etsy Messages.</label>
    <button type="button" className="studio-light-button" disabled={busy||!confirmed||!/^SK-[0-9A-F]{16}$/.test(id)} onClick={()=>void correct()}>{busy?'Checking receipt…':'Verify and link design'}</button>
    {error&&<p role="alert">{error}</p>}
  </details>
}
