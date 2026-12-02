import { useEffect, useRef, useState } from 'react'
import { RELIGHT_STYLES, type RelightStyle } from '../relighting'
import './OwnerRelightLab.css'

const BASE=(import.meta.env.VITE_API_BASE_URL as string|undefined)?.replace(/\/$/,'')??''
export function OwnerRelightLab({adminKey,sourcePhoto,embedded=false,onUseResult}:{adminKey:string;sourcePhoto?:File;embedded?:boolean;onUseResult?:(blob:Blob,style:RelightStyle)=>Promise<void>}){
  const [open,setOpen]=useState(embedded)
  const [available,setAvailable]=useState<boolean|null>(null)
  const [statusError,setStatusError]=useState('')
  const [statusRevision,setStatusRevision]=useState(0)
  const [photo,setPhoto]=useState<File|null>(sourcePhoto??null)
  const [original,setOriginal]=useState('')
  const [result,setResult]=useState('')
  const [resultAsset,setResultAsset]=useState<{blob:Blob;style:RelightStyle}|null>(null)
  const [applying,setApplying]=useState(false)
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
    const timer=window.setTimeout(()=>{
      controller.abort()
      setStatusError('AI service status check timed out. Check the Azure API and retry.')
    },15000)
    fetch(BASE+'/api/admin/relight/status',{headers:{'X-Starkeepsake-Admin-Key':adminKey},cache:'no-store',signal:controller.signal})
      .then(async r=>{
        if(r.status===401||r.status===403)throw Error('Owner access was rejected. Close the owner test and enter your Production Studio admin key again.')
        if(r.status===429)throw Error('Too many status requests. Retry later.')
        if(!r.ok)throw Error('AI service status returned HTTP '+r.status+'. Check the Azure API deployment.')
        return await r.json() as {available:boolean}
      })
      .then(v=>{if(!controller.signal.aborted){setAvailable(v.available===true);setStatusError('')}})
      .catch(error=>{if(!controller.signal.aborted)setStatusError(error instanceof Error&&error.message!=='Failed to fetch'?error.message:'Could not reach the Azure AI service. Check the connection and retry.')})
      .finally(()=>clearTimeout(timer))
    return ()=>{clearTimeout(timer);controller.abort()}
  },[open,adminKey,statusRevision])
  useEffect(()=>{
    let disposed=false
    const url=photo?URL.createObjectURL(photo):''
    // Publish the preview after effect setup, and never publish a revoked URL.
    queueMicrotask(()=>{if(!disposed)setOriginal(url)})
    return ()=>{disposed=true;if(url)URL.revokeObjectURL(url)}
  },[photo])
  useEffect(()=>()=>{if(result)URL.revokeObjectURL(result)},[result])
  function retryStatus(){
    setAvailable(null);setStatusError('');setStatusRevision(v=>v+1)
  }
  function toggleLab(){
    if(!open){setAvailable(null);setStatusError('')}
    setOpen(v=>!v)
  }
  function select(file:File|null){
    if(busyRef.current)return
    setPhoto(null);setResult('');setResultAsset(null);setConsent(false);setDimensions(null);setMessage('')
    if(!file)return
    if(file.size>8*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type)){
      setMessage('Choose a JPG, PNG or WebP image up to 8 MB.');return
    }
    setPhoto(file)
  }
  const validPhoto=!!photo&&photo.size>0&&photo.size<=8*1024*1024&&['image/jpeg','image/png','image/webp'].includes(photo.type)
  async function generate(){
    if(!available||!photo||!validPhoto||!consent||busyRef.current||applying)return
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
        setResult(URL.createObjectURL(blob));setResultAsset({blob,style})
        const drift=Math.abs((after.width/after.height)/(before.width/before.height)-1)
        setMessage(drift>.025?'Aspect ratio differs. Do not reuse the original sky mask; review the changed framing before selecting this version.':'Compare faces, clothing, horizon and reflections carefully. Matching dimensions do not establish pixel alignment.')
      }finally{before.close();after.close()}
    }catch(e){
      if(active.current)setMessage(controller.signal.aborted?'Test timed out. The provider may still have charged for the request. No automatic retry.':e instanceof Error?e.message:'Relighting failed.')
    }finally{clearTimeout(timer);busyRef.current=false;request.current=null;if(active.current)setBusy(false)}
  }
  async function acceptResult(){
    if(!resultAsset||!onUseResult||busyRef.current||applying)return
    setApplying(true)
    try{await onUseResult(resultAsset.blob,resultAsset.style)}
    catch(error){if(active.current)setMessage(error instanceof Error?error.message:'Could not select the AI photograph.')}
    finally{if(active.current)setApplying(false)}
  }
  return <section className={'owner-relight-lab'+(embedded?' is-embedded':'')}>
    {!embedded&&<button type="button" className="production-ghost" aria-expanded={open} onClick={toggleLab}>AI relighting lab {open?'−':'+'}</button>}
    {open&&<div className="owner-relight-body">
      <h2>{embedded?'Preview AI night relighting':'Owner-only lighting tests'}</h2>
      <p>{embedded?'Preview actual AI lighting on the photo already in your workshop. Owner test only; choose Use this version to continue polishing the AI image.':'Compare actual AI output before offering the paid upgrade. Test photos only; nothing here changes customer designs, orders or Etsy prices.'}</p>
      <p role="status">{statusError|| (available===null?'Checking test service…':available?'Test service enabled. Each generation uses paid Fal credits.':'Test service disabled: verify Relighting__OwnerTestEnabled=true and the Fal__ApiKey secret reference in the active Azure API revision.')}</p>
      {available!==true&&<button type="button" className="production-ghost" disabled={busy||(available===null&&!statusError)} onClick={retryStatus}>Check AI service again</button>}
      {sourcePhoto?<p>Using your current workshop photo: {sourcePhoto.name}</p>:<label>Test photograph<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>select(e.target.files?.[0]??null)}/></label>}
      {photo&&!validPhoto&&<p role="alert">This photo must be JPG, PNG or WebP and no larger than 8 MB for the current AI service.</p>}
      <label>Lighting style<select value={style} disabled={busy} onChange={e=>setStyle(e.target.value as RelightStyle)}>{RELIGHT_STYLES.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="owner-relight-consent"><input type="checkbox" checked={consent} disabled={busy||!photo} onChange={e=>setConsent(e.target.checked)}/> I have permission to send this photo to Fal for one paid test. The image may be changed by generative AI.</label>
      <p role="status">{busy?'Generation in progress.':!photo?'Choose a photograph to continue.':!validPhoto?'Generation blocked: choose a supported photo no larger than 8 MB.':available!==true?'You may confirm permission now, but generation stays locked until the AI service is enabled and reachable.':!consent?'Confirm permission to enable generation.':'Ready for one paid test.'}</p>
      <button type="button" className="production-ghost" disabled={!available||!photo||!consent||busy||!validPhoto||applying} onClick={()=>void generate()}>{busy?'Generating…':'Generate one test preview'}</button>
      {message&&<p role="status">{message}</p>}
      {original&&<div className="owner-relight-compare">
        <figure><img src={original} alt="Original test photograph"/><figcaption>Original {dimensions?.original}</figcaption></figure>
        {result&&<figure><img src={result} alt="AI relit test photograph"/><figcaption>AI result {dimensions?.result}{!onUseResult?' · evaluation only':''}</figcaption></figure>}
      </div>}
      {result&&<div className="sky-mask-tool-buttons">
        {onUseResult&&resultAsset&&<button type="button" className="production-ghost" disabled={busy||applying} onClick={()=>void acceptResult()}>{applying?'Preparing photo…':'Use this version'}</button>}
        <button type="button" className="production-ghost" disabled={busy||applying} onClick={()=>{setResult('');setResultAsset(null);setDimensions(null);setMessage('Current photograph kept.')}}>Keep current photo</button>
        <a href={result} download="relighting-test.png">Save test result</a>
      </div>}
      <small>Paid customer checkout remains disabled. Review and polish accepted owner-test images before manufacturing.</small>
    </div>}
  </section>
}
