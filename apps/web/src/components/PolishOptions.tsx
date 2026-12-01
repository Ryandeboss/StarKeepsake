import { useState } from 'react'
import { RELIGHT_OFFER, RELIGHT_STYLES, relightPrice } from '../relighting'

/** The paid path stays informational until trusted Etsy payment and asset
 * approval are implemented. Never upload photos or call a paid model here. */
export function PolishOptions(){
  const [expanded,setExpanded]=useState(false)
  return <section className="sky-mask-polish-options" aria-label="Photo polish options">
    <div className="sky-mask-polish-card is-included">
      <span>INCLUDED · FREE</span>
      <strong>Standard photo polish</strong>
      <small>Sky cleanup, darkness sliders, AI subject detection and manual protection.</small>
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
    </div>
  </section>
}
