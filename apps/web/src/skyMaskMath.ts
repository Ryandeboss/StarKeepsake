/**
 * Non-destructive alpha editing for a skyline photo.
 * All decisions use the ORIGINAL RGB pixels so a removed region can be restored.
 * Operations are independent of React and suitable for regression tests.
 */
export function colorRegion(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  tolerance: number,
  contiguous: boolean,
): Uint8Array {
  if (pixels.length !== width * height * 4) throw new Error('Image dimensions do not match')
  const selected = new Uint8Array(width * height)
  if (startX < 0 || startY < 0 || startX >= width || startY >= height) return selected
  const seed = startY * width + startX
  const seedOffset = seed * 4
  const red = pixels[seedOffset]
  const green = pixels[seedOffset + 1]
  const blue = pixels[seedOffset + 2]
  const threshold = Math.max(0, Math.min(255, tolerance))
  const matches = (index: number) => {
    const offset = index * 4
    return Math.max(
      Math.abs(pixels[offset] - red),
      Math.abs(pixels[offset + 1] - green),
      Math.abs(pixels[offset + 2] - blue),
    ) <= threshold
  }

  if (!contiguous) {
    for (let i = 0; i < selected.length; i++) if (matches(i)) selected[i] = 1
    return selected
  }

  const visited = new Uint8Array(selected.length)
  const queue = new Int32Array(selected.length)
  let head = 0
  let tail = 1
  queue[0] = seed
  visited[seed] = 1
  while (head < tail) {
    const index = queue[head++]
    if (!matches(index)) continue
    selected[index] = 1
    const x = index % width
    const y = (index / width) | 0
    const neighbors = [
      x > 0 ? index - 1 : -1,
      x + 1 < width ? index + 1 : -1,
      y > 0 ? index - width : -1,
      y + 1 < height ? index + width : -1,
    ]
    for (const next of neighbors) {
      if (next < 0 || visited[next]) continue
      visited[next] = 1
      queue[tail++] = next
    }
  }
  return selected
}

export function changeRegionAlpha(
  alpha: Uint8ClampedArray,
  selected: Uint8Array,
  original: Uint8ClampedArray,
  restore: boolean,
): number {
  if (alpha.length !== selected.length || original.length !== alpha.length * 4) {
    throw new Error('Image dimensions do not match')
  }
  let changed = 0
  for (let i = 0; i < alpha.length; i++) {
    if (!selected[i]) continue
    const next = restore ? original[i * 4 + 3] : 0
    if (alpha[i] !== next) { alpha[i] = next; changed++ }
  }
  return changed
}

export function paintAlphaLine(
  alpha: Uint8ClampedArray,
  original: Uint8ClampedArray,
  width: number,
  height: number,
  x1: number, y1: number, x2: number, y2: number,
  radius: number,
  restore: boolean,
): void {
  const r = Math.max(1, radius)
  const distance = Math.hypot(x2-x1, y2-y1)
  const steps = Math.max(1, Math.ceil(distance / Math.max(1, r / 2)))
  for (let step = 0; step <= steps; step++) {
    const t = step / steps
    const x = x1 + (x2-x1)*t
    const y = y1 + (y2-y1)*t
    for (let py = Math.max(0, Math.floor(y-r)); py <= Math.min(height-1, Math.ceil(y+r)); py++) {
      for (let px = Math.max(0, Math.floor(x-r)); px <= Math.min(width-1, Math.ceil(x+r)); px++) {
        if ((px-x)**2 + (py-y)**2 > r*r) continue
        const index = py*width + px
        alpha[index] = restore ? original[index*4+3] : 0
      }
    }
  }
}

export type MaskPoint = { x: number; y: number }

export function fillMaskPolygon(
  alpha: Uint8ClampedArray,
  original: Uint8ClampedArray,
  width: number,
  height: number,
  vertices: MaskPoint[],
  restore: boolean,
): number {
  if (vertices.length < 3) return 0
  const xMin = Math.max(0, Math.floor(Math.min(...vertices.map(point => point.x))))
  const xMax = Math.min(width-1, Math.ceil(Math.max(...vertices.map(point => point.x))))
  const yMin = Math.max(0, Math.floor(Math.min(...vertices.map(point => point.y))))
  const yMax = Math.min(height-1, Math.ceil(Math.max(...vertices.map(point => point.y))))
  let changed = 0
  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      let inside = false
      for (let i=0, j=vertices.length-1; i<vertices.length; j=i++) {
        const a = vertices[i], b = vertices[j]
        if ((a.y > y) !== (b.y > y) &&
            x < (b.x-a.x) * (y-a.y) / (b.y-a.y) + a.x) inside = !inside
      }
      if (!inside) continue
      const index = y * width + x
      const next = restore ? original[index*4+3] : 0
      if (alpha[index] !== next) { alpha[index] = next; changed++ }
    }
  }
  return changed
}

