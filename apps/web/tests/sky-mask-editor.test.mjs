import test from 'node:test'
import assert from 'node:assert/strict'
import {
  colorRegion, changeRegionAlpha, paintAlphaLine,
  fillMaskPolygon, getAlpha, composeSkyCutout, maskWorkingDimensions,
  decontaminateWhiteFringe, refineThinBranchFringes,
  fitMaskView, clampMaskZoom, clampHorizonDarkness, darkenHorizon, darkenReflections,
  emptySubjectMask,encodeSubjectMask,decodeSubjectMask,paintSubjectLine,fillSubjectPolygon,applySubjectProtection,subjectMaskFromSegmentation,
} from '../src/skyMaskMath.ts'
import { maskWhiteSkyPixels } from '../src/skyCutout.ts'

function image(rows) {
  const h = rows.length, w = rows[0].length
  const pixels = new Uint8ClampedArray(w*h*4)
  rows.forEach((row,y) => row.forEach((rgb,x) => {
    pixels.set([...rgb,255],(y*w+x)*4)
  }))
  return {pixels,w,h}
}
const WHITE = [255,255,255]
const DARK = [20,31,42]
const WINDOW = [248,247,246]

test('wand removes a disconnected white hole between branches without touching a lit window', () => {
  const {pixels,w,h}=image([
    [WHITE,WHITE,WHITE,WHITE,WHITE,WHITE,WHITE],
    [DARK,DARK,DARK,DARK,DARK,DARK,DARK],
    [DARK,WHITE,WHITE,DARK,WINDOW,DARK,DARK],
    [DARK,WHITE,WHITE,DARK,DARK,DARK,DARK],
    [DARK,DARK,DARK,DARK,DARK,DARK,DARK],
  ])
  const auto=maskWhiteSkyPixels(pixels,w,h)
  const alpha=getAlpha(auto)
  assert.equal(alpha[2*w+1],255,'existing top-connected auto mask leaves enclosed sky')
  const region=colorRegion(pixels,w,h,1,2,15,true)
  const changed=changeRegionAlpha(alpha,region,pixels,false)
  assert.equal(changed,4)
  assert.equal(alpha[2*w+1],0)
  assert.equal(alpha[2*w+4],255,'isolated similarly pale window protected by connectivity')
  assert.equal(alpha[4*w+0],255)
})
test('global wand can intentionally select disconnected same-color islands', () => {
  const {pixels,w,h}=image([[WHITE,DARK,WHITE],[DARK,DARK,DARK]])
  const region=colorRegion(pixels,w,h,0,0,2,false)
  assert.equal(region[0],1)
  assert.equal(region[2],1)
  assert.equal(region[1],0)
})
test('wand tolerance handles near-white JPEG noise and ignores dark branches', () => {
  const {pixels,w,h}=image([[[255,255,255],[244,249,250],DARK]])
  assert.deepEqual([...colorRegion(pixels,w,h,0,0,12,true)],[1,1,0])
  assert.deepEqual([...colorRegion(pixels,w,h,0,0,5,true)],[1,0,0])
  assert.deepEqual([...colorRegion(pixels,w,h,10,10,20,true)],[0,0,0])
})
test('remove and restore brush strokes preserve original RGB and alpha', () => {
  const {pixels,w,h}=image(Array.from({length:7},()=>Array.from({length:7},()=>DARK)))
  const alpha=getAlpha(pixels)
  paintAlphaLine(alpha,pixels,w,h,1,3,5,3,1,false)
  assert.equal(alpha[3*w+3],0)
  assert.equal(alpha[0],255)
  paintAlphaLine(alpha,pixels,w,h,2,3,4,3,1,true)
  assert.equal(alpha[3*w+3],255)
  assert.equal(alpha[3*w+0],0)
})
test('traced polygon cuts an enclosed patch without clearing its surroundings', () => {
  const {pixels,w,h}=image(Array.from({length:8},()=>Array.from({length:8},()=>DARK)))
  const alpha=getAlpha(pixels)
  const count=fillMaskPolygon(alpha,pixels,w,h,[{x:2,y:2},{x:6,y:2},{x:6,y:6},{x:2,y:6}],false)
  assert.ok(count>0)
  assert.equal(alpha[4*w+4],0)
  assert.equal(alpha[1*w+1],255)
  fillMaskPolygon(alpha,pixels,w,h,[{x:2,y:2},{x:6,y:2},{x:6,y:6},{x:2,y:6}],true)
  assert.equal(alpha[4*w+4],255)
})
test('export keeps the old auto-edge RGB cleanup and restores original photo when requested', () => {
  const {pixels,w,h}=image([
    [WHITE,WHITE,WHITE,WHITE,WHITE],
    [WHITE,[241,242,243],DARK,[241,242,243],WHITE],
    [DARK,DARK,DARK,DARK,DARK],
  ])
  const auto=maskWhiteSkyPixels(pixels,w,h)
  const alpha=getAlpha(auto)
  const first=composeSkyCutout(pixels,auto,alpha)
  const index=(1*w+1)*4
  assert.ok(first[index]<pixels[index],'remove white matte before saving')
  const region=colorRegion(pixels,w,h,0,0,0,true)
  changeRegionAlpha(alpha,region,pixels,true)
  const restored=composeSkyCutout(pixels,auto,alpha)
  assert.equal(restored[3],255)
  assert.equal(restored[0],255,'restore uses original RGB')
  assert.throws(()=>composeSkyCutout(pixels,auto,new Uint8ClampedArray(1)),/dimensions/)
})

