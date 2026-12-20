import {useEffect,useRef,useState} from 'react'
import {GpuShadowBox} from './GpuShadowBox'
import {wheelZoom,pinchProductZoom,easeProductZoom,ZOOM_MIN,ZOOM_MAX} from '../productZoom'
import type {CSSProperties,KeyboardEvent,PointerEvent,ReactNode} from 'react'
import {shadowBoxLayers} from '../shadowBoxGeometry'
import type {ShadowBoxConstruction} from '../shadowBoxGeometry'
import type {PreviewMaterial} from '../supplierFrameProfiles'
import './InteractiveProductFrame.css'

type Props={finish:'walnut'|'ebony'|'oak'|'white';lightsOn:boolean;frameAspect:number;depthRatio:number;children:ReactNode;openingWidthIn?:number;openingHeightIn?:number;faceIn?:number;matIn?:number;matStyle?:'none'|'single'|'double';matColor?:'ivory'|'black';innerColor?:'ivory'|'black';construction?:Partial<ShadowBoxConstruction>;previewMaterial?:PreviewMaterial}
const initial={x:-7,y:25}
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n))
const nearest=(current:number,target:number)=>current+((target-current+180)%360+360)%360-180
const edges=['left','right','top','bottom'] as const
/** WebGL2 scene with layered CSS fallback. Existing live artwork supplies
 * a rigid recessed plane. Inspection cannot change saved camera, print,
 * star geometry or the order. All depth assumptions are provisional. */
