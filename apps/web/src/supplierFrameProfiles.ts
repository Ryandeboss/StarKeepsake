/** Published supplier profile specifications, checked 2026-12-04.
 * Price is configuration-specific; null is NOT a zero-dollar quote.
 * These are research candidates until physical clearance and Etsy approval. */
export const SUPPLIER_PROFILES = [
 {id:'walnut',label:'Two-tone walnut ultra deep',faceIn:1.25,depthIn:2.5,minShort:11,minLong:14,maxShort:30,maxLong:40,url:'https://www.custompictureframes.com/shadow-box/two-tone-walnut-ultra-deep-frame',sku:null,priceCents:null},
 {id:'ebony',label:'Ultra deep matte black',faceIn:1.25,depthIn:3.5,minShort:8,minLong:10,maxShort:30,maxLong:40,url:'https://www.custompictureframes.com/shadow-box/ultra-deep-matte-black-shadow-box-frame',sku:'83946',priceCents:null},
 {id:'white',label:'Ultra deep bright white',faceIn:1.25,depthIn:3.5,minShort:8,minLong:10,maxShort:30,maxLong:40,url:'https://www.custompictureframes.com/shadow-box/ultra-deep-bright-white-shadow-box-frame',sku:null,priceCents:null},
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
 supplierRangeOk:short>=p.minShort&&long>=p.minLong&&short<=p.maxShort&&long<=p.maxLong}
}
