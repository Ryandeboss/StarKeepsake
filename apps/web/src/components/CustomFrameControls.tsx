import {customFrameGeometry,SUPPLIER_PROFILES,snapIn,supplierProfile} from '../supplierFrameProfiles'
import type {CustomFrame,SupplierProfileId} from '../supplierFrameProfiles'
import './CustomFrameControls.css'
import { scrollToStudioSection } from './studioScroll'
type Props={value:CustomFrame|null;standardFinish:'walnut'|'ebony'|'oak';standardLabel:(id:'walnut'|'ebony')=>string;recommended:{width:number;height:number};busy:boolean;onSelect:(id:SupplierProfileId)=>void;onStart:()=>void;onReset:()=>void;onChange:(v:CustomFrame)=>void}
export function CustomFrameControls({value,standardFinish,standardLabel,recommended,busy,onSelect,onStart,onReset,onChange}:Props){
 const geometry=value?customFrameGeometry(value):null
 function profileButton(id:SupplierProfileId){
  const p=supplierProfile(id),selected=(value?.profile??standardFinish)===id
  const orderable=id==='walnut'||id==='ebony'
  const rgb=p.previewMaterial?.rgb
  return <button key={id} type="button" aria-pressed={selected} onClick={()=>onSelect(id)}>
    <i data-profile={id} aria-hidden="true" style={rgb?{background:'linear-gradient(135deg,rgb('+rgb.join(',')+'),rgb('+rgb.map(n=>Math.round(n*.65)).join(',')+'))'}:undefined}/>
    <span><b>{p.label}</b><small>{p.faceIn}″ face · {p.depthIn}″ usable depth</small>
    <small>{orderable?standardLabel(id):'Preview only · supplier quote required'}</small></span>
    {selected&&<span className="at-catalog-selected" aria-hidden="true">✓</span>}
  </button>
 }
 return <section className="at-custom-frame">
  <span className="at-kicker">FRAME COLLECTION</span>
  <strong>Choose your frame finish</strong>
  <small>Choose a standard 11 × 14 frame, or explore the full supplier collection.</small>
  <fieldset disabled={busy}>
    <legend>Available to order</legend>
    <div className="at-custom-profiles at-catalog-grid">{(['walnut','ebony'] as const).map(profileButton)}</div>
  </fieldset>
  {value&&<button type="button" className="at-outline at-wide" disabled={busy} onClick={onReset}>Return to standard frame</button>}
  <details className="at-preview-collection">
    <summary>Explore all {SUPPLIER_PROFILES.length} styles <small>24 additional preview styles</small></summary>
    <small>Additional styles, custom dimensions and mats are for preview only.</small>
    <button type="button" className="at-outline at-frame-preview-jump" onClick={()=>scrollToStudioSection('.at-product-feature')}>View selected frame ↗</button>
    <div className="at-preview-style-list" role="region" aria-label="Additional frame styles" tabIndex={0}>
    <fieldset disabled={busy}>
      <legend>Deep &amp; ultra-deep frames</legend>
      <div className="at-custom-profiles at-catalog-grid">{SUPPLIER_PROFILES.filter(p=>p.depthIn>=1.5&&p.id!=='walnut'&&p.id!=='ebony').map(p=>profileButton(p.id))}</div>
    </fieldset>
    <fieldset disabled={busy}>
      <legend>Standard &amp; medium depth</legend>
      <div className="at-custom-profiles at-catalog-grid">{SUPPLIER_PROFILES.filter(p=>p.depthIn<1.5).map(p=>profileButton(p.id))}</div>
    </fieldset>
    </div>
  </details>
  {standardFinish==='oak'&&!value&&<small>Restored legacy oak design. Choose an orderable profile to purchase.</small>}
  {!value&&standardFinish!=='oak'&&<a href={supplierProfile(standardFinish).url} target="_blank" rel="noopener noreferrer">Selected supplier profile ↗</a>}
  <strong>Suggested opening: {recommended.width} × {recommended.height} in</strong>
  <small>Based on the original composition. Custom dimensions and mats are preview-only.</small>
  {!value?<button type="button" className="at-outline at-wide" disabled={busy} onClick={onStart}>Explore custom dimensions</button>:<>
    <div className="at-custom-preview-notice" role="status">Preview only · no custom checkout yet</div>
    <fieldset disabled={busy}>
      <legend>Artwork opening</legend>
      <label>Width <b>{value.width} in</b><input type="range" min="8" max="20" step=".125" value={value.width} onChange={e=>onChange({...value,width:snapIn(Number(e.target.value))})}/></label>
      <label>Height <b>{value.height} in</b><input type="range" min="8" max="20" step=".125" value={value.height} onChange={e=>onChange({...value,height:snapIn(Number(e.target.value))})}/></label>
      <button type="button" className="at-outline" onClick={()=>onChange({...value,...recommended})}>Use suggested opening</button>
    </fieldset>
    <fieldset disabled={busy}>
      <legend>Mat board</legend>
      <div className="at-custom-mat-options">{(['none','single','double'] as const).map(mat=><button key={mat} type="button" aria-pressed={value.mat===mat} onClick={()=>onChange({...value,mat})}>{mat==='none'?'No mat':mat==='single'?'Single':'Double'}</button>)}</div>
      {value.mat!=='none'&&<><label>Border per side <b>{value.border} in</b><input type="range" min=".25" max="2.5" step=".125" value={value.border} onChange={e=>onChange({...value,border:snapIn(Number(e.target.value))})}/></label>
        <label>Mat color<select value={value.matColor} onChange={e=>onChange({...value,matColor:e.target.value==='black'?'black':'ivory'})}><option value="ivory">Ivory (illustrative)</option><option value="black">Black (illustrative)</option></select></label>
        {value.mat==='double'&&<label>Inner mat color<select value={value.innerColor} onChange={e=>onChange({...value,innerColor:e.target.value==='ivory'?'ivory':'black'})}><option value="black">Black (illustrative)</option><option value="ivory">Ivory (illustrative)</option></select></label>}
      </>}
    </fieldset>
    {geometry&&<div className="at-custom-dimensions"><span>Artwork opening <b>{geometry.openingWidth} × {geometry.openingHeight} in</b></span><span>Board / frame interior estimate <b>{geometry.interiorWidth} × {geometry.interiorHeight} in</b></span><span>Outside estimate <b>{geometry.outerWidth} × {geometry.outerHeight} in</b></span>
      {geometry.supplierRangeOk===false&&<small role="status">Outside this profile's published size range. Choose another size or profile.</small>}
      {geometry.supplierRangeOk===null&&<small>Confirm this profile's size range with the supplier.</small>}
      {geometry.profile.depthConflict&&<small>Supplier depth descriptions disagree; technical specification used for this illustration.</small>}
      {geometry.profile.depthIn<2.5&&<small>Shallow frame · electronics and acrylic clearance not validated.</small>}
      <small>Confirm opening, rabbet, mat overlap and quote with supplier before manufacturing. No price has been assumed.</small>
      <a href={geometry.profile.url} target="_blank" rel="noopener noreferrer">Supplier specifications &amp; current pricing ↗</a></div>}
  </>}
 </section>
}
