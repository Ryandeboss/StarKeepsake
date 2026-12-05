import {useRef} from 'react'
import type {CSSProperties,KeyboardEvent,PointerEvent,ReactNode} from 'react'
import './InteractiveProductFrame.css'

type Props={finish:'walnut'|'ebony'|'oak'|'white';lightsOn:boolean;frameAspect:number;depthRatio:number;children:ReactNode;openingWidthIn?:number;openingHeightIn?:number;faceIn?:number;matIn?:number;matStyle?:'none'|'single'|'double';matColor?:'ivory'|'black';innerColor?:'ivory'|'black'}
const initial={x:-7,y:18}
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n))
/** Visual model only. The complete artwork is one rigid front plane.
 * Inspection transforms never change the saved camera or print coordinates. */
export function InteractiveProductFrame({finish,lightsOn,frameAspect,depthRatio,children,openingWidthIn=11,openingHeightIn=14,faceIn=1.25,matIn=0,matStyle='none',matColor='ivory',innerColor='black'}:Props){
  const outerWidth=openingWidthIn+2*(faceIn+matIn)
  const outerHeight=openingHeightIn+2*(faceIn+matIn)
  const object=useRef<HTMLDivElement>(null)
  const orientation=useRef({...initial})
  const drag=useRef<{id:number;x:number;y:number;rx:number;ry:number}|null>(null)
  function rotate(x:number,y:number){
    orientation.current={x:clamp(x,-24,24),y:clamp(y,-38,38)}
    object.current?.style.setProperty('--inspect-x',orientation.current.x+'deg')
    object.current?.style.setProperty('--inspect-y',orientation.current.y+'deg')
  }
  function start(event:PointerEvent<HTMLDivElement>){
    if(event.button!==0||drag.current)return
    drag.current={id:event.pointerId,x:event.clientX,y:event.clientY,rx:orientation.current.x,ry:orientation.current.y}
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.dataset.dragging='true'
  }
  function move(event:PointerEvent<HTMLDivElement>){
    const from=drag.current
    if(!from||from.id!==event.pointerId)return
    rotate(from.rx-(event.clientY-from.y)*.17,from.ry+(event.clientX-from.x)*.23)
  }
  function stop(event:PointerEvent<HTMLDivElement>){
    if(drag.current?.id!==event.pointerId)return
    drag.current=null
    delete event.currentTarget.dataset.dragging
  }
  function keys(event:KeyboardEvent<HTMLDivElement>){
    const {x,y}=orientation.current
    if(event.key==='ArrowLeft')rotate(x,y-6)
    else if(event.key==='ArrowRight')rotate(x,y+6)
    else if(event.key==='ArrowUp')rotate(x-5,y)
    else if(event.key==='ArrowDown')rotate(x+5,y)
    else if(event.key==='Home')rotate(0,0)
    else return
    event.preventDefault()
  }
  return <div className="skp-product" data-finish={finish} data-lit={lightsOn?'true':'false'}
    style={{'--art-aspect':frameAspect,'--outer-aspect':outerWidth/outerHeight,'--depth-ratio':clamp(depthRatio,.06,.45),'--face-ratio':faceIn/outerWidth,'--mat-ratio':matIn/outerWidth,'--mat-color':matColor==='ivory'?'#e7e0d3':'#242629','--inner-mat':innerColor==='ivory'?'#e7e0d3':'#242629'} as CSSProperties}>
    <div className="skp-stage" tabIndex={0} role="group" aria-label="Inspect the keepsake frame"
      aria-description="Drag to rotate the frame. Arrow keys change the angle, Home returns to the front."
      onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onKeyDown={keys}>
      <div className="skp-floor" aria-hidden="true"/>
      <div className="skp-object" ref={object}>
        <div className="skp-side skp-left" aria-hidden="true"/>
        <div className="skp-side skp-right" aria-hidden="true"/>
        <div className="skp-side skp-top" aria-hidden="true"/>
        <div className="skp-side skp-bottom" aria-hidden="true"/>
        <div className="skp-back" aria-hidden="true"/>
        <div className="skp-front">
          <div className="skp-mat" data-mat={matStyle}>
            <div className="skp-insert">{children}<div className="skp-glass" aria-hidden="true"/></div>
          </div>
          <div className="skp-moulding skp-moulding-top" aria-hidden="true"/><div className="skp-moulding skp-moulding-bottom" aria-hidden="true"/>
          <div className="skp-moulding skp-moulding-left" aria-hidden="true"/><div className="skp-moulding skp-moulding-right" aria-hidden="true"/>
        </div>
      </div>
    </div>
    <div className="skp-inspect-bar">
      <div><strong>Drag to inspect</strong><small>Look around the sides · arrow keys also work</small></div>
      <div className="skp-view-buttons">
        <button type="button" onClick={()=>rotate(0,0)}>Front view</button>
        <button type="button" onClick={()=>rotate(initial.x,initial.y)}>Reset angle</button>
      </div>
    </div>
    <div className="skp-light-caption"><i aria-hidden="true"/>{lightsOn?'Individual LED stars · gentle independent twinkle':'Printed artwork · LED lights off'}</div>
  </div>
}
