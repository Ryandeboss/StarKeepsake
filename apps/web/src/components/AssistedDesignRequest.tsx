import {useState} from 'react'
import {etsyListingForFinish} from '../etsyCheckout'

/** A private draft brief, not an order or transmitted request. Etsy remains
 * seller of record. Buyers send the photo themselves through Etsy messages. */
export function AssistedDesignRequest(){
  const [date,setDate]=useState('')
  const [time,setTime]=useState('')
  const [location,setLocation]=useState('')
  const [lighting,setLighting]=useState('Please recommend')
  const [notes,setNotes]=useState('')
  const [copied,setCopied]=useState(false)
  const listing=etsyListingForFinish('walnut',{walnut:import.meta.env.VITE_ETSY_LISTING_WALNUT_URL,shared:import.meta.env.VITE_ETSY_LISTING_URL})??etsyListingForFinish('ebony',{ebony:import.meta.env.VITE_ETSY_LISTING_EBONY_URL,shared:import.meta.env.VITE_ETSY_LISTING_URL})
  const brief=['Hello! I would like a designer-assisted StarKeepsake.','Date: '+(date||'To discuss'),'Time: '+(time||'Unknown'),'Location: '+(location.trim()||'To discuss'),'Lighting: '+lighting,'Other requests: '+(notes.trim()||'None'),'Please quote the design service and keepsake before I order. I will attach my photograph in Etsy messages.'].join('\n')
  return <section className="at-assisted-design" aria-label="Designer-assisted keepsake">
    <strong>Let us do the editing</strong>
    <p>Tell us about your memory. We can prepare the photo and sky for you for an additional design fee, quoted before you order.</p>
    <label>Special date<input type="date" value={date} onChange={e=>{setDate(e.target.value);setCopied(false)}}/></label>
    <label>Time (if known)<input type="time" value={time} onChange={e=>{setTime(e.target.value);setCopied(false)}}/></label>
    <label>Location<input value={location} maxLength={150} placeholder="City or place" onChange={e=>{setLocation(e.target.value);setCopied(false)}}/></label>
    <label>Photograph lighting<select value={lighting} onChange={e=>{setLighting(e.target.value);setCopied(false)}}><option>Please recommend</option><option>Keep original lighting</option><option>Make it look like nighttime</option></select></label>
    <label>Other requests<textarea value={notes} maxLength={600} rows={2} onChange={e=>{setNotes(e.target.value);setCopied(false)}}/></label>
    <button type="button" className="at-outline" onClick={()=>{void navigator.clipboard.writeText(brief).then(()=>setCopied(true)).catch(()=>setCopied(false))}}>{copied?'Copied design brief ✓':'Copy design brief'}</button>
    <details><summary>View brief to copy manually</summary><textarea readOnly value={brief} rows={7}/></details>
    {listing?<a href={listing.url} target="_blank" rel="noopener noreferrer">Contact the seller on Etsy ↗</a>:<small>Etsy contact link is not configured yet.</small>}
    <small>Open the Etsy listing, choose Contact seller, paste your brief and attach your photograph. This form has not sent your details or charged you.</small>
  </section>
}