test('manual sky-mask editor preserves portrait and panorama aspect ratios', () => {
  assert.deepEqual(maskWorkingDimensions(1200, 1800), { width:1200,height:1800 })
  assert.deepEqual(maskWorkingDimensions(4000, 6000), { width:1733,height:2600 })
  assert.deepEqual(maskWorkingDimensions(6000, 3000), { width:2600,height:1300 })
  assert.throws(() => maskWorkingDimensions(9000, 8000), /50 megapixels/)
  assert.throws(() => maskWorkingDimensions(0, 500), /valid photo/)
})

import { resampleSkyAlpha, wrapWorkshopHeading, clampWorkshopPitch, containWorkshopPhoto } from '../src/skyWorkshopMath.ts'

test('AI horizon mask rescales without reversing foreground and sky', () => {
  const mask={width:2,height:2,alpha:new Uint8ClampedArray([0,255,0,255])}
  const enlarged=resampleSkyAlpha(mask,4,4)
  assert.deepEqual([...enlarged.slice(0,4)],[0,0,255,255])
  assert.deepEqual([...enlarged.slice(12,16)],[0,0,255,255])
  assert.throws(()=>resampleSkyAlpha({...mask,width:3},4,4),/dimensions/)
})
test('orientation normalization and contain geometry keep stars in photo bounds', () => {
  assert.equal(wrapWorkshopHeading(-45),315)
  assert.equal(wrapWorkshopHeading(450),90)
  assert.equal(clampWorkshopPitch(100),88)
  assert.equal(clampWorkshopPitch(-30),-8)
  assert.deepEqual(containWorkshopPhoto(600,300,1),{
    left:150, top:0, width:300, height:300
  })
  assert.deepEqual(containWorkshopPhoto(300,600,2),{
    left:0, top:225, width:300, height:150
  })
})

import { conservativeSkyMask,smartRectangleCleanup } from '../src/skyWorkshopMask.ts'

test('conservative AI horizon removes only the upper-connected inner sky',()=>{
  const w=9,h=7,raw=new Uint8Array(w*h)
  for(let y=0;y<4;y++)for(let x=0;x<w;x++)raw[y*w+x]=1
  raw[6*w+4]=1 // isolated false positive: a light facade/window
  const safe=conservativeSkyMask(raw,w,h,1)
  assert.equal(safe[6*w+4],0)
  assert.equal(safe[1*w+4],1)
  assert.equal(safe[3*w+4],0,'safety margin above foreground')
  assert.equal(safe[0],1,'keep upper image edge open')
})
test('smart rectangle cleans bright sky pockets, not dark tree branches',()=>{
  const w=4,h=3,original=new Uint8ClampedArray(w*h*4)
  for(let i=0;i<w*h;i++)original.set([244,244,242,255],i*4)
  original.set([35,43,50,255],(1*w+1)*4)
  const mask=new Uint8ClampedArray(w*h).fill(255)
  const edited=smartRectangleCleanup(original,mask,w,h,{x0:0,y0:0,x1:4,y1:3},false)
  assert.equal(edited,w*h-1)
  assert.equal(mask[1*w+1],255)
  assert.equal(mask[0],0)
  const restored=smartRectangleCleanup(original,mask,w,h,{x0:0,y0:0,x1:2,y1:2},true)
  assert.equal(restored,3)
  assert.equal(mask[0],255)
  assert.equal(mask[1*w+1],255)
})

