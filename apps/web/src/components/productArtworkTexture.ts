import {proportionalPhotoRect} from '../frameComposition'
import {observerPointInPanel} from '../skyWorkshopMath'
import type {AbovePhotoFitMode} from '../frameSkyBalance'

export type LedPoint={x:number;y:number;phase:number;strength:number}
const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
function drawPhoto(ctx:CanvasRenderingContext2D,img:HTMLImageElement|HTMLCanvasElement,x:number,y:number,w:number,h:number,fit:AbovePhotoFitMode){
 const sw=img instanceof HTMLImageElement?img.naturalWidth:img.width
 const sh=img instanceof HTMLImageElement?img.naturalHeight:img.height
 if(!sw||!sh)throw Error('Artwork source not ready')
 const rect=proportionalPhotoRect(sw/sh,w/h,fit)
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip()
 ctx.drawImage(img,x+rect.x*w,y+rect.y*h,rect.width*w,rect.height*h);ctx.restore()
}
function imageFit(img:HTMLImageElement):AbovePhotoFitMode{
 const style=getComputedStyle(img)
 if(style.objectFit==='contain')return 'fit'
 if(style.objectPosition.includes('100%')||style.objectPosition.includes('bottom'))return 'top-crop'
 if(style.objectPosition.endsWith(' 0%')||style.objectPosition.includes('top'))return 'bottom-crop'
 return 'center-crop'
}
function svgImage(svg:SVGSVGElement):Promise<HTMLImageElement>{
 const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}))
 return new Promise((resolve,reject)=>{
  const image=new Image()
  image.onload=()=>{URL.revokeObjectURL(url);resolve(image)}
  image.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Star artwork rasterization failed'))}
  image.src=url
 })
}
/** Reuse the live artwork's actual sky canvas, printed SVG stars and exact
 * photo/cutout. No screen capture, external service or regenerated artwork.
 * LED centers are read from the selected LED groups in that same SVG. */
export async function captureProductArtwork(source:HTMLElement,aspect:number){
 await frame();await frame()
 const art=source.querySelector<HTMLElement>('.skw-artwork')
 const sky=art?.querySelector<HTMLElement>('.skw-star-atmosphere')
 const canvas=sky?.querySelector<HTMLCanvasElement>('canvas')
 const stars=sky?.querySelector<SVGSVGElement>('svg.skw-catalog-stars')
 const photo=art?.querySelector<HTMLImageElement>('img.skw-foreground,.skw-photo-below img')
 if(!art||!sky||!canvas||!stars||!photo)throw Error('Live artwork not ready')
 await photo.decode()
 const out=document.createElement('canvas')
 out.width=Math.max(1,Math.round(1280*Math.min(1,aspect)))
 out.height=Math.max(1,Math.round(1280*Math.min(1,1/aspect)))
 const w=out.width,h=out.height
 const ctx=out.getContext('2d');if(!ctx)throw Error('Artwork canvas unavailable')
 const above=art.querySelector<HTMLElement>('.skw-sky-above')
 const fraction=above?parseFloat(above.style.height)/100:1
 const skyH=h*fraction
 const fit=imageFit(photo)
 ctx.fillStyle='#071723';ctx.fillRect(0,0,w,h)
 ctx.save()
 ctx.beginPath();ctx.rect(0,0,w,skyH);ctx.clip()
 if(!above&&fit==='fit'){
  const rect=proportionalPhotoRect(photo.naturalWidth/photo.naturalHeight,w/h,fit)
  ctx.beginPath();ctx.rect(rect.x*w,rect.y*h,rect.width*w,rect.height*h);ctx.clip()
 }
 // Same 5:3 center-crop as the live atmospheric canvas and star SVG.
 ctx.filter=getComputedStyle(canvas).filter
 drawPhoto(ctx,canvas,0,0,w,skyH,'center-crop')
 ctx.filter='none'
 if(sky.classList.contains('skw-tone-indigo')||sky.classList.contains('skw-tone-teal')){
  const tint=ctx.createLinearGradient(0,0,w,skyH)
  tint.addColorStop(0,sky.classList.contains('skw-tone-indigo')?'#24234b0a':'#18434f0b')
  tint.addColorStop(.55,'transparent');tint.addColorStop(1,'#19494a05')
  ctx.fillStyle=tint;ctx.fillRect(0,0,w,skyH)
 }
 const clone=stars.cloneNode(true) as SVGSVGElement
 clone.setAttribute('width',String(w));clone.setAttribute('height',String(skyH))
 clone.querySelectorAll('.skw-product-led,.skw-star-name').forEach(n=>n.remove())
 clone.querySelectorAll('.skw-printed-star').forEach(n=>{n.setAttribute('opacity','.7');n.querySelectorAll('path').forEach(p=>p.remove())})
 ctx.drawImage(await svgImage(clone),0,0,w,skyH)
 ctx.restore()
 drawPhoto(ctx,photo,0,above?skyH:0,w,above?h-skyH:h,fit)
 const leds:LedPoint[]=[]
 for(const [index,group] of Array.from(stars.querySelectorAll<SVGGElement>('.skw-product-led')).entries()){
  const point=group.querySelector('circle')
  if(!point)continue
  const p=observerPointInPanel(Number(point.getAttribute('cx')),Number(point.getAttribute('cy')),aspect/fraction)
  if(p.inside)leds.push({x:p.x,y:p.y*fraction,phase:index*2.399,strength:Number(group.style.getPropertyValue('--led-high'))||.8})
 }
 // If the local source is tainted/unavailable, fail back to the DOM viewer.
 ctx.getImageData(0,0,1,1)
 return {canvas:out,leds:leds.slice(0,24)}
}
