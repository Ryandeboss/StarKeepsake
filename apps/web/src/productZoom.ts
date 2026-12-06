/** Viewer-only zoom, never a change to crop, print or sky coordinates. */
export const ZOOM_MIN=.75
export const ZOOM_MAX=2.4
export function wheelZoom(current:number,delta:number,mode:number,viewportHeight:number){
  if(!Number.isFinite(delta))return current
  const px=delta*(mode===1?16:mode===2?Math.max(1,viewportHeight):1)
  return Math.max(ZOOM_MIN,Math.min(ZOOM_MAX,Math.round(current*Math.exp(-Math.max(-160,Math.min(160,px))*.0025)*100)/100))
}
