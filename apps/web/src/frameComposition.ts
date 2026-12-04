import type {AbovePhotoFitMode} from './photoSkyLayout'
export type PhotoRect={x:number;y:number;width:number;height:number}
/** Normalized position of the unwarped source in the target panel. Cover
 * can extend past the trim; contain can leave intentional dark margins. */
export function proportionalPhotoRect(sourceAspect:number,targetAspect:number,fit:AbovePhotoFitMode):PhotoRect{
  if(!Number.isFinite(sourceAspect)||sourceAspect<=0||!Number.isFinite(targetAspect)||targetAspect<=0)
    throw Error('Invalid photo/frame aspect.')
  if(fit==='stretch')fit='center-crop' // legacy mode is never silently distorted
  const ratio=sourceAspect/targetAspect
  const width=fit==='fit'?Math.min(1,ratio):Math.max(1,ratio)
  const height=width/ratio
  const y=fit==='top-crop'?1-height:fit==='bottom-crop'?0:(1-height)/2
  return {x:(1-width)/2,y,width,height}
}
export function sourcePointInPhoto(x:number,y:number,rect:PhotoRect){
  const u=(x-rect.x)/rect.width,v=(y-rect.y)/rect.height
  return u>=0&&u<1&&v>=0&&v<1?{x:u,y:v}:null
}
export function photoClipInsets(rect:PhotoRect){
  return [Math.max(0,rect.y),Math.max(0,1-rect.x-rect.width),Math.max(0,1-rect.y-rect.height),Math.max(0,rect.x)] as const
}
export function safePhotoFit(fit:AbovePhotoFitMode):AbovePhotoFitMode{return fit==='stretch'?'center-crop':fit}