export function getAlpha(pixels: Uint8ClampedArray): Uint8ClampedArray {
  const alpha = new Uint8ClampedArray(pixels.length / 4)
  for (let i=0; i<alpha.length; i++) alpha[i] = pixels[i*4+3]
  return alpha
}

/** Replace pale RGB contamination at the immediate sky/foreground boundary.
 * Unlike blanket erosion, this preserves dark branches and genuine white
 * objects: only near-transparent neighbors with a darker interior anchor
 * are corrected. Restored white sky pixels preserve their original RGB.
 */
export function decontaminateWhiteFringe(
  source: Uint8ClampedArray,
  result: Uint8ClampedArray,
  alpha: Uint8ClampedArray,
  width: number, height: number,
  autoCutout?: Uint8ClampedArray,
): Uint8ClampedArray {
  if(width<=0||height<=0||source.length!==width*height*4||
     result.length!==source.length||alpha.length!==width*height)
    throw new Error('Image dimensions do not match')

  const corrected=new Uint8ClampedArray(result)
  const steps=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]]
  const lum=(j:number)=>(77*source[j]+150*source[j+1]+29*source[j+2])/256
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*width+x,j=i*4
    if(alpha[i]<36)continue
    // An explicitly restored region should stay bit-identical to its source.
    if(autoCutout && alpha[i]>autoCutout[j+3])continue
    const edgeBrightness=lum(j)
    const chroma=Math.max(source[j],source[j+1],source[j+2])-
      Math.min(source[j],source[j+1],source[j+2])
    if(edgeBrightness<145||chroma>80)continue

    let target=-1,closest=Infinity
    let backedByBrightInterior=false
    // Inspect the sky-side direction, then sample several pixels inward.
    // A real white structure has bright pixels behind its boundary, even
    // though other diagonal directions might point at a dark nearby tree.
    for(const [dx,dy] of steps){
      const sx=x+dx,sy=y+dy
      if(sx<0||sx>=width||sy<0||sy>=height||alpha[sy*width+sx]>36)continue
      for(let k=2;k<=5;k++){
        const ix=x-dx*k,iy=y-dy*k
        if(ix<0||ix>=width||iy<0||iy>=height)break
        const ii=iy*width+ix
        if(alpha[ii]<250)continue
        const delta=edgeBrightness-lum(ii*4)
        if(delta<18){backedByBrightInterior=true;break}
        if(delta>24 && k<closest){target=ii;closest=k}
        break
      }
    }
    if(target<0 || backedByBrightInterior)continue
    const t=target*4
    const difference=edgeBrightness-lum(t)
    // Stronger decontamination for brighter halos; keep real edge texture.
    const mix=Math.min(.78,Math.max(.25,(difference-16)/110))
    for(let channel=0;channel<3;channel++){
      corrected[j+channel]=Math.round(result[j+channel]*(1-mix)+source[t+channel]*mix)
    }
  }
  return corrected
}

/**
 * Fine branch edges can remain pale even when alpha is fully opaque: a bright
 * daytime sky has been mixed into their RGB pixels. Standard partial-alpha
 * unmatting cannot correct those. Use a local dark foreground anchor if it
 * genuinely borders removed sky, but never shift a solid light-colored facade.
 *
 * This pass only edits a copied output; the original stays pristine for Undo /
 * Restore. No entire silhouettes are eroded.
 */
