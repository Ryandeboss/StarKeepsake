/** Published supplier profile specifications, checked 2026-12-19.
 * Price is configuration-specific; null is NOT a zero-dollar quote.
 * These are research candidates until physical clearance and Etsy approval. */
export type RenderFinish='walnut'|'ebony'|'oak'|'white'
export type PreviewMaterial={rgb:readonly [number,number,number];roughness:number;grain:boolean}
const category='https://www.custompictureframes.com/shadow-box-frames'
/** All styles are drawn from the supplier's public catalogue. Colors are
 * illustrative swatches; not measured finish samples. A null range means
 * per-profile limits still need checking, not unrestricted availability. */
function candidate<Id extends string>(id:Id,label:string,faceIn:number,depthIn:number,
 renderFinish:RenderFinish,rgb:PreviewMaterial['rgb'],roughness:number,grain:boolean,
 slug:string|null,range:readonly [number,number,number,number]|null=null){
 return {id,label,faceIn,depthIn,renderFinish,previewMaterial:{rgb,roughness,grain},
 minShort:range?.[0]??null,minLong:range?.[1]??null,maxShort:range?.[2]??null,maxLong:range?.[3]??null,
 url:slug?'https://www.custompictureframes.com/shadow-box/'+slug:category,sku:null,priceCents:null,depthConflict:id==='charcoal-satin'}
}
export const SUPPLIER_PROFILES = [
 {id:'walnut',label:'Two-tone walnut ultra deep',renderFinish:'walnut' as const,previewMaterial:undefined,depthConflict:false,faceIn:1.25,depthIn:2.5,minShort:11,minLong:14,maxShort:30,maxLong:40,url:'https://www.custompictureframes.com/shadow-box/two-tone-walnut-ultra-deep-frame',sku:null,priceCents:null},
 {id:'ebony',label:'Ultra deep matte black',renderFinish:'ebony' as const,previewMaterial:undefined,depthConflict:false,faceIn:1.25,depthIn:3.5,minShort:8,minLong:10,maxShort:30,maxLong:40,url:'https://www.custompictureframes.com/shadow-box/ultra-deep-matte-black-shadow-box-frame',sku:'83946',priceCents:null},
 {id:'white',label:'Ultra deep bright white',renderFinish:'white' as const,previewMaterial:undefined,depthConflict:false,faceIn:1.25,depthIn:3.5,minShort:8,minLong:10,maxShort:30,maxLong:40,url:'https://www.custompictureframes.com/shadow-box/ultra-deep-bright-white-shadow-box-frame',sku:null,priceCents:null},

 candidate('extra-white','Extra deep bright white',1,1.75,'white',[236,234,228],.48,false,'extra-deep-bright-white-shadow-box-frame'),
 candidate('extra-walnut','Extra deep rich walnut',1,1.75,'walnut',[83,54,38],.52,true,'extra-deep-rich-walnut-shadow-box-frame'),
 candidate('extra-black','Extra deep matte black',1,1.75,'ebony',[31,32,34],.72,false,'extra-deep-matte-black-shadow-box-frame'),
 candidate('gloss-white','Gloss white',1,1.5,'white',[245,244,238],.22,false,'gloss-white-shadow-box-frame'),
 candidate('gloss-black','Glossy black',1,1.5,'ebony',[19,20,22],.22,false,'glossy-black-shadow-box-frame'),
 candidate('silver','Silver',1,1.5,'white',[164,169,174],.32,false,'stainless-silver-shadow-box-frame'),
 candidate('gold','Gold',1,1.5,'oak',[170,140,80],.32,false,'gold-shadow-box-frame'),
 candidate('wide-black','Wide deep black',1,1.25,'ebony',[39,40,42],.66,false,'wide-deep-black-shadow-box-frame'),
 candidate('charcoal-satin','Charcoal satin deep',1.5,1.25,'ebony',[66,64,62],.43,false,'charcoal-satin-deep-shadow-box-frame',[5,7,24,36]),
 candidate('slim-black','Slim matte black deep',.75,1,'ebony',[28,29,31],.76,false,'slim-matte-black-deep-shadow-box-frame'),
 candidate('natural-maple','Natural maple deep',1,1,'oak',[199,164,116],.52,true,'natural-maple-deep-shadow-box-frame',[5,7,24,36]),
 candidate('barn-black','Barn black',1,1,'ebony',[53,48,43],.83,true,'barn-black-shadow-box-frame',[4,4,24,36]),
 candidate('barn-blue','Blue',.75,1,'oak',[79,109,124],.75,true,'barn-blue-shadow-box-frame',[4,4,24,36]),
 candidate('natural-wood','Wooden',.75,1,'oak',[173,133,85],.53,true,'natural-hardwood-shadow-box-frame',[4,4,24,36]),
 candidate('arctic-white','Arctic white',1,1,'white',[233,235,232],.46,false,'arctic-white-shadow-box-frame',[4,4,24,36]),
 candidate('contemporary-black','Contemporary black',1,1,'ebony',[32,34,37],.46,false,'contemporary-black-shadow-box-frame',[4,4,24,36]),
 candidate('contemporary-brown','Brown',1,1,'oak',[117,79,54],.46,false,'contemporary-brown-shadow-box-frame',[4,4,24,36]),
 candidate('standard-black','Black',.75,.875,'ebony',[36,37,39],.7,false,'matte-black-shadow-box-frame'),
 candidate('standard-white','White',.75,.875,'white',[238,237,231],.55,false,'bright-white-shadow-box-frame',[4,4,24,36]),
 candidate('honey-oak','Honeyed oak',.75,.875,'oak',[174,120,62],.52,true,'honeyed-oak-shadow-box-frame',[4,4,24,36]),
 candidate('rustic-walnut','Rustic walnut deep',.75,.875,'walnut',[101,68,47],.66,true,'rustic-walnut-deep-shadow-box-frame',[5,7,24,36]),
 candidate('architectural-black','Architectural matte black',.75,.875,'ebony',[23,24,25],.8,false,'architectural-matte-black-shadow-box-frame',[8,10,30,40]),
 candidate('coastal-whitewash','Coastal whitewash',.75,.875,'white',[197,188,172],.72,true,'coastal-whitewash-shadow-box-frame',[4,4,24,36]),
] as const
export type SupplierProfileId=typeof SUPPLIER_PROFILES[number]['id']
export type CustomFrame={profile:SupplierProfileId;width:number;height:number;mat:'none'|'single'|'double';border:number;matColor:'ivory'|'black';innerColor:'ivory'|'black'}
export const snapIn=(n:number)=>Math.round(n*8)/8
const clamp=(n:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,n))
export function supplierProfile(id:SupplierProfileId){return SUPPLIER_PROFILES.find(p=>p.id===id)??SUPPLIER_PROFILES[0]}
/** Recommend an artwork opening with the long edge near 14 inches; preserve
 * the natural composition aspect unless the chosen bounded size requires crop. */
