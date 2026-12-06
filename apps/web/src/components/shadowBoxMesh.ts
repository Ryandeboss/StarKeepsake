/** Inch-based visual-only geometry. Four mitered rails share corner vertices
 * and an actual stepped front profile. No manufacturing data is produced. */
import type {shadowBoxLayers} from '../shadowBoxGeometry'
export type MeshConfig={
 width:number;height:number;openingWidth:number;openingHeight:number;face:number;mat:number
 matStyle:'none'|'single'|'double';matColor:'ivory'|'black';innerColor:'ivory'|'black'
 layers:ReturnType<typeof shadowBoxLayers>
}
type V=[number,number,number]
export type Surface={data:Float32Array;kind:number;color:[number,number,number];roughness:number}
const vec=(a:V,b:V):V=>[b[0]-a[0],b[1]-a[1],b[2]-a[2]]
const cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const normalized=(a:V):V=>{const d=Math.hypot(...a)||1;return [a[0]/d,a[1]/d,a[2]/d]}
function quad(a:V,b:V,c:V,d:V,kind:number,color:V,roughness:number,normal?:V):Surface{
 const n=normal??normalized(cross(vec(a,b),vec(a,d)))
 const corners=[a,b,c,d],uv=[[0,0],[1,0],[1,1],[0,1]]
 const result:number[]=[]
 for(const i of [0,1,2,0,2,3])result.push(...corners[i],...n,...uv[i])
 return {data:new Float32Array(result),kind,color,roughness}
}
function ring(w:number,h:number,inset:number,z:number):V[]{
 return [[-w/2+inset,h/2-inset,z],[w/2-inset,h/2-inset,z],[w/2-inset,-h/2+inset,z],[-w/2+inset,-h/2+inset,z]]
}
function band(w:number,h:number,a:number,az:number,b:number,bz:number,kind:number,color:V,roughness:number,inside=false){
 const A=ring(w,h,a,az),B=ring(w,h,b,bz)
 return A.map((v,i)=>{const j=(i+1)%4
  const normal=normalized(cross(vec(v,B[i]),vec(v,A[j])))
  return quad(v,A[j],B[j],B[i],kind,color,roughness,inside?normal.map(n=>-n) as V:normal)
 })
}
const rect=(w:number,h:number,z:number,kind:number,color:V,roughness:number,back=false,dx=0,dy=0)=>{
 const p=ring(w,h,0,z).map(v=>[v[0]+dx,v[1]+dy,v[2]] as V)
 return quad(p[0],p[1],p[2],p[3],kind,color,roughness,[0,0,back?-1:1])
}
export function shadowBoxSurfaces(c:MeshConfig):Surface[]{
 const {width:w,height:h,face:f,mat,layers:l}=c
 const wood:V=[1,1,1],dark:V=[.085,.079,.073],black:V=[.07,.075,.08]
 const z=(depth:number)=>l.outerDepth/2-depth
 const parts:Surface[]=[]
 // Outer wall, stepped bevels and shoulders. The inner face terminates at
 // glazing setback, then runs all the way back to the print plane.
 parts.push(...band(w,h,0,z(.065),0,z(l.outerDepth),1,wood,.59,true))
 const profile=[[0,.065],[f*.07,0],[f*.16,.025],[f*.24,.09],[f*.77,.09],[f*.90,.15],[f,l.glazingFront]] as const
 for(let i=0;i<profile.length-1;i++){
  const [a,az]=profile[i],[b,bz]=profile[i+1]
  parts.push(...band(w,h,a,z(az),b,z(bz),0,wood,.48))
 }
 parts.push(...band(w,h,f,z(l.glazingFront),f,z(l.printFront),2,dark,.84))
 const iw=w-2*f,ih=h-2*f
 // Actual customer image is a single rear plane, with a separate board.
 parts.push(rect(iw,ih,z(l.sintraBack),2,black,.92,true))
 if(mat>0){
  const color:V=c.matColor==='ivory'?[.79,.74,.65]:[.065,.067,.07]
  const inner:V=c.innerColor==='ivory'?[.79,.74,.65]:[.055,.057,.06]
  const border=c.matStyle==='double'?Math.min(.12,mat*.35):0
  parts.push(...band(w,h,f,z(l.printFront),f+mat-border,z(l.printFront),2,color,.9))
  if(border)parts.push(...band(w,h,f+mat-border,z(l.printFront),f+mat,z(l.printFront+.015),2,inner,.88))
 }
 parts.push(rect(c.openingWidth,c.openingHeight,z(l.printFront-.002),3,[1,1,1],.48))
 parts.push(...band(w,h,f,z(l.printFront),f,z(l.sintraBack),2,black,.9))
 parts.push(...band(w,h,0,z(l.outerDepth),f*.65,z(l.outerDepth),1,wood,.7,true))
 parts.push(rect(w-f*1.3,h-f*1.3,z(l.outerDepth-.035),2,black,.85,true))
 const hw=w*.34,hh=h*.23,hx=-w*.055,hy=-h*.19
 parts.push(rect(hw,hh,z(l.outerDepth-.01),2,[.105,.107,.11],.7,true,hx,hy))
 // Small illustrative inset, not a verified power connector location.
 const cx=w*.26,cy=-h*.28
 const radius=.29,center:V=[cx,cy,z(l.outerDepth-.005)]
 for(let i=0;i<24;i++){
  const a=i*Math.PI/12,b=(i+1)*Math.PI/12
  parts.push(quad(center,[cx+radius*Math.cos(a),cy+radius*Math.sin(a),center[2]],[cx+radius*Math.cos(b),cy+radius*Math.sin(b),center[2]],center,2,[.025,.025,.028],.52,[0,0,-1]))
 }
 // Transparent front sheet is drawn last with depth testing.
 parts.push(rect(iw,ih,z(l.glazingFront),4,[1,1,1],.12))
 parts.push(...band(w,h,f,z(l.glazingFront),f,z(l.glazingBack),4,[1,1,1],.15))
 return parts
}
