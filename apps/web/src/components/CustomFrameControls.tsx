import {customFrameGeometry,SUPPLIER_PROFILES,snapIn} from '../supplierFrameProfiles'
import type {CustomFrame} from '../supplierFrameProfiles'
import './CustomFrameControls.css'
type Props={value:CustomFrame|null;recommended:{width:number;height:number};busy:boolean;onStart:()=>void;onReset:()=>void;onChange:(v:CustomFrame)=>void}
export function CustomFrameControls({value,recommended,busy,onStart,onReset,onChange}:Props){
 const geometry=value?customFrameGeometry(value):null
 return <section className="at-custom-frame">
  <span className="at-kicker">CUSTOM FRAME DESIGNER</span>
  <strong>Suggested opening: {recommended.width} × {recommended.height} in</strong>
  <small>Based on the original composition. The 11 × 14 product remains the current orderable size.</small>
  {!value?<button type="button" className="at-outline at-wide" disabled={busy} onClick={onStart}>Explore custom dimensions</button>:<>
    <div className="at-custom-preview-notice" role="status">Preview only · no custom checkout yet</div>
    <fieldset disabled={busy}>
      <legend>Artwork opening</legend>
      <label>Width <b>{value.width} in</b><input type="range" min="8" max="20" step=".125" value={value.width} onChange={e=>onChange({...value,width:snapIn(Number(e.target.value))})}/></label>
      <label>Height <b>{value.height} in</b><input type="range" min="8" max="20" step=".125" value={value.height} onChange={e=>onChange({...value,height:snapIn(Number(e.target.value))})}/></label>
      <button type="button" className="at-outline" onClick={()=>onChange({...value,...recommended})}>Use suggested opening</button>
    </fieldset>
    <fieldset disabled={busy}>
      <legend>Supplier moulding</legend>
      <div className="at-custom-profiles">{SUPPLIER_PROFILES.map(p=><button key={p.id} type="button" aria-pressed={value.profile===p.id} onClick={()=>onChange({...value,profile:p.id})}><i data-profile={p.id}/><span><b>{p.label}</b><small>{p.faceIn}″ face · {p.depthIn}″ usable depth</small><small>Supplier quote required</small></span></button>)}</div>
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
      {!geometry.supplierRangeOk&&<small role="status">Outside this profile's published size range. Choose another size or profile.</small>}
      <small>Confirm opening, rabbet, mat overlap and quote with supplier before manufacturing. No price has been assumed.</small>
      <a href={geometry.profile.url} target="_blank" rel="noopener noreferrer">Supplier specifications &amp; quote ↗</a></div>}
    <button type="button" className="at-outline at-wide" disabled={busy} onClick={onReset}>Return to standard frame</button>
  </>}
 </section>
}
