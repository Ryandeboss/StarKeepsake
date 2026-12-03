import { useLayoutEffect, useRef } from 'react'

type ChapterView = {stage:string;index:number}
type PhotoSnapshot = {target:string;source:string;rect:DOMRect;photoUrl:string}
const PHOTO_SELECTOR='[data-chapter-photo="memory"]'
const QUIET_STAGES=new Set(['detecting','calculating','refine'])

/**
 * Presentation only: never delay a stage change or wrap asynchronous state
 * updates. Capture the photo panel on a deliberate composition/moment jump,
 * then animate its new position after React commits. Everything remains usable
 * without Web Animations or with reduced-motion preferences.
 */
export function useChapterMotion(stage:string,index:number,photoUrl:string,ready:boolean){
  const mainRef=useRef<HTMLElement>(null)
  const previous=useRef<ChapterView|null>(null)
  const snapshot=useRef<PhotoSnapshot|null>(null)

  function capturePhotoTransition(target:string){
    snapshot.current=null
    if(!photoUrl||target===stage||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
    // Only match the two real photo panels, not the modal editor or live sky.
    if(!((stage==='choice'&&target==='moment')||(stage==='moment'&&target==='choice')))return
    const node=mainRef.current?.querySelector<HTMLElement>(PHOTO_SELECTOR)
    if(!node)return
    const rect=node.getBoundingClientRect()
    if(rect.width<20||rect.height<20||rect.bottom<=0||rect.top>=window.innerHeight)return
    snapshot.current={target,source:stage,rect,photoUrl}
  }

  useLayoutEffect(()=>{
    if(!ready||!mainRef.current)return
    const main=mainRef.current
    const old=previous.current
    previous.current={stage,index}
    if(!old||old.stage===stage){
      main.dataset.chapterDirection='forward'
      return
    }
    main.dataset.chapterDirection=index<old.index?'backward':'forward'
    // Scroll immediately before paint; don't animate a long scroll through
    // the outgoing chapter while the new chapter is already present.
    if(stage!=='refine')window.scrollTo({top:0,behavior:'auto'})
    if(!QUIET_STAGES.has(stage)){
      const heading=main.querySelector<HTMLElement>('h1')
      if(heading){
        heading.setAttribute('tabindex','-1')
        heading.focus({preventScroll:true})
      }
    }
    const from=snapshot.current
    snapshot.current=null
    if(!from||from.source!==old.stage||from.target!==stage||from.photoUrl!==photoUrl||
       window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const node=main.querySelector<HTMLElement>(PHOTO_SELECTOR)
    if(!node||typeof node.animate!=='function')return
    const to=node.getBoundingClientRect()
    if(to.width<20||to.height<20||to.bottom<=0||to.top>=window.innerHeight)return
    // A restrained FLIP-style shared-photo transition: preserve aspect ratio
    // and bound the travel so the picture doesn't sweep across form controls.
    const dx=Math.max(-90,Math.min(90,from.rect.left+from.rect.width/2-to.left-to.width/2))
    const dy=Math.max(-65,Math.min(65,from.rect.top+from.rect.height/2-to.top-to.height/2))
    const scale=Math.max(.9,Math.min(1.08,Math.min(from.rect.width/to.width,from.rect.height/to.height)))
    const animation=node.animate([
      {transform:`translate(${dx}px,${dy}px) scale(${scale})`,opacity:.84},
      {transform:'none',opacity:1},
    ],{duration:340,easing:'cubic-bezier(.2,.75,.25,1)'})
    // Editing and navigation always win over animation.
    const cancel=()=>animation.cancel()
    node.addEventListener('pointerdown',cancel,{once:true})
    return ()=>{node.removeEventListener('pointerdown',cancel);animation.cancel()}
  },[stage,index,photoUrl,ready])

  return {mainRef,capturePhotoTransition}
}