export function InteractiveProductFrame({finish,lightsOn,frameAspect,depthRatio,children,openingWidthIn=11,openingHeightIn=14,faceIn=1.25,matIn=0,matStyle='none',matColor='ivory',innerColor='black',construction,previewMaterial}:Props){
  const outerWidth=openingWidthIn+2*(faceIn+matIn)
  const outerHeight=openingHeightIn+2*(faceIn+matIn)
  const layers=shadowBoxLayers(depthRatio*outerWidth,construction)
  const object=useRef<HTMLDivElement>(null)
  const stage=useRef<HTMLDivElement>(null)
  const source=useRef<HTMLDivElement>(null)
  const [gpuReady,setGpuReady]=useState(false)
  const orientation=useRef({...initial})
  const drag=useRef<{id:number;x:number;y:number;rx:number;ry:number}|null>(null)
  const pointers=useRef(new Map<number,{x:number;y:number;type:string}>())
  const pinch=useRef<number|null>(null)
  const [zoom,setZoom]=useState(1)
  const displayedZoom=useRef(1)
  useEffect(()=>{
    const node=object.current
    if(!node)return
    let request=0,last=performance.now()
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)')
    function apply(value:number){
      displayedZoom.current=value
      node?.style.setProperty('--inspect-zoom',String(value))
    }
    function tick(now:number){
      const next=motion.matches?zoom:easeProductZoom(displayedZoom.current,zoom,now-last)
      last=now
      apply(next)
      if(next!==zoom)request=requestAnimationFrame(tick)
      else if(node)delete node.dataset.zooming
    }
    node.dataset.zooming='true'
    if(motion.matches){apply(zoom);delete node.dataset.zooming}
    else request=requestAnimationFrame(tick)
    return ()=>{cancelAnimationFrame(request);delete node.dataset.zooming}
  },[zoom])
  useEffect(()=>{
    const node=stage.current
    if(!node)return
    const onWheel=(event:WheelEvent)=>{
      if(event.ctrlKey||event.metaKey)return
      event.preventDefault()
      setZoom(v=>wheelZoom(v,event.deltaY,event.deltaMode,node.clientHeight))
    }
    node.addEventListener('wheel',onWheel,{passive:false})
    return ()=>node.removeEventListener('wheel',onWheel)
  },[])
  function rotate(x:number,y:number){
    orientation.current={x:clamp(x,-55,55),y}
    object.current?.style.setProperty('--inspect-x',orientation.current.x+'deg')
    object.current?.style.setProperty('--inspect-y',orientation.current.y+'deg')
    // A restrained angle-dependent acrylic highlight. No texture or
    // transformation is applied to the actual artwork or the LED map.
    const yaw=orientation.current.y*Math.PI/180
    const pitch=orientation.current.x*Math.PI/180
    const facing=Math.abs(Math.cos(yaw)*Math.cos(pitch))
    object.current?.style.setProperty('--glass-reflect',String(.18+.60*Math.pow(1-facing,2)))
    object.current?.style.setProperty('--glass-angle',(118+Math.sin(yaw)*23+orientation.current.x*.35)+'deg')
  }
  function view(x:number,y:number){rotate(x,nearest(orientation.current.y,y))}
  function reset(){view(initial.x,initial.y);setZoom(1)}
  function touchDistance(){
    const [a,b]=Array.from(pointers.current.values())
    return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0
  }
  function start(event:PointerEvent<HTMLDivElement>){
    if(event.button!==0||pointers.current.has(event.pointerId)||pointers.current.size>=2)return
    // A second pointer may zoom only when both pointers are touch contacts.
    if(pointers.current.size&&(event.pointerType!=='touch'||Array.from(pointers.current.values()).some(p=>p.type!=='touch')))return
    pointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY,type:event.pointerType})
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.dataset.dragging='true'
    if(pointers.current.size===2){
      drag.current=null
      pinch.current=touchDistance()
    }else{
      drag.current={id:event.pointerId,x:event.clientX,y:event.clientY,rx:orientation.current.x,ry:orientation.current.y}
    }
  }
  function move(event:PointerEvent<HTMLDivElement>){
    const point=pointers.current.get(event.pointerId)
    if(!point)return
    pointers.current.set(event.pointerId,{...point,x:event.clientX,y:event.clientY})
    if(pointers.current.size===2){
      const distance=touchDistance(),previous=pinch.current
      pinch.current=distance
      if(previous!==null)setZoom(v=>pinchProductZoom(v,previous,distance))
      return
    }
    const from=drag.current
    if(!from||from.id!==event.pointerId)return
    rotate(from.rx-(event.clientY-from.y)*.26,from.ry+(event.clientX-from.x)*.42)
  }
  function stop(event:PointerEvent<HTMLDivElement>){
    if(!pointers.current.delete(event.pointerId))return
    pinch.current=null
    // Rebase on the remaining finger and current angle to avoid a rotation jump.
    const remaining=pointers.current.entries().next().value
    if(remaining){
      const [id,point]=remaining
      drag.current={id,x:point.x,y:point.y,rx:orientation.current.x,ry:orientation.current.y}
    }else{
      drag.current=null
      delete event.currentTarget.dataset.dragging
    }
  }
  function keys(event:KeyboardEvent<HTMLDivElement>){
    const {x,y}=orientation.current
    if(event.key==='ArrowLeft')rotate(x,y-9)
    else if(event.key==='ArrowRight')rotate(x,y+9)
    else if(event.key==='ArrowUp')rotate(x-6,y)
    else if(event.key==='ArrowDown')rotate(x+6,y)
    else if(event.key==='Home')view(0,0)
    else if(event.key==='+'||event.key==='=')setZoom(v=>Math.min(ZOOM_MAX,+(v+.1).toFixed(2)))
    else if(event.key==='-')setZoom(v=>Math.max(ZOOM_MIN,+(v-.1).toFixed(2)))
    else return
    event.preventDefault()
  }
  return <div className="skp-product skp-layered" data-finish={finish} data-catalog-material={previewMaterial?'true':undefined} data-catalog-grain={previewMaterial?.grain?'true':undefined} data-lit={lightsOn?'true':'false'}
    style={{...(previewMaterial?{'--catalog-base':'rgb('+previewMaterial.rgb.join(',')+')','--catalog-dark':'rgb('+previewMaterial.rgb.map(n=>Math.round(n*.57)).join(',')+')','--catalog-light':'rgb('+previewMaterial.rgb.map(n=>Math.round(n+(255-n)*.21)).join(',')+')','--catalog-roughness':previewMaterial.roughness}:{}),'--art-aspect':frameAspect,'--outer-aspect':outerWidth/outerHeight,
      '--outer-width-in':outerWidth,'--outer-height-in':outerHeight,
      '--depth-in':layers.outerDepth,'--glazing-front-in':layers.glazingFront,
      '--glazing-back-in':layers.glazingBack,'--glass-thickness-in':layers.glazingThickness,
      '--print-in':layers.printFront,'--sintra-back-in':layers.sintraBack,
      '--sintra-thickness-in':layers.sintraThickness,'--rear-inner-in':layers.rearInner,
      '--back-thickness-in':layers.backingThickness,
      '--face-in':faceIn,'--mat-in':matIn,'--inspect-zoom':1,
      '--face-ratio':faceIn/outerWidth,'--mat-ratio':matIn/outerWidth,
      '--mat-color':matColor==='ivory'?'#e7e0d3':'#242629','--inner-mat':innerColor==='ivory'?'#e7e0d3':'#242629'} as CSSProperties}>
    <div className="skp-viewport" data-gpu={gpuReady?'ready':'fallback'}>
    <div className="skp-stage" ref={stage} tabIndex={0} role="group" aria-label="Inspect the keepsake frame"
      aria-description="Drag for full horizontal rotation. Scroll or pinch over the model to zoom. Arrow keys change the angle, Home returns to the front, plus and minus zoom."
      onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onKeyDown={keys}>
      <div className="skp-floor" aria-hidden="true"/>
      <div className="skp-object" ref={object}>
        {edges.map(edge=><div key={'outer-'+edge} className={'skp-side skp-'+edge} aria-hidden="true"/>)}
        <div className="skp-back" aria-hidden="true">
          <div className="skp-back-board"/>
          <div className="skp-back-seam"/>
          <div className="skp-back-hatch">{[0,1,2,3].map(i=><i key={i}/>)}</div>
          <div className="skp-power-inlet"/>
        </div>
        {edges.map(edge=><div key={'wall-'+edge} className={'skp-inner-wall skp-inner-'+edge} aria-hidden="true"/>)}
        <div className="skp-sintra" aria-hidden="true"/>
        {edges.map(edge=><div key={'panel-'+edge} className={'skp-panel-edge skp-panel-'+edge} aria-hidden="true"/>)}
        <div className="skp-mat" data-mat={matStyle}>
          <div className="skp-insert" ref={source}>{children}<div className="skp-print-sheen" aria-hidden="true"/></div>
        </div>
        <div className="skp-acrylic" aria-hidden="true"><div className="skp-glass"/></div>
        {edges.map(edge=><div key={'glass-'+edge} className={'skp-acrylic-edge skp-acrylic-'+edge} aria-hidden="true"/>)}
        {edges.map(edge=><div key={'bevel-'+edge} className={'skp-bevel skp-bevel-'+edge} aria-hidden="true"/>)}
        {edges.map(edge=><div key={'face-'+edge} className={'skp-moulding skp-moulding-'+edge} aria-hidden="true"/>)}
      </div>
      <GpuShadowBox source={source} orientation={orientation} zoom={displayedZoom}
        artworkVersion={children} finish={finish} previewMaterial={previewMaterial} lightsOn={lightsOn}
        width={outerWidth} height={outerHeight} openingWidth={openingWidthIn} openingHeight={openingHeightIn}
        face={faceIn} mat={matIn} matStyle={matStyle} matColor={matColor} innerColor={innerColor}
        layers={layers} onReady={setGpuReady}/>
    </div>
    </div>
    <div className="skp-inspect-bar">
      <div><strong>Inspect your keepsake</strong><small>Drag to rotate · scroll or pinch to zoom</small></div>
      <div className="skp-view-buttons">
        <button type="button" onClick={()=>view(0,0)}>Front view</button>
        <button type="button" onClick={()=>view(-6,48)}>Angled view</button>
        <button type="button" onClick={()=>view(0,90)}>Side view</button>
        <button type="button" onClick={()=>view(0,180)}>Rear view</button>
        <button type="button" onClick={reset}>Reset view</button>
      </div>
      <label className="skp-zoom">Zoom <input type="range" min={ZOOM_MIN} max={ZOOM_MAX} step=".01" value={Math.round(zoom*100)/100} onChange={event=>setZoom(Number(event.target.value))}/><span>{Math.round(zoom*100)}%</span></label>
    </div>
    <div className="skp-light-caption"><i aria-hidden="true"/>{lightsOn?'Night · individual warm-white LED stars':'Day · acrylic, frame and printed artwork'}</div>
    <div className="skp-construction-note">Illustrative construction · recessed acrylic, {layers.airGap.toFixed(2)}″ estimated air gap, 3 mm artwork backing. Finish reference and rear hardware are illustrative; final clearances require prototype verification.</div>
  </div>
}