export function refineThinBranchFringes(
  original: Uint8ClampedArray,
  composited: Uint8ClampedArray,
  alpha: Uint8ClampedArray,
  width: number,
  height: number,
  automatic?: Uint8ClampedArray,
): Uint8ClampedArray {
  if(width<=0||height<=0||original.length!==width*height*4||
     composited.length!==original.length||alpha.length!==width*height||
     (automatic && automatic.length!==original.length)){
    throw new Error('Image dimensions do not match')
  }
  const result=new Uint8ClampedArray(composited)
  const dirs: ReadonlyArray<readonly [number,number]>=[
    [-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1],
  ]
  const luma=(i:number)=>(77*original[i*4]+150*original[i*4+1]+29*original[i*4+2])/256
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*width+x
    if(alpha[i]<195)continue
    // A manual Restore must be a real restoration, not merely look restored.
    if(automatic&&alpha[i]>automatic[i*4+3])continue
    const brightness=luma(i)
    if(brightness<142)continue
    const chroma=Math.max(original[i*4],original[i*4+1],original[i*4+2])-
      Math.min(original[i*4],original[i*4+1],original[i*4+2])
    if(chroma>85)continue
    const sides: Array<readonly [number,number]>=[]
    for(const [dx,dy] of dirs){
      for(let radius=1;radius<=2;radius++){
        const nx=x+dx*radius,ny=y+dy*radius
        if(nx<0||nx>=width||ny<0||ny>=height)break
        if(alpha[ny*width+nx]<=30){sides.push([dx,dy]);break}
      }
    }
    if(!sides.length)continue
    // A pale building is supported by a broad, similarly bright interior.
    // Check that before searching the dark part of a nearby tree.
    let brightInside=false
    for(const [dx,dy] of sides){
      let brightSteps=0
      for(let k=2;k<=4;k++){
        const ix=x-dx*k,iy=y-dy*k
        if(ix<0||ix>=width||iy<0||iy>=height)break
        const interior=iy*width+ix
        if(alpha[interior]<220)break
        if(luma(interior)>=brightness-21)brightSteps++
      }
      if(brightSteps>=2){brightInside=true;break}
    }
    if(brightInside)continue

    let best=-1,bestScore=Infinity
    // Thin twigs have no dark interior exactly opposite the sky; a nearby
    // dark branch pixel is sufficient. Do not sample removed sky pixels.
    for(let dy=-5;dy<=5;dy++)for(let dx=-5;dx<=5;dx++){
      const xx=x+dx,yy=y+dy
      if(xx<0||xx>=width||yy<0||yy>=height)continue
      const distance=dx*dx+dy*dy
      if(distance<1||distance>25)continue
      const j=yy*width+xx
      if(alpha[j]<245)continue
      const insideBrightness=luma(j)
      if(insideBrightness>brightness-34)continue
      const score=distance+insideBrightness*.035
      if(score<bestScore){best=j;bestScore=score}
    }
    if(best<0)continue
    // Only bleed away the high-luminance fringe; keep actual wood texture.
    const difference=brightness-luma(best)
    const mix=Math.max(.36,Math.min(.86,(difference-18)/103))
    for(let c=0;c<3;c++){
      result[i*4+c]=Math.round(composited[i*4+c]*(1-mix)+original[best*4+c]*mix)
    }
    // A modest feather on heavily contaminated bright tips helps prevent
    // single-pixel white specks on a black night background.
    if(difference>85 && alpha[i]>=250 && brightness>210){
      result[i*4+3]=247
    }
  }
  return result
}

/** Retain previous auto-cutout RGB cleanup and decontaminate the bright
 * hairline left against the replacement dark sky. The original is never
 * modified, and manual Restore always uses the original photo pixels.
 */
export function composeSkyCutout(
  original: Uint8ClampedArray,
  autoCutout: Uint8ClampedArray,
  alpha: Uint8ClampedArray,
  width?: number, height?: number,
): Uint8ClampedArray {
  if (original.length !== autoCutout.length || original.length !== alpha.length * 4) {
    throw new Error('Image dimensions do not match')
  }
  const output = new Uint8ClampedArray(original)
  for (let i=0;i<alpha.length;i++){
    const j=i*4
    if(alpha[i]<=autoCutout[j+3]){
      output[j]=autoCutout[j]
      output[j+1]=autoCutout[j+1]
      output[j+2]=autoCutout[j+2]
    }
    output[j+3]=alpha[i]
  }
  if(width!==undefined && height!==undefined){
    const corrected=decontaminateWhiteFringe(original,output,alpha,width,height,autoCutout)
    return refineThinBranchFringes(original,corrected,alpha,width,height,autoCutout)
  }
  return output
}