test('white fringe cleanup darkens only a pale tree edge, not a real white subject',()=>{
  const w=7,h=5
  const input=new Uint8ClampedArray(w*h*4)
  const a=new Uint8ClampedArray(w*h).fill(255)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)input.set([40,52,61,255],(y*w+x)*4)
  // Removed top sky, two pale boundary pixels: one tree halo, one bright building.
  for(let x=0;x<w;x++)a[x]=0
  input.set([244,245,243,255],(1*w+2)*4)
  input.set([248,248,246,255],(1*w+5)*4)
  for(let y=2;y<h;y++)input.set([241,241,239,255],(y*w+5)*4)
  const output=new Uint8ClampedArray(input)
  const result=decontaminateWhiteFringe(input,output,a,w,h)
  assert.ok(result[(1*w+2)*4]<244,'white halo around tree should darken')
  assert.equal(result[(1*w+5)*4],248,'bright building should stay white')
  assert.deepEqual([...input.slice((1*w+2)*4,(1*w+2)*4+3)],[244,245,243],
    'never overwrite original photo colors')
})

test('restoring original sky bypasses edge correction',()=>{
  const w=3,h=3
  const input=new Uint8ClampedArray(w*h*4)
  for(let i=0;i<w*h;i++)input.set([30,40,50,255],i*4)
  input.set([252,251,248,255],(1*w+1)*4)
  const a=new Uint8ClampedArray(w*h).fill(255)
  a[0]=0
  const auto=new Uint8ClampedArray(input)
  auto[(1*w+1)*4+3]=0 // this light patch used to be auto removed
  const result=decontaminateWhiteFringe(input,input,a,w,h,auto)
  assert.equal(result[(1*w+1)*4],252)
})

test('AI horizon avoids misclassified dark leaves and leaves a safety buffer',()=>{
  const w=31,h=25
  const raw=new Uint8Array(w*h).fill(1)
  const photo=new Uint8ClampedArray(w*h*4)
  for(let i=0;i<w*h;i++)photo.set([183,207,230,255],i*4)
  for(let y=8;y<25;y++)for(let x=12;x<18;x++){
    const i=y*w+x
    photo.set([31,59,35,255],i*4)
  }
  const mask=conservativeSkyMask(raw,w,h,4,photo)
  assert.equal(mask[18*w+15],0,'AI false positives inside a dark tree stay opaque')
  assert.equal(mask[11*w+10],0,'a few pixels beside branches stay protected')
  assert.equal(mask[2*w+4],1,'open sky away from foreground remains clear')
})

test('thin opaque tree halos are darkened, including twigs with no inward pixel along the normal',()=>{
  const w=9,h=9
  const original=new Uint8ClampedArray(w*h*4)
  const a=new Uint8ClampedArray(w*h)
  for(let i=0;i<w*h;i++)original.set([235,240,245,255],i*4)
  // Dark, narrow twig, surrounded by manually removed sky.
  original.set([42,52,39,255],(4*w+4)*4)
  a[4*w+4]=255
  original.set([247,244,239,255],(3*w+4)*4)
  a[3*w+4]=255
  const result=refineThinBranchFringes(original,original,a,w,h)
  assert.ok(result[(3*w+4)*4]<200,'sky-spill on an opaque white twig is decontaminated')
  assert.equal(result[(4*w+4)*4],42,'actual branch core stays untouched')
  assert.equal(result[(3*w+4)*4+3],247,'heavily contaminated edge softly feathers')
})
test('solid light building with bright interior remains unchanged',()=>{
  const w=9,h=8
  const original=new Uint8ClampedArray(w*h*4)
  const a=new Uint8ClampedArray(w*h)
  for(let i=0;i<w*h;i++)original.set([235,241,247,255],i*4)
  for(let y=2;y<h;y++)for(let x=2;x<7;x++)a[y*w+x]=255
  original.set([40,47,55,255],(2*w+7)*4) // a nearby dark tree/structure
  a[2*w+7]=255
  const result=refineThinBranchFringes(original,original,a,w,h)
  assert.equal(result[(2*w+4)*4],235,'top building edge has bright backing')
  assert.equal(result[(5*w+4)*4],235,'building interior untouched')
})
test('manual restored regions cannot be recolored by the thin-branch pass',()=>{
  const w=5,h=5
  const original=new Uint8ClampedArray(w*h*4)
  const a=new Uint8ClampedArray(w*h)
  for(let i=0;i<w*h;i++)original.set([230,235,240,255],i*4)
  original.set([30,40,50,255],(2*w+2)*4)
  a[2*w+2]=255
  a[1*w+2]=255
  const auto=new Uint8ClampedArray(original)
  auto[(1*w+2)*4+3]=0
  const corrected=refineThinBranchFringes(original,original,a,w,h,auto)
  assert.equal(corrected[(1*w+2)*4],230,'restored original edge not recolored')
})

