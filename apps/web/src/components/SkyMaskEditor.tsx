import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { hasTransparentSky, maskWhiteSkyPixels } from '../skyCutout'
import {
  changeRegionAlpha, colorRegion, composeSkyCutout, fillMaskPolygon,
  getAlpha, maskWorkingDimensions, paintAlphaLine,
  appendFreehandPoint, isUsableFreehandArea, pointInMaskPolygon,
  fitMaskView, clampMaskZoom, clampHorizonDarkness, darkenHorizon, darkenReflections,
} from '../skyMaskMath'
import type { MaskPoint } from '../skyMaskMath'
import { resampleSkyAlpha } from '../skyWorkshopMath'
import type { SkyAlphaMask } from '../skyWorkshopMath'
import { smartRectangleCleanup } from '../skyWorkshopMask'
import type { ChapterIndex } from '../workshopNavigation'
import './SkyMaskEditor.css'

type Tool = 'smart' | 'brush' | 'polygon' | 'pan'
type Preview = 'overlay' | 'cutout' | 'night'
type Props = {
  file: File
  initialMask?: Uint8ClampedArray | null
  initialDarkness?: number
  initialReflection?: number
  initialProtectCenter?: boolean
  detectedMask?: SkyAlphaMask | null
  showPolishGuide?: boolean
  onDismissPolishGuide?: () => void
  onApply: (png: Blob, alpha: Uint8ClampedArray, darkness:number, reflection:number, protectCenter:boolean) => void
  onClose: () => void
  onChapterNavigate?: (chapter: ChapterIndex) => void
  chapterNotice?: string | null
}
type LoadedPhoto = { width: number; height: number }
type HistoryEntry={mask:Uint8ClampedArray;darkness:number;reflection:number;protectCenter:boolean}
type ViewAnchor={x:number;y:number;clientX:number;clientY:number}
type TouchPoint={x:number;y:number}
type Pinch={distance:number;zoom:number;anchor:ViewAnchor}
type TouchBackup={entry:HistoryEntry;past:HistoryEntry[];future:HistoryEntry[];vertices:MaskPoint[];traceReady:boolean}
const MAX_HISTORY = 12