/** Full-image local editor, landscape or portrait. Preserve aspect ratio while
 * limiting the working canvas and preventing excessive allocations. */
export function maskWorkingDimensions(
  originalWidth: number, originalHeight: number,
  maxSide = 2600,
): { width: number; height: number } {
  if (!Number.isFinite(originalWidth) || !Number.isFinite(originalHeight) ||
      originalWidth <= 0 || originalHeight <= 0 ||
      originalWidth * originalHeight > 50_000_000) {
    throw new Error('Choose a valid photo under 50 megapixels.')
  }
  const scale = Math.min(1, maxSide / Math.max(originalWidth, originalHeight))
  return {
    width: Math.max(1, Math.round(originalWidth * scale)),
    height: Math.max(1, Math.round(originalHeight * scale)),
  }
}

/** Press-and-drag freehand lasso; downsample only redundant points so
 * long mouse paths cannot produce unbounded SVG/geometry allocations. */
export function appendFreehandPoint(
  points: MaskPoint[], point: MaskPoint, distance = 2, maxPoints = 900,
): MaskPoint[] {
  if (points.length >= maxPoints) return points
  const last = points[points.length - 1]
  if (last && Math.hypot(last.x-point.x,last.y-point.y) < distance) return points
  return [...points,point]
}
export function isUsableFreehandArea(points: MaskPoint[]): boolean {
  if (points.length < 3) return false
  const xs=points.map(p=>p.x), ys=points.map(p=>p.y)
  if (Math.max(...xs)-Math.min(...xs) < 5 || Math.max(...ys)-Math.min(...ys) < 5) return false
  let area=0
  for(let i=0;i<points.length;i++){
    const a=points[i], b=points[(i+1)%points.length]
    area+=a.x*b.y-b.x*a.y
  }
  return Math.abs(area)/2 >= 20
}
export function pointInMaskPolygon(point: MaskPoint, vertices: MaskPoint[]): boolean {
  if(vertices.length<3)return false
  let inside=false
  for(let i=0,j=vertices.length-1;i<vertices.length;j=i++){
    const a=vertices[i],b=vertices[j]
    if((a.y>point.y)!==(b.y>point.y) &&
      point.x < (b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x)inside=!inside
  }
  return inside
}

/** Sky-aware edge touch-up: only colors consistent with sky are removed.
 * Unlike manual lasso, this intentionally declines dark trees, people and
 * solid objects. A click/brush cannot turn arbitrary foreground into sky. */
export function paintLikelySkyLine(
  alpha: Uint8ClampedArray, original: Uint8ClampedArray, width:number,height:number,
  x1:number,y1:number,x2:number,y2:number,radius:number,restore:boolean,
): number {
  if(width<=0||height<=0||alpha.length!==width*height||original.length!==width*height*4)
    throw new Error('Image dimensions do not match')
  const r=Math.max(1,Math.min(65,radius))
  const dist=Math.hypot(x2-x1,y2-y1)
  const steps=Math.max(1,Math.ceil(dist/Math.max(1,r/2)))
  let changed=0
  for(let step=0;step<=steps;step++){
    const t=step/steps,x=x1+(x2-x1)*t,y=y1+(y2-y1)*t
    for(let yy=Math.max(0,Math.floor(y-r));yy<=Math.min(height-1,Math.ceil(y+r));yy++){
      for(let xx=Math.max(0,Math.floor(x-r));xx<=Math.min(width-1,Math.ceil(x+r));xx++){
        if((xx-x)**2+(yy-y)**2>r*r)continue
        const i=yy*width+xx,j=i*4
        if(!restore){
          const red=original[j],green=original[j+1],blue=original[j+2]
          const luminance=(77*red+150*green+29*blue)/256
          const chroma=Math.max(red,green,blue)-Math.min(red,green,blue)
          const strongBlue=blue>red*1.23&&blue>green*1.08&&blue>105&&green>48
          const brightSky=luminance>185&&chroma<66
          const nearbySky=(
            (xx>0&&alpha[i-1]<85)||(xx+1<width&&alpha[i+1]<85)||
            (yy>0&&alpha[i-width]<85)||(yy+1<height&&alpha[i+width]<85)
          )
          if(!(strongBlue||(brightSky&&nearbySky)))continue
        }
        const next=restore?original[j+3]:0
        if(alpha[i]!==next){alpha[i]=next;changed++}
      }
    }
  }
  return changed
}


/** Fit the entire image within both viewport dimensions, preserving aspect ratio. */
export function fitMaskView(width:number,height:number,viewportWidth:number,viewportHeight:number){
  const scale=Math.min(Math.max(1,viewportWidth-4)/width,Math.max(1,viewportHeight-4)/height)
  return {width:width*scale,height:height*scale}
}
export function clampMaskZoom(value:number){return Math.max(.5,Math.min(4,value))}
export function clampHorizonDarkness(value:unknown){
  return typeof value==='number'&&Number.isFinite(value)?Math.max(0,Math.min(100,Math.round(value))):0
}

/** Feather exposure into the retained foreground from the actual edited skyline.
 * Alpha, original RGB and physical star coordinates are not changed. */
export function darkenHorizon(
  rgba:Uint8ClampedArray,alpha:Uint8ClampedArray,width:number,height:number,strength:number,
):Uint8ClampedArray{
  const amount=clampHorizonDarkness(strength)/100
  if(!amount)return rgba
  if(width<=0||height<=0||rgba.length!==width*height*4||alpha.length!==width*height)
    throw new Error('Image dimensions do not match')
  const radius=Math.max(2,Math.round(Math.min(width,height)*.085))
  const distance=new Uint16Array(alpha.length)
  distance.fill(radius)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*width+x
    if(alpha[i]<128){distance[i]=0;continue}
    if(x>0)distance[i]=Math.min(distance[i],distance[i-1]+1)
    if(y>0)distance[i]=Math.min(distance[i],distance[i-width]+1)
  }
  for(let y=height-1;y>=0;y--)for(let x=width-1;x>=0;x--){
    const i=y*width+x
    if(x+1<width)distance[i]=Math.min(distance[i],distance[i+1]+1)
    if(y+1<height)distance[i]=Math.min(distance[i],distance[i+width]+1)
  }
  const result=new Uint8ClampedArray(rgba)
  for(let i=0;i<alpha.length;i++){
    if(!alpha[i]||distance[i]>=radius)continue
    const proximity=1-distance[i]/radius
    const feather=proximity*proximity*(3-2*proximity)
    const j=i*4
    const luminance=(77*rgba[j]+150*rgba[j+1]+29*rgba[j+2])/256/255
    const factor=1-.85*amount*feather*(.25+.75*Math.sqrt(luminance))
    for(let channel=0;channel<3;channel++)result[j+channel]=Math.round(rgba[j+channel]*factor)
  }
  return result
}