import { appendFreehandPoint,isUsableFreehandArea,pointInMaskPolygon,paintLikelySkyLine } from '../src/skyMaskMath.ts'

test('freehand trace samples drag points and closes a valid outlined area',()=>{
  let outline=[{x:2,y:2}]
  for(const p of [{x:2,y:2},{x:12,y:2},{x:12,y:12},{x:2,y:12}]){
    outline=appendFreehandPoint(outline,p,2)
  }
  assert.equal(outline.length,4)
  assert.equal(isUsableFreehandArea(outline),true)
  assert.equal(pointInMaskPolygon({x:7,y:7},outline),true)
  assert.equal(pointInMaskPolygon({x:20,y:20},outline),false)
  assert.equal(isUsableFreehandArea([{x:0,y:0},{x:1,y:1},{x:2,y:2}]),false)
  const before=outline.length
  outline=appendFreehandPoint(outline,{x:2,y:12},2)
  assert.equal(outline.length,before,'tiny movement is ignored')
  const capped=Array.from({length:900},(_,i)=>({x:i,y:0}))
  assert.equal(appendFreehandPoint(capped,{x:900,y:0}).length,900)
})
test('freehand lasso add-to-sky and restore preserve surrounding objects',()=>{
  const {pixels,w,h}=image(Array.from({length:18},()=>Array.from({length:18},()=>DARK)))
  const alpha=getAlpha(pixels)
  const trace=[{x:3,y:3},{x:14,y:3},{x:14,y:14},{x:3,y:14}]
  assert.equal(isUsableFreehandArea(trace),true)
  assert.ok(fillMaskPolygon(alpha,pixels,w,h,trace,false)>0)
  assert.equal(alpha[9*w+9],0)
  assert.equal(alpha[1*w+1],255)
  fillMaskPolygon(alpha,pixels,w,h,trace,true)
  assert.equal(alpha[9*w+9],255)
})
test('fine sky brush removes likely sky pixels but preserves dark tree and skin-like foreground',()=>{
  const {pixels,w,h}=image([
    [WHITE,WHITE,WHITE,WHITE,WHITE],
    [WHITE,WHITE,DARK,WHITE,WHITE],
    [WHITE,WHITE,DARK,WHITE,WHITE],
    [WHITE,WHITE,DARK,[166,113,94],WHITE],
    [WHITE,WHITE,WHITE,WHITE,WHITE]
  ])
  const alpha=getAlpha(pixels)
  alpha[0]=0
  const changed=paintLikelySkyLine(alpha,pixels,w,h,1,1,4,3,1.7,false)
  assert.ok(changed>0)
  assert.equal(alpha[1*w+2],255,'tree silhouette protected')
  assert.equal(alpha[3*w+3],255,'subject/skin-like pixels protected')
  paintLikelySkyLine(alpha,pixels,w,h,1,1,4,3,1.7,true)
  assert.equal(alpha[1*w+1],255,'original restored')
})


