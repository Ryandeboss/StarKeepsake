import { useRef } from 'react'
import type { PointerEvent } from 'react'

/** Decorative product concept only; never used as an astronomy/print asset.
 * CSS transforms update without React renders and stop for reduced motion/touch.
 */
export function CinematicWelcomeArt({photoUrl}:{photoUrl:string}){
  const scene=useRef<HTMLDivElement>(null)
  function resetTilt(){
    const el=scene.current
    if(!el)return
    el.style.setProperty('--hero-rx','0deg')
    el.style.setProperty('--hero-ry','0deg')
    el.style.setProperty('--hero-x','0px')
    el.style.setProperty('--hero-y','0px')
    el.style.setProperty('--hero-light-x','50%')
    el.style.setProperty('--hero-light-y','32%')
  }
  function moveLight(event:PointerEvent<HTMLDivElement>){
    if(event.pointerType!=='mouse'||!scene.current||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const rect=event.currentTarget.getBoundingClientRect()
    if(!rect.width||!rect.height)return
    const x=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width))
    const y=Math.max(0,Math.min(1,(event.clientY-rect.top)/rect.height))
    const style=scene.current.style
    style.setProperty('--hero-rx',((.5-y)*9).toFixed(2)+'deg')
    style.setProperty('--hero-ry',((x-.5)*12).toFixed(2)+'deg')
    style.setProperty('--hero-x',((x-.5)*22).toFixed(1)+'px')
    style.setProperty('--hero-y',((y-.5)*18).toFixed(1)+'px')
    style.setProperty('--hero-light-x',(x*100).toFixed(1)+'%')
    style.setProperty('--hero-light-y',(y*100).toFixed(1)+'%')
  }
  return <div className="at-cinematic-scene" ref={scene} aria-hidden="true"
    onPointerMove={moveLight} onPointerLeave={resetTilt} onPointerCancel={resetTilt}>
    <div className="at-cinematic-nebula"/>
    <div className="at-cinematic-stars at-cinematic-stars-far"/>
    <div className="at-cinematic-stars at-cinematic-stars-near"/>
    <div className="at-cinematic-grain"/>
    <div className="at-cinematic-halo"/>
    <div className="at-cinematic-orbit"><i/><i/></div>
    <div className="at-cinematic-stage-mark"><span>✦</span> A NIGHT TO REMEMBER</div>
    <div className="at-cinematic-product">
      <div className="at-cinematic-ground-shadow"/>
      <div className="at-cinematic-float">
        <div className="at-cinematic-tilt">
          <div className="at-cinematic-frame">
            <div className="at-cinematic-bevel">
              <div className="at-cinematic-mat">
                <div className={`at-cinematic-artwork ${photoUrl?'is-customer-photo':''}`}>
                  <img src={photoUrl||'/showroom/hero-night-study.svg'} alt="" draggable={false} decoding="async"/>
                  <div className="at-cinematic-glass"/>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
}