/** A separate, optional exposure correction for bright reflections below the
 * skyline. Sample top-connected sky columns, so isolated holes below the
 * horizon do not move the adjustment down into the foreground. No alpha edits.
 * Subject protection is a feathered lower-center ellipse, not AI segmentation. */
export function darkenReflections(
  rgba:Uint8ClampedArray,alpha:Uint8ClampedArray,width:number,height:number,
  strength:number,protectCenter=true,
):Uint8ClampedArray{
  const amount=clampHorizonDarkness(strength)/100
  if(!amount)return rgba
  if(width<=0||height<=0||rgba.length!==width*height*4||alpha.length!==width*height)
    throw new Error('Image dimensions do not match')
  const boundaries:number[]=[]
  const step=Math.max(1,Math.floor(width/96))
  for(let x=0;x<width;x+=step){
    if(alpha[x]>=128)continue
    let y=1
    while(y<height&&alpha[y*width+x]<128)y++
    if(y<height)boundaries.push(y/height)
  }
  if(boundaries.length<Math.max(1,Math.floor(Math.ceil(width/step)*.08)))return rgba
  boundaries.sort((a,b)=>a-b)
  const horizon=boundaries[Math.floor(boundaries.length/2)]
  const start=Math.max(.40,horizon+.08*(1-horizon))
  const rise=Math.max(.035,.18*(1-horizon))
  const smooth=(x:number)=>{
    const v=Math.max(0,Math.min(1,x))
    return v*v*(3-2*v)
  }
  // Protect a bounded lower-center subject region, not a full-height strip.
  // Cache the horizontal part of the ellipse so only its vertical component
  // varies per row. Keep the saved protectCenter boolean backward compatible.
  const subjectX2=new Float32Array(width)
  for(let x=0;x<width;x++){
    const dx=((x+.5)/width-.5)/.16
    subjectX2[x]=dx*dx
  }
  const result=new Uint8ClampedArray(rgba)
  for(let y=0;y<height;y++){
    const ny=(y+.5)/height
    const band=smooth((ny-start)/rise)*smooth((1-ny)/.16)
    if(!band)continue
    const dy=(ny-.76)/.20
    const subjectY2=dy*dy
    for(let x=0;x<width;x++){
      const i=y*width+x,j=i*4
      if(alpha[i]<128)continue
      const lum=(77*rgba[j]+150*rgba[j+1]+29*rgba[j+2])/256
      // Smoothly target highlights/midtones, leaving dark rocks and foliage.
      const highlight=smooth((lum-65)/130)
      const subjectProtection=protectCenter?smooth(1-subjectX2[x]-subjectY2):0
      const weight=amount*band*highlight*(1-.92*subjectProtection)
      if(!weight)continue
      const factor=1-.78*weight
      // Reduce warm daylight spill gently, without imposing an artificial hue.
      for(let k=0;k<3;k++){
        const neutral=rgba[j+k]*(1-.22*weight)+lum*.22*weight
        result[j+k]=Math.round(neutral*factor)
      }
    }
  }
  return result
}