/** Photo and its undo history stay in this browser tab; no upload or image service. */
export function SkyMaskEditor({
  file, initialMask, initialDarkness=0, initialReflection=0, initialProtectCenter=true, detectedMask, showPolishGuide = false,
  onDismissPolishGuide, onApply, onClose, onChapterNavigate, chapterNotice,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const photo = useRef<Uint8ClampedArray | null>(null)
  const automatic = useRef<Uint8ClampedArray | null>(null)
  const initialAlpha = useRef<Uint8ClampedArray | null>(null)
  const smartDrag = useRef<{start:MaskPoint;latest:MaskPoint;pointerId:number}|null>(null)
  const freehandDrag = useRef<{pointerId:number;points:MaskPoint[]}|null>(null)
  const alpha = useRef<Uint8ClampedArray | null>(null)
  const past = useRef<HistoryEntry[]>([])
  const future = useRef<HistoryEntry[]>([])
  const darknessRef=useRef(clampHorizonDarkness(initialDarkness))
  const reflectionRef=useRef(clampHorizonDarkness(initialReflection))
  const protectCenterRef=useRef(initialProtectCenter)
  const darknessGesture=useRef(false)
  const darknessRecorded=useRef(false)
  const viewport=useRef<HTMLDivElement>(null)
  const touchPoints=useRef(new Map<number,TouchPoint>())
  const touchBackup=useRef<TouchBackup|null>(null)
  const pinch=useRef<Pinch|null>(null)
  const suppressTouchEdits=useRef(false)
  const pan=useRef<{id:number;x:number;y:number;left:number;top:number}|null>(null)
  const lastPointer = useRef<MaskPoint | null>(null)
  const painting = useRef(false)
  const brushPointer = useRef<number|null>(null)
  const redrawFrame = useRef<number | null>(null)
  const closeButton = useRef<HTMLButtonElement>(null)

  const [loaded, setLoaded] = useState<LoadedPhoto | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [tool, setTool] = useState<Tool>('smart')
  const [dragBox,setDragBox] = useState<{left:string;top:string;width:string;height:string}|null>(null)
  const [operation, setOperation] = useState<'remove' | 'restore'>('remove')
  const [preview, setPreview] = useState<Preview>('overlay')
  const [view,setView]=useState<{zoom:number;anchor:ViewAnchor|null}>({zoom:1,anchor:null})
  const [viewportSize,setViewportSize]=useState({width:320,height:240})
  const [darkness,setDarkness]=useState(clampHorizonDarkness(initialDarkness))
  const [reflection,setReflection]=useState(clampHorizonDarkness(initialReflection))
  const [protectCenter,setProtectCenter]=useState(initialProtectCenter)
  const zoom=view.zoom
  const fit=loaded?fitMaskView(loaded.width,loaded.height,viewportSize.width,viewportSize.height):null
  const imageWidth=fit?fit.width*zoom:undefined
  const imageHeight=fit?fit.height*zoom:undefined
  const [tolerance, setTolerance] = useState(22)
  const [contiguous, setContiguous] = useState(true)
  const [brushSize, setBrushSize] = useState(22)
  const [brushCursor,setBrushCursor] = useState<MaskPoint|null>(null)
  const [vertices, setVertices] = useState<MaskPoint[]>([])
  const [traceReady,setTraceReady]=useState(false)
  const [undoCount, setUndoCount] = useState(0)
  const [redoCount, setRedoCount] = useState(0)
  const [message, setMessage] = useState('Sky Spot Finder: click a sky-colored spot or drag a box over missed patches. Choose Add to sky or Keep as photo. Your original is never overwritten.')

  useEffect(() => {
    let cancelled = false
    let bitmap: ImageBitmap | null = null
    closeButton.current?.focus()
    const oldOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    async function load() {
      try {
        bitmap = await createImageBitmap(file)
        if (cancelled) return
        const { width, height } = maskWorkingDimensions(bitmap.width, bitmap.height)
        const work = document.createElement('canvas')
        work.width = width
        work.height = height
        const context = work.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('The browser cannot read this image.')
        context.drawImage(bitmap, 0, 0, width, height)
        const original = context.getImageData(0, 0, width, height).data
        const prepared = hasTransparentSky(original)
          ? new Uint8ClampedArray(original)
          : maskWhiteSkyPixels(original, width, height)
        photo.current = new Uint8ClampedArray(original)
        automatic.current = prepared
        alpha.current = initialMask?.length === width * height
          ? new Uint8ClampedArray(initialMask)
          : detectedMask ? resampleSkyAlpha(detectedMask, width, height) : getAlpha(prepared)
        initialAlpha.current = new Uint8ClampedArray(alpha.current)
        past.current = []
        future.current = []
        darknessRef.current=clampHorizonDarkness(initialDarkness)
        setDarkness(darknessRef.current)
        reflectionRef.current=clampHorizonDarkness(initialReflection);setReflection(reflectionRef.current)
        protectCenterRef.current=initialProtectCenter;setProtectCenter(initialProtectCenter)
        setUndoCount(0);setRedoCount(0)
        if (!cancelled) setLoaded({ width, height })
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not open this photo.')
      } finally {
        bitmap?.close()
      }
    }
    void load()
    return () => {
      cancelled = true
      document.body.style.overflow = oldOverflow
      if (redrawFrame.current !== null) {
        cancelAnimationFrame(redrawFrame.current);redrawFrame.current=null
      }
    }
  }, [file, initialMask, initialDarkness, initialReflection, initialProtectCenter, detectedMask])

  const draw = useCallback(() => {
    const original = photo.current
    const auto = automatic.current
    const mask = alpha.current
    const element = canvas.current
    if (!original || !auto || !mask || !element || !loaded) return
    const ctx = element.getContext('2d')
    if (!ctx) return
    if (element.width !== loaded.width || element.height !== loaded.height) {
      element.width = loaded.width
      element.height = loaded.height
    }
    const output = ctx.createImageData(loaded.width, loaded.height)
    if (preview === 'overlay') {
      const toned=darkenReflections(darkenHorizon(original,mask,loaded.width,loaded.height,darknessRef.current),
        mask,loaded.width,loaded.height,reflectionRef.current,protectCenterRef.current)
      for (let i=0; i<mask.length; i++) {
        const j=i*4
        const hidden = 1 - mask[i] / 255
        output.data[j] = Math.round(toned[j] * (1 - hidden*.58) + 31 * hidden*.58)
        output.data[j+1] = Math.round(toned[j+1] * (1 - hidden*.58) + 216 * hidden*.58)
        output.data[j+2] = Math.round(toned[j+2] * (1 - hidden*.58) + 212 * hidden*.58)
        output.data[j+3] = 255
      }
    } else {
      output.data.set(darkenReflections(darkenHorizon(composeSkyCutout(original, auto, mask, loaded.width, loaded.height),
        mask,loaded.width,loaded.height,darknessRef.current),mask,loaded.width,loaded.height,reflectionRef.current,protectCenterRef.current))
    }
    ctx.putImageData(output, 0, 0)
  }, [loaded, preview])

  useEffect(() => {
    // A queued overlay frame must not overwrite the newly selected night preview.
    if(redrawFrame.current!==null){
      cancelAnimationFrame(redrawFrame.current);redrawFrame.current=null
    }
    draw()
  }, [draw])
  useLayoutEffect(()=>{
    const el=viewport.current
    if(!el)return
    const measure=()=>setViewportSize(old=>{
      const width=el.clientWidth,height=el.clientHeight
      return old.width===width&&old.height===height?old:{width,height}
    })
    measure()
    const observer=new ResizeObserver(measure)
    observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  useLayoutEffect(()=>{
    const el=viewport.current,rect=canvas.current?.getBoundingClientRect()
    if(!el||!rect)return
    if(view.anchor){
      const a=view.anchor
      el.scrollLeft+=rect.left+a.x*rect.width-a.clientX
      el.scrollTop+=rect.top+a.y*rect.height-a.clientY
    }else if(view.zoom<=1){
      el.scrollLeft=0;el.scrollTop=0
    }
  },[view,viewportSize,loaded])
  const anchorAt=useCallback((clientX:number,clientY:number):ViewAnchor|null=>{
    const rect=canvas.current?.getBoundingClientRect()
    if(!rect||!rect.width||!rect.height)return null
    return {x:Math.max(0,Math.min(1,(clientX-rect.left)/rect.width)),
      y:Math.max(0,Math.min(1,(clientY-rect.top)/rect.height)),clientX,clientY}
  },[])
  function zoomBy(factor:number){
    const rect=viewport.current?.getBoundingClientRect()
    if(!rect)return
    const anchor=anchorAt(rect.left+rect.width/2,rect.top+rect.height/2)
    setView(old=>({zoom:clampMaskZoom(old.zoom*factor),anchor}))
  }
  useEffect(()=>{
    const el=viewport.current
    if(!el)return
    const wheel=(event:WheelEvent)=>{
      if(!event.ctrlKey&&!event.metaKey)return
      event.preventDefault()
      const anchor=anchorAt(event.clientX,event.clientY)
      const delta=event.deltaY*(event.deltaMode===1?16:1)
      setView(old=>({zoom:clampMaskZoom(old.zoom*Math.exp(-delta*.008)),anchor}))
    }
    el.addEventListener('wheel',wheel,{passive:false})
    return ()=>el.removeEventListener('wheel',wheel)
  },[anchorAt])

  function scheduleDraw() {
    if (redrawFrame.current !== null) return
    redrawFrame.current = requestAnimationFrame(() => {
      redrawFrame.current = null
      draw()
    })
  }

  function saveHistory() {
    if (!alpha.current) return
    past.current.push({mask:new Uint8ClampedArray(alpha.current),darkness:darknessRef.current,reflection:reflectionRef.current,protectCenter:protectCenterRef.current})
    if (past.current.length > MAX_HISTORY) past.current.shift()
    future.current = []
    setUndoCount(past.current.length)
    setRedoCount(0)
  }
  function undo() {
    if(saving||suppressTouchEdits.current)return
    pointerCancel()
    const previous = past.current.pop()
    if (!previous || !alpha.current) return
    future.current.push({mask:alpha.current,darkness:darknessRef.current,reflection:reflectionRef.current,protectCenter:protectCenterRef.current})
    alpha.current = previous.mask
    darknessRef.current=previous.darkness;setDarkness(previous.darkness)
    reflectionRef.current=previous.reflection;setReflection(previous.reflection)
    protectCenterRef.current=previous.protectCenter;setProtectCenter(previous.protectCenter)
    setUndoCount(past.current.length)
    setRedoCount(future.current.length)
    setVertices([])
    setTraceReady(false)
    scheduleDraw()
  }
  function redo() {
    if(saving||suppressTouchEdits.current)return
    pointerCancel()
    const next = future.current.pop()
    if (!next || !alpha.current) return
    past.current.push({mask:alpha.current,darkness:darknessRef.current,reflection:reflectionRef.current,protectCenter:protectCenterRef.current})
    alpha.current = next.mask
    darknessRef.current=next.darkness;setDarkness(next.darkness)
    reflectionRef.current=next.reflection;setReflection(next.reflection)
    protectCenterRef.current=next.protectCenter;setProtectCenter(next.protectCenter)
    setUndoCount(past.current.length)
    setRedoCount(future.current.length)
    setVertices([])
    setTraceReady(false)
    scheduleDraw()
  }

  function changeDarkness(value:number){
    const next=clampHorizonDarkness(value)
    if(saving||next===darknessRef.current)return
    if(!darknessGesture.current||!darknessRecorded.current){
      saveHistory()
      darknessRecorded.current=true
    }
    darknessRef.current=next
    setDarkness(next)
    scheduleDraw()
  }
  function changeReflection(value:number){
    const next=clampHorizonDarkness(value)
    if(saving||next===reflectionRef.current)return
    if(!darknessGesture.current||!darknessRecorded.current){
      saveHistory();darknessRecorded.current=true
    }
    reflectionRef.current=next;setReflection(next)
    scheduleDraw()
  }
  function toggleCenterProtection(value:boolean){
    if(saving||value===protectCenterRef.current)return
    saveHistory()
    protectCenterRef.current=value;setProtectCenter(value)
    setPreview('night');scheduleDraw()
  }
  // Listen while the modal is open, including after a canvas click or focus
  // moves to the body. Do not steal native undo from editable text fields.
  useEffect(()=>{
    const shortcut=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||saving)return
      const target=event.target
      if(target instanceof HTMLElement&&(target.isContentEditable||
        target.closest('textarea,input:not([type=range]):not([type=checkbox]),select')))return
      const key=event.key.toLowerCase()
      if((event.ctrlKey||event.metaKey)&&(key==='z'||key==='y')){
        event.preventDefault();event.stopPropagation()
        if(key==='y'||event.shiftKey)redo()
        else undo()
      }
    }
    window.addEventListener('keydown',shortcut,true)
    return ()=>window.removeEventListener('keydown',shortcut,true)
  })

  function position(event: ReactPointerEvent<HTMLCanvasElement>): MaskPoint {
    const rect = event.currentTarget.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(loaded!.width-1, Math.floor((event.clientX - rect.left) / rect.width * loaded!.width))),
      y: Math.max(0, Math.min(loaded!.height-1, Math.floor((event.clientY - rect.top) / rect.height * loaded!.height))),
    }
  }

  function pointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 || !loaded || !alpha.current || !photo.current || saving) return
    event.preventDefault()
    onDismissPolishGuide?.()
    if(event.pointerType==='touch'){
      event.currentTarget.setPointerCapture(event.pointerId)
      if(!touchPoints.current.size){
        touchBackup.current={entry:{mask:new Uint8ClampedArray(alpha.current),darkness:darknessRef.current,reflection:reflectionRef.current,protectCenter:protectCenterRef.current},
          past:[...past.current],future:[...future.current],vertices:[...vertices],traceReady}
      }
      touchPoints.current.set(event.pointerId,{x:event.clientX,y:event.clientY})
      if(touchPoints.current.size>=2){
        if(!suppressTouchEdits.current){
          // A second finger converts the gesture to navigation. Roll back
          // any initial brush/spot/lasso change and preserve undo/redo history.
          pointerCancel()
          const backup=touchBackup.current
          if(backup){
            alpha.current=backup.entry.mask;darknessRef.current=backup.entry.darkness
            setDarkness(backup.entry.darkness)
            reflectionRef.current=backup.entry.reflection;setReflection(backup.entry.reflection)
            protectCenterRef.current=backup.entry.protectCenter;setProtectCenter(backup.entry.protectCenter)
            past.current=backup.past;future.current=backup.future
            setUndoCount(past.current.length);setRedoCount(future.current.length)
            setVertices(backup.vertices);setTraceReady(backup.traceReady)
            scheduleDraw()
          }
        }
        suppressTouchEdits.current=true
        const [a,b]=[...touchPoints.current.values()]
        const anchor=anchorAt((a.x+b.x)/2,(a.y+b.y)/2)
        if(anchor)pinch.current={distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),zoom,anchor}
        return
      }
      if(suppressTouchEdits.current)return
    }
    if(tool==='pan'&&viewport.current){
      event.currentTarget.setPointerCapture(event.pointerId)
      pan.current={id:event.pointerId,x:event.clientX,y:event.clientY,
        left:viewport.current.scrollLeft,top:viewport.current.scrollTop}
      return
    }
    const p=position(event)
    if(tool==='polygon'){
      if(traceReady && pointInMaskPolygon(p,vertices)){
        applyPolygon(operation==='restore')
        return
      }
      event.currentTarget.setPointerCapture(event.pointerId)
      freehandDrag.current={pointerId:event.pointerId,points:[p]}
      setTraceReady(false)
      setVertices([p])
      setMessage('Hold and drag all the way around an area, then release to close the outline.')
      return
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    if(tool==='smart'){
      smartDrag.current={start:p,latest:p,pointerId:event.pointerId}
      setDragBox(null)
      return
    }
    saveHistory()
    painting.current=true
    brushPointer.current=event.pointerId
    lastPointer.current=p
    paintAlphaLine(alpha.current,photo.current,loaded.width,loaded.height,
      p.x,p.y,p.x,p.y,brushSize/2,operation==='restore')
    setMessage(operation==='restore'
      ? 'Keeping the brushed area in your original photograph. Drag over faces, trees, or objects to protect them.'
      : 'Painting this area into the night sky. Stars can appear wherever you clear the photograph.')
    scheduleDraw()
  }
  function pointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if(!loaded||saving)return
    if(event.pointerType==='touch'&&touchPoints.current.has(event.pointerId)){
      touchPoints.current.set(event.pointerId,{x:event.clientX,y:event.clientY})
      if(suppressTouchEdits.current){
        const gesture=pinch.current
        if(gesture&&touchPoints.current.size>=2){
          const [a,b]=[...touchPoints.current.values()]
          setView({zoom:clampMaskZoom(gesture.zoom*Math.hypot(a.x-b.x,a.y-b.y)/gesture.distance),
            anchor:{...gesture.anchor,clientX:(a.x+b.x)/2,clientY:(a.y+b.y)/2}})
        }
        return
      }
    }
    if(pan.current?.id===event.pointerId&&viewport.current){
      viewport.current.scrollLeft=pan.current.left+pan.current.x-event.clientX
      viewport.current.scrollTop=pan.current.top+pan.current.y-event.clientY
      return
    }
    const p=position(event)
    if(tool==='brush')setBrushCursor(p)
    const trace=freehandDrag.current
    if(tool==='polygon'&&trace&&trace.pointerId===event.pointerId){
      const points=appendFreehandPoint(trace.points,p,2,900)
      if(points!==trace.points){
        trace.points=points
        setVertices(points)
      }
      return
    }
    const drag=smartDrag.current
    if(tool==='smart'&&drag&&drag.pointerId===event.pointerId){
      drag.latest=p
      if(Math.hypot(p.x-drag.start.x,p.y-drag.start.y)<6){setDragBox(null);return}
      const left=Math.min(p.x,drag.start.x),right=Math.max(p.x,drag.start.x)
      const top=Math.min(p.y,drag.start.y),bottom=Math.max(p.y,drag.start.y)
      setDragBox({left:`${left/loaded.width*100}%`,top:`${top/loaded.height*100}%`,
        width:`${(right-left)/loaded.width*100}%`,height:`${(bottom-top)/loaded.height*100}%`})
      return
    }
    if(!painting.current||brushPointer.current!==event.pointerId||
       !alpha.current||!photo.current||!lastPointer.current)return
    paintAlphaLine(alpha.current,photo.current,loaded.width,loaded.height,
      lastPointer.current.x,lastPointer.current.y,p.x,p.y,brushSize/2,operation==='restore')
    lastPointer.current=p
    scheduleDraw()
  }
  function finishTouch(event:ReactPointerEvent<HTMLCanvasElement>){
    if(event.pointerType!=='touch')return false
    const suppressed=suppressTouchEdits.current
    touchPoints.current.delete(event.pointerId)
    if(touchPoints.current.size<2)pinch.current=null
    if(!touchPoints.current.size){
      suppressTouchEdits.current=false;touchBackup.current=null
    }
    return suppressed
  }
  function pointerEnd(event:ReactPointerEvent<HTMLCanvasElement>) {
    if(finishTouch(event))return
    if(pan.current?.id===event.pointerId){pan.current=null;return}
    if(saving)return
    const trace=freehandDrag.current
    if(tool==='polygon' && trace && trace.pointerId===event.pointerId){
      freehandDrag.current=null
      const outline=appendFreehandPoint(trace.points,position(event),2,900)
      if(isUsableFreehandArea(outline)){
        setVertices(outline)
        setTraceReady(true)
        setMessage('Outline closed. Select Add to sky or Keep as photo, then click inside the outline or use a button below.')
      }else{
        setVertices([])
        setTraceReady(false)
        setMessage('Trace a full closed area by holding and dragging. Make a larger loop around the part you want to change.')
      }
      return
    }
    if(tool==='smart'&&smartDrag.current&&loaded&&alpha.current&&photo.current){
      const drag=smartDrag.current
      if(event.pointerId!==drag.pointerId)return
      smartDrag.current=null
      setDragBox(null)
      const end=position(event),dx=Math.abs(end.x-drag.start.x),dy=Math.abs(end.y-drag.start.y)
      saveHistory()
      let changed:number
      if(Math.hypot(dx,dy)>=6){
        changed=smartRectangleCleanup(photo.current,alpha.current,loaded.width,loaded.height,
          {x0:drag.start.x,y0:drag.start.y,x1:end.x+1,y1:end.y+1},operation==='restore')
        setMessage(changed?
          `${changed.toLocaleString()} pixels ${operation==='restore'?'restored':'cleaned'} inside your rectangle.`:
          'No light sky pockets found in this area. Click a single patch or adjust the tolerance.')
      }else{
        const selection=colorRegion(photo.current,loaded.width,loaded.height,
          end.x,end.y,tolerance,contiguous)
        changed=changeRegionAlpha(alpha.current,selection,photo.current,operation==='restore')
        setMessage(changed?
          `${changed.toLocaleString()} pixels ${operation==='restore'?'restored':'cleaned'} in the selected region.`:
          'No change here. Try a different spot or adjust tolerance.')
      }
      scheduleDraw()
    }
    if(tool==='brush'&&painting.current&&brushPointer.current===event.pointerId&&
       loaded&&alpha.current&&photo.current&&lastPointer.current){
      const finalPoint=position(event)
      paintAlphaLine(alpha.current,photo.current,loaded.width,loaded.height,
        lastPointer.current.x,lastPointer.current.y,finalPoint.x,finalPoint.y,
        brushSize/2,operation==='restore')
      scheduleDraw()
    }
    painting.current=false
    brushPointer.current=null
    lastPointer.current=null
  }
  function pointerCancel(event?:ReactPointerEvent<HTMLCanvasElement>) {
    if(event&&finishTouch(event))return
    if(event&&event.pointerId!==smartDrag.current?.pointerId&&event.pointerId!==freehandDrag.current?.pointerId&&
      event.pointerId!==brushPointer.current&&event.pointerId!==pan.current?.id)return
    pan.current=null
    if(freehandDrag.current){
      freehandDrag.current=null
      setVertices([])
      setTraceReady(false)
    }
    smartDrag.current=null
    setDragBox(null)
    painting.current=false
    brushPointer.current=null
    lastPointer.current=null
    setBrushCursor(null)
  }
  function applyPolygon(restore=operation==='restore') {
    if (!loaded || !alpha.current || !photo.current || !traceReady || !isUsableFreehandArea(vertices)) return
    saveHistory()
    const changed = fillMaskPolygon(alpha.current, photo.current, loaded.width, loaded.height, vertices, restore)
    setMessage(changed
      ? `${changed.toLocaleString()} pixels ${restore?'kept in the original photograph':'added to the night sky'} inside your hand-traced selection. Undo is available.`
      : 'This selection was already set that way. Trace another area or try Undo.')
    setVertices([])
    setTraceReady(false)
    scheduleDraw()
  }
  function resetMask() {
    if (!automatic.current || !alpha.current) return
    saveHistory()
    alpha.current = new Uint8ClampedArray(initialAlpha.current ?? getAlpha(automatic.current))
    setVertices([])
    setTraceReady(false)
    setMessage('The original detected-sky selection is back. You can refine it again.')
    scheduleDraw()
  }
  function restoreOriginal() {
    if (!photo.current || !alpha.current) return
    saveHistory()
    alpha.current = getAlpha(photo.current)
    darknessRef.current=0;setDarkness(0)
    reflectionRef.current=0;setReflection(0)
    protectCenterRef.current=true;setProtectCenter(true)
    setVertices([])
    setTraceReady(false)
    setMessage('All of your original photo is visible again. Add chosen spots to the sky when ready.')
    scheduleDraw()
  }
  async function exportImage() {
    if (!loaded || !photo.current || !automatic.current || !alpha.current || saving) return
    setSaving(true)
    setError('')
    try {
      const output = document.createElement('canvas')
      output.width = loaded.width
      output.height = loaded.height
      const ctx = output.getContext('2d')
      if (!ctx) throw new Error('Could not export the edited mask.')
      const pixels = ctx.createImageData(loaded.width, loaded.height)
      const mask=new Uint8ClampedArray(alpha.current),strength=darknessRef.current
      const reflectionStrength=reflectionRef.current,protect=protectCenterRef.current
      pixels.data.set(darkenReflections(darkenHorizon(composeSkyCutout(photo.current, automatic.current, mask, loaded.width, loaded.height),
        mask,loaded.width,loaded.height,strength),mask,loaded.width,loaded.height,reflectionStrength,protect))
      ctx.putImageData(pixels, 0, 0)
      const blob = await new Promise<Blob>((resolve, reject) => {
        output.toBlob(value => value ? resolve(value) : reject(new Error('PNG export failed.')), 'image/png')
      })
      onApply(blob, mask, strength, reflectionStrength, protect)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not apply this mask.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="sky-mask-backdrop" onPointerDown={event => event.stopPropagation()}>
    <section role="dialog" aria-modal="true" aria-label="Edit your photo horizon and sky mask"
      className="sky-mask-dialog"
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); onClose() }
      }}>
      {onChapterNavigate&&<nav className="sky-mask-chapters" aria-label="Jump to another workshop chapter">
        {(['Photograph','Horizon','Moment','Your sky','Keepsake'] as const).map((label,index)=>
          <button type="button" key={label} aria-label={`Chapter ${index+1}: ${label}`}
            aria-current={index===1?'step':undefined}
            onClick={()=>onChapterNavigate(index as ChapterIndex)}>
            <span>{String(index+1).padStart(2,'0')}</span> {label}
          </button>)}
      </nav>}
      {chapterNotice&&<p className="sky-mask-chapter-notice" role="status">{chapterNotice}</p>}
      <header className="sky-mask-header">
        <div>
          <span className="sky-mask-eyebrow">Your photo · free local editing</span>
          <h2>Polish your photograph</h2>
          <p>Decide exactly what stays in your photograph and what becomes sky. Use Sky Spot Finder for automatic suggestions, Manual Sky Brush to paint either way, or Freehand Lasso for outlined regions.</p>
        </div>
        <button ref={closeButton} type="button" onClick={onClose} aria-label="Close sky editor">✕</button>
      </header>
      <div className="sky-mask-intro" role="status">
        {tool==='smart'
          ? '01 · Sky Spot Finder — click a likely sky pocket or drag a rectangle. The color-aware cleanup favors sky and leaves darker branches intact.'
          : tool==='brush'
            ? '02 · Manual Sky Brush — select Add to sky or Keep in photo, then click and drag to paint exactly where you want, even across dark trees, buildings or faces. The brush follows your choice, not AI detection.'
            : tool==='polygon'?'03 · Freehand Lasso — hold and drag a loop around any region. Release, choose Add to sky or Keep as photo, then click inside the outline to apply.':'04 · Pan — drag to move around the photo without editing it.'}
      </div>
      <div className="sky-mask-tools" aria-label="Sky mask editing tools"
        onPointerDown={onDismissPolishGuide}>
        <div className="sky-mask-tool-buttons" role="group" aria-label="Choose editing tool">
          {(['smart','brush','polygon','pan'] as const).map(item =>
            <button key={item} type="button" aria-pressed={tool === item} className={tool === item ? 'active' : ''}
              onClick={() => { setTool(item); setVertices([]);setTraceReady(false);
                setDragBox(null);setBrushCursor(null);freehandDrag.current=null }}>
              {item === 'smart' ? '✦ Sky Spot Finder' : item === 'brush' ? '◉ Manual Sky Brush' : item==='polygon'?'⬡ Freehand Lasso':'✥ Pan'}
            </button>)}
        </div>
        <div className="sky-mask-edit-row">
          <div className="sky-mask-tool-buttons sky-mask-actions" role="group" aria-label="Choose whether editing adds sky or keeps the original photo">
            <button type="button" className={operation==='remove'?'active':''}
              aria-pressed={operation==='remove'} onClick={()=>setOperation('remove')}>✦ Add to sky</button>
            <button type="button" className={operation==='restore'?'active':''}
              aria-pressed={operation==='restore'} onClick={()=>setOperation('restore')}>◎ Keep in photo</button>
          </div>
          <div className="sky-mask-tool-buttons sky-mask-quick-history" role="group" aria-label="Undo, redo, and restore photo mask">
            <button type="button" disabled={!undoCount} title="Undo last edit (Ctrl/Cmd+Z)"
              onClick={undo}>↶ Undo</button>
            <button type="button" disabled={!redoCount} title="Redo last edit (Ctrl/Cmd+Shift+Z)"
              onClick={redo}>↷ Redo</button>
            <button type="button" disabled={!loaded} title="Reapply the original automatically detected sky"
              onClick={resetMask}>Reset AI</button>
            <button type="button" disabled={!loaded} title="Show every part of the original photograph"
              onClick={restoreOriginal}>Restore original</button>
          </div>
        </div>
        {tool === 'smart' && <>
          <label>Tolerance <strong>{tolerance}</strong>
            <input type="range" min="0" max="100" value={tolerance}
              onChange={event => setTolerance(Number(event.target.value))}/>
          </label>
          <label className="sky-mask-check"><input type="checkbox" checked={contiguous}
            onChange={event => setContiguous(event.target.checked)}/> Connected pixels only</label>
        </>}
        {tool === 'brush' && <div className="sky-mask-brush-settings">
          <label htmlFor="sky-brush-size">Manual brush diameter <strong>{brushSize} px</strong></label>
          <input id="sky-brush-size" type="range" min="3" max="120" value={brushSize}
            onChange={event => setBrushSize(Number(event.target.value))}/>
          <small>{operation==='remove'?'Paint anywhere to replace those pixels with stars.':'Paint anywhere to protect or restore the original photo.'}</small>
        </div>}
        {tool === 'polygon' && <div className="sky-mask-polygon-buttons">
          <span>{traceReady?'Outline ready':freehandDrag.current?'Drawing outline…':'Hold and trace a closed loop'}</span>
          <button type="button" disabled={!traceReady} onClick={()=>applyPolygon(false)}>✦ Add traced area to sky</button>
          <button type="button" disabled={!traceReady} onClick={()=>applyPolygon(true)}>◎ Keep traced area in photo</button>
          <button type="button" disabled={!vertices.length}
            onClick={() => {setVertices([]);setTraceReady(false)}}>Clear outline</button>
        </div>}
      </div>
      <div className="sky-mask-workspace">
        <div className="sky-mask-preview-switch" role="group" aria-label="Mask preview mode">
          {(['overlay','cutout','night'] as const).map(item =>
            <button key={item} type="button" aria-pressed={preview === item}
              onClick={() => setPreview(item)} className={preview === item ? 'active' : ''}>
              {item === 'overlay' ? 'Mask overlay' : item === 'cutout' ? 'Transparency' : 'Night preview'}
            </button>)}
          <div className="sky-mask-zoom" role="group" aria-label="Photo zoom">
            <button type="button" aria-label="Zoom out" disabled={zoom<=.5} onClick={()=>zoomBy(1/1.25)}>−</button>
            <button type="button" title="Fit the entire photo" onClick={()=>setView({zoom:1,anchor:null})}>Fit</button>
            <output aria-live="polite">{Math.round(zoom*100)}%</output>
            <button type="button" aria-label="Zoom in" disabled={zoom>=4} onClick={()=>zoomBy(1.25)}>+</button>
          </div>
        </div>
        <div className="sky-mask-view-controls">
          <label className="sky-mask-horizon-tone">Horizon darkness
            <input type="range" min="0" max="100" value={darkness} disabled={!loaded||saving}
              onPointerDown={()=>{darknessGesture.current=true;darknessRecorded.current=false;setPreview('night')}}
              onPointerUp={()=>{darknessGesture.current=false;darknessRecorded.current=false}}
              onPointerCancel={()=>{darknessGesture.current=false;darknessRecorded.current=false}}
              onBlur={()=>{darknessGesture.current=false;darknessRecorded.current=false}}
              onChange={event=>{setPreview('night');changeDarkness(Number(event.target.value))}}/>
            <output>{darkness}%</output>
          </label>
          <div className="sky-mask-reflection-controls">
            <label className="sky-mask-horizon-tone">Reflection darkness
              <input type="range" min="0" max="100" value={reflection} disabled={!loaded||saving}
                onPointerDown={()=>{darknessGesture.current=true;darknessRecorded.current=false;setPreview('night')}}
                onPointerUp={()=>{darknessGesture.current=false;darknessRecorded.current=false}}
                onPointerCancel={()=>{darknessGesture.current=false;darknessRecorded.current=false}}
                onBlur={()=>{darknessGesture.current=false;darknessRecorded.current=false}}
                onChange={event=>{setPreview('night');changeReflection(Number(event.target.value))}}/>
              <output>{reflection}%</output>
            </label>
            <label className="sky-mask-protect-center" title="Softly protects the likely lower-center subject area, not the whole center of the photo">
              <input type="checkbox" checked={protectCenter} disabled={!loaded||saving||reflection===0}
                onChange={event=>toggleCenterProtection(event.target.checked)}/> Protect centered subject
            </label>
          </div>
          <small>Horizon softens bright edges; Reflection reduces bright areas below the skyline. Subject protection softly preserves the lower-center area; it does not detect people automatically. Pinch or Ctrl + scroll to zoom; use Pan to move.</small>
        </div>
        <div ref={viewport} className="sky-mask-canvas-scroll">
        <div className="sky-mask-canvas-stage" style={{width:Math.max(viewportSize.width,(imageWidth??0)+2),
          height:Math.max(viewportSize.height,(imageHeight??0)+2)}}>
        <div className={`sky-mask-canvas-shell sky-mask-${preview}${tool==='pan'?' is-panning':''}`}
          style={{ width:imageWidth??'100%' }}>
          {loaded ? <>
            <canvas ref={canvas} width={loaded.width} height={loaded.height}
              aria-label="Photo sky editor. Sky Spot Finder: click or drag a rectangle. Manual Sky Brush: paint any pixels to add to sky or keep in photograph. Freehand Lasso: draw an outline. Pinch or Ctrl plus scroll to zoom; Pan moves without editing."
              onPointerDown={pointerDown} onPointerMove={pointerMove}
              onPointerUp={pointerEnd} onPointerCancel={pointerCancel}
              onPointerLeave={()=>{if(!painting.current)setBrushCursor(null)}}
              onLostPointerCapture={pointerCancel}/>
            {dragBox && <div className="sky-mask-smart-rect" style={dragBox} aria-hidden="true"/>}
            {tool==='brush'&&brushCursor&&loaded&&<div
              className={`sky-mask-brush-cursor ${operation==='remove'?'is-sky':'is-photo'}`}
              style={{left:`${brushCursor.x/loaded.width*100}%`,
                top:`${brushCursor.y/loaded.height*100}%`,
                width:`${brushSize/loaded.width*100}%`}}
              aria-hidden="true"/>}
            {showPolishGuide && tool==='smart' && !dragBox && <div
              className="sky-mask-gesture-guide" aria-hidden="true">
              <div className="sky-mask-gesture-tap"/>
              <div className="sky-mask-gesture-sweep"/>
              <div className="sky-mask-gesture-hand">
                <svg viewBox="0 0 32 39" width="31" height="38" aria-hidden="true">
                  <path d="M5 2v24l6.4-5.5 5.2 13.7 6.6-3.1-5.4-12.9 9.6.6Z"
                    fill="#fff6dc" stroke="#092638" strokeWidth="1.9"
                    strokeLinejoin="round"/>
                </svg>
              </div>
              <div className="sky-mask-gesture-copy">
                <strong>A little polish makes the difference</strong>
                <span><b>Click</b> a bright sky patch to clean it.</span>
                <span><b>Drag</b> to sweep multiple gaps. Use Restore for details.</span>
              </div>
            </div>}
            {tool === 'polygon' && vertices.length > 0 &&
              <svg className="sky-mask-polygon-overlay" viewBox={`0 0 ${loaded.width} ${loaded.height}`}
                preserveAspectRatio="none" aria-hidden="true">
                {traceReady
                  ? <polygon points={vertices.map(p=>`${p.x},${p.y}`).join(' ')}
                      fill="rgba(49,211,233,.18)" stroke="#ffe0a3"
                      strokeWidth={Math.max(2,loaded.width/700)} strokeDasharray="9 6"/>
                  : <polyline points={vertices.map(p=>`${p.x},${p.y}`).join(' ')}
                      fill="none" stroke="#ffe0a3" strokeWidth={Math.max(2,loaded.width/700)}
                      strokeDasharray="9 6"/>}
              </svg>}
          </> : <div className="sky-mask-loading" role="status">{error || 'Preparing full-resolution photo…'}</div>}
        </div>
        </div>
        </div>
        <div className="sky-mask-under-preview" role="status">{message}</div>
        {showPolishGuide && <button type="button"
          className="sky-mask-dismiss-hint" onClick={()=>onDismissPolishGuide?.()}>
          Got it — start polishing
        </button>}
        <small className="sky-mask-disclosure">Cyan means sky: stars can appear there. Manual Sky Brush paints precisely into whichever mode you choose, without AI restrictions. Sky Spot Finder remains automatic. Use Undo, Redo, Reset AI or Restore original beside the two painting modes.</small>
      </div>
      {error && <p className="sky-mask-error" role="alert">{error}</p>}
      <footer className="sky-mask-footer">
        <p className="sky-mask-footer-tip">Changes stay local until you save. Your original photograph is preserved.</p>
        <div className="sky-mask-save">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="button" className="sky-mask-primary" disabled={!loaded || saving}
            onClick={() => { void exportImage() }}>{saving ? 'Preparing…' : 'Save my sky & continue'}</button>
        </div>
      </footer>
    </section>
  </div>
}
