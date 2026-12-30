import {useState} from 'react'
import {getFrozenStatus} from '../frozenPacket'
import type {SavedDesignReceipt} from '../savedDesign'

export function EtsyDesignConfirmation({receipt}:{receipt:SavedDesignReceipt}){
  const [order,setOrder]=useState('')
  const [code,setCode]=useState('')
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  async function create(){
    setCode('');setMessage('');setBusy(true)
    try{
      if(!/^[1-9][0-9]{0,18}$/.test(order.trim()))throw Error('Enter your Etsy order number.')
      const status=await getFrozenStatus(receipt)
      if(!status.archived||!status.verified)throw Error('Prepare your order on this page first to save the manufacturing files.')
      const base=((import.meta.env.VITE_API_BASE_URL as string|undefined)??'').replace(/\/$/,'')
      const response=await fetch(base+'/api/designs/'+receipt.designId+'/etsy-confirmation/'+order.trim(),{
        method:'POST',cache:'no-store',headers:{'X-Design-Access-Key':receipt.accessKey},signal:AbortSignal.timeout(20000)})
      if(!response.ok)throw Error('Could not confirm this saved design. Try reopening your private design link.')
      const data=await response.json() as {confirmationCode?:string}
      if(typeof data.confirmationCode!=='string')throw Error('Confirmation unavailable.')
      setCode(data.confirmationCode)
    }catch(error){setMessage(error instanceof Error?error.message:'Confirmation unavailable.')}
    finally{setBusy(false)}
  }
  return <details className="at-saved-design">
    <summary>Already paid on Etsy? Correct a Design ID</summary>
    <p>Open the design you meant to order, prepare it if needed, then enter your Etsy order number. Send the resulting confirmation code through Etsy Messages. It expires after 24 hours. Do not pay again or share your private editing link.</p>
    <label>Etsy order number<input inputMode="numeric" value={order} onChange={e=>{setOrder(e.target.value);setCode('')}} maxLength={19}/></label>
    <button type="button" className="at-outline" disabled={busy||!order.trim()} onClick={()=>void create()}>{busy?'Confirming…':'Create confirmation code'}</button>
    {message&&<p role="alert">{message}</p>}
    {code&&<><label>Confirmation code<input readOnly value={code} onFocus={e=>e.currentTarget.select()}/></label><button type="button" className="at-outline" onClick={()=>void navigator.clipboard.writeText(code).then(()=>setMessage('Copied — send the code through Etsy Messages.')).catch(()=>setMessage('Select and copy the code manually.'))}>Copy confirmation code</button></>}
  </details>
}
