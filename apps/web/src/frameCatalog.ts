/** Owner-managed candidate product catalog. Existing 11x14 sale flow is
 * retained, not represented as a physically proven frame. Do not enable
 * additional sizes until supplier, depth, print/drill proof and Etsy mapping
 * have been approved. Internal variant IDs are NOT supplier SKUs. */
export type CatalogFinish='walnut'|'ebony'|'oak'
export type FrameVariant={
  id:string; finish:CatalogFinish; label:string; widthIn:number;heightIn:number;
  depthIn:number|null; supplierUrl:string|null; supplierSku:string|null;
  purchaseStatus:'research'|'legacy'; enabled:boolean;
}
const researchUrl='https://www.custompictureframes.com/shadow-box-frames/sizes/11x14'
import {supplierProfile} from './supplierFrameProfiles.ts'
export const FRAME_VARIANTS:readonly FrameVariant[]=[
  {id:'SK-FR-11X14-WALNUT',finish:'walnut',label:'Two-tone walnut',widthIn:11,heightIn:14,depthIn:2.5,supplierUrl:supplierProfile('walnut').url,supplierSku:null,purchaseStatus:'research',enabled:true},
  {id:'SK-FR-11X14-EBONY',finish:'ebony',label:'Matte black',widthIn:11,heightIn:14,depthIn:3.5,supplierUrl:supplierProfile('ebony').url,supplierSku:supplierProfile('ebony').sku,purchaseStatus:'research',enabled:true},
  {id:'SK-FR-11X14-OAK',finish:'oak',label:'Natural oak (legacy)',widthIn:11,heightIn:14,depthIn:null,supplierUrl:researchUrl,supplierSku:null,purchaseStatus:'legacy',enabled:false},
  ...([['8X10',8,10],['12X16',12,16],['16X20',16,20]] as const).flatMap(([size,widthIn,heightIn])=>
    (['walnut','ebony'] as const).map(finish=>({id:'SK-FR-'+size+'-'+finish.toUpperCase(),finish,label:finish==='walnut'?'Two-tone walnut':'Matte black',widthIn,heightIn,depthIn:null,supplierUrl:null,supplierSku:null,purchaseStatus:'research' as const,enabled:false}))),
]
export const frameSizeLabel=(widthIn:number,heightIn:number)=>widthIn+' × '+heightIn+' in'
export const naturalCompositionAspect=(photoAspect:number,layout:'above'|'within',skyHeight:number)=>
  layout==='above'?photoAspect*(1-skyHeight/100):photoAspect
/** Aspect-ratio score is symmetric for portrait/landscape mismatch. Stable
 * ties prefer smaller size; same-ratio sizes cannot be chosen by aspect alone. */
export function recommendFrame(aspect:number,finish:CatalogFinish,variants:readonly FrameVariant[]=FRAME_VARIANTS){
  if(!Number.isFinite(aspect)||aspect<=0)return null
  return [...variants].filter(v=>v.enabled&&v.finish===finish&&v.widthIn>0&&v.heightIn>0)
    .sort((a,b)=>Math.abs(Math.log(aspect/(a.widthIn/a.heightIn)))-Math.abs(Math.log(aspect/(b.widthIn/b.heightIn)))||a.widthIn*a.heightIn-b.widthIn*b.heightIn)[0]??null
}
export function frameForTrim(widthMm:number,heightMm:number,finish:string){
  return FRAME_VARIANTS.find(v=>v.finish===finish&&Math.abs(v.widthIn*25.4-widthMm)<.2&&Math.abs(v.heightIn*25.4-heightMm)<.2)??null
}
export function isSellableFrame(widthMm:number,heightMm:number,finish:string){
  return frameForTrim(widthMm,heightMm,finish)?.enabled===true
}