/** Independent binary subject mask, at most 384×384. Packed bits stay below
 * the existing 32 KiB saved-preferences limit even for a square photo. */
export type SubjectMask={width:number;height:number;data:Uint8ClampedArray}
export function emptySubjectMask(width:number,height:number):SubjectMask{
  const size=maskWorkingDimensions(width,height,384)
  return {...size,data:new Uint8ClampedArray(size.width*size.height)}
}
export function encodeSubjectMask(mask:SubjectMask):string{
  if(!mask.data.some(Boolean))return ''
  const bits=new Uint8Array(Math.ceil(mask.data.length/8))
  for(let i=0;i<mask.data.length;i++)if(mask.data[i]>=128)bits[i>>3]|=1<<(i&7)
  return mask.width+'x'+mask.height+':'+btoa(String.fromCharCode(...bits))
}
export function decodeSubjectMask(value:unknown,width:number,height:number):SubjectMask{
  const mask=emptySubjectMask(width,height)
  if(typeof value!=='string'||value.length>24600)return mask
  const match=/^(\d+)x(\d+):([A-Za-z0-9+/=]+)$/.exec(value)
  if(!match||Number(match[1])!==mask.width||Number(match[2])!==mask.height)return mask
  try{
    const bits=atob(match[3])
    if(bits.length!==Math.ceil(mask.data.length/8))return mask
    for(let i=0;i<mask.data.length;i++)mask.data[i]=(bits.charCodeAt(i>>3)&(1<<(i&7)))?255:0
  }catch{/* Malformed metadata must not prevent reopening the prepared photo. */}
  return mask
}
export function paintSubjectLine(mask:SubjectMask,width:number,height:number,a:MaskPoint,b:MaskPoint,radius:number,protect:boolean){
  const sx=mask.width/width,sy=mask.height/height
  const ax=a.x*sx,ay=a.y*sy,bx=b.x*sx,by=b.y*sy,r=Math.max(.85,radius*Math.min(sx,sy))
  const vx=bx-ax,vy=by-ay,length=vx*vx+vy*vy
  for(let y=Math.max(0,Math.floor(Math.min(ay,by)-r));y<=Math.min(mask.height-1,Math.ceil(Math.max(ay,by)+r));y++){
    for(let x=Math.max(0,Math.floor(Math.min(ax,bx)-r));x<=Math.min(mask.width-1,Math.ceil(Math.max(ax,bx)+r));x++){
      const u=length?Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/length)):0
      if((x-ax-u*vx)**2+(y-ay-u*vy)**2<=r*r)mask.data[y*mask.width+x]=protect?255:0
    }
  }
}
export function fillSubjectPolygon(mask:SubjectMask,width:number,height:number,vertices:MaskPoint[],protect:boolean){
  const points=vertices.map(p=>({x:p.x*mask.width/width,y:p.y*mask.height/height}))
  let changed=0
  const minX=Math.max(0,Math.floor(Math.min(...points.map(p=>p.x))))
  const maxX=Math.min(mask.width-1,Math.ceil(Math.max(...points.map(p=>p.x))))
  const minY=Math.max(0,Math.floor(Math.min(...points.map(p=>p.y))))
  const maxY=Math.min(mask.height-1,Math.ceil(Math.max(...points.map(p=>p.y))))
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
    const i=y*mask.width+x,next=protect?255:0
    if(mask.data[i]!==next&&pointInMaskPolygon({x,y},points)){mask.data[i]=next;changed++}
  }
  return changed
}
/** Map semantic classes at model resolution into the independent edit mask. */
export function subjectMaskFromSegmentation(
  segmentation:{width:number;height:number;legend:Record<string,readonly number[]>;segmentationMap:Uint8ClampedArray},
  width:number,height:number,
):SubjectMask{
  const mask=emptySubjectMask(width,height)
  const colors=new Set(Object.entries(segmentation.legend).filter(([name])=>
    /^(person|people|animal|dog|cat|bird|horse)$/i.test(name.trim())).map(([,rgb])=>
    rgb[0]*65536+rgb[1]*256+rgb[2]))
  for(let y=0;y<mask.height;y++)for(let x=0;x<mask.width;x++){
    const mx=Math.min(segmentation.width-1,Math.floor((x+.5)*segmentation.width/mask.width))
    const my=Math.min(segmentation.height-1,Math.floor((y+.5)*segmentation.height/mask.height))
    const j=(my*segmentation.width+mx)*4,p=segmentation.segmentationMap
    if(colors.has(p[j]*65536+p[j+1]*256+p[j+2]))mask.data[y*mask.width+x]=255
  }
  return mask
}
/** Restore pre-exposure RGB only in protected, retained photo pixels. A
 * small separable blur at mask resolution and bilinear sampling feather
 * edges. Alpha is copied from toned, never from the protection mask. */
