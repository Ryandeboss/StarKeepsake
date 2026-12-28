/** Scroll a studio section below the actual sticky chapter navigation.
 * Deliberate navigation should be immediate even if global CSS enables smooth scrolling.
 * Focus the destination without triggering a second, browser-controlled scroll.
 */
export function scrollToStudioSection(selector:string){
  const target=document.querySelector<HTMLElement>(selector)
  if(!target)return
  const header=document.querySelector<HTMLElement>('.at-header')
  const sticky=header&&['sticky','fixed'].includes(getComputedStyle(header).position)
  const clearance=sticky?Math.ceil(header.getBoundingClientRect().height)+16:16
  target.style.scrollMarginTop=clearance+'px'
  if(!target.hasAttribute('tabindex'))target.setAttribute('tabindex','-1')
  target.focus({preventScroll:true})
  target.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'})
  // A click may follow an automatic scroll into view or a layout update
  // from switching a frame. Recheck once after the next layout frame.
  requestAnimationFrame(()=>{
    if(!target.isConnected)return
    const top=target.getBoundingClientRect().top
    const obstruction=sticky?header.getBoundingClientRect().bottom:0
    if(top<obstruction+8||top>=window.innerHeight-40){
      window.scrollTo({top:Math.max(0,window.scrollY+top-clearance),behavior:'instant'})
    }
  })
}
