import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { hasTransparentSky, maskWhiteSkyPixels } from '../skyCutout'
import {
  changeRegionAlpha, colorRegion, composeSkyCutout, fillMaskPolygon,
  getAlpha, maskWorkingDimensions, paintAlphaLine,
  appendFreehandPoint, isUsableFreehandArea, pointInMaskPolygon,
  fitMaskView, clampMaskZoom, clampHorizonDarkness, darkenHorizon, darkenReflections,
  emptySubjectMask, encodeSubjectMask, decodeSubjectMask, paintSubjectLine, fillSubjectPolygon, applySubjectProtection,
} from '../skyMaskMath'
import type { MaskPoint, SubjectMask } from '../skyMaskMath'
import { detectWorkshopSubjects } from '../skyBlend'
import { resampleSkyAlpha } from '../skyWorkshopMath'
import type { SkyAlphaMask } from '../skyWorkshopMath'
import { smartRectangleCleanup } from '../skyWorkshopMask'
import type { ChapterIndex } from '../workshopNavigation'
import './SkyMaskEditor.css'
import { StudioToolIcon } from './StudioToolIcon'
import { PolishOptions } from './PolishOptions'
import type { RelightStyle } from '../relighting'

type Tool = 'smart' | 'brush' | 'polygon' | 'pan'
type Preview = 'overlay' | 'cutout' | 'night' | 'protection'
type PolishPhase = 'rough'|'refine'|'protect'|'light'
const PHASES:readonly {id:PolishPhase;label:string;title:string;hint:string;next:string}[]=[
  {id:'rough',label:'Find the sky',title:'Paint where the sky is.',hint:'Use the big brush to cover the sky in blue. It does not need to be perfect yet.',next:'Sky marked — next'},
  {id:'refine',label:'Clean edges',title:'Clean up the edges.',hint:'Use a smaller brush, tap a patch, or trace an outline. Erase blue from trees, people and land.',next:'Edges finished — next'},
  {id:'protect',label:'Protect subjects',title:'Keep important parts bright.',hint:'Optional: mark people or objects in green to protect them from both darkness sliders.',next:'Continue to lighting'},
  {id:'light',label:'Match lighting',title:'Make your photo feel like night.',hint:'Darken bright edges and reflections. Protected areas stay brighter.',next:'Finish polishing'},
]
const brushDiameter=(width:number,phase:PolishPhase)=>Math.max(8,Math.round(width*(phase==='rough' ? .075 : phase==='protect' ? .045 : .012)))
type Props = {
  file: File
  relightingStyle?: RelightStyle
  initialRelightOpen?: boolean
  onUseRelit: (blob:Blob,style:RelightStyle)=>Promise<void>
  onRestoreOriginal: ()=>Promise<void>
  initialMask?: Uint8ClampedArray | null
  initialDarkness?: number
  initialReflection?: number
  initialProtectCenter?: boolean
  initialSubjectMask?: string
  detectedMask?: SkyAlphaMask | null
  showPolishGuide?: boolean
  onDismissPolishGuide?: () => void
  onApply: (png: Blob, alpha: Uint8ClampedArray, darkness:number, reflection:number, protectCenter:boolean, subjectMask:string) => void
  onClose: () => void
  onChapterNavigate?: (chapter: ChapterIndex) => void
  chapterNotice?: string | null
}
type LoadedPhoto = { width: number; height: number; startingSky:'ai'|'saved'|'existing'|'none'; hasDetectedSky:boolean }
type HistoryEntry={mask:Uint8ClampedArray;darkness:number;reflection:number;protectCenter:boolean;subject:SubjectMask|null}
type ViewAnchor={x:number;y:number;clientX:number;clientY:number}
type TouchPoint={x:number;y:number}
type Pinch={distance:number;zoom:number;anchor:ViewAnchor}
type TouchBackup={entry:HistoryEntry;past:HistoryEntry[];future:HistoryEntry[];vertices:MaskPoint[];traceReady:boolean}
const MAX_HISTORY = 12

