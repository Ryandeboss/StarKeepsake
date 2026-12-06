/** Viewer-only zoom, never a change to crop, print or sky coordinates. */
export const ZOOM_MIN=.75
export const ZOOM_MAX=2.4
export function wheelZoom(current:number,delta:number,mode:number,viewportHeight:number){
  if(!Number.isFinite(delta))return current
  const px=delta*(mode===1?16:mode===2?Math.max(1,viewportHeight):1)
  return Math.max(ZOOM_MIN,Math.min(ZOOM_MAX,current*Math.exp(-Math.max(-160,Math.min(160,px))*.0012)))
}

/** Exponential easing is independent of refresh rate. Tiny wheel deltas are
 * accumulated in the target without rounding; settle exactly at the limit. */
export function easeProductZoom(current:number,target:number,elapsedMs:number){
  const next=current+(target-current)*(1-Math.exp(-Math.max(0,Math.min(64,elapsedMs))/85))
  return Math.abs(next-target)<.0005?target:next
}