test('manual brush can mark dark foreground as sky even when sky-aware AI brush refuses it', () => {
  const {pixels,w,h}=image(Array.from({length:14},()=>
    Array.from({length:14},()=>DARK)))
  const mask=getAlpha(pixels)
  const original=new Uint8ClampedArray(pixels)
  paintLikelySkyLine(mask,pixels,w,h,2,7,11,7,2,false)
  assert.equal(mask[7*w+7],255,'AI-aware brush declines dark pixels')
  paintAlphaLine(mask,pixels,w,h,2,7,11,7,2,false)
  assert.equal(mask[7*w+7],0,'manual brush overrides AI judgment')
  assert.equal(mask[0],255,'unbrushed foreground stays opaque')
  assert.deepEqual(pixels,original,'manual painting does not alter the source photo')
})
test('manual Keep in photo brush restores original alpha after Add to sky', () => {
  const {pixels,w,h}=image(Array.from({length:16},()=>Array.from({length:16},()=>DARK)))
  const mask=getAlpha(pixels)
  paintAlphaLine(mask,pixels,w,h,2,8,13,8,2.5,false)
  assert.equal(mask[8*w+7],0)
  paintAlphaLine(mask,pixels,w,h,6,8,9,8,2.5,true)
  assert.equal(mask[8*w+7],255,'painted foreground returns on same original pixels')
  assert.equal(mask[8*w+3],0,'other sky remains transparent')
  assert.equal(mask[1*w+1],255,'unpainted areas remain untouched')
})
test('manual brush supports single-click and continuous drag regardless of color', () => {
  const {pixels,w,h}=image(Array.from({length:20},()=>Array.from({length:20},()=>[181,91,75])))
  const mask=getAlpha(pixels)
  paintAlphaLine(mask,pixels,w,h,5,5,5,5,1.5,false)
  assert.equal(mask[5*w+5],0,'a single click paints')
  paintAlphaLine(mask,pixels,w,h,5,5,15,15,1.5,false)
  assert.equal(mask[10*w+10],0,'a drag fills between pointer events')
  assert.equal(mask[5*w+15],255,'diagonal brush does not alter distant pixels')
})

test('fit zoom contains portrait and landscape photos in both viewport axes',()=>{
  const portrait=fitMaskView(1200,1800,900,500)
  assert.equal(portrait.height,496)
  assert.ok(portrait.width<900)
  const landscape=fitMaskView(1800,900,400,600)
  assert.equal(landscape.width,396)
  assert.equal(landscape.height,198)
  assert.equal(clampMaskZoom(.1),.5)
  assert.equal(clampMaskZoom(20),4)
})
test('horizon adjustment follows mask edges, preserves alpha and distant foreground',()=>{
  const width=100,height=100
  const original=new Uint8ClampedArray(width*height*4).fill(220)
  const mask=new Uint8ClampedArray(width*height).fill(255)
  for(let y=0;y<40;y++)for(let x=0;x<width;x++)mask[y*width+x]=0
  for(let i=0;i<mask.length;i++)original[i*4+3]=mask[i]
  const untouched=new Uint8ClampedArray(original)
  const at=(x,y)=>(y*width+x)*4
  assert.deepEqual(darkenHorizon(original,mask,width,height,0),original)
  const middle=darkenHorizon(original,mask,width,height,50)
  const full=darkenHorizon(original,mask,width,height,100)
  assert.ok(full[at(50,40)]<middle[at(50,40)])
  assert.ok(middle[at(50,40)]<220)
  assert.ok(full[at(50,40)]<full[at(50,44)])
  assert.equal(full[at(50,80)],220)
  assert.equal(full[at(50,20)],220)
  assert.deepEqual(getAlpha(full),mask)
  assert.deepEqual(original,untouched)
  assert.deepEqual(darkenHorizon(original,new Uint8ClampedArray(mask.length).fill(255),width,height,100),original)
  assert.equal(clampHorizonDarkness(undefined),0)
  assert.equal(clampHorizonDarkness(140),100)
})