export function recommendedOpening(aspect:number){
 const r=Number.isFinite(aspect)&&aspect>0?aspect:11/14
 const long=snapIn(clamp(Math.max(14,8*Math.max(r,1/r)),14,20))
 const short=snapIn(clamp(long/Math.max(r,1/r),8,20))
 return r>=1?{width:long,height:short}:{width:short,height:long}
}
export function initialCustomFrame(aspect:number,finish:string):CustomFrame{
 const opening=recommendedOpening(aspect)
 const walnutFits=Math.min(opening.width,opening.height)>=11&&Math.max(opening.width,opening.height)>=14
 return {profile:finish==='ebony'||!walnutFits?'ebony':'walnut',...opening,mat:'none',border:.5,matColor:'ivory',innerColor:'black'}
}
export function customFrameGeometry(c:CustomFrame){
 const p=supplierProfile(c.profile),mat=c.mat==='none'?0:c.border
 const interiorWidth=snapIn(c.width+2*mat),interiorHeight=snapIn(c.height+2*mat)
 const short=Math.min(interiorWidth,interiorHeight),long=Math.max(interiorWidth,interiorHeight)
 return {openingWidth:c.width,openingHeight:c.height,interiorWidth,interiorHeight,outerWidth:interiorWidth+2*p.faceIn,outerHeight:interiorHeight+2*p.faceIn,mat,profile:p,
 supplierRangeOk:p.minShort===null||p.minLong===null||p.maxShort===null||p.maxLong===null?null:short>=p.minShort&&long>=p.minLong&&short<=p.maxShort&&long<=p.maxLong}
}