/** Photo and its undo history stay in this browser tab; no upload or image service. */
export function SkyMaskEditor({
  file, relightingStyle, initialRelightOpen=false, onUseRelit, onRestoreOriginal, initialMask, initialDarkness=0, initialReflection=0, initialProtectCenter=false, initialSubjectMask='', detectedMask, showPolishGuide = false,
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
  const subjectRef=useRef<SubjectMask|null>(null)
  const aiVersion=useRef(0)
  const aiBusyRef=useRef(false)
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
  const [tool, setTool] = useState<Tool>('brush')
  const [dragBox,setDragBox] = useState<{left:string;top:string;width:string;height:string}|null>(null)
  const [operation, setOperation] = useState<'remove' | 'restore'>('remove')
  const [preview, setPreview] = useState<Preview>('overlay')
  const [view,setView]=useState<{zoom:number;anchor:ViewAnchor|null}>({zoom:1,anchor:null})
  const [viewportSize,setViewportSize]=useState({width:320,height:240})
  const [darkness,setDarkness]=useState(clampHorizonDarkness(initialDarkness))
  const [reflection,setReflection]=useState(clampHorizonDarkness(initialReflection))
  const [protectCenter,setProtectCenter]=useState(initialProtectCenter)
  const [editProtection,setEditProtection]=useState(false)
  const [polishPhase,setPolishPhase]=useState<PolishPhase>('rough')
  const [showRelight,setShowRelight]=useState(initialRelightOpen)
  const [showAdvanced,setShowAdvanced]=useState(false)
  const [showChapters,setShowChapters]=useState(false)
  const phaseIndex=PHASES.findIndex(phase=>phase.id===polishPhase)
  const phase=PHASES[phaseIndex]
  const startingSky=loaded?.startingSky
  const firstTitle=startingSky==='ai'?'Check the sky we found.':startingSky==='saved'?'Review your saved sky.':startingSky==='existing'?'Check the highlighted sky.':phase.title
  const firstHint=startingSky==='ai'?'AI gave you a head start by marking the sky in light blue. Brush over missing sky or erase blue from the photo.':startingSky==='saved'?'Your previous sky selection is restored in light blue. Add or erase areas if needed.':startingSky==='existing'?'Light blue shows the starting sky selection. Add missing sky or erase areas you want to keep.': 'Paint the part of your photo where stars should appear. It does not need to be perfect yet.'
  const [aiBusy,setAiBusy]=useState(false)
  const [protectionRevision,setProtectionRevision]=useState(0)
  const zoom=view.zoom
  const fit=loaded?fitMaskView(loaded.width,loaded.height,viewportSize.width,viewportSize.height):null
  const imageWidth=fit?fit.width*zoom:undefined
  const imageHeight=fit?fit.height*zoom:undefined
  const [tolerance, setTolerance] = useState(22)
  const [contiguous, setContiguous] = useState(true)
  const [brushSize, setBrushSize] = useState(100)
  const [brushCursor,setBrushCursor] = useState<MaskPoint|null>(null)
  const [vertices, setVertices] = useState<MaskPoint[]>([])
  const [traceReady,setTraceReady]=useState(false)
  const [undoCount, setUndoCount] = useState(0)
  const [redoCount, setRedoCount] = useState(0)
  const [message, setMessage] = useState('Blue marks your selected sky. Drag the brush over any missed sky.')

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
        const hasSavedMask=initialMask?.length===width*height
        const selected=hasSavedMask&&initialMask
          ? new Uint8ClampedArray(initialMask)
          : detectedMask ? resampleSkyAlpha(detectedMask, width, height) : getAlpha(prepared)
        alpha.current=selected
        initialAlpha.current = new Uint8ClampedArray(selected)
        // A detector can return a valid but completely empty sky mask.
        // Label the actual starting selection, not merely the presence of an AI result.
        const startingSky=selected.some(value=>value<255)
          ? hasSavedMask?'saved':detectedMask?'ai':'existing'
          : 'none'
        const hasDetectedSky=detectedMask?.alpha.some(value=>value<255)??false
        past.current = []
        future.current = []
        darknessRef.current=clampHorizonDarkness(initialDarkness)
        setDarkness(darknessRef.current)
        reflectionRef.current=clampHorizonDarkness(initialReflection);setReflection(reflectionRef.current)
        subjectRef.current=decodeSubjectMask(initialSubjectMask,width,height)
        protectCenterRef.current=initialProtectCenter&&!initialSubjectMask;setProtectCenter(protectCenterRef.current)
        setUndoCount(0);setRedoCount(0)
        setBrushSize(brushDiameter(width,'rough'))
        setMessage(startingSky==='ai'?'AI has already marked some sky. Add or erase any areas that need changing.':startingSky==='saved'?'Your previous selection is ready to edit.':startingSky==='existing'?'Review the highlighted areas.':'Paint the sky in light blue to get started.')
        if (!cancelled) setLoaded({ width, height, startingSky, hasDetectedSky })
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not open this photo.')
      } finally {
        bitmap?.close()
      }
    }
    void load()
    return () => {
      cancelled = true
      aiVersion.current++;aiBusyRef.current=false
      document.body.style.overflow = oldOverflow
      if (redrawFrame.current !== null) {
        cancelAnimationFrame(redrawFrame.current);redrawFrame.current=null
      }
    }
  }, [file, initialMask, initialDarkness, initialReflection, initialProtectCenter, initialSubjectMask, detectedMask])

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
      const toned=applySubjectProtection(original,darkenReflections(darkenHorizon(original,mask,loaded.width,loaded.height,darknessRef.current),
        mask,loaded.width,loaded.height,reflectionRef.current,protectCenterRef.current),mask,loaded.width,loaded.height,subjectRef.current)
      for (let i=0; i<mask.length; i++) {
        const j=i*4
        const hidden = 1 - mask[i] / 255
        output.data[j] = Math.round(toned[j] * (1 - hidden*.58) + 101 * hidden*.58)
        output.data[j+1] = Math.round(toned[j+1] * (1 - hidden*.58) + 213 * hidden*.58)
        output.data[j+2] = Math.round(toned[j+2] * (1 - hidden*.58) + 255 * hidden*.58)
        output.data[j+3] = 255
      }
    } else {
      const base=composeSkyCutout(original,auto,mask,loaded.width,loaded.height)
      const toned=darkenReflections(darkenHorizon(base,mask,loaded.width,loaded.height,darknessRef.current),
        mask,loaded.width,loaded.height,reflectionRef.current,protectCenterRef.current)
      output.data.set(applySubjectProtection(base,toned,mask,loaded.width,loaded.height,subjectRef.current,preview==='protection'))
    }
    ctx.putImageData(output, 0, 0)
  }, [loaded, preview])

  useEffect(() => {
    // A queued overlay frame must not overwrite the newly selected night preview.
    if(redrawFrame.current!==null){
      cancelAnimationFrame(redrawFrame.current);redrawFrame.current=null
    }
    draw()
  }, [draw,protectionRevision])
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

  function copySubject():SubjectMask|null{
    const p=subjectRef.current
    return p?{width:p.width,height:p.height,data:new Uint8ClampedArray(p.data)}:null
  }
  function saveHistory() {
    if (!alpha.current) return
    past.current.push({mask:new Uint8ClampedArray(alpha.current),darkness:darknessRef.current,reflection:reflectionRef.current,protectCenter:protectCenterRef.current,subject:copySubject()})
    if (past.current.length > MAX_HISTORY) past.current.shift()
    future.current = []
    setUndoCount(past.current.length)
    setRedoCount(0)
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
  function undo() {
    if(saving||aiBusyRef.current||suppressTouchEdits.current)return
    pointerCancel()
    const previous = past.current.pop()
    if (!previous || !alpha.current) return
    future.current.push({mask:alpha.current,darkness:darknessRef.current,reflection:reflectionRef.current,protectCenter:protectCenterRef.current,subject:copySubject()})
    alpha.current = previous.mask
    darknessRef.current=previous.darkness;setDarkness(previous.darkness)
    reflectionRef.current=previous.reflection;setReflection(previous.reflection)
    protectCenterRef.current=previous.protectCenter;setProtectCenter(previous.protectCenter)
    subjectRef.current=previous.subject
    setUndoCount(past.current.length)
    setRedoCount(future.current.length)
    setVertices([])
    setTraceReady(false)
    scheduleDraw()
  }
  function redo() {
    if(saving||aiBusyRef.current||suppressTouchEdits.current)return
    pointerCancel()
    const next = future.current.pop()
    if (!next || !alpha.current) return
    past.current.push({mask:alpha.current,darkness:darknessRef.current,reflection:reflectionRef.current,protectCenter:protectCenterRef.current,subject:copySubject()})
    alpha.current = next.mask
    darknessRef.current=next.darkness;setDarkness(next.darkness)
    reflectionRef.current=next.reflection;setReflection(next.reflection)
    protectCenterRef.current=next.protectCenter;setProtectCenter(next.protectCenter)
    subjectRef.current=next.subject
    setUndoCount(past.current.length)
    setRedoCount(future.current.length)
    setVertices([])
    setTraceReady(false)
    scheduleDraw()
  }

  function changeDarkness(value:number){
    const next=clampHorizonDarkness(value)
    if(saving||aiBusyRef.current||next===darknessRef.current)return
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
    if(saving||aiBusyRef.current||next===reflectionRef.current)return
    if(!darknessGesture.current||!darknessRecorded.current){
      saveHistory();darknessRecorded.current=true
    }
    reflectionRef.current=next;setReflection(next)
    scheduleDraw()
  }
  function disableLegacyProtection(){
    protectCenterRef.current=false;setProtectCenter(false)
  }
  function changePolishPhase(next:PolishPhase){
    if(!loaded||saving||aiBusyRef.current)return
    if(traceReady&&tool==='polygon'&&!window.confirm('Your outline has not been applied. Move on without applying it?'))return
    pointerCancel();setVertices([]);setTraceReady(false)
    setEditProtection(next==='protect')
    setPolishPhase(next);setTool(next==='light'?'pan':'brush')
    setOperation(next==='protect'?'restore':'remove')
    setBrushSize(brushDiameter(loaded.width,next))
    setPreview(next==='protect'?'protection':next==='light'?'night':'overlay')
    setShowAdvanced(false);onDismissPolishGuide?.()
    setMessage(next==='rough'?'Blue marks where the stars will appear.':next==='refine'?'Remove blue from details you want to keep.':next==='protect'?'Green areas stay brighter. You can skip this step.':'Move the sliders and compare the result.')
  }
  function chooseTool(next:Tool,action:'remove'|'restore'=editProtection?'restore':'remove'){
    if(saving||aiBusyRef.current)return
    pointerCancel();setVertices([]);setTraceReady(false)
    setTool(next);setOperation(action)
    if(next!=='pan')setPreview(editProtection?'protection':'overlay')
    onDismissPolishGuide?.()
  }
  function selectAutomaticSky(){
    if(!loaded||!loaded.hasDetectedSky||!detectedMask||!alpha.current||saving||aiBusyRef.current)return
    saveHistory()
    alpha.current=resampleSkyAlpha(detectedMask,loaded.width,loaded.height)
    setVertices([]);setTraceReady(false);setPreview('overlay')
    setMessage('Automatic sky selected. Paint any missing areas in blue.');scheduleDraw()
  }
  async function detectSubjects(){
    if(!loaded||saving||aiBusyRef.current)return
    const version=++aiVersion.current
    pointerCancel();setVertices([]);setTraceReady(false)
    aiBusyRef.current=true;setAiBusy(true);setPreview('protection')
    setMessage('Finding people and animals locally in your browser…')
    try{
      const found=await detectWorkshopSubjects(file,loaded.width,loaded.height)
      if(version!==aiVersion.current)return
      if(!found.data.some(Boolean)){
        setMessage('No people or animals were found. Use the protection brush or lasso.')
        return
      }
      saveHistory()
      // Add AI selection without discarding hand-painted protection.
      const existing=subjectRef.current
      if(existing&&existing.data.length===found.data.length)
        for(let i=0;i<found.data.length;i++)found.data[i]=Math.max(found.data[i],existing.data[i])
      subjectRef.current=found;disableLegacyProtection()
      setProtectionRevision(v=>v+1)
      setMessage('AI selection added. Check the green outline, then refine with brush or lasso.')
    }catch{
      if(version===aiVersion.current)setMessage('AI detection could not run. Use the brush or lasso instead.')
    }finally{
      if(version===aiVersion.current){aiBusyRef.current=false;setAiBusy(false)}
    }
  }
  function clearProtection(){
    if(!loaded||saving||aiBusyRef.current)return
    saveHistory();disableLegacyProtection()
    subjectRef.current=emptySubjectMask(loaded.width,loaded.height)
    setMessage('Subject protection cleared. Undo is available.');scheduleDraw()
  }
  function paintEdit(a:MaskPoint,b:MaskPoint){
    if(!loaded||!alpha.current||!photo.current)return
    if(editProtection){
      if(!subjectRef.current)return
      disableLegacyProtection()
      paintSubjectLine(subjectRef.current,loaded.width,loaded.height,a,b,brushSize/2,operation==='restore')
    }else paintAlphaLine(alpha.current,photo.current,loaded.width,loaded.height,
      a.x,a.y,b.x,b.y,brushSize/2,operation==='restore')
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
    if (event.button !== 0 || !loaded || !alpha.current || !photo.current || saving || aiBusyRef.current) return
    event.preventDefault()
    onDismissPolishGuide?.()
    if(event.pointerType==='touch'){
      event.currentTarget.setPointerCapture(event.pointerId)
      if(!touchPoints.current.size){
        touchBackup.current={entry:{mask:new Uint8ClampedArray(alpha.current),darkness:darknessRef.current,reflection:reflectionRef.current,protectCenter:protectCenterRef.current,subject:copySubject()},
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
            subjectRef.current=backup.entry.subject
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
    if(editProtection)setPreview('protection')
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
    paintEdit(p,p)
    setMessage(editProtection?(operation==='restore'?'Painting protected areas.':'Erasing protection.'):operation==='restore'
      ? 'Keeping the brushed area in your original photograph. Drag over faces, trees, or objects to protect them.'
      : 'Painting this area into the night sky. Stars can appear wherever you clear the photograph.')
    scheduleDraw()
  }
  function pointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if(!loaded||saving||aiBusyRef.current)return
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
    paintEdit(lastPointer.current,p)
    lastPointer.current=p
    scheduleDraw()
  }
  function pointerEnd(event:ReactPointerEvent<HTMLCanvasElement>) {
    if(finishTouch(event))return
    if(pan.current?.id===event.pointerId){pan.current=null;return}
    if(saving||aiBusyRef.current)return
    const trace=freehandDrag.current
    if(tool==='polygon' && trace && trace.pointerId===event.pointerId){
      freehandDrag.current=null
      const outline=appendFreehandPoint(trace.points,position(event),2,900)
      if(isUsableFreehandArea(outline)){
        setVertices(outline)
        setTraceReady(true)
        setMessage(editProtection?'Outline closed. Choose Protect area or Remove protection.':'Outline closed. Select Add to sky or Keep as photo, then click inside the outline or use a button below.')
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
      paintEdit(lastPointer.current,finalPoint)
      scheduleDraw()
    }
    painting.current=false
    brushPointer.current=null
    lastPointer.current=null
  }
  function applyPolygon(restore=operation==='restore') {
    if (saving||aiBusyRef.current||!loaded || !alpha.current || !photo.current || !traceReady || !isUsableFreehandArea(vertices)) return
    saveHistory()
    if(editProtection){
      if(!subjectRef.current)return
      disableLegacyProtection()
      const changed=fillSubjectPolygon(subjectRef.current,loaded.width,loaded.height,vertices,restore)
      setMessage(changed?'Protection updated. Undo is available.':'No protection changed.')
      setVertices([]);setTraceReady(false);scheduleDraw();return
    }
    const changed = fillMaskPolygon(alpha.current, photo.current, loaded.width, loaded.height, vertices, restore)
    setMessage(changed
      ? `${changed.toLocaleString()} pixels ${restore?'kept in the original photograph':'added to the night sky'} inside your hand-traced selection. Undo is available.`
      : 'This selection was already set that way. Trace another area or try Undo.')
    setVertices([])
    setTraceReady(false)
    scheduleDraw()
  }
  function resetMask() {
    if (saving||aiBusyRef.current||!automatic.current || !alpha.current) return
    saveHistory()
    alpha.current = new Uint8ClampedArray(initialAlpha.current ?? getAlpha(automatic.current))
    setVertices([])
    setTraceReady(false)
    setMessage('The original detected-sky selection is back. You can refine it again.')
    scheduleDraw()
  }
  function restoreOriginal() {
    if (saving||aiBusyRef.current||!photo.current || !alpha.current) return
    saveHistory()
    alpha.current = getAlpha(photo.current)
    darknessRef.current=0;setDarkness(0)
    reflectionRef.current=0;setReflection(0)
    disableLegacyProtection()
    if(loaded)subjectRef.current=emptySubjectMask(loaded.width,loaded.height)
    setVertices([])
    setTraceReady(false)
    setMessage('All of your original photo is visible again. Add chosen spots to the sky when ready.')
    scheduleDraw()
  }
  async function exportImage() {
    if (!loaded || !photo.current || !automatic.current || !alpha.current || saving || aiBusyRef.current) return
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
      const subject=copySubject(),subjectEncoded=subject?encodeSubjectMask(subject):''
      const base=composeSkyCutout(photo.current,automatic.current,mask,loaded.width,loaded.height)
      const toned=darkenReflections(darkenHorizon(base,mask,loaded.width,loaded.height,strength),
        mask,loaded.width,loaded.height,reflectionStrength,protect)
      pixels.data.set(applySubjectProtection(base,toned,mask,loaded.width,loaded.height,subject))
      ctx.putImageData(pixels, 0, 0)
      const blob = await new Promise<Blob>((resolve, reject) => {
        output.toBlob(value => value ? resolve(value) : reject(new Error('PNG export failed.')), 'image/png')
      })
      onApply(blob, mask, strength, reflectionStrength, protect, subjectEncoded)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not apply this mask.')
    } finally {
      setSaving(false)
    }
  }

  const busy=saving||aiBusy||!loaded
  function canLeaveEditor(){
    return !saving&&!aiBusyRef.current&&(!(undoCount>0||redoCount>0||traceReady)||
      window.confirm('Leave without applying your photo edits? Your last saved photograph will be kept.'))
  }
  function closeEditor(){
    if(canLeaveEditor())onClose()
  }
  function finishCurrentSky(){
    if(busy)return
    if(traceReady&&!window.confirm('Your outline is not applied. Finish without applying it?'))return
    if(!alpha.current?.some(value=>value<110)){
      setError('Mark some sky in blue first, or return to the composition choices and select a sky above your photo.')
      return
    }
    void exportImage()
  }
  const marking=polishPhase!=='light'
  const erasing=editProtection?operation==='remove':operation==='restore'
  const defaultPaint=editProtection?'restore':'remove'
  const erasePaint=editProtection?'remove':'restore'
  const maxBrush=Math.max(120,Math.round((loaded?.width??1200)*.25))
  function nextPhase(){
    if(phaseIndex===PHASES.length-1){finishCurrentSky();return}
    changePolishPhase(PHASES[phaseIndex+1].id)
  }
  // Render outside the animated workshop ancestor: fixed means the actual
  // browser viewport, never a transformed or scrolled parent container.
  return createPortal(<div className="sky-mask-backdrop sky-mask-guided" onPointerDown={event=>event.stopPropagation()}>
    <section role="dialog" aria-modal="true" aria-label="Photo polishing studio" className="sky-mask-dialog"
      onKeyDown={event=>{
        if(event.key==='Tab'){
          const focusable=Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])'
          )).filter(node=>node.tabIndex>=0&&node.getClientRects().length>0&&!node.closest('[hidden],[inert]')&&window.getComputedStyle(node).visibility!=='hidden')
          const first=focusable[0],last=focusable[focusable.length-1]
          if(first&&last){
            const current=document.activeElement
            if(event.shiftKey&&(current===first||!focusable.includes(current as HTMLElement))){
              event.preventDefault();last.focus()
            }else if(!event.shiftKey&&(current===last||!focusable.includes(current as HTMLElement))){
              event.preventDefault();first.focus()
            }
          }else event.preventDefault()
        }
        if(event.key==='Escape'){
          event.preventDefault();event.stopPropagation()
          if(showRelight)setShowRelight(false)
          else if(showAdvanced)setShowAdvanced(false)
          else if(showChapters)setShowChapters(false)
          else closeEditor()
        }
      }}>
      <header className="sky-mask-guided-header">
        <div className="sky-mask-guided-top">
          <span className="sky-mask-guided-brand"><StudioToolIcon name="aperture"/> PHOTO STUDIO</span>
          <nav className="sky-mask-guided-steps" aria-label="Photo polishing steps">
            {PHASES.map((step,index)=><button key={step.id} type="button" aria-current={step.id===polishPhase?'step':undefined}
              className={index<phaseIndex?'is-complete':''} disabled={busy||index>phaseIndex}
              onClick={()=>changePolishPhase(step.id)} aria-label={'Step '+(index+1)+': '+step.label}>
              <span>{index<phaseIndex?<StudioToolIcon name="check"/>:index+1}</span><b>{step.label}</b>
            </button>)}
          </nav>
          <div className="sky-mask-guided-header-actions">
            {onChapterNavigate&&<button type="button" aria-label="Workshop chapters" aria-expanded={showChapters} onClick={()=>{setShowChapters(v=>!v);setShowAdvanced(false);setShowRelight(false)}}><StudioToolIcon name="chapters"/> Chapters</button>}
            <button ref={closeButton} type="button" onClick={closeEditor} disabled={saving||aiBusy} aria-label="Close sky editor"><StudioToolIcon name="close"/></button>
          </div>
        </div>
        <div className="sky-mask-guided-instruction">
          <div><h2>{polishPhase==='rough'?firstTitle:phase.title}</h2><p>{polishPhase==='rough'?firstHint:phase.hint}</p></div>
          <span className="sky-mask-step-count">STEP {phaseIndex+1} OF {PHASES.length}</span>
        </div>
      </header>
      <main className="sky-mask-workspace sky-mask-guided-workspace">
        <div className="sky-mask-canvas-topline">
          <div className="sky-mask-canvas-key" role="group" aria-label="Photo color key">
            {preview==='overlay'?<>
              <span className="sky-mask-canvas-legend"><i/> Light blue = selected sky</span>
              <span className="sky-mask-canvas-legend"><i className="is-clear"/> Normal photo = kept</span>
            </>:<span className="sky-mask-canvas-legend"><i className={preview==='protection'?'is-green':'is-night'}/>{preview==='protection'?'Green = protected':preview==='night'?'Night preview':'Transparent sky'}</span>}
          </div>
          <div className="sky-mask-zoom" role="group" aria-label="Photo zoom">
            <button type="button" aria-label="Pan photo" title="Pan photo" aria-pressed={tool==='pan'} className={tool==='pan'?'active':''} disabled={busy} onClick={()=>chooseTool('pan')}><StudioToolIcon name="hand"/> Pan</button>
            <button type="button" aria-label="Zoom out" disabled={zoom<=.5||busy} onClick={()=>zoomBy(1/1.25)}><StudioToolIcon name="minus"/></button>
            <button type="button" title="Fit the entire photo" onClick={()=>setView({zoom:1,anchor:null})}><StudioToolIcon name="fit"/> Fit</button>
            <output aria-live="polite">{Math.round(zoom*100)}%</output>
            <button type="button" aria-label="Zoom in" disabled={zoom>=4||busy} onClick={()=>zoomBy(1.25)}><StudioToolIcon name="plus"/></button>
          </div>
        </div>
        <div ref={viewport} className="sky-mask-canvas-scroll">
        <div className="sky-mask-canvas-stage" style={{width:Math.max(viewportSize.width,(imageWidth??0)+2),
          height:Math.max(viewportSize.height,(imageHeight??0)+2)}}>
        <div className={`sky-mask-canvas-shell sky-mask-${preview==='protection'?'night':preview}${tool==='pan'?' is-panning':''}`}
          style={{ width:imageWidth??'100%' }}>
          {loaded ? <>
            <canvas ref={canvas} width={loaded.width} height={loaded.height}
              aria-label={editProtection?'Subject protection editor. Brush or lasso to protect brightness, without editing the sky. Pinch or Ctrl plus scroll to zoom.':'Photo sky editor. Sky Spot Finder: click or drag a rectangle. Manual Sky Brush: paint any pixels to add to sky or keep in photograph. Freehand Lasso: draw an outline. Pinch or Ctrl plus scroll to zoom; Pan moves without editing.'}
              onPointerDown={pointerDown} onPointerMove={pointerMove}
              onPointerUp={pointerEnd} onPointerCancel={pointerCancel}
              onPointerLeave={()=>{if(!painting.current)setBrushCursor(null)}}
              onLostPointerCapture={pointerCancel}/>
            {dragBox && <div className="sky-mask-smart-rect" style={dragBox} aria-hidden="true"/>}
            {tool==='brush'&&brushCursor&&loaded&&<div
              className={`sky-mask-brush-cursor ${editProtection?(operation==='restore'?'is-protection':'is-photo'):operation==='remove'?'is-sky':'is-photo'}`}
              style={{left:`${brushCursor.x/loaded.width*100}%`,
                top:`${brushCursor.y/loaded.height*100}%`,
                width:`${brushSize/loaded.width*100}%`}}
              aria-hidden="true"/>}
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

        {chapterNotice&&<p className="sky-mask-guided-notice" role="status">{chapterNotice}</p>}
        {showPolishGuide&&polishPhase==='rough'&&<div className="sky-mask-brush-hint" aria-hidden="true"><span>◉</span> Click and drag on the photo to paint.</div>}
        {error&&<p className="sky-mask-guided-error" role="alert">{error}</p>}
        {showChapters&&onChapterNavigate&&<div className="sky-mask-floating-panel sky-mask-chapter-panel">
          <div className="sky-mask-panel-heading"><strong>Workshop chapters</strong><button type="button" aria-label="Close chapters" onClick={()=>setShowChapters(false)}><StudioToolIcon name="close"/></button></div>
          <nav className="sky-mask-chapters" aria-label="Jump to another workshop chapter">
            {(['Photograph','Horizon','Moment','Your sky','Keepsake'] as const).map((label,index)=><button type="button" key={label} aria-label={'Chapter '+(index+1)+': '+label} aria-current={index===1?'step':undefined} onClick={()=>{if(index===1){setShowChapters(false);return}if(canLeaveEditor()){setShowChapters(false);onChapterNavigate(index as ChapterIndex)}}}><span>{index+1}</span>{label}</button>)}
          </nav>
        </div>}
        {showRelight&&<div className="sky-mask-floating-panel sky-mask-ai-panel" role="region" aria-label="Optional AI relighting">
          <div className="sky-mask-panel-heading"><strong>Optional AI night relighting</strong><button type="button" aria-label="Close AI relighting" onClick={()=>setShowRelight(false)}><StudioToolIcon name="close"/></button></div>
          <PolishOptions file={file} relightingStyle={relightingStyle} initialExpanded={true} onUseResult={onUseRelit} onRestoreOriginal={onRestoreOriginal}/>
        </div>}
        {showAdvanced&&<div className="sky-mask-floating-panel sky-mask-advanced-panel" role="region" aria-label="Advanced editing options">
          <div className="sky-mask-panel-heading"><strong>Advanced options</strong><button type="button" aria-label="Close advanced options" onClick={()=>setShowAdvanced(false)}><StudioToolIcon name="close"/></button></div>
          {polishPhase==='refine'&&<div className="sky-mask-advanced-settings">
            <label>Color tolerance <strong>{tolerance}</strong><input type="range" min="0" max="100" value={tolerance} onChange={event=>setTolerance(Number(event.target.value))}/></label>
            <label><input type="checkbox" checked={contiguous} onChange={event=>setContiguous(event.target.checked)}/> Connected pixels only</label>
          </div>}
          <div className="sky-mask-preview-switch" role="group" aria-label="Mask preview mode">
            {(['overlay','cutout','night','protection'] as const).filter(item=>editProtection?item==='protection'||item==='night':item!=='protection').map(item=>
              <button key={item} type="button" aria-pressed={preview===item} disabled={busy} onClick={()=>{setPreview(item);setShowAdvanced(false)}} className={preview===item?'active':''}>{item==='overlay'?'Mask overlay':item==='cutout'?'Transparency':item==='protection'?'Protection overlay':'Night preview'}</button>)}
          </div>
          <div className="sky-mask-tool-buttons">
            {(polishPhase==='rough'||polishPhase==='refine')&&<><button type="button" disabled={busy} onClick={()=>{resetMask();setShowAdvanced(false)}}>Reset selection</button><button type="button" disabled={busy} onClick={()=>{if(window.confirm('Reset all photo edits? You can undo this.'))restoreOriginal();setShowAdvanced(false)}}>Reset all edits</button></>}
            {editProtection&&<button type="button" disabled={busy} onClick={()=>{clearProtection();setShowAdvanced(false)}}>Clear protection</button>}
            <button type="button" disabled={saving||aiBusy} onClick={()=>{setShowAdvanced(false);setShowRelight(true)}}>{relightingStyle?'AI version / return to original':'AI night relighting'}</button>
          </div>
        </div>}
      </main>
      <footer className="sky-mask-guided-dock">
        <div className="sky-mask-dock-controls" onPointerDown={onDismissPolishGuide}>
          {marking&&<div className="sky-mask-dock-tool-row" role="group" aria-label="Editing tools">
            {polishPhase==='rough'&&loaded?.hasDetectedSky&&<button type="button" className="sky-mask-dock-tool" title="Restore the automatically detected sky selection" disabled={busy} onClick={selectAutomaticSky}><StudioToolIcon name="sparkles"/> <span>Auto sky</span></button>}
            {editProtection&&<button type="button" className="sky-mask-dock-tool" title="Find people and animals to protect from darkening" disabled={busy} onClick={()=>void detectSubjects()} aria-label="AI detect people & animals"><StudioToolIcon name="person"/> <span>{aiBusy?'Detecting…':'Find people'}</span></button>}
            <button type="button" className="sky-mask-dock-tool" title={editProtection?'Paint over subjects to keep them bright':'Paint to add missing sky'} aria-pressed={tool==='brush'&&!erasing} disabled={busy} onClick={()=>chooseTool('brush',defaultPaint)}><StudioToolIcon name={editProtection?'shield':'brush'}/> <span>{editProtection?'Protect brush':'Brush'}</span></button>
            <button type="button" className="sky-mask-dock-tool" title={editProtection?'Remove protection from an area':'Erase blue from parts of the photograph you want to keep'} aria-pressed={tool==='brush'&&erasing} disabled={busy} onClick={()=>chooseTool('brush',erasePaint)}><StudioToolIcon name="eraser"/> <span>Erase</span></button>
            {polishPhase==='refine'&&<button type="button" className="sky-mask-dock-tool" title="Click a patch of sky or drag a box around it" aria-pressed={tool==='smart'} disabled={busy} onClick={()=>chooseTool('smart',operation)}><StudioToolIcon name="wand"/> <span>Click sky</span></button>}
            {polishPhase!=='rough'&&<button type="button" className="sky-mask-dock-tool" title="Draw an outline around the area you want to change" aria-pressed={tool==='polygon'} disabled={busy} onClick={()=>chooseTool('polygon',operation)}><StudioToolIcon name="lasso"/> <span>Outline</span></button>}
            {tool==='brush'&&<label className="sky-mask-dock-size" htmlFor="sky-brush-size"><span className="sky-mask-slider-label"><StudioToolIcon name="size"/> Brush size</span><input id="sky-brush-size" type="range" min="3" max={maxBrush} value={brushSize} disabled={busy} onChange={event=>setBrushSize(Number(event.target.value))}/><output>{brushSize}px</output></label>}
          </div>}
          {marking&&(tool==='smart'||tool==='polygon')&&<div className="sky-mask-dock-selection">
            <span>{tool==='smart'?'Tap a patch or drag a box.':traceReady?'Outline ready. Apply your selection.':'Drag around an area to outline it.'}</span>
            <button type="button" aria-pressed={operation==='remove'} disabled={busy} onClick={()=>{setOperation('remove');if(tool==='polygon'&&traceReady)applyPolygon(false)}}>{editProtection?'Erase protection':'Add to sky'}</button>
            <button type="button" aria-pressed={operation==='restore'} disabled={busy} onClick={()=>{setOperation('restore');if(tool==='polygon'&&traceReady)applyPolygon(true)}}>{editProtection?'Protect area':'Keep photo'}</button>
            {tool==='polygon'&&vertices.length>0&&<button type="button" disabled={busy} onClick={()=>{setVertices([]);setTraceReady(false)}}>Clear outline</button>}
          </div>}
          {editProtection&&protectCenter&&<small>Previous center protection is active until you paint, detect or clear it.</small>}
        {polishPhase==='light'&&<div className="sky-mask-view-controls">
          <label className="sky-mask-horizon-tone"><span className="sky-mask-slider-label"><StudioToolIcon name="horizon"/> Horizon darkness</span>
            <input type="range" min="0" max="100" value={darkness} disabled={!loaded||saving||aiBusy}
              onPointerDown={()=>{darknessGesture.current=true;darknessRecorded.current=false;setPreview('night')}}
              onPointerUp={()=>{darknessGesture.current=false;darknessRecorded.current=false}}
              onPointerCancel={()=>{darknessGesture.current=false;darknessRecorded.current=false}}
              onBlur={()=>{darknessGesture.current=false;darknessRecorded.current=false}}
              onChange={event=>{setPreview('night');changeDarkness(Number(event.target.value))}}/>
            <output>{darkness}%</output>
          </label>
          <div className="sky-mask-reflection-controls">
            <label className="sky-mask-horizon-tone"><span className="sky-mask-slider-label"><StudioToolIcon name="reflection"/> Reflection darkness</span>
              <input type="range" min="0" max="100" value={reflection} disabled={!loaded||saving||aiBusy}
                onPointerDown={()=>{darknessGesture.current=true;darknessRecorded.current=false;setPreview('night')}}
                onPointerUp={()=>{darknessGesture.current=false;darknessRecorded.current=false}}
                onPointerCancel={()=>{darknessGesture.current=false;darknessRecorded.current=false}}
                onBlur={()=>{darknessGesture.current=false;darknessRecorded.current=false}}
                onChange={event=>{setPreview('night');changeReflection(Number(event.target.value))}}/>
              <output>{reflection}%</output>
            </label>

          </div>
          
        </div>}

        </div>
        <div className="sky-mask-dock-bottom">
          <div className="sky-mask-dock-utilities" role="group" aria-label="History and options">
            <button type="button" disabled={!undoCount||busy} title="Undo (Ctrl/Cmd+Z)" onClick={undo}><StudioToolIcon name="undo"/> Undo</button>
            <button type="button" disabled={!redoCount||busy} title="Redo (Ctrl/Cmd+Shift+Z)" onClick={redo}><StudioToolIcon name="redo"/> Redo</button>
            <button type="button" aria-expanded={showAdvanced} disabled={busy} onClick={()=>{setShowAdvanced(v=>!v);setShowRelight(false);setShowChapters(false)}}><StudioToolIcon name="more"/> More</button>
            {polishPhase==='rough'&&<button type="button" aria-expanded={showRelight} disabled={saving||aiBusy} onClick={()=>{setShowRelight(v=>!v);setShowAdvanced(false);setShowChapters(false)}}><StudioToolIcon name="sparkles"/> AI lighting</button>}
          </div>
          <p className="sky-mask-dock-status" role="status"><StudioToolIcon name="info"/> <span>{message}</span></p>
          <div className="sky-mask-dock-navigation">
            {phaseIndex<PHASES.length-1&&<button type="button" className="sky-mask-use-current" disabled={busy} onClick={finishCurrentSky}>Use current sky</button>}
            {phaseIndex>0&&<button type="button" disabled={busy} onClick={()=>changePolishPhase(PHASES[phaseIndex-1].id)}><StudioToolIcon name="back"/> Back</button>}
            {polishPhase==='protect'&&<button type="button" disabled={busy} onClick={()=>changePolishPhase('light')}>Skip</button>}
            <button type="button" className="sky-mask-primary" disabled={busy} onClick={nextPhase}>{saving?'Preparing…':phase.next} <StudioToolIcon name={polishPhase==='light'?'check':'next'}/></button>
          </div>
        </div>
      </footer>
    </section>
  </div>,document.body)
}