test('reflection darkness reduces water highlights around a bounded lower-center subject',()=>{
  const width=100,height=100
  const original=new Uint8ClampedArray(width*height*4).fill(220)
  const mask=new Uint8ClampedArray(width*height).fill(255)
  for(let y=0;y<44;y++)for(let x=0;x<width;x++)mask[y*width+x]=0
  for(let i=0;i<mask.length;i++)original[i*4+3]=mask[i]
  const at=(x,y)=>(y*width+x)*4
  for(let k=0;k<3;k++)original[at(15,72)+k]=35
  const untouched=new Uint8ClampedArray(original)
  const mid=darkenReflections(original,mask,width,height,50)
  const full=darkenReflections(original,mask,width,height,100)
  assert.deepEqual(darkenReflections(original,mask,width,height,0),original)
  assert.ok(full[at(15,68)]<mid[at(15,68)])
  assert.ok(mid[at(15,68)]<220)
  assert.equal(full[at(85,68)],full[at(15,68)])
  const unprotected=darkenReflections(original,mask,width,height,100,false)
  assert.ok(full[at(50,76)]>195,'centered subject core largely preserved')
  assert.ok(full[at(50,68)]>unprotected[at(50,68)],'subject protection tapers smoothly toward the edge')
  assert.equal(full[at(50,55)],unprotected[at(50,55)],'centered water above the subject darkens fully')
  assert.ok(full[at(50,55)]<220,'no bright vertical pillar above the subject')
  assert.equal(full[at(30,76)],unprotected[at(30,76)],'water beside subject darkens fully')
  assert.ok(full[at(50,76)]>full[at(40,76)]&&full[at(40,76)]>full[at(30,76)],'feathered horizontal boundary')
  assert.equal(full[at(50,97)],unprotected[at(50,97)],'protection ends below the subject')
  assert.equal(full[at(15,72)],35,'dark foreground retained')
  assert.equal(full[at(15,20)],220,'transparent sky unchanged')
  assert.equal(full[at(15,44)],220,'skyline left to separate horizon control')
  assert.ok(full[at(15,98)]>full[at(15,68)],'smooth fade at bottom')
  assert.ok(darkenReflections(original,mask,width,height,100,false)[at(50,68)]<220)
  assert.deepEqual(getAlpha(full),mask)
  assert.deepEqual(original,untouched)
  assert.deepEqual(darkenReflections(original,new Uint8ClampedArray(mask.length).fill(255),width,height,100),original)
})

test('subject brush and lasso are independent of sky alpha and can protect off-center subjects',()=>{
  const width=100,height=100,mask=emptySubjectMask(width,height)
  paintSubjectLine(mask,width,height,{x:15,y:60},{x:15,y:80},6,true)
  fillSubjectPolygon(mask,width,height,[{x:70,y:55},{x:85,y:55},{x:85,y:85},{x:70,y:85}],true)
  assert.equal(mask.data[70*width+15],255)
  assert.equal(mask.data[70*width+77],255)
  assert.equal(mask.data[70*width+50],0)
  paintSubjectLine(mask,width,height,{x:15,y:70},{x:15,y:70},3,false)
  assert.equal(mask.data[70*width+15],0)
  const alpha=new Uint8ClampedArray(width*height).fill(255)
  alpha[70*width+77]=0
  const base=new Uint8ClampedArray(width*height*4).fill(200)
  const toned=new Uint8ClampedArray(base).fill(40)
  for(let i=0;i<alpha.length;i++){base[i*4+3]=alpha[i];toned[i*4+3]=alpha[i]}
  const out=applySubjectProtection(base,toned,alpha,width,height,mask)
  assert.equal(out[(69*width+77)*4],200)
  assert.equal(out[(70*width+50)*4],40)
  assert.equal(out[(70*width+77)*4],40)
  assert.deepEqual(getAlpha(out),alpha)
  assert.equal(toned[(69*width+77)*4],40)
  assert.notDeepEqual(applySubjectProtection(base,toned,alpha,width,height,mask,true),out)
})
test('subject mask packing is lossless within bounded edit grid and preferences budget',()=>{
  const mask=emptySubjectMask(2600,2600)
  mask.data[123]=255;mask.data[mask.data.length-1]=255
  const encoded=encodeSubjectMask(mask)
  assert.ok(encoded.length<24600)
  assert.deepEqual(decodeSubjectMask(encoded,2600,2600),mask)
  assert.equal(encodeSubjectMask(decodeSubjectMask('invalid',2600,2600)),'')
  assert.equal(encodeSubjectMask(decodeSubjectMask(encoded,100,200)),'')
})
test('local semantic mask selects people and animals but not sky or water',()=>{
  const seg={width:4,height:1,legend:{person:[1,2,3],animal:[4,5,6],sky:[7,8,9],water:[10,11,12]},
    segmentationMap:new Uint8ClampedArray([1,2,3,255,4,5,6,255,7,8,9,255,10,11,12,255])}
  const mask=subjectMaskFromSegmentation(seg,4,1)
  assert.deepEqual([...mask.data],[255,255,0,0])
})
