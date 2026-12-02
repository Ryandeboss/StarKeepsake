import { useState } from 'react'
import { RELIGHT_OFFER, RELIGHT_STYLES, relightPrice, type RelightStyle } from '../relighting'
import { OwnerRelightLab } from '../pages/OwnerRelightLab'

/** Public purchase remains locked. A query flag reveals the owner test UI,
 * but only server-side admin authorization and consent permit provider calls. */
export function PolishOptions({file,relightingStyle,initialExpanded=false,onUseResult,onRestoreOriginal}:{file:File;relightingStyle?:RelightStyle;initialExpanded?:boolean;onUseResult:(blob:Blob,style:RelightStyle)=>Promise<void>;onRestoreOriginal:()=>Promise<void>}){
  const [expanded,setExpanded]=useState(initialExpanded)
  const [enteredKey,setEnteredKey]=useState('')
  const [testKey,setTestKey]=useState('')
  const [restoring,setRestoring]=useState(false)
  const [restoreError,setRestoreError]=useState('')
  async function restore(){
    setRestoring(true);setRestoreError('')
    try{await onRestoreOriginal()}catch(error){setRestoreError(error instanceof Error?error.message:'Could not restore the original.')}
    finally{setRestoring(false)}
  }
  const ownerTest=new URLSearchParams(window.location.search).get('relightTest')==='1'
  return <section className="sky-mask-polish-options" aria-label="Photo polish options">
    <div className="sky-mask-polish-card is-included">
      <span>INCLUDED · FREE</span>
      <strong>Standard photo polish</strong>
      <small>Sky cleanup, darkness sliders, AI subject detection and manual protection.</small>
      {relightingStyle&&<><small role="status">AI {RELIGHT_STYLES.find(style=>style.id===relightingStyle)?.label} version selected. Continue polishing below.</small>
        <button type="button" disabled={restoring} onClick={()=>void restore()}>{restoring?'Restoring…':'Return to original photograph'}</button>
        {restoreError&&<small role="alert">{restoreError}</small>}</>}
    </div>
    <div className="sky-mask-polish-card">
      <span>OPTIONAL UPGRADE · IN DEVELOPMENT</span>
      <strong>AI night relighting</strong>
      <small>Natural nighttime lighting across the entire photograph.</small>
      <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>
        {expanded?'Hide details':'Explore premium lighting'} {expanded?'−':'+'}
      </button>
      {expanded&&<div className="sky-mask-premium-details">
        {RELIGHT_STYLES.map(style=><div key={style.id}><b>{style.label}</b><small>{style.description}</small></div>)}
        <p>Planned price: {relightPrice()} for {RELIGHT_OFFER.renders} render. Not available for purchase yet.</p>
        <small>Premium AI may alter photograph details. The original will remain available, and you can keep using the free tools.</small>
      </div>}
      {ownerTest&&<div className="sky-mask-owner-auth">
        {!testKey?<form onSubmit={event=>{event.preventDefault();setTestKey(enteredKey.trim());setEnteredKey('')}}>
          <label>Owner test access
            <input type="password" autoComplete="off" value={enteredKey} required
              onChange={event=>setEnteredKey(event.target.value)} placeholder="Production Studio admin key"/>
          </label>
          <button type="submit" disabled={!enteredKey.trim()}>Unlock test controls</button>
        </form>:<button type="button" onClick={()=>setTestKey('')}>Close owner test</button>}
      </div>}
    </div>
    {ownerTest&&testKey&&<div className="sky-mask-inline-relight"><OwnerRelightLab adminKey={testKey} sourcePhoto={file} embedded onUseResult={onUseResult}/></div>}
  </section>
}