export function applySubjectProtection(
  base:Uint8ClampedArray,toned:Uint8ClampedArray,alpha:Uint8ClampedArray,
  width:number,height:number,mask:SubjectMask|null,show=false,
):Uint8ClampedArray{
  if(!mask||!mask.data.some(Boolean)||(!show&&base===toned))return toned
  const mw=mask.width,mh=mask.height,src=mask.data
  const horizontal=new Float32Array(src.length),soft=new Float32Array(src.length)
  for(let y=0;y<mh;y++)for(let x=0;x<mw;x++){
    const i=y*mw+x
    horizontal[i]=(src[y*mw+Math.max(0,x-1)]+2*src[i]+src[y*mw+Math.min(mw-1,x+1)])/4
  }
  for(let y=0;y<mh;y++)for(let x=0;x<mw;x++){
    const i=y*mw+x
    soft[i]=(horizontal[Math.max(0,y-1)*mw+x]+2*horizontal[i]+horizontal[Math.min(mh-1,y+1)*mw+x])/4
  }
  const out=new Uint8ClampedArray(toned)
  const green=[38,235,151]
  const xs=new Float32Array(width)
  for(let x=0;x<width;x++)xs[x]=Math.max(0,Math.min(mw-1,(x+.5)*mw/width-.5))
  for(let y=0;y<height;y++){
    const sy=Math.max(0,Math.min(mh-1,(y+.5)*mh/height-.5)),iy=Math.floor(sy),fy=sy-iy
    const row=iy*mw,nextRow=Math.min(mh-1,iy+1)*mw
    for(let x=0;x<width;x++){
      const i=y*width+x,j=i*4
      if(!alpha[i])continue
      const ix=Math.floor(xs[x]),fx=xs[x]-ix,nx=Math.min(mw-1,ix+1)
      const p=((soft[row+ix]*(1-fx)+soft[row+nx]*fx)*(1-fy)+
        (soft[nextRow+ix]*(1-fx)+soft[nextRow+nx]*fx)*fy)/255
      if(!p)continue
      for(let k=0;k<3;k++){
        const restored=toned[j+k]*(1-p)+base[j+k]*p
        const tint=show?p*.42:0
        out[j+k]=Math.round(restored*(1-tint)+green[k]*tint)
      }
    }
  }
  return out
}
