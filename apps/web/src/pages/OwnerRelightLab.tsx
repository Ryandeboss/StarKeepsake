import { useEffect, useRef, useState } from 'react'
import { RELIGHT_STYLES, type RelightStyle } from '../relighting'
import './OwnerRelightLab.css'

const BASE=(import.meta.env.VITE_API_BASE_URL as string|undefined)?.replace(/\/$/,'')??''
export function OwnerRelightLab({adminKey}:{adminKey:string}){
  const [open,setOpen]=useState(false)
  const [available,setAvailable]=useState<boolean|null>(null)
  const [statusError,setStatusError]=useState('')
  const [photo,setPhoto]=useState<File|null>(null)
  const [original,setOriginal]=useState('')
  const [result,setResult]=useState('')
  const [style,setStyle]=useState<RelightStyle>('moonlight')
  const [consent,setConsent]=useState(false)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [dimensions,setDimensions]=useState<{original:string;result:string}|null>(null)
  const request=useRef<AbortController|null>(null)
  const active=useRef(false)
  const busyRef=useRef(false)
  useEffect(()=>{
    active.current=true
    return ()=>{active.current=false;request.current?.abort()}
  },[])
  useEffect(()=>{
    if(!open)return
    const controller=new AbortController()
    fetch(BASE+'/api/admin/relight/status',{headers:{'X-Starkeepsake-Admin-Key':adminKey},cache:'no-store',signal:controller.signal})
      .then(async r=>{if(!r.ok)throw Error();return await r.json() as {available:boolean}})
      .then(v=>{if(!controller.signal.aborted){setAvailable(v.available===true);setStatusError('')}})
      .catch(()=>{if(!controller.signal.aborted)setStatusError('Test service is unavailable or has not been deployed.')})
    return ()=>controller.abort()
  },[open,adminKey])
  useEffect(()=>()=>{if(original)URL.revokeObjectURL(original)},[original])
  useEffect(()=>()=>{if(result)URL.revokeObjectURL(result)},[result])
  function select(file:File|null){
    if(busyRef.current)return
    setPhoto(null);setOriginal('');setResult('');setConsent(false);setDimensions(null);setMessage('')
    if(!file)return
    if(file.size>8*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type)){
      setMessage('Choose a JPG, PNG or WebP image up to 8 MB.');return
    }
    setPhoto(file);setOriginal(URL.createObjectURL(file))
  }
  async function generate(){
    if(!available||!photo||!consent||busyRef.current)return
    busyRef.current=true;setBusy(true);setConsent(false);setMessage('Generating one owner test image…')
    const controller=new AbortController();request.current=controller
    const timer=window.setTimeout(()=>controller.abort(),150000)
    try{
      const form=new FormData()
      form.append('image',photo);form.append('style',style);form.append('consent','true')
      const response=await fetch(BASE+'/api/admin/relight/test',{method:'POST',headers:{'X-Starkeepsake-Admin-Key':adminKey},body:form,signal:controller.signal})
      if(!response.ok)throw Error(response.status===429?'Test limit reached. No automatic retry.':'Relighting failed or is disabled. Check the server configuration and provider account before retrying.')
      const blob=await response.blob()
      if(blob.type!=='image/png'||!blob.size||blob.size>20*1024*1024)throw Error('Invalid preview returned.')
      const [before,after]=await Promise.all([createImageBitmap(photo),createImageBitmap(blob)])
      try{
        if(!active.current||controller.signal.aborted)return
        setDimensions({original:before.width+' × '+before.height,result:after.width+' × '+after.height})
        setResult(URL.createObjectURL(blob))
        const drift=Math.abs((after.width/after.height)/(before.width/before.height)-1)
        setMessage(drift>.025?'Aspect ratio differs. Do not reuse the original sky mask; this result is for evaluation only.':'Compare faces, clothing, horizon and reflections carefully. Matching dimensions do not establish pixel alignment.')
      }finally{before.close();after.close()}
    }catch(e){
      if(active.current)setMessage(controller.signal.aborted?'Test timed out. The provider may still have charged for the request. No automatic retry.':e instanceof Error?e.message:'Relighting failed.')
    }finally{clearTimeout(timer);busyRef.current=false;request.current=null;if(active.current)setBusy(false)}
  }
  return <section className="owner-relight-lab">
    <button type="button" className="production-ghost" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>AI relighting lab {open?'−':'+'}</button>
    {open&&<div className="owner-relight-body">
      <h2>Owner-only lighting tests</h2>
      <p>Compare actual AI output before offering the paid upgrade. Test photos only; nothing here changes customer designs, orders or Etsy prices.</p>
      <p role="status">{statusError|| (available===null?'Checking test service…':available?'Test service enabled. Each generation uses paid Fal credits.':'Test service disabled. Enable Relighting:OwnerTestEnabled on the API after reviewing cost and privacy.')}</p>
      <label>Test photograph<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>select(e.target.files?.[0]??null)}/></label>
      <label>Lighting style<select value={style} disabled={busy} onChange={e=>setStyle(e.target.value as RelightStyle)}>{RELIGHT_STYLES.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="owner-relight-consent"><input type="checkbox" checked={consent} disabled={busy||!available||!photo} onChange={e=>setConsent(e.target.checked)}/> I have permission to send this photo to Fal for one paid test. The image may be changed by generative AI.</label>
      <button type="button" className="production-ghost" disabled={!available||!photo||!consent||busy} onClick={()=>void generate()}>{busy?'Generating…':'Generate one test preview'}</button>
      {message&&<p role="status">{message}</p>}
      {original&&<div className="owner-relight-compare">
        <figure><img src={original} alt="Original test photograph"/><figcaption>Original {dimensions?.original}</figcaption></figure>
        {result&&<figure><img src={result} alt="AI relit test photograph"/><figcaption>AI result {dimensions?.result} · evaluation only</figcaption></figure>}
      </div>}
      {result&&<a href={result} download="relighting-test.png">Save test result</a>}
      <small>Paid customer checkout and applying AI output to manufacturing remain disabled until payment verification and image-alignment review are ready.</small>
    </div>}
  </section>
}
