import {useEffect,useRef} from 'react'
import type {ReactNode,RefObject} from 'react'
import {captureProductArtwork} from './productArtworkTexture'
import type {LedPoint} from './productArtworkTexture'
import {shadowBoxSurfaces} from './shadowBoxMesh'
import type {MeshConfig,Surface} from './shadowBoxMesh'
import type {PreviewMaterial} from '../supplierFrameProfiles'

type Props=MeshConfig&{
 source:RefObject<HTMLDivElement|null>;orientation:RefObject<{x:number;y:number}>;zoom:RefObject<number>;artworkVersion:ReactNode
 finish:'walnut'|'ebony'|'oak'|'white';previewMaterial?:PreviewMaterial;lightsOn:boolean;onReady:(ready:boolean)=>void
}
const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
uniform vec2 uAngle;
uniform float uDistance,uFocal,uAspect;
out vec3 vNormal,vPos,vLocal;
out vec2 vUv;
vec3 rotate(vec3 p){
 float cy=cos(uAngle.y),sy=sin(uAngle.y),cx=cos(uAngle.x),sx=sin(uAngle.x);
 p=vec3(cy*p.x+sy*p.z,p.y,-sy*p.x+cy*p.z);
 return vec3(p.x,cx*p.y-sx*p.z,sx*p.y+cx*p.z);
}
void main(){
 vec3 p=rotate(position);
 vPos=p;vNormal=rotate(normal);vUv=uv;vLocal=position;
 float d=uDistance-p.z;
 gl_Position=vec4(p.x*uFocal/uAspect,p.y*uFocal,d-0.10,d);
}`
const fragment=`#version 300 es
precision highp float;
in vec3 vNormal,vPos,vLocal;
in vec2 vUv;
uniform sampler2D uMap;
uniform vec3 uColor;
uniform int uKind,uCount;
uniform float uRough,uNight,uTime,uDistance,uArtAspect,uReduced;
uniform vec4 uLeds[24];
uniform vec2 uCavity;
uniform float uAirGap,uPrintZ;
out vec4 color;
const float PI=3.14159265;
vec3 linearize(vec3 c){return pow(max(c,vec3(0.0)),vec3(2.2));}
vec3 srgb(vec3 c){return pow(max(c,vec3(0.0)),vec3(1.0/2.2));}
void main(){
 vec3 N=normalize(vNormal);
 vec3 V=normalize(vec3(0.,0.,uDistance)-vPos);
 float nv=max(dot(N,V),0.001);
 if(uKind==4){
   if(dot(N,V)<=0.)discard;
   vec3 R=reflect(-V,N);
   float f=.035+.965*pow(1.-nv,5.);
   // Broad, softly bounded studio light reflected by the acrylic, not
   // a flat blue overlay. At normal incidence the photograph stays clear.
   float soft=(1.-smoothstep(.09,.28,abs(R.x+.38)))*(1.-smoothstep(.20,.68,abs(R.y-.32)));
   float rim=exp(-pow((R.x-.54)*11.,2.))*exp(-pow((R.y+.05)*2.2,2.));
   float alpha=clamp((f*.30+soft*.095+rim*.035)*(1.-uNight*.78),0.,.36);
   color=vec4(.98,.97,.94,alpha);return;
 }
 if(uKind==3){
   vec3 paper=texture(uMap,vUv).rgb;
   // Approximate light occlusion from the surrounding recessed walls.
   // Coordinates are in inches; the actual artwork UV and LED map never move.
   vec2 wallDistance=max(uCavity*.5-abs(vLocal.xy),vec2(0.));
   float edge=min(wallDistance.x,wallDistance.y);
   float occlusion=1.-.24*exp(-edge/max(.20,uAirGap*.55));
   float light=mix(.98,.76,uNight)*occlusion;
   vec3 result=paper*light+vec3(.013)*pow(nv,18.)*(1.-uNight);
   for(int i=0;i<24;i++){
     if(i>=uCount)break;
     vec4 led=uLeds[i];
     vec2 d=(vUv-led.xy)*vec2(uArtAspect,1.);
     float r=length(d);
     float pulse=mix(.74+.26*sin(uTime*(1.05+float(i%5)*.17)+led.z),.9,uReduced);
     float glow=(.44*exp(-r*r/.000105)+.78*exp(-r*r/.000012)+1.1*exp(-r*r/.0000018))*pulse*led.w*uNight;
     result+=vec3(1.,.78,.48)*glow;
   }
   color=vec4(clamp(result,0.,1.),1.);return;
 }
 vec3 base=linearize(uColor*(uKind<=1?texture(uMap,vUv).rgb:vec3(1.)));
 vec3 L=normalize(vec3(-.6,.85,1.1));vec3 H=normalize(V+L);
 float nl=max(dot(N,L),0.);float nh=max(dot(N,H),0.);
 float a=max(.08,uRough*uRough);float a2=a*a;
 float D=a2/(PI*pow(nh*nh*(a2-1.)+1.,2.));
 float k=pow(uRough+1.,2.)/8.;
 float G=nv/(nv*(1.-k)+k)*nl/(nl*(1.-k)+k);
 vec3 F=vec3(.035)+(vec3(1.)-vec3(.035))*pow(1.-max(dot(H,V),0.),5.);
 vec3 spec=D*G*F/max(4.*nv*nl,.001);
 float fill=.31+.20*max(dot(N,normalize(vec3(.7,.25,.8))),0.);
 vec3 lit=base*(fill+nl*.92)+spec*nl*.46;
 // Inner rabbet is a separate surface: darker near the print plane,
 // with a gradual change in illumination along its real depth.
 if(uKind==5){
   float depthLight=smoothstep(0.,max(.15,uAirGap),max(0.,vLocal.z-uPrintZ));
   lit*=mix(.45,.92,depthLight);
 }else if(uKind==2 && abs(vLocal.z-uPrintZ)<.04){
   vec2 wallDistance=max(uCavity*.5-abs(vLocal.xy),vec2(0.));
   lit*=1.-.22*exp(-min(wallDistance.x,wallDistance.y)/max(.20,uAirGap*.55));
 }
 lit*=mix(1.,.49,uNight);
 color=vec4(srgb(lit),1.);
}`
function shader(gl:WebGL2RenderingContext,kind:number,code:string){
 const s=gl.createShader(kind);if(!s)throw Error('WebGL shader unavailable')
 gl.shaderSource(s,code);gl.compileShader(s)
 if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const err=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(err||'Shader compile failed')}
 return s
}
function createRenderer(gl:WebGL2RenderingContext){
 const vs=shader(gl,gl.VERTEX_SHADER,vertex),fs=shader(gl,gl.FRAGMENT_SHADER,fragment)
 const program=gl.createProgram();if(!program)throw Error('GPU program unavailable')
 gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'GPU link failed')
 gl.useProgram(program)
 const uniforms=Object.fromEntries(['uAngle','uDistance','uFocal','uAspect','uMap','uColor','uKind','uCount','uRough','uNight','uTime','uArtAspect','uReduced','uCavity','uAirGap','uPrintZ','uLeds[0]'].map(n=>[n,gl.getUniformLocation(program,n)]))
 const texture=()=>{
  const t=gl.createTexture();if(!t)throw Error('GPU texture unavailable')
  gl.bindTexture(gl.TEXTURE_2D,t)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([105,81,62,255]))
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
  return t
 }
 const face=texture(),side=texture(),art=texture()
 const upload=(t:WebGLTexture,image:TexImageSource)=>{
  gl.bindTexture(gl.TEXTURE_2D,t)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
 }
 let buffers:{buffer:WebGLBuffer;surface:Surface}[]=[]
 const mesh=(config:MeshConfig)=>{
  buffers.forEach(b=>gl.deleteBuffer(b.buffer))
  buffers=shadowBoxSurfaces(config).map(surface=>{
   const buffer=gl.createBuffer();if(!buffer)throw Error('GPU buffer unavailable')
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,surface.data,gl.STATIC_DRAW)
   return {buffer,surface}
  })
 }
 const solid=(t:WebGLTexture,c:number[])=>{
  gl.bindTexture(gl.TEXTURE_2D,t)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([...c,255]))
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
 }
 const render=(props:Props,leds:LedPoint[],time:number,reduced:boolean)=>{
  const canvas=gl.canvas as HTMLCanvasElement
  const aspect=canvas.width/canvas.height
  const angle=props.orientation.current
  gl.viewport(0,0,canvas.width,canvas.height)
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE)
  gl.useProgram(program)
  gl.uniform2f(uniforms.uAngle,-angle.x*Math.PI/180,angle.y*Math.PI/180)
  gl.uniform1f(uniforms.uDistance,Math.max(props.height,props.width/aspect)*2.15)
  gl.uniform1f(uniforms.uFocal,3.22*props.zoom.current)
  gl.uniform1f(uniforms.uAspect,aspect)
  gl.uniform1f(uniforms.uNight,props.lightsOn?1:0);gl.uniform1f(uniforms.uTime,time)
  gl.uniform1f(uniforms.uReduced,reduced?1:0)
  gl.uniform1f(uniforms.uArtAspect,props.openingWidth/props.openingHeight)
  gl.uniform2f(uniforms.uCavity,props.width-2*props.face,props.height-2*props.face)
  gl.uniform1f(uniforms.uAirGap,props.layers.airGap)
  gl.uniform1f(uniforms.uPrintZ,props.layers.outerDepth/2-props.layers.printFront)
  const ledData=new Float32Array(96)
  leds.forEach((l,i)=>ledData.set([l.x,l.y,l.phase,l.strength],i*4))
  gl.uniform4fv(uniforms['uLeds[0]'],ledData);gl.uniform1i(uniforms.uCount,leds.length)
  gl.uniform1i(uniforms.uMap,0);gl.activeTexture(gl.TEXTURE0)
  for(const {buffer,surface:s} of buffers){
   if(s.kind===4){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false)}
   else{gl.disable(gl.BLEND);gl.depthMask(true)}
   gl.bindTexture(gl.TEXTURE_2D,s.kind===3?art:s.kind===1?side:face)
   gl.uniform1i(uniforms.uKind,s.kind);gl.uniform3fv(uniforms.uColor,s.color);gl.uniform1f(uniforms.uRough,s.kind<=1?(props.previewMaterial?.roughness??s.roughness):s.roughness)
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
   for(const [i,size,offset] of [[0,3,0],[1,3,12],[2,2,24]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.FLOAT,false,32,offset)}
   gl.drawArrays(gl.TRIANGLES,0,s.data.length/8)
  }
  gl.depthMask(true);gl.disable(gl.BLEND)
 }
 const dispose=()=>{buffers.forEach(b=>gl.deleteBuffer(b.buffer));[face,side,art].forEach(t=>gl.deleteTexture(t));gl.deleteProgram(program)}
 return {face,side,art,upload,solid,mesh,render,dispose}
}
const loadImage=(src:string)=>new Promise<HTMLImageElement>((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=src})
/** WebGL2 product renderer. If GPU or local artwork capture is unavailable,
 * the existing layered CSS viewer remains fully interactive. */
export function GpuShadowBox(props:Props){
 const canvas=useRef<HTMLCanvasElement>(null)
 const latest=useRef(props)
 const renderer=useRef<ReturnType<typeof createRenderer>|null>(null)
 const leds=useRef<LedPoint[]>([])
 const ready=useRef(false)
 const revision=useRef(0)
 useEffect(()=>{latest.current=props},[props])
 useEffect(()=>{
  const node=canvas.current;if(!node)return
  let alive=true,request=0,observer:ResizeObserver|undefined
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const fail=()=>{ready.current=false;latest.current.onReady(false)}
  try{
   const gl=node.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:false,preserveDrawingBuffer:true})
   if(!gl)return
   const gpu=createRenderer(gl);renderer.current=gpu
   observer=new ResizeObserver(()=>{
    const dpr=Math.min(2,window.devicePixelRatio||1)
    node.width=Math.max(1,Math.round(node.clientWidth*dpr));node.height=Math.max(1,Math.round(node.clientHeight*dpr))
   });observer.observe(node)
   let last=0,lastKey=''
   const draw=(now:number)=>{
    if(!alive)return
    const p=latest.current,angle=p.orientation.current
    const key=[revision.current,node.width,node.height,p.zoom.current,angle.x,angle.y,p.lightsOn,reduced.matches].join(':')
    const changed=key!==lastKey
    if(ready.current&&(changed||(p.lightsOn&&leds.current.length>0&&!reduced.matches&&now-last>=32))){
     try{gpu.render(p,leds.current,now/1000,reduced.matches);last=now;lastKey=key}catch{fail()}
    }
    request=requestAnimationFrame(draw)
   };request=requestAnimationFrame(draw)
   const lost=(event:Event)=>{event.preventDefault();fail();renderer.current=null;cancelAnimationFrame(request)}
   node.addEventListener('webglcontextlost',lost)
   return ()=>{alive=false;cancelAnimationFrame(request);observer?.disconnect();node.removeEventListener('webglcontextlost',lost);gpu.dispose();renderer.current=null;ready.current=false;latest.current.onReady(false)}
  }catch{fail()}
 },[])
 useEffect(()=>{
  const gpu=renderer.current;if(!gpu)return
  try{gpu.mesh(props);revision.current++}catch{ready.current=false;props.onReady(false)}
 },[props.width,props.height,props.openingWidth,props.openingHeight,props.face,props.mat,props.matStyle,props.matColor,props.innerColor,props.layers.outerDepth,props.layers.printFront,props.layers.glazingFront,props.layers.glazingBack,props.layers.sintraBack])
 useEffect(()=>{
  const gpu=renderer.current;if(!gpu)return
  let canceled=false
  const finish=props.finish
  const base=props.previewMaterial?[...props.previewMaterial.rgb]:finish==='ebony'?[44,45,47]:finish==='white'?[226,224,216]:finish==='oak'?[173,132,86]:[105,81,62]
  gpu.solid(gpu.face,base);gpu.solid(gpu.side,base);revision.current++
  if(!props.previewMaterial&&(finish==='walnut'||finish==='ebony')){
   const key=finish==='ebony'?'black':'walnut'
   Promise.all([loadImage('/showroom/nano/'+key+'-face.webp'),loadImage('/showroom/nano/'+key+'-side.webp')]).then(([a,b])=>{
    if(!canceled&&renderer.current===gpu){gpu.upload(gpu.face,a);gpu.upload(gpu.side,b);revision.current++}
   }).catch(()=>{/* solid finish remains */})
  }
  return ()=>{canceled=true}
 },[props.finish,props.previewMaterial])
 useEffect(()=>{
  const gpu=renderer.current,source=props.source.current
  if(!gpu||!source)return
  let canceled=false
  // Never show a stale composition during a fit, aspect, photo or LED change.
  ready.current=false;props.onReady(false)
  captureProductArtwork(source,props.openingWidth/props.openingHeight).then(result=>{
   if(canceled||renderer.current!==gpu)return
   gpu.upload(gpu.art,result.canvas);leds.current=result.leds;ready.current=true;revision.current++
   gpu.render(latest.current,leds.current,performance.now()/1000,matchMedia('(prefers-reduced-motion: reduce)').matches)
   props.onReady(true)
  }).catch(()=>{if(!canceled){ready.current=false;props.onReady(false)}})
  return ()=>{canceled=true}
 },[props.artworkVersion,props.openingWidth,props.openingHeight,props.lightsOn,props.source,props.onReady])
 return <canvas className="skp-gpu-canvas" ref={canvas} aria-hidden="true"/>
}
