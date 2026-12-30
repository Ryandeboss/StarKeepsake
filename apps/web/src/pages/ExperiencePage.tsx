import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { DragEvent, FormEvent } from 'react'
import { generateAstronomy, resolveMoment, searchLocations } from '../api'
import type { LocationCandidate } from '../api'
import { SkyMaskEditor } from '../components/SkyMaskEditor'
import { SkyWorkshopPreview, SkyWorkshopOrientation } from '../components/SkyWorkshopPreview'
import { InteractiveProductFrame } from '../components/InteractiveProductFrame'
import { CustomFrameControls } from '../components/CustomFrameControls'
import { scrollToStudioSection } from '../components/studioScroll'
import { CustomerHelp } from '../components/CustomerHelp'
import { customFrameGeometry, initialCustomFrame, recommendedOpening } from '../supplierFrameProfiles'
import type { CustomFrame } from '../supplierFrameProfiles'
import { AssistedDesignRequest } from '../components/AssistedDesignRequest'
import { WOOD_OPTIONS } from '../components/HomeShowroomOptions'
import type { RoomScene } from '../components/HomeShowroomOptions'
import { detectWorkshopSky } from '../skyBlend'
import { recommendedSkyPlacement } from '../skyPlacement'
import { chapterDestination } from '../workshopNavigation'
import { clearLocalWorkshopDraft, readLocalWorkshopDraft, resumedDraftStage, writeLocalWorkshopDraft } from '../localWorkshopDraft'
import type { LocalWorkshopDraft } from '../localWorkshopDraft'
import type { ChapterIndex } from '../workshopNavigation'
import type { WorkshopDetection, WorkshopDetectionPhase } from '../skyBlend'
import { FULL_PHOTO_CROP } from '../photoCrop'
import { INITIAL_DESIGN_SPEC, getFrameLayout, toRect } from '../designSpec'
import type { DesignSpec } from '../designSpec'
import { isOfflineCity, searchOfflineCities } from '../offlineCitySearch'
import { isSampleLocation,resolveSampleMoment,SAMPLE_LOCATIONS } from '../sampleLocationFallback'
import { createTrialPhoto,TRIAL_DATE,TRIAL_TIME } from '../trialOrderFixture'
import { suggestedObserverHeading } from '../skyImmersiveData'
import { wrapWorkshopHeading, clampWorkshopPitch } from '../skyWorkshopMath'
import { frameForTrim, frameSizeLabel, naturalCompositionAspect, isSellableFrame } from '../frameCatalog'
import { safePhotoFit } from '../frameComposition'
import './FrameComposition.css'
import { makePhysicalView } from '../physicalStarView'
import { maskWorkingDimensions, clampHorizonDarkness } from '../skyMaskMath'
import { physicalToggleError } from '../physicalStarSelection'
import { countPhysicalLeds, assertMakerRegistrationParity } from '../physicalStarParity'
import type { AbovePhotoFitMode } from '../frameSkyBalance'
import { createCustomerPacket, downloadFile } from '../customerOrder'
import type { RelightStyle } from '../relighting'
import {freezeManufacturingPacket,getFrozenStatus} from '../frozenPacket'
import {buildManufacturingJobPlan} from '../manufacturingJobPlan'
import type { OrderPreferences } from '../customerOrder'
import { designSnapshotSignature, parseDesignLink, privateDesignLink, reopenCustomerDesign, saveCustomerDesign } from '../savedDesign'
import type { SavedDesignReceipt } from '../savedDesign'
import {EtsyDesignConfirmation} from '../components/EtsyDesignConfirmation'
import { PREVIEW_FRAME_QUOTES, frameQuoteFor, loadFramePrices } from '../storefrontPricing'
import { etsyListingForFinish, canContinueToEtsy } from '../etsyCheckout'
import type { FrameQuote } from '../storefrontPricing'
import './ExperiencePage.css'
import './StudioDesignSystem.css'
import { CinematicWelcomeArt } from '../components/CinematicWelcomeArt'
import './CinematicWelcome.css'
import { useChapterMotion } from '../components/useChapterMotion'
import './ChapterMotion.css'
import './StudioInteractions.css'
import './PremiumPolishStudio.css'
import './CinematicShowroom.css'
import { CinematicSkyScanner } from '../components/CinematicSkyScanner'
import './CinematicSkyScanner.css'
import './FinalStudioPolish.css'
import './CustomerReview.css'

// Shared, independently dismissible disclosure for the sky and showroom counts.
function StarCountHelp({view,manual}:{view:ReturnType<typeof makePhysicalView>;manual:boolean}){
  const id=useId()
  const helpRef=useRef<HTMLDivElement>(null)
  const [pinned,setPinned]=useState(false)
  const [hovered,setHovered]=useState(false)
  const expanded=pinned||hovered
  useEffect(()=>{
    if(!pinned)return
    function dismiss(event:PointerEvent){
      if(event.target instanceof Node&&!helpRef.current?.contains(event.target)){
        setPinned(false);setHovered(false)
      }
    }
    document.addEventListener('pointerdown',dismiss)
    return ()=>document.removeEventListener('pointerdown',dismiss)
  },[pinned])
  return <div className="at-star-count-help" ref={helpRef}
    onPointerEnter={event=>{if(event.pointerType==='mouse')setHovered(true)}}
    onPointerLeave={()=>setHovered(false)}
    onKeyDown={event=>{if(event.key==='Escape'){setPinned(false);setHovered(false)}}}>
    <button type="button" className="at-star-count-help-trigger" aria-expanded={expanded}
      aria-controls={id} onClick={()=>{setPinned(value=>!value);setHovered(false)}}>
      <span className="at-help-icon" aria-hidden="true">?</span> Why are some stars not illuminated?
    </button>
    <div id={id} className="at-star-count-help-content" hidden={!expanded}>
      <div className="at-star-help-title">From sky to keepsake</div>
      <p>Not every visible star can have its own physical light.</p>
      <ul className="at-star-help-reasons">
        <li><b>Spacing</b><span>Nearby stars may be too close for separate lights.
          {view.tooClose>0&&<em>{view.tooClose} skipped in this view</em>}</span></li>
        <li><b>Edges</b><span>Lights need clearance from the finished print edge.
          {view.unavailableForDrilling>0&&<em>{view.unavailableForDrilling} outside the safe print area</em>}</span></li>
        <li><b>Capacity</b><span>Up to {view.physicalSelection.maxPhysicalStars} lights, selected for brightness and spacing.</span></li>
      </ul>
      {manual&&<p>Your manual choices can also leave stars unlit.</p>}
      <p className="at-star-help-note">Digital-only stars can remain in your artwork. Fine-tune eligible lights in Chapter 05.</p>
    </div>
  </div>
}

type Stage = 'welcome'|'detecting'|'choice'|'refine'|'moment'|'calculating'|'preview'|'home'

// The large 300-DPI maker packet and remote private-Blob upload must never leave
// a customer staring at an endless spinner. An expired generation can finish
// computing, but it cannot advance the order after this promise rejects.
function withDeadline<T>(promise:Promise<T>,milliseconds:number,message:string):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|null=null
  const timeout=new Promise<T>((_,reject)=>{
    timer=setTimeout(()=>reject(new Error(message)),milliseconds)
  })
  return Promise.race([promise,timeout]).finally(()=>{
    if(timer!==null)clearTimeout(timer)
  })
}

// Reopening a saved within-photo design must retain its cutout's true open sky,
// otherwise invisible foreground stars could be mistakenly offered as LEDs.
async function restoreCutoutAlpha(blob:Blob,width:number,height:number){
  const bitmap=await createImageBitmap(blob)
  try{
    const dims=maskWorkingDimensions(width,height)
    const canvas=document.createElement('canvas')
    canvas.width=dims.width;canvas.height=dims.height
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    if(!ctx)throw new Error('Could not inspect the saved sky cutout.')
    ctx.clearRect(0,0,dims.width,dims.height)
    ctx.drawImage(bitmap,0,0,dims.width,dims.height)
    const rgba=ctx.getImageData(0,0,dims.width,dims.height).data
    const alpha=new Uint8ClampedArray(dims.width*dims.height)
    for(let i=0;i<alpha.length;i++)alpha[i]=rgba[i*4+3]
    return alpha
  }finally{bitmap.close()}
}
type Placement = 'above'|'within'
const MAX_PHOTO = 10*1024*1024
const STEPS = [
  {label:'THE PHOTOGRAPH',key:'welcome'},
  {label:'THE HORIZON',key:'choice'},
  {label:'THE MOMENT',key:'moment'},
  {label:'YOUR SKY',key:'preview'},
  {label:'YOUR KEEPSAKE',key:'home'},
] as const
const photoFits: readonly {id:AbovePhotoFitMode;label:string}[]=[
  {id:'fit',label:'Whole photo'},
  {id:'center-crop',label:'Fill frame'},
  {id:'top-crop',label:'Favor lower edge'},
  {id:'bottom-crop',label:'Favor upper edge'},
]
const shortChapterLabels=['Photo','Horizon','Moment','Sky','Keepsake'] as const
type AstronomyPhase='moment'|'stars'
function WizardLoader({phase}: {phase:AstronomyPhase}) {
  return <div className="at-loader" role="status" aria-live="polite">
    <div className="at-loading-sky" aria-hidden="true">
      <span className="at-loading-core">✦</span>
      <span className="at-shooting-star"/><span className="at-shooting-star"/>
      <span className="at-shooting-star"/><span className="at-shooting-star"/>
      <span className="at-shooting-star"/><span className="at-shooting-star"/>
      <span className="at-loading-sky-spark">✧</span>
    </div>
    <span className="at-kicker">STARKEEP SAKE / THE NIGHT ATELIER</span>
    <h2>Returning to your night.</h2>
    <p>{phase==='moment'?'Resolving your location and local time…':'Calculating the stars above your chosen moment…'}</p>
    <div className="at-scanner-track" role="progressbar" aria-label="Calculating your night sky">
      <span aria-hidden="true"/>
    </div>
    <small>Calculating stars using your chosen location and local time.</small>
  </div>
}

export function ExperiencePage({ownerMode=false}:{ownerMode?:boolean}={}) {
  const [stage,setStage]=useState<Stage>('welcome')
  const helpDialog=useRef<HTMLDialogElement>(null)
  const [starRevealPlaying,setStarRevealPlaying]=useState(false)
  const [starRevealId,setStarRevealId]=useState(0)
  function startStarReveal(){
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
    setStarRevealId(value=>value+1);setStarRevealPlaying(true)
  }
  function stopStarReveal(){setStarRevealPlaying(false)}
  useEffect(()=>{
    if(!starRevealPlaying)return
    // An animation never holds up navigation or the actual calculated sky.
    const timer=window.setTimeout(()=>setStarRevealPlaying(false),stage==='preview'?1950:0)
    return ()=>window.clearTimeout(timer)
  },[starRevealPlaying,starRevealId,stage])
  const [assisted,setAssisted]=useState(false)
  const [openRelight,setOpenRelight]=useState(false)
  const physicalInspector=ownerMode&&new URLSearchParams(window.location.search).get('physicalInspector')==='1'
  const trialPhotoMode=new URLSearchParams(window.location.search).get('trial')==='1'
  const trialSampleStarted=useRef(false)
  const [physicalOnly,setPhysicalOnly]=useState(true)
  const [customizingLights,setCustomizingLights]=useState(false)
  const [physicalMessage,setPhysicalMessage]=useState('')
  // Incrementing this id replays the confirmation animation even if the
  // customer clicks restore twice without changing their selection.
  const [physicalRestoreId,setPhysicalRestoreId]=useState(0)
  const [design,setDesign]=useState<DesignSpec>(()=>({...INITIAL_DESIGN_SPEC,stars:[],astronomy:null}))
  const [photo,setPhoto]=useState<File|null>(null)
  const [originalPhoto,setOriginalPhoto]=useState<File|null>(null)
  const [relightingStyle,setRelightingStyle]=useState<RelightStyle|undefined>()
  const polishSwitchBusy=useRef(false)
  const [photoUrl,setPhotoUrl]=useState('')
  const [dimensions,setDimensions]=useState<{width:number;height:number}|null>(null)
  const [detected,setDetected]=useState<WorkshopDetection|null>(null)
  const [overlayUrl,setOverlayUrl]=useState('')
  const [detectorError,setDetectorError]=useState('')
  const [detectionPhase,setDetectionPhase]=useState<WorkshopDetectionPhase>('preparing')
  const [showMask,setShowMask]=useState(true)
  const [astronomyPhase,setAstronomyPhase]=useState<AstronomyPhase>('moment')
  const [placement,setPlacement]=useState<Placement>('within')
  const [cutoutUrl,setCutoutUrl]=useState('')
  const [savedAlpha,setSavedAlpha]=useState<Uint8ClampedArray|null>(null)
  const [horizonDarkness,setHorizonDarkness]=useState(0)
  const [reflectionDarkness,setReflectionDarkness]=useState(0)
  const [reflectionProtectCenter,setReflectionProtectCenter]=useState(false)
  const [subjectProtectionMask,setSubjectProtectionMask]=useState('')
  const [showPolishGuide,setShowPolishGuide]=useState(true)
  const [showPerspectiveGuide,setShowPerspectiveGuide]=useState(true)
  const [date,setDate]=useState('')
  const [time,setTime]=useState('')
  const [unknownTime,setUnknownTime]=useState(false)
  const [query,setQuery]=useState('')
  const [candidates,setCandidates]=useState<LocationCandidate[]>([])
  const [selected,setSelected]=useState<LocationCandidate|null>(null)
  const [offline,setOffline]=useState(false)
  const [isSearching,setIsSearching]=useState(false)
  const [heading,setHeading]=useState(180)
  const [pitch,setPitch]=useState(18)
  const [fov,setFov]=useState(105)
  const [skyPercent,setSkyPercent]=useState(38)
  const [photoFit,setPhotoFit]=useState<AbovePhotoFitMode>('fit')
  const [customFrame,setCustomFrame]=useState<CustomFrame|null>(null)
  const [customPhotoFit,setCustomPhotoFit]=useState<AbovePhotoFitMode>('fit')
  const [atmosphericGlow,setAtmosphericGlow]=useState(true)
  const [skyTone,setSkyTone]=useState<'natural'|'indigo'|'teal'>('natural')
  const [lightsOn,setLightsOn]=useState(true)
  const [finish,setFinish]=useState<'walnut'|'oak'|'ebony'>('walnut')
  const [frameQuotes,setFrameQuotes]=useState<FrameQuote[]>([...PREVIEW_FRAME_QUOTES])
  const [room,setRoom]=useState<RoomScene>('warm')
  const [inscription,setInscription]=useState('')
  const [orderBusy,setOrderBusy]=useState(false)
  const [orderPreparingStep,setOrderPreparingStep]=useState<'save'|'render'|'archive'|null>(null)
  const [orderError,setOrderError]=useState('')
  const [simulationOpen,setSimulationOpen]=useState(false)
  const [simulationKey,setSimulationKey]=useState('')
  const [simulationBusy,setSimulationBusy]=useState(false)
  const [simulationStage,setSimulationStage]=useState<'authorize'|'prepare'|'register'|null>(null)
  const [simulationError,setSimulationError]=useState('')
  const [simulationDone,setSimulationDone]=useState<string|null>(null)
  const [saveBusy,setSaveBusy]=useState(false)
  const [saveError,setSaveError]=useState('')
  const [copied,setCopied]=useState<'link'|'order'|'details'|null>(null)
  const copiedTimeout=useRef<number|null>(null)
  const [restoreBusy,setRestoreBusy]=useState(()=>Boolean(parseDesignLink(window.location.hash)))
  const [restoreError,setRestoreError]=useState(()=>{const params=new URLSearchParams(window.location.hash.slice(1));return (params.has('design')||params.has('key'))&&!parseDesignLink(window.location.hash)?'Invalid editing link':''})
  const [savedDesign,setSavedDesign]=useState<{receipt:SavedDesignReceipt;signature:string}|null>(null)
  const [preparedOrder,setPreparedOrder]=useState<{
    key:string;packet:Awaited<ReturnType<typeof createCustomerPacket>>
  }|null>(null)
  const [error,setError]=useState('')
  const [chapterNotice,setChapterNotice]=useState<string|null>(null)
  const [dragging,setDragging]=useState(false)
  const [photoDecodeBusy,setPhotoDecodeBusy]=useState(false)
  const [uploadError,setUploadError]=useState('')
  const uploadVersion=useRef(0)
  const [reopenLink,setReopenLink]=useState('')
  const [reopenOpen,setReopenOpen]=useState(false)
  const [reopenInputError,setReopenInputError]=useState('')
  const upload=useRef<HTMLInputElement>(null)
  const photoObject=useRef('')
  const overlayObject=useRef('')
  const cutoutObject=useRef('')
  const detectionVersion=useRef(0)
  const astronomyVersion=useRef(0)
  const lookupVersion=useRef(0)
  const detectionOnDecode=useRef(true)
  const [draftReady,setDraftReady]=useState(()=>Boolean(parseDesignLink(window.location.hash)))
  const savedMoment=design.moment
  const resolvedLocation=savedMoment.location
  const skyMatchesMoment=Boolean(design.astronomy&&resolvedLocation&&selected&&
    savedMoment.date===date&&savedMoment.exactTimeUnknown===unknownTime&&
    (unknownTime||savedMoment.time===time)&&
    Math.abs(resolvedLocation.latitude-selected.latitude)<.000001&&
    Math.abs(resolvedLocation.longitude-selected.longitude)<.000001)
  const atIndex=stage==='welcome'||stage==='detecting'?0:stage==='choice'||stage==='refine'?1:
    stage==='moment'||stage==='calculating'?2:stage==='home'?4:3
  const {mainRef,capturePhotoTransition}=useChapterMotion(stage,atIndex,photoUrl,draftReady)
  // Physical-light choices depend on the FINAL perspective and visible photo.
  // Recompute on camera/crop changes; retain the unchanged digital astronomy.
  const frameAspect=design.physicalArtwork.widthMm/design.physicalArtwork.heightMm
  const customGeometry=customFrame?customFrameGeometry(customFrame):null
  const previewFit=customFrame?customPhotoFit:photoFit
  const previewAspect=customGeometry?customGeometry.openingWidth/customGeometry.openingHeight:frameAspect
  const naturalAspect=dimensions?naturalCompositionAspect(dimensions.width/dimensions.height,placement,skyPercent):frameAspect
  const suggestedOpening=recommendedOpening(naturalAspect)
  const physicalView=useMemo(()=>design.astronomy&&dimensions
    ?makePhysicalView(design,{heading,pitch,fov,layout:placement,
      skyHeight:skyPercent,imageAspect:dimensions.width/dimensions.height,
      maskAlpha:savedAlpha,maskDimensions:dimensions,photoFit,frameAspect})
    :null,[design,heading,pitch,fov,placement,skyPercent,dimensions,savedAlpha,photoFit,frameAspect])
  const activeDesign=useMemo<DesignSpec>(()=>{
    if(!physicalView||!dimensions)return design
    return {...design,physicalStars:physicalView.physicalStars,
      physicalSelection:{...physicalView.physicalSelection,
        view:{heading,pitch,fov,layout:placement,skyHeight:skyPercent,
          imageAspect:dimensions.width/dimensions.height}}}
  },[design,physicalView,dimensions,heading,pitch,fov,placement,skyPercent])
  const customPhysicalView=useMemo(()=>customFrame&&design.astronomy&&dimensions
    ?makePhysicalView({...design,physicalArtwork:{...design.physicalArtwork,widthMm:customFrame.width*25.4,heightMm:customFrame.height*25.4}},
      {heading,pitch,fov,layout:placement,skyHeight:skyPercent,imageAspect:dimensions.width/dimensions.height,maskAlpha:savedAlpha,maskDimensions:dimensions,photoFit:previewFit,frameAspect:previewAspect})
    :null,[customFrame,design,dimensions,heading,pitch,fov,placement,skyPercent,savedAlpha,previewFit,previewAspect])
  const customLedIds=useMemo(()=>new Set((customPhysicalView?.physicalStars??[]).map(s=>s.hipparcosId)),[customPhysicalView])
  const physicalStarIds=useMemo(()=>
    new Set((activeDesign.physicalStars??[]).map(s=>s.hipparcosId)),
    [activeDesign.physicalStars])
  const displayedPhysicalLedCount=activeDesign.physicalStars?.length??0
  const digitalOnlyCount=Math.max(0,(physicalView?.visibleDigitalCount??0)-
    displayedPhysicalLedCount)
  function resetPhysicalLights(){
    if(orderBusy||saveBusy||simulationBusy||photoDecodeBusy)return
    setDesign(current=>({...current,physicalStarOverrides:undefined}))
    setPhysicalMessage('')
    setPhysicalRestoreId(id=>id+1)
  }
  function togglePhysicalLight(hip:number){
    if(orderBusy||saveBusy||simulationBusy||photoDecodeBusy)return
    setPhysicalRestoreId(0)
    if(!physicalView)return
    const target=physicalView.candidates.find(c=>c.star.hipparcosId===hip)
    if(!target){
      setPhysicalMessage('That star is outside the final print-safe light area or hidden by the foreground. Try another star or adjust your view in Chapter 04.')
      return
    }
    const selected=activeDesign.physicalStars??[]
    const chosen=selected.map(s=>s.hipparcosId)
    if(physicalStarIds.has(hip)){
      setDesign(current=>({...current,physicalStarOverrides:{
        mode:'manual',selectedHipIds:chosen.filter(id=>id!==hip)}}))
      setPhysicalMessage('That star will remain digital-only; its LED is off.')
      return
    }
    const error=physicalToggleError(target,selected,
      physicalView.physicalSelection.maxPhysicalStars,
      physicalView.physicalSelection.minSeparationMm)
    if(error){setPhysicalMessage(error);return}
    setDesign(current=>({...current,physicalStarOverrides:{
      mode:'manual',selectedHipIds:[...chosen,hip]}}))
    setPhysicalMessage('This star is now included as a physical light.')
  }

  const [draftNotice,setDraftNotice]=useState('')
  const [draftError,setDraftError]=useState('')

  useEffect(()=>()=> {
    detectionVersion.current++
    astronomyVersion.current++
    if(copiedTimeout.current!==null)window.clearTimeout(copiedTimeout.current)
    if(photoObject.current) URL.revokeObjectURL(photoObject.current)
    if(overlayObject.current) URL.revokeObjectURL(overlayObject.current)
    if(cutoutObject.current) URL.revokeObjectURL(cutoutObject.current)
  },[])
  // Pricing refresh only while the customer is choosing a physical frame.
  useEffect(()=>{
    if(stage!=='home')return
    let alive=true
    const refresh=()=>{
      void loadFramePrices().then(prices=>{
        if(alive)setFrameQuotes(prices)
      }).catch(()=>{/* Price estimates are internal to the packet; Etsy sets checkout price. */})
    }
    refresh()
    const timer=window.setInterval(refresh,180000)
    return()=>{alive=false;window.clearInterval(timer)}
  },[stage])
  // Opening a private design link does not require an account. A public Etsy Design ID
  // alone is insufficient: only the 256-bit secret in the URL fragment grants read access.
  useEffect(()=>{
    const reference=parseDesignLink(window.location.hash)
    if(!reference)return
    let active=true
    void (async()=>{
      try {
        const loaded=await reopenCustomerDesign(reference)
        if(!active)return
        const type=loaded.original.type||'image/jpeg'
        const ext=type==='image/png'?'png':type==='image/webp'?'webp':'jpg'
        const restoredOriginal=new File([loaded.original],'saved-photo.'+ext,{type})
        const restoredPhoto=loaded.relit?new File([loaded.relit],'relit-photo.png',{type:'image/png'}):restoredOriginal
        const bitmap=await createImageBitmap(restoredPhoto)
        const width=bitmap.width,height=bitmap.height
        bitmap.close()
        if(!active)return
        detectionVersion.current++
        astronomyVersion.current++
        if(photoObject.current)URL.revokeObjectURL(photoObject.current)
        if(cutoutObject.current)URL.revokeObjectURL(cutoutObject.current)
        if(overlayObject.current)URL.revokeObjectURL(overlayObject.current)
        const originalUrl=URL.createObjectURL(restoredPhoto)
        const foregroundUrl=loaded.foreground?URL.createObjectURL(loaded.foreground):''
        let restoredMask:Uint8ClampedArray|null=null
        if(loaded.foreground)try{
          restoredMask=await restoreCutoutAlpha(loaded.foreground,width,height)
        }catch{/* Keep saved design accessible; physical selection stays proof-only. */}
        if(!active)return
        photoObject.current=originalUrl
        cutoutObject.current=foregroundUrl
        overlayObject.current=''
        const p=loaded.saved.preferences
        const d=loaded.saved.design
        setDesign(d)
        setPhysicalRestoreId(0)
        setPhoto(restoredPhoto)
        setOriginalPhoto(restoredOriginal);setRelightingStyle(loaded.relit?p.relightingStyle:undefined)
        setPhotoUrl(originalUrl)
        setCutoutUrl(foregroundUrl)
        setOverlayUrl('')
        setSavedAlpha(restoredMask)
        setHorizonDarkness(clampHorizonDarkness(p.horizonDarkness))
        setReflectionDarkness(clampHorizonDarkness(p.reflectionDarkness))
        setReflectionProtectCenter(p.reflectionProtectCenter===true)
        setSubjectProtectionMask(typeof p.subjectProtectionMask==='string'?p.subjectProtectionMask:'')
        setDetected(null)
        setDimensions({width,height})
        setPlacement(p.layout)
        setHeading(p.heading)
        setPitch(p.pitch)
        setFov(p.fov)
        setSkyPercent(p.skyHeight)
        setPhotoFit(safePhotoFit(p.photoFit))
        setSkyTone(p.tone)
        setAtmosphericGlow(p.glow)
        setFinish(p.finish)
        setInscription(p.inscription)
        setDate(d.moment.date)
        setTime(d.moment.time??'')
        setUnknownTime(d.moment.exactTimeUnknown)
        const loc=d.moment.location
        if(loc){
          setSelected({...loc,source:null})
          setQuery(loc.query||loc.displayName)
        }
        setSavedDesign({
          receipt:{designId:loaded.saved.designId,accessKey:reference.accessKey,
            createdAtUtc:loaded.saved.createdAtUtc,status:'SAVED_UNPAID'},
          signature:designSnapshotSignature({design:d,preferences:p,
            photoBytes:restoredPhoto.size,prepared:Boolean(loaded.foreground)}),
        })
        setStage('home')
        setDraftNotice('Your privately saved design is open. You can continue editing.')
      }catch(cause){
        if(active)setRestoreError(cause instanceof Error?cause.message:'Could not reopen your design.')
      }finally{if(active)setRestoreBusy(false)}
    })()
    return ()=>{active=false}
  },[])

  // Unpaid work is never uploaded just to survive Refresh. Restore from this
  // origin's IndexedDB first; private link restoration above takes precedence.
  useEffect(()=>{
    if(parseDesignLink(window.location.hash))return
    let active=true
    void (async()=>{
      try{
        const draft=await readLocalWorkshopDraft()
        if(!active)return
        if(!draft){
          setDraftReady(true)
          // Keep test fixtures out of the customer-facing hero. The explicitly
          // requested /?trial=1 route seeds a fresh workshop automatically.
          // Never replace a private saved design or an existing local draft.
          if(trialPhotoMode&&!trialSampleStarted.current){
            trialSampleStarted.current=true
            void loadTrialSample()
          }
          return
        }
        const kind=draft.photo.type
        const extension=kind==='image/png'?'png':kind==='image/webp'?'webp':'jpg'
        const restored=new File([draft.photo],'local-workshop-photo.'+extension,{type:kind})
        const restoredOriginal=draft.originalPhoto?new File([draft.originalPhoto],'original-photo',{type:draft.originalPhoto.type}):restored
        const originalUrl=URL.createObjectURL(restored)
        const cutoutUrl=draft.cutout?URL.createObjectURL(draft.cutout):''
        const overlayUrl=draft.detected?URL.createObjectURL(draft.detected.overlay):''
        if(photoObject.current)URL.revokeObjectURL(photoObject.current)
        if(cutoutObject.current)URL.revokeObjectURL(cutoutObject.current)
        if(overlayObject.current)URL.revokeObjectURL(overlayObject.current)
        photoObject.current=originalUrl
        cutoutObject.current=cutoutUrl
        overlayObject.current=overlayUrl
        setPhoto(restored);setPhotoUrl(originalUrl)
        setOriginalPhoto(restoredOriginal);setRelightingStyle(draft.originalPhoto?draft.relightingStyle:undefined)
        setCutoutUrl(cutoutUrl);setOverlayUrl(overlayUrl)
        setDimensions(draft.dimensions);setDetected(draft.detected)
        setSavedAlpha(draft.savedAlpha)
        setHorizonDarkness(clampHorizonDarkness(draft.horizonDarkness))
        setReflectionDarkness(clampHorizonDarkness(draft.reflectionDarkness))
        setReflectionProtectCenter(draft.reflectionProtectCenter===true)
        setSubjectProtectionMask(typeof draft.subjectProtectionMask==='string'?draft.subjectProtectionMask:'')
        setDesign(draft.design)
        setPhysicalRestoreId(0)
        setPlacement(draft.placement);setShowMask(draft.showMask)
        setDate(draft.date);setTime(draft.time);setUnknownTime(draft.unknownTime)
        setQuery(draft.query);setSelected(draft.selected);setOffline(draft.offline)
        setHeading(draft.heading);setPitch(draft.pitch);setFov(draft.fov)
        setSkyPercent(draft.skyPercent);setPhotoFit(safePhotoFit(draft.photoFit))
        setAtmosphericGlow(draft.atmosphericGlow);setSkyTone(draft.skyTone)
        setLightsOn(draft.lightsOn);setFinish(draft.finish);setRoom(draft.room)
        setInscription(draft.inscription)
        const resumed=resumedDraftStage(draft.stage,Boolean(draft.design.astronomy))
        setStage(resumed)
        setDraftNotice('Your previous work was restored privately from this browser.')
        if(resumed==='detecting')void runDetection(originalUrl)
        if(draft.stage==='calculating')
          setChapterNotice('Your photo and moment are back. Choose Reveal my night to resume the sky calculation.')
        setDraftReady(true)
      }catch{
        if(active){
          setDraftError('This browser cannot restore the previous local draft. You can still upload a photo and use Save Design.')
          setDraftReady(true)
        }
      }
    })()
    return ()=>{active=false}
  },[])

  // Keep just one current working draft per browser/origin. Object URLs are
  // intentionally never persisted: only original bytes and optional cutout.
  useEffect(()=>{
    if(!draftReady||restoreBusy||!photo||!dimensions)return
    let canceled=false
    const timer=window.setTimeout(()=>{
      void (async()=>{
        try{
          let cutout:Blob|null=null
          if(cutoutUrl){
            const response=await fetch(cutoutUrl)
            if(!response.ok)throw new Error('Cannot read the locally prepared foreground.')
            cutout=await response.blob()
          }
          if(canceled)return
          const draft:LocalWorkshopDraft={
            version:1,savedAtMs:Date.now(),photo,
            ...(relightingStyle&&originalPhoto?{originalPhoto,relightingStyle}:{}),
            dimensions,design:activeDesign,stage,placement,detected,cutout,savedAlpha,horizonDarkness,reflectionDarkness,reflectionProtectCenter,subjectProtectionMask,showMask,
            date,time,unknownTime,query,selected,offline,heading,pitch,fov,
            skyPercent,photoFit,atmosphericGlow,skyTone,lightsOn,finish,room,inscription,
          }
          await writeLocalWorkshopDraft(draft)
          if(!canceled)setDraftError('')
        }catch{
          if(!canceled)setDraftError('This browser could not store your working photo. Use Save Design when it is available, or keep this tab open.')
        }
      })()
    },240)
    return ()=>{canceled=true;window.clearTimeout(timer)}
  },[draftReady,restoreBusy,photo,originalPhoto,relightingStyle,dimensions,activeDesign,stage,placement,detected,
      cutoutUrl,savedAlpha,horizonDarkness,reflectionDarkness,reflectionProtectCenter,subjectProtectionMask,showMask,date,time,unknownTime,query,selected,offline,
      heading,pitch,fov,skyPercent,photoFit,atmosphericGlow,skyTone,lightsOn,
      finish,room,inscription])

  // After editing a previously saved design, do not leave the old private
  // receipt URL in the address bar: Refresh must prefer the new local draft.
  useEffect(()=>{
    if(!draftReady||restoreBusy||!savedDesign)return
    const preferences={
      layout:placement,heading,pitch,fov,skyHeight:skyPercent,
      photoFit,tone:skyTone,glow:atmosphericGlow,finish,inscription:inscription.trim(),
      ...(placement==='within'&&horizonDarkness>0?{horizonDarkness}:{}),
      ...(placement==='within'&&reflectionDarkness>0?{reflectionDarkness,reflectionProtectCenter}:{}),
      ...(placement==='within'&&subjectProtectionMask?{subjectProtectionMask}:{}),
      ...(relightingStyle?{photoSource:'relit' as const,relightingStyle}:{}),
    }
    const currentSignature=designSnapshotSignature({design:activeDesign,preferences,
      photoBytes:photo?.size??0,prepared:Boolean(cutoutUrl)})
    if(skyMatchesMoment&&savedDesign.signature===currentSignature)return
    const current=parseDesignLink(window.location.hash)
    if(current?.designId===savedDesign.receipt.designId)
      window.history.replaceState(null,'',window.location.pathname+window.location.search)
  },[draftReady,restoreBusy,savedDesign,placement,heading,pitch,fov,skyPercent,
      photoFit,skyTone,atmosphericGlow,finish,inscription,activeDesign,photo,cutoutUrl,horizonDarkness,reflectionDarkness,reflectionProtectCenter,subjectProtectionMask,relightingStyle,skyMatchesMoment])

  async function discardLocalDraft(){
    if(photoDecodeBusy||orderBusy||saveBusy||simulationBusy)return
    if(!window.confirm('Discard this local photo and all unsaved workshop changes? A separately saved design link will still work.'))return
    setDraftReady(false)
    try{
      await clearLocalWorkshopDraft()
      window.location.replace(window.location.pathname+window.location.search)
    }catch{
      setDraftReady(true)
      setDraftError('The local draft could not be cleared. Check your browser storage settings.')
    }
  }

  async function runDetection(url:string) {
    const version=++detectionVersion.current
    setStage('detecting')
    setDetectionPhase('preparing')
    setDetected(null)
    setDetectorError('')
    setError('')
    if(overlayObject.current)URL.revokeObjectURL(overlayObject.current)
    overlayObject.current=''
    setOverlayUrl('')
    try {
      const result=await detectWorkshopSky(url,phase=>{
        if(version===detectionVersion.current)setDetectionPhase(phase)
      })
      if(version!==detectionVersion.current)return
      const maskUrl=URL.createObjectURL(result.overlay)
      overlayObject.current=maskUrl
      setOverlayUrl(maskUrl)
      setDetected(result)
      // Suggest only; the customer's explicit selection still overrides this.
      setPlacement(recommendedSkyPlacement(result.skyPercent))
      setStage('choice')
    } catch(cause) {
      if(version!==detectionVersion.current)return
      setDetectorError(cause instanceof Error?cause.message:'The sky detector could not run.')
      setPlacement('above')
      setStage('choice')
    }
  }

  function openPhotoReplacement(){
    if(orderBusy||saveBusy||simulationBusy||restoreBusy)return
    upload.current?.click()
  }

  async function acceptPhoto(file?:File) {
    if(!file||orderBusy||saveBusy||simulationBusy||restoreBusy)return
    const uploadId=++uploadVersion.current
    setUploadError('')
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size<=0||file.size>MAX_PHOTO){
      setPhotoDecodeBusy(false)
      setUploadError('Choose a JPG, PNG or WebP photograph up to 10 MB. Your current design has not changed.')
      return
    }
    setPhotoDecodeBusy(true)
    try{
      const bitmap=await createImageBitmap(file)
      const width=bitmap.width,height=bitmap.height
      bitmap.close()
      if(uploadId!==uploadVersion.current)return
      if(width<1||height<1)throw Error('Empty photograph')
      if(photo&&!window.confirm('Replace your photograph? Its sky cleanup and illuminated-star choices will reset. Your date, time, location and frame finish will be kept.'))return
      // Do not invalidate existing work until the replacement is valid and confirmed.
      detectionVersion.current++
      astronomyVersion.current++
      lookupVersion.current++
      setIsSearching(false)
      detectionOnDecode.current=true
      if(photoObject.current)URL.revokeObjectURL(photoObject.current)
      if(overlayObject.current)URL.revokeObjectURL(overlayObject.current)
      if(cutoutObject.current)URL.revokeObjectURL(cutoutObject.current)
      const url=URL.createObjectURL(file)
      photoObject.current=url;overlayObject.current='';cutoutObject.current=''
      setPhoto(file);setOriginalPhoto(file);setRelightingStyle(undefined)
      setOpenRelight(false);setAssisted(false);setPhotoUrl(url)
      setOverlayUrl('');setCutoutUrl('');setSavedAlpha(null)
      setHorizonDarkness(0);setReflectionDarkness(0);setReflectionProtectCenter(false);setSubjectProtectionMask('')
      setDetected(null);setDetectorError('');setPlacement('above')
      setPhotoFit('fit');setCustomFrame(null);setCopied(null)
      if(copiedTimeout.current!==null)window.clearTimeout(copiedTimeout.current)
      setError('');setChapterNotice(null);setCandidates([])
      const ratio=Math.max(.35,Math.min(3,width/height))
      const {physicalArtwork,regions}=getFrameLayout('11x14')
      setDimensions({width,height})
      setDesign({...INITIAL_DESIGN_SPEC,framePresetId:'11x14',photoAspectRatio:ratio,
        physicalArtwork,regions,photo:{...INITIAL_DESIGN_SPEC.photo,assetId:'local-photo',
          fitMode:'contain',crop:FULL_PHOTO_CROP,positionMm:toRect(regions.engravingPhoto)},
        customText:{...INITIAL_DESIGN_SPEC.customText,positionMm:toRect(regions.text)},stars:[],astronomy:null})
      setPhysicalRestoreId(0);setSavedDesign(null);setPreparedOrder(null)
      setSaveError('');setOrderError('')
      window.history.replaceState(null,'',window.location.pathname+window.location.search)
      setPhotoDecodeBusy(false)
      await runDetection(url)
    }catch{
      if(uploadId===uploadVersion.current)setUploadError('This photograph could not be opened. Try a different JPG, PNG or WebP file. Your previous work is unchanged.')
    }finally{
      if(uploadId===uploadVersion.current)setPhotoDecodeBusy(false)
    }
  }

  function openPrivateLink(){
    setReopenInputError('')
    try{
      const url=new URL(reopenLink.trim())
      const receipt=parseDesignLink(url.hash)
      if(url.origin!==window.location.origin||!receipt)throw Error('Invalid editing link')
      if(photo&&!window.confirm('Open the saved design instead? Copy or save your current work first if you want to keep this version.'))return
      const target=privateDesignLink(window.location.origin+'/',receipt)
      if(window.location.pathname==='/'&&!window.location.search){
        window.history.replaceState(null,'',target)
        window.location.reload()
      }else window.location.assign(target)
    }catch{setReopenInputError('Paste the complete private editing link from this website, not just the Design ID.')}
  }

  async function loadTrialSample(){
    try{
      const trial=await createTrialPhoto()
      await acceptPhoto(trial)
      // After acceptPhoto clears the old place, seed a known date/time/location
      // for the normal, real astronomy calculation in Chapter 03.
      setDate(TRIAL_DATE)
      setTime(TRIAL_TIME)
      setUnknownTime(false)
      setSelected(SAMPLE_LOCATIONS[0])
      setQuery(SAMPLE_LOCATIONS[0].displayName)
      setOffline(false)
      setChapterNotice('Trial photo and example date/place loaded. Continue through the real workshop. Nothing has been saved or purchased.')
    }catch(error){
      setError(error instanceof Error?error.message:'Could not prepare the trial photograph.')
    }
  }
  function onDrop(event:DragEvent<HTMLElement>){
    event.preventDefault()
    setDragging(false)
    void acceptPhoto(event.dataTransfer.files[0])
  }
  function choosePlacement(){
    setOpenRelight(false)
    setError('')
    setChapterNotice(null)
    if(placement==='above')capturePhotoTransition('moment')
    setStage(placement==='within'?'refine':'moment')
  }
  // Do not use acceptPhoto: that resets the moment and astronomy.
  async function switchPolishSource(next:File,style?:RelightStyle){
    if(polishSwitchBusy.current)return
    if(!photo||!originalPhoto)throw Error('The original photograph is unavailable.')
    if(next.size<=0||next.size>MAX_PHOTO)throw Error('This AI photo exceeds the 10 MB private design limit. Download the result instead.')
    if(!window.confirm('Switch photographs? Current sky cleanup and darkness adjustments will reset. Your date, location and original photograph will be kept.'))return
    polishSwitchBusy.current=true
    const beforeUrl=photoObject.current
    const version=++detectionVersion.current
    let url=''
    try{
      const bitmap=await createImageBitmap(next)
      const width=bitmap.width,height=bitmap.height
      bitmap.close()
      url=URL.createObjectURL(next)
      let result:Awaited<ReturnType<typeof detectWorkshopSky>>|null=null
      try{result=await detectWorkshopSky(url)}catch{/* Manual cleanup remains available. */}
      if(version!==detectionVersion.current||photoObject.current!==beforeUrl)return
      astronomyVersion.current++
      if(photoObject.current)URL.revokeObjectURL(photoObject.current)
      if(cutoutObject.current)URL.revokeObjectURL(cutoutObject.current)
      if(overlayObject.current)URL.revokeObjectURL(overlayObject.current)
      photoObject.current=url;cutoutObject.current='';overlayObject.current=result?URL.createObjectURL(result.overlay):''
      setPhoto(next);setPhotoUrl(url);setRelightingStyle(style);setOpenRelight(false)
      url=''
      setDimensions({width,height});setDetected(result);setOverlayUrl(overlayObject.current)
      setCutoutUrl('');setSavedAlpha(null);setSubjectProtectionMask('')
      setHorizonDarkness(0);setReflectionDarkness(0);setReflectionProtectCenter(false)
      setDesign(current=>({...current,photoAspectRatio:Math.max(.35,Math.min(3,width/height))}))
      setSavedDesign(null);setPreparedOrder(null)
      setSaveError('');setOrderError('');setError('')
      if(parseDesignLink(window.location.hash))window.history.replaceState(null,'',window.location.pathname+window.location.search)
      setChapterNotice((style?'AI version selected.':'Original photograph restored.')+(result?' Continue polishing with the fresh sky selection.':' AI sky detection was unavailable; use the manual sky cleanup tools.'))
      setStage('refine')
    }finally{if(url)URL.revokeObjectURL(url);polishSwitchBusy.current=false}
  }
  async function useRelitPhoto(blob:Blob,style:RelightStyle){
    if(blob.type!=='image/png')throw Error('Invalid AI image.')
    await switchPolishSource(new File([blob],'relit-photo.png',{type:'image/png'}),style)
  }
  async function restoreOriginalPhoto(){
    if(originalPhoto)await switchPolishSource(originalPhoto)
  }
  function saveMask(blob:Blob,alpha:Uint8ClampedArray,darkness:number,reflection:number,protectCenter:boolean,subjectMask:string){
    detectionVersion.current++
    if(cutoutObject.current)URL.revokeObjectURL(cutoutObject.current)
    const url=URL.createObjectURL(blob)
    cutoutObject.current=url
    setCutoutUrl(url)
    setSavedAlpha(alpha)
    setHorizonDarkness(darkness)
    setReflectionDarkness(reflection);setReflectionProtectCenter(protectCenter);setSubjectProtectionMask(subjectMask)
    // A new foreground raster must never reuse an already frozen Design ID.
    setSavedDesign(null);setPreparedOrder(null)
    if(parseDesignLink(window.location.hash))window.history.replaceState(null,'',window.location.pathname+window.location.search)
    setStage('moment')
  }
  function editMoment(){
    astronomyVersion.current++
    setError('')
    setStage('moment')
  }
  /** Top chapter navigation is intentionally not tied to linear progress.
   * Revisiting completed chapters keeps the selected photo, sky and finish.
   * Moving forward routes to the closest missing prerequisite when needed. */
  function goToChapter(index:ChapterIndex){
    if(polishSwitchBusy.current||photoDecodeBusy)return
    if(orderBusy||saveBusy||simulationBusy){setChapterNotice('Please finish saving or preparing this design before editing.');return}
    if(restoreBusy){
      setChapterNotice('Your saved design is still opening. Try again once it is ready.')
      return
    }
    const hasCurrentSky=skyMatchesMoment
    const destination=chapterDestination(index,{
      hasPhoto:Boolean(photo),
      hasDimensions:Boolean(dimensions),
      detectionReady:Boolean(detected || detectorError || cutoutUrl || savedDesign || design.astronomy),
      placement,hasForeground:Boolean(cutoutUrl),skyCurrent:hasCurrentSky,
    })
    if(stage==='refine' && destination.stage!=='refine' &&
       !window.confirm('Leave the horizon editor? Any unsaved brush or mask changes will be lost.')){
      return
    }
    if(stage==='detecting' && destination.stage!=='detecting'){
      detectionVersion.current++ // Ignore late AI results if chapter 01 was chosen.
      detectionOnDecode.current=false // Also handle an image still being decoded.
    }
    if(stage==='calculating'){
      astronomyVersion.current++ // Do not let an old computation override navigation.
    }
    if(destination.stage==='detecting'){
      detectionOnDecode.current=true
      // If image decoding is in progress acceptPhoto will run detection on completion.
      // If decoding finished and we deliberately left this stage, restart detection.
      if(stage!=='detecting' && dimensions && photoUrl)void runDetection(photoUrl)
    }
    setChapterNotice(destination.notice)
    setError('')
    if(destination.stage!==stage)stopStarReveal()
    capturePhotoTransition(destination.stage)
    setStage(destination.stage)
    if(destination.stage===stage)window.scrollTo({top:0,behavior:'auto'})
  }

  async function findPlace(){
    const term=query.trim()
    if(term.length<2){setError('Enter at least two characters for your place.');return}
    const version=++lookupVersion.current
    setIsSearching(true)
    setError('')
    setCandidates([])
    setSelected(null)
    try{
      const matches=offline?await searchOfflineCities(term):await searchLocations(term)
      if(version!==lookupVersion.current)return
      setCandidates(matches)
      if(!matches.length)setError(offline?'No matching city found. Try a nearby town.':'No places found. Try a fuller address.')
    }catch{
      try{
        const matches=await searchOfflineCities(term)
        if(version!==lookupVersion.current)return
        setOffline(true)
        setCandidates(matches)
        if(!matches.length)setError('Live address search is unavailable. Try a city or town.')
      }catch{
        if(version===lookupVersion.current)setError('Could not search locations. Please try again.')
      }
    }finally{
      if(version===lookupVersion.current)setIsSearching(false)
    }
  }
  async function revealNight(){
    setChapterNotice(null)
    if(!photo||!dimensions){setError('Choose a photograph first.');return}
    if(placement==='within'&&!cutoutUrl){setError('Please save your sky cleanup first.');setStage('refine');return}
    if(!date){setError('Choose your special date.');return}
    if(!unknownTime&&!time){setError('Choose a time, or mark the exact time unknown.');return}
    if(!selected){setError('Choose your location from the search results before continuing.');return}
    if(skyMatchesMoment){setStage('preview');return}
    if(design.astronomy&&!window.confirm('Recalculate the sky for this new moment? Your previous sky orientation and selected lights will reset. Your photograph and frame will stay.'))return
    const version=++astronomyVersion.current
    setError('')
    setAstronomyPhase('moment')
    setStage('calculating')
    try{
      const moment=isOfflineCity(selected)||isSampleLocation(selected)
        ? resolveSampleMoment(date,unknownTime?null:time,unknownTime,selected)
        : await resolveMoment({date,time:unknownTime?null:time,
          exactTimeUnknown:unknownTime,locationQuery:query,location:selected})
      if(version!==astronomyVersion.current)return
      setAstronomyPhase('stars')
      const calculated=await generateAstronomy(moment,design.skySettings,
        design.framePresetId,design.photoAspectRatio)
      if(version!==astronomyVersion.current)return
      setDesign(current=>({...current,physicalStarOverrides:undefined,moment,astronomy:calculated.calculation,
        stars:calculated.displayStars??calculated.stars,
        displayStars:calculated.displayStars??calculated.stars,
        physicalStars:calculated.physicalStars,physicalSelection:calculated.physicalSelection}))
      setHeading(wrapWorkshopHeading(suggestedObserverHeading(calculated.stars)))
      setPitch(18)
      setFov(105)
      setCustomizingLights(false)
      setPhysicalMessage('')
      setPhysicalRestoreId(0)
      startStarReveal()
      setStage('preview')
    }catch(cause){
      if(version!==astronomyVersion.current)return
      setStage('moment')
      setError(cause instanceof Error?cause.message:'We could not reconstruct this night.')
    }
  }

  const chosenName=selected?.displayName||'Your special place'
  const frameQuote=frameQuoteFor(frameQuotes,finish)
  const frameVariant=frameForTrim(design.physicalArtwork.widthMm,design.physicalArtwork.heightMm,finish)
  const frameLabel=frameSizeLabel(Number((design.physicalArtwork.widthMm/25.4).toFixed(2)),Number((design.physicalArtwork.heightMm/25.4).toFixed(2)))
  const supportedOrder=isSellableFrame(activeDesign.physicalArtwork.widthMm,activeDesign.physicalArtwork.heightMm,finish)
  const orderBlockReason=!supportedOrder?'Choose an available frame size and finish.':displayedPhysicalLedCount===0?'Select at least one illuminated star before ordering.':!photo||!skyMatchesMoment||(placement==='within'&&!cutoutUrl)?'Complete your photograph and confirm your night sky first.':null
  const reviewBusy=orderBusy||saveBusy||restoreBusy||simulationBusy||photoDecodeBusy
  const orderPreferences:OrderPreferences={
    layout:placement,heading,pitch,fov,skyHeight:skyPercent,
    photoFit,tone:skyTone,glow:atmosphericGlow,finish,inscription:inscription.trim(),
      ...(placement==='within'&&horizonDarkness>0?{horizonDarkness}:{}),
      ...(placement==='within'&&reflectionDarkness>0?{reflectionDarkness,reflectionProtectCenter}:{}),
      ...(placement==='within'&&subjectProtectionMask?{subjectProtectionMask}:{}),
      ...(relightingStyle?{photoSource:'relit' as const,relightingStyle}:{}),
  }
  const snapshotSignature=designSnapshotSignature({design:activeDesign,preferences:orderPreferences,
    photoBytes:photo?.size??0,prepared:Boolean(cutoutUrl)})
  const savedCurrent=Boolean(skyMatchesMoment&&savedDesign&&savedDesign.signature===snapshotSignature)
  const orderKey=JSON.stringify({moment:activeDesign.moment,stars:activeDesign.stars,
    physicalStars:activeDesign.physicalStars,physicalSelection:activeDesign.physicalSelection,
    physicalStarOverrides:activeDesign.physicalStarOverrides,
    preferences:orderPreferences,photo:photo?.name,photoSize:photo?.size,cutoutUrl})
  // A packet without the server-issued saved Design ID cannot be matched to Etsy.
  const currentOrder=!customFrame&&preparedOrder?.key===orderKey&&savedCurrent&&
    preparedOrder.packet.manifest.reference===savedDesign?.receipt.designId
    ?preparedOrder.packet:null
  const selectedEtsyListing=etsyListingForFinish(finish,{
    walnut:import.meta.env.VITE_ETSY_LISTING_WALNUT_URL as string|undefined,
    ebony:import.meta.env.VITE_ETSY_LISTING_EBONY_URL as string|undefined,
    shared:import.meta.env.VITE_ETSY_LISTING_URL as string|undefined,
  })
  const etsyCheckoutReady=canContinueToEtsy({
    designSaved:savedCurrent,
    savedDesignId:savedDesign?.receipt.designId,
    manifest:currentOrder?.manifest??null,
    listing:selectedEtsyListing,
  })

  async function saveDesignNow():Promise<SavedDesignReceipt|null>{
    if(customFrame){setSaveError('Return to the supported frame before saving an order-ready design.');return null}
    if(savedCurrent&&savedDesign)return savedDesign.receipt
    if(saveBusy||photoDecodeBusy)return null
    if(!photo||!skyMatchesMoment||!design.moment.location){
      setSaveError('Finish your night sky before saving.')
      return null
    }
    if(placement==='within'&&!cutoutUrl){
      setSaveError('Finish and save the polished foreground first.')
      return null
    }
    setSaveBusy(true)
    setSaveError('')
    const signature=snapshotSignature
    try{
      let foreground:Blob|null=null
      if(placement==='within'){
        const response=await fetch(cutoutUrl)
        if(!response.ok)throw new Error('Could not read the prepared foreground.')
        foreground=await response.blob()
      }
      const receipt=await saveCustomerDesign({
        design:activeDesign,preferences:{...orderPreferences},photo:originalPhoto??photo,foreground,
        relit:relightingStyle?photo:null,
      })
      setSavedDesign({receipt,signature})
      window.history.replaceState(null,'',privateDesignLink(window.location.href,receipt))
      return receipt
    }catch(cause){
      console.warn('Design save failed',cause instanceof Error?cause.name:'Unknown error')
      setSaveError('We could not save your design. Your current choices are still here. Please retry; no purchase was made.')
      return null
    }finally{setSaveBusy(false)}
  }

  async function copyWithFeedback(text:string,kind:'link'|'order'|'details'){
    try{
      await navigator.clipboard.writeText(text)
      setCopied(kind)
      if(copiedTimeout.current!==null)window.clearTimeout(copiedTimeout.current)
      copiedTimeout.current=window.setTimeout(()=>setCopied(null),3400)
    }catch{
      if(kind==='link')setSaveError('Copy failed. Select the private editing link below and copy it manually.')
      else setOrderError('Could not copy automatically. Select the Design ID shown below and copy it, then paste it into Etsy.')
    }
  }

  async function buildOrderPacket():Promise<SavedDesignReceipt|null>{
    if(customFrame){setOrderError('Custom frame configurations are preview-only until manufacturing and Etsy pricing are approved.');return null}
    if(currentOrder)return savedDesign?.receipt??null
    if(orderBusy||saveBusy||restoreBusy||photoDecodeBusy)return null
    if(!photo||!skyMatchesMoment){setOrderError('Confirm your date, time and location before ordering.');return null}
    if(!isSellableFrame(activeDesign.physicalArtwork.widthMm,activeDesign.physicalArtwork.heightMm,finish)){
      setOrderError('This frame size or finish is not available for Etsy ordering. Choose an available frame first.');return null
    }
    if(!activeDesign.physicalStars?.length){
      setOrderError('Choose a view with at least one physical star light before preparing your Etsy order.')
      return null
    }
    // If the preview, selected set or LED numbering diverged, stop instead
    // of producing a different number of lights in the admin work order.
    try{countPhysicalLeds(activeDesign)}
    catch(cause){
      setOrderError(cause instanceof Error?cause.message:
        'Physical LED count changed. Review your stars before saving.')
      return null
    }
    const key=orderKey
    const preferences={...orderPreferences}
    setOrderBusy(true);setOrderError('');setOrderPreparingStep('save')
    try{
      // Save the customer's *exact* frame finish, night sky and photo first.
      // The server-created SK-ID is the only Etsy personalization ID our
      // paid-order importer will accept. A local checksum must never reach Etsy.
      const receipt=savedCurrent&&savedDesign
        ?savedDesign.receipt:await withDeadline(saveDesignNow(),30_000,
          'Saving the photo took too long. Your draft may still be saved; retry this action.')
      if(!receipt)throw Error('Your design could not be securely saved. Please save it before ordering.')
      setOrderPreparingStep('render')
      const packet=await withDeadline(createCustomerPacket({
        design:activeDesign,prefs:preferences,
        photo,photoUrl,cutoutUrl,quote:frameQuote,originalPhoto:originalPhoto??photo,
        savedDesignId:receipt.designId
      }),90_000,'Preparing the full-resolution artwork timed out. Your Design ID was saved. Retry this action; no Etsy payment was taken.')
      // Privately freeze exact maker ZIP before enabling Etsy checkout.
      setOrderPreparingStep('archive')
      await withDeadline(freezeManufacturingPacket(receipt,packet),90_000,
        'Archiving the maker ZIP timed out. The Design ID is safely saved; retry to check whether its private archive completed.')
      setPreparedOrder({key,packet})
      return receipt
    }catch(cause){
      setOrderError(cause instanceof Error?cause.message:'Could not prepare your order files.')
      return null
    }finally{setOrderBusy(false);setOrderPreparingStep(null)}
  }

  async function simulateEtsyPurchase(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!ownerMode)return
    if(customFrame){setSimulationError('Custom frames are not yet enabled for manufacturing.');return}
    if(simulationBusy||orderBusy||saveBusy||photoDecodeBusy||!skyMatchesMoment)return
    const adminKey=simulationKey.trim()
    if(adminKey.length<32){
      setSimulationError('Enter your existing owner admin access key to create a test order.')
      return
    }
    setSimulationBusy(true);setSimulationError('');setSimulationDone(null)
    setSimulationStage('authorize')
    let receipt:SavedDesignReceipt|null=null
    const finish=(id:string)=>{
      setSimulationDone(id)
      setSimulationKey('')
      setSimulationOpen(false)
    }
    try{
      // Check owner authorization BEFORE generating high-resolution print assets.
      // Incorrect keys must fail quickly without creating another saved draft.
      const authorized=await withDeadline(fetch('/api/production/simulate?view=auth',{
        cache:'no-store',headers:{'X-Starkeepsake-Admin-Key':adminKey}
      }),15_000,'Owner authorization is taking too long. Please retry.')
      if(!authorized.ok)throw Error(authorized.status===401?
        'Owner key not accepted. Use the same key as Production Studio.':
        'Cannot verify owner access right now (HTTP '+authorized.status+').')

      // The maker ZIP is immutable. A design already prepared for Etsy MUST
      // reuse it; a second render/CRC pass just makes tests slow and costly.
      if(currentOrder&&savedCurrent&&savedDesign)receipt=savedDesign.receipt
      else if(savedCurrent&&savedDesign){
        setSimulationStage('prepare')
        const status=await withDeadline(getFrozenStatus(savedDesign.receipt),15_000,
          'Checking your existing frozen design timed out. Please retry.')
        if(status.archived)receipt=savedDesign.receipt
      }
      if(!receipt){
        setSimulationStage('prepare')
        // Only a new/unfrozen design needs the expensive maker-packet pipeline.
        const prepared=await buildOrderPacket()
        if(!prepared)throw Error('The original design or maker ZIP could not be prepared. See the message above, then retry. Your Design ID is not lost.')
        receipt=prepared
      }
      setSimulationStage('register')
      const preparedDesign={...activeDesign,designId:receipt.designId}
      const preparedPlan=buildManufacturingJobPlan(preparedDesign,{...orderPreferences})
      assertMakerRegistrationParity(preparedDesign,orderPreferences,preparedPlan)
      if(preparedPlan.designId!==receipt.designId||
        preparedPlan.physicalCount!==countPhysicalLeds(activeDesign))
        throw Error('The saved Design ID or physical LED count does not match the test plan.')
      const response=await withDeadline(fetch('/api/production/simulate',{
        method:'POST',cache:'no-store',
        headers:{'Content-Type':'application/json',
          'X-Starkeepsake-Admin-Key':adminKey},
        body:JSON.stringify({designId:receipt.designId,accessKey:receipt.accessKey,
          plan:{designId:preparedPlan.designId,version:preparedPlan.version,
            physicalCount:preparedPlan.physicalCount,
            geometryValidated:preparedPlan.geometryValidated,
            parts:preparedPlan.parts.map(p=>({key:p.key,name:p.name,
              group:p.group,quantity:p.quantity,unit:p.unit,required:p.required}))}
        }),
      }),30_000,'The test-order registration timed out. Checking whether it was saved…')
      if(!response.ok){
        let reason='Could not register your TEST order (HTTP '+response.status+').'
        try{
          const body=await response.json() as {error?:string}
          if(body.error)reason=body.error
        }catch{/* Keep a useful status when a proxy returns HTML. */}
        throw Error(reason)
      }
      const result=await response.json() as {order:{designId:string}}
      if(result.order.designId!==receipt.designId)
        throw Error('Test work order and Design ID did not match.')
      finish(receipt.designId)
    }catch(error){
      // A request can finish on the server just as the browser times out.
      // Reconcile by owner-authorized Design ID before reporting failure,
      // avoiding duplicate tests or a false "payment not matched" conclusion.
      let recovered=false
      if(receipt){
        try{
          const check=await withDeadline(fetch('/api/production/simulate?designId='+
            encodeURIComponent(receipt.designId),{
              cache:'no-store',headers:{'X-Starkeepsake-Admin-Key':adminKey}
            }),10_000,'Could not verify test registration.')
          if(check.ok){
            const result=await check.json() as {order:{designId:string}}
            if(result.order?.designId===receipt.designId){
              finish(receipt.designId);recovered=true
            }
          }
        }catch{/* Retain original error and provide a safe retry. */}
      }
      if(!recovered)setSimulationError(error instanceof Error?error.message:
        'Test purchase could not be completed. Retry; no Etsy payment was taken.')
    }finally{setSimulationBusy(false);setSimulationStage(null)}
  }

  if(!draftReady)return <div className="at-shell at-draft-loading" role="status">
    <span className="at-kicker">STARKEEPSAKE / YOUR WORKSHOP</span>
    <span className="at-draft-pulse" aria-hidden="true">✦</span>
    <p>Opening your private work in this browser…</p>
  </div>

  return <div className="at-shell" inert={stage==='refine'&&Boolean(photo)}>
    <a className="at-skip-content" href="#at-workshop-main">Skip to workshop content</a>
    <div className="at-aurora" aria-hidden="true"/>
    <header className="at-header">
      <button type="button" className="at-wordmark" onClick={()=>goToChapter(0)} aria-label="StarKeepsake home">
        <span className="at-logo-mark" aria-hidden="true"><img src="/navbar-compass.svg?v=1" alt="" /></span><span>STAR<span>KEEPSAKE</span><small>THE NIGHT ATELIER</small></span>
      </button>
      <nav className="at-steps" aria-label="Jump between the five workshop chapters">
        <div className="at-chapter-progress" aria-hidden="true">
          <span className="at-chapter-progress-fill" style={{width:`${(atIndex+1)/STEPS.length*100}%`}}/>
        </div>
        {STEPS.map((item,index)=><button type="button" key={item.key}
          className={index===atIndex?'is-current':index<atIndex?'is-done':''}
          aria-current={index===atIndex?'step':undefined}
          aria-label={`Chapter ${index+1}: ${item.label}`}
          title={`Go to chapter ${index+1}: ${item.label.toLowerCase()}`}
          onClick={()=>goToChapter(index as ChapterIndex)}>
          <span>{index<atIndex?'✓':String(index+1).padStart(2,'0')}</span><b className="at-step-full">{item.label}</b><b className="at-step-short" aria-hidden="true">{shortChapterLabels[index]}</b>
        </button>)}
      </nav>
    </header>
    <main id="at-workshop-main" tabIndex={-1} className="at-main" ref={mainRef} data-workshop-stage={stage}>
      {ownerMode&&<p className="at-chapter-notice">Owner test workshop · simulated orders only. <a href="/">Open customer workshop</a></p>}
      {draftNotice&&<div className="at-local-draft-info" role="status">
        <span>✓ {draftNotice}</span>
        <button type="button" onClick={()=>setDraftNotice('')} aria-label="Dismiss local draft notice">×</button>
      </div>}
      {draftError&&<p role="alert" className="at-error at-draft-error">{draftError}</p>}
      {uploadError&&<div role="alert" className="at-upload-feedback"><span>{uploadError}</span><button type="button" aria-label="Dismiss photograph error" onClick={()=>setUploadError('')}>×</button></div>}
      {photoDecodeBusy&&stage!=='welcome'&&<p role="status" className="at-chapter-notice">Checking the replacement photograph…</p>}
      {chapterNotice&&<p role="status" className="at-chapter-notice">{chapterNotice}</p>}
      {restoreBusy&&<p role="status" className="at-design-notice">Opening your private saved design…</p>}
      {restoreError&&<div className="at-design-notice" role="alert">
        We could not open this private design. Check the complete editing link or try opening it again.
        <button type="button" onClick={()=>window.location.reload()}>Try again</button>
        <button type="button" onClick={()=>window.location.replace(window.location.pathname)}>
          Return to this device’s workshop</button>
      </div>}
      {stage==='welcome'&&<section className="at-welcome at-cinematic-welcome">
        <div className="at-welcome-copy">
          <span className="at-kicker">WELCOME TO THE NIGHT ATELIER</span>
          <h1>Every moment<br/>has <em>its own sky.</em></h1>
          <p>A photograph to remember. The real stars from that very night.
            Create a framed print with up to 24 individually illuminated stars.</p>
          <div className="at-welcome-caption"><span>01 / BEGIN WITH A PHOTOGRAPH</span>
            <span>02 / WE’LL FIND YOUR SKY</span><span>03 / MAKE IT YOURS</span></div>
          <div className="at-welcome-actions">
            <button type="button" className="at-primary at-welcome-main-action"
              disabled={photoDecodeBusy}
              onClick={()=>{if(photo)goToChapter(1);else upload.current?.click()}}>
              {photo?'Continue with this photo':'Upload your photograph'} <span aria-hidden="true">↗</span>
            </button>
            {photo&&<div className="at-welcome-secondary-actions">
              <button type="button" className="at-outline" onClick={()=>upload.current?.click()}>
                Replace photograph <span aria-hidden="true">↗</span>
              </button>
            </div>}
            {photo&&<button type="button" className="at-reset-draft"
              onClick={()=>void discardLocalDraft()}>Clear this device's draft and start over</button>}
            <button type="button" className="at-reopen-toggle" aria-expanded={reopenOpen} onClick={()=>setReopenOpen(v=>!v)}>Open a saved design</button>
            {reopenOpen&&<div className="at-reopen-panel">
              <label htmlFor="at-reopen-link">Private editing link</label>
              <input id="at-reopen-link" type="url" value={reopenLink} onChange={e=>{setReopenLink(e.target.value);setReopenInputError('')}} placeholder="Paste your private editing link" autoComplete="off"/>
              <button type="button" className="at-outline" onClick={openPrivateLink}>Open design</button>
              <small>Use the full link you saved earlier. A Design ID alone cannot open a private photo.</small>
              {reopenInputError&&<p role="alert" className="at-error">{reopenInputError}</p>}
            </div>}
          </div>
          {photoDecodeBusy&&<div className="at-photo-replacement-loader" role="status" aria-live="polite">
            <span className="at-photo-loader-orbit" aria-hidden="true">✦</span>
            <span><strong>Preparing your new photograph…</strong>
              <small>Reading its size and getting the sky detector ready.</small></span>
          </div>}
          <small>{photo?'Your browser draft expires 30 days after the last save and is removed when the studio next checks it. Clear your draft on shared devices.':'JPG, PNG or WebP · up to 10 MB · Choose a sharp original photograph for the best print. Sky detection runs on your device.'}</small>
          {error&&<p className="at-error" role="alert">{error}</p>}
        </div>
        <div className={`at-welcome-art ${dragging?'is-dragging':''}`}
          onDragOver={event=>{event.preventDefault();setDragging(true)}}
          onDragLeave={()=>setDragging(false)} onDrop={onDrop}>
          <CinematicWelcomeArt photoUrl={photoUrl}/>
          <div className="at-cinematic-art-footer">
            <span className="at-cinematic-preview-label">{photoUrl?'YOUR PHOTOGRAPH · FRAME PREVIEW':'ILLUSTRATIVE PRODUCT CONCEPT'}</span>
            <button type="button" className="at-cinematic-drop" disabled={photoDecodeBusy} onClick={()=>upload.current?.click()}>
              <span aria-hidden="true">＋</span> {dragging?'Drop your photograph here':photo?'Change this photograph':'Drop or choose your image'}
            </button>
          </div>
        </div>
      </section>}

      {(stage==='detecting'||stage==='calculating')&&<section className={`at-quiet-stage at-appear ${dragging?'is-dragging':''}`}
        onDragOver={event=>{if(stage==='detecting'){event.preventDefault();setDragging(true)}}}
        onDragLeave={()=>setDragging(false)} onDrop={event=>{if(stage==='detecting')onDrop(event)}}>
        {stage==='detecting'
          ?<CinematicSkyScanner photoUrl={photoUrl} phase={detectionPhase}/>
          :<WizardLoader phase={astronomyPhase}/>}
        {stage==='detecting'&&<div className="at-loading-change">
          <button type="button" className="at-outline" onClick={openPhotoReplacement}>
            ⇄ Replace this photo now
          </button>
          <span>Or drop a different picture here — you don't have to wait.</span>
        </div>}
      </section>}

      {stage==='choice'&&<section className="at-atelier-stage at-appear">
        <div className="at-stage-intro">
          <span className="at-kicker">CHAPTER 02 / THE HORIZON</span>
          <h1>Where should<br/><em>your stars live?</em></h1>
          <p>{detectorError?'We couldn’t check this photo automatically. You can still mark its sky yourself.':detected&&detected.skyPercent>=3?'We found open sky in your photograph. Choose how to use it.':detected?'No clear sky was detected. A new sky above the photo is recommended, or mark the sky yourself.':'Choose how your photograph meets the night sky.'}</p>
        </div>
        <div className="at-choice-layout">
          <div className={`at-detection-panel ${dragging?'is-dragging':''}`}
            onDragOver={event=>{event.preventDefault();setDragging(true)}}
            onDragLeave={()=>setDragging(false)} onDrop={onDrop}>
            <div className="at-panel-heading"><strong>YOUR PHOTOGRAPH</strong>
              <span role="status">{detectorError?'DETECTION UNAVAILABLE'
                :detected&&detected.skyPercent>=3?'AI HORIZON FOUND'
                :(savedDesign||design.astronomy)&&!detected?'SAVED COMPOSITION'
                :'NO CLEAR SKY DETECTED'}</span></div>
            <div className="at-detection-image" data-chapter-photo="memory">
              {photoUrl&&showMask&&overlayUrl&&detected&&detected.skyPercent>=3&&
                <img className="at-detection-reveal-base" src={photoUrl} alt="" aria-hidden="true"/>}
              {photoUrl&&<img key={showMask&&overlayUrl?overlayUrl:photoUrl}
                className={showMask&&overlayUrl&&detected&&detected.skyPercent>=3?'at-detection-reveal':''}
                src={showMask&&overlayUrl?overlayUrl:photoUrl}
                alt={showMask&&overlayUrl?'Cyan overlay shows the sky the AI found in your photograph':'Your original photograph'}/>}
              {detected&&detected.skyPercent>=3&&showMask&&<div className="at-mask-key"><i/> Blue marks the sky we found</div>}
            </div>
            <div className="at-detection-foot">
              <label><input type="checkbox" checked={showMask} disabled={!detected||!overlayUrl} onChange={event=>setShowMask(event.target.checked)}/>
                Show detected sky</label>
              <button type="button" onClick={()=>{if(photoUrl)void runDetection(photoUrl)}}>↻ Detect again</button>
            </div>
            <button type="button" className="at-detection-change-photo"
              onClick={openPhotoReplacement} aria-label="Change photograph">
              <span aria-hidden="true">⇄</span> Change photograph <span aria-hidden="true">↗</span>
            </button>
          </div>
          <div className="at-decision">
            <div className="at-decision-eyebrow">CHOOSE YOUR COMPOSITION</div>
            <button type="button" aria-pressed={placement==='within'}
              className={`at-option ${placement==='within'?'is-selected':''}`}
              onClick={()=>setPlacement('within')}>
              <span className="at-option-mini is-within"><i>✦ ✧</i><b/></span>
              <span><strong>Stars woven into your photograph</strong><small>{detected&&detected.skyPercent>=3?'Sky detected — mark and polish the sky before continuing.':'Mark the sky yourself, then polish the photograph.'}</small></span>
              <span className="at-radio" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 16 16" fill="none"><path d="m3.5 8 3 3 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
            </button>
            <button type="button" aria-pressed={placement==='above'}
              className={`at-option ${placement==='above'?'is-selected':''}`}
              onClick={()=>setPlacement('above')}>
              <span className="at-option-mini is-above"><i>✦ ✧</i><b/></span>
              <span><strong>A new sky above your memory</strong><small>{detected&&detected.skyPercent<3?'No clear sky detected — recommended. Keep the entire photo intact.':'Keep the photo intact and place a separate starry sky above it.'}</small></span>
              <span className="at-radio" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 16 16" fill="none"><path d="m3.5 8 3 3 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
            </button>
            <button type="button" className="at-primary at-wide" onClick={choosePlacement}>
              {placement==='within'?'Open photo polishing studio':'Continue with a sky above'} <span>↗</span>
            </button>
            {detected?.lightingEstimate==='likely-daylight'&&!relightingStyle&&<div className="at-relight-suggestion">
              <strong>Does your memory need a nighttime look?</strong>
              <p>This looks like a brightly lit photograph. Optional AI night relighting can change its atmosphere before you polish it.</p>
              <button type="button" className="at-outline" onClick={()=>{setPlacement('within');setOpenRelight(true);setStage('refine')}}>Explore AI night relighting ↗</button>
              <small>Optional paid upgrade in development. Free tools always available. Lighting estimate may be wrong.</small>
            </div>}
            {photo&&<div className="at-relight-suggestion">
              <strong>Prefer not to edit it yourself?</strong>
              <button type="button" className="at-outline" onClick={()=>setAssisted(v=>!v)} aria-expanded={assisted}>
                Let us design it for you <span aria-hidden="true">{assisted?'−':'↗'}</span>
              </button>
              {assisted&&<AssistedDesignRequest/>}
            </div>}
            <p className="at-tiny-note">Sky detection runs on your device. No paid AI call is made automatically.</p>
          </div>
        </div>
      </section>}

      {stage==='refine'&&<section className="at-quiet-stage at-appear">
        <span className="at-kicker">CHAPTER 02 / THE FINISHING TOUCHES</span>
        <h1>Your photo <em>polishing studio.</em></h1>
        <p className="at-refine-prompt">First select where the sky goes. Then adjust the foreground lighting and protect your subjects.</p>
        <button type="button" className="at-outline" onClick={()=>setStage('choice')}>← Back to placement choices</button>
      </section>}

      {stage==='moment'&&<section className="at-atelier-stage at-appear">
        <div className="at-stage-intro">
          <span className="at-kicker">CHAPTER 03 / A PLACE IN TIME</span>
          <h1>Tell us when<br/><em>the stars were yours.</em></h1>
          <p>A birthday, a first hello, or a day you’ll always keep. We’ll travel back to the actual sky above that place and moment.</p>
        </div>
        <div className="at-moment-layout">
          <div className="at-moment-photo" data-chapter-photo="memory">
            {photoUrl&&<img src={placement==='within'&&cutoutUrl?cutoutUrl:photoUrl}
              alt="Your selected memory, ready for the night sky"/>}
            <span>✦ YOUR MEMORY IS READY</span>
            <button type="button" onClick={()=>{capturePhotoTransition('choice');setStage('choice')}}>↶ Change sky placement</button>
          </div>
          <form className="at-moment-form" onSubmit={event=>{event.preventDefault();void revealNight()}}>
            <span className="at-kicker">LET’S FIND YOUR NIGHT</span>
            <label>THE DATE THAT MATTERS
              <input type="date" required min="1850-01-01" max="2149-12-31" value={date}
                onChange={event=>setDate(event.target.value)}/></label>
            <div className="at-time-row">
              <label>THE LOCAL TIME
                <input type="time" value={time} required={!unknownTime} disabled={unknownTime}
                  onChange={event=>setTime(event.target.value)}/></label>
              <label className="at-time-unknown"><input type="checkbox" checked={unknownTime}
                onChange={event=>setUnknownTime(event.target.checked)}/> Time unknown</label>
            </div>
            <p className="at-moment-help">{unknownTime?'We use a representative night sky for that date and location; we won’t claim an exact event time.':'Enter the local time at the place where your memory happened, not your current time zone.'}</p>
            <div className="at-location-picker">
              <div className="at-location-heading">
                <label htmlFor="at-location-query">WHERE DID IT HAPPEN?</label>
                <span className={selected?'at-location-complete':'at-location-required'}>
                  {selected?'✓ Selected':'Selection required'}
                </span>
              </div>
              <div className="at-search-field">
                <input id="at-location-query" type="search" value={query}
                  placeholder="City, town, landmark or address"
                  aria-describedby="at-location-instructions"
                  aria-controls={candidates.length>0?'at-location-results':undefined}
                  aria-expanded={candidates.length>0}
                  onChange={event=>{lookupVersion.current++;setIsSearching(false);setQuery(event.target.value);
                    setCandidates([]);setSelected(null);setError('')}}
                  onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();void findPlace()}}}/>
                <button type="button" onClick={()=>void findPlace()} disabled={isSearching}>
                  <span className="at-search-button-content">
                {isSearching&&<span className="at-search-spinner" aria-hidden="true"/>}
                {isSearching?'Searching the sky map…':'Find places'}
              </span></button>
              </div>
              <p id="at-location-instructions" className="at-place-instructions">
                <span className={selected?'is-complete':''}>1. Search for your place</span>
                <span className={selected?'is-complete':candidates.length?'is-current':''}>
                  2. <strong>Select the matching location</strong> from the list
                </span>
              </p>
              {isSearching&&<div className="at-search-pending" role="status" aria-live="polite">
                <span className="at-search-pending-title">✦ Searching for matching places…</span>
                <div className="at-place-skeleton" aria-hidden="true"><i/><i/><i/></div>
              </div>}
              {candidates.length>0&&<section className="at-place-results-panel"
                aria-label="Choose a matching search result">
                <div className="at-place-results-header" role="status" aria-live="polite">
                  <span className="at-place-step-number">2</span>
                  <div><strong>Choose your location below</strong>
                    <small>Search complete — click the correct result to confirm your place.</small>
                  </div>
                  <span className="at-place-point-arrow" aria-hidden="true">↓</span>
                </div>
                <div id="at-location-results" className="at-place-results" role="group"
                  aria-label="Matching locations">
                  {candidates.slice(0,7).map((item,index)=><button type="button"
                    key={`${item.latitude}-${item.longitude}-${index}`}
                    aria-label={`Select ${item.displayName} as the event location`}
                    onClick={()=>{setSelected(item);setCandidates([]);setError('')}}>
                    <span className="at-place-pin" aria-hidden="true">⌖</span>
                    <span className="at-place-result-name">{item.displayName}{item.formattedAddress!==item.displayName&&<small className="at-place-address">{item.formattedAddress}</small>}</span>
                    <span className="at-place-result-action" aria-hidden="true">Select ↗</span>
                  </button>)}
                </div>
              </section>}
              {selected&&<div className="at-place-confirm" role="status" aria-live="polite">
                <span className="at-place-confirm-check" aria-hidden="true">✓</span>
                <div><strong>Location confirmed</strong><span>{selected.displayName}</span>
                  {selected.formattedAddress!==selected.displayName&&<small>{selected.formattedAddress}</small>}
                  <small>{selected.timeZoneId||'Local time zone will be resolved when you continue.'}</small></div>
                <button type="button" onClick={()=>{setSelected(null);setCandidates([])}}
                  aria-label="Change the selected location">Change</button>
              </div>}
            </div>
            {offline&&<p className="at-tiny-note">Using our offline city index. Exact addresses need the live search service.</p>}
            {selected?.source==='geoapify'&&<p className="at-tiny-note">
              Location search powered by <a href="https://www.geoapify.com/" target="_blank"
                rel="noopener noreferrer">Geoapify</a> using OpenStreetMap and other sources.</p>}
            {error&&<p className="at-error" role="alert">{error}</p>}
            <button className="at-primary at-wide" type="submit" disabled={!selected||!date||(!unknownTime&&!time)}>
              Reveal my night <span>✦</span>
            </button>
            {(!selected||!date||(!unknownTime&&!time))&&<p className="at-place-continue-hint" role="status">
              {!date?'Choose the date of your memory.':!unknownTime&&!time?'Enter a local time or choose Time unknown.':'Select a location from the search results to continue.'}
            </p>}
            <p className="at-tiny-note">We calculate the real stars for your chosen location and time. The photograph’s camera direction will be yours to choose next.</p>
          </form>
        </div>
      </section>}

      {stage==='preview'&&<section className="at-preview-stage at-observatory-stage at-appear">
        <header className="at-observatory-heading">
          <div>
            <span className="at-kicker">CHAPTER 04 / THE OBSERVATORY WORKSHOP</span>
            <h1>Explore <em>your night sky.</em></h1>
            <p>Move the sky to match your memory. Drag the frame or use the
              direction controls to explore the stars above that place.</p>
          </div>
          <div className="at-observatory-context" aria-label="Your selected sky moment">
            <span>YOUR OBSERVATION</span>
            <strong>{chosenName}</strong>
            <small>{date}</small>
          </div>
        </header>
        <div className="at-preview-grid">
          <section className="at-preview-main" aria-label="Interactive sky and photograph">
            <SkyWorkshopPreview
              showroom={false} lightsOn={lightsOn} finish={finish}
              revealPlaying={starRevealPlaying} revealId={starRevealId}
              onReveal={startStarReveal} onStopReveal={stopStarReveal}
              starCountHelp={physicalView&&digitalOnlyCount>0?<StarCountHelp view={physicalView}
                manual={design.physicalStarOverrides?.mode==='manual'}/>:undefined}
              stars={design.stars}
              physicalStarIds={physicalStarIds} photoUrl={photoUrl} cutoutUrl={cutoutUrl}
              layout={placement}
              imageAspect={dimensions?dimensions.width/dimensions.height:1} frameAspect={frameAspect}
              heading={heading} pitch={pitch} fov={fov} skyHeight={skyPercent}
              photoFit={photoFit} glow={atmosphericGlow} tone={skyTone}
              maskAlpha={savedAlpha} maskDimensions={dimensions}
              showPerspectiveGuide={showPerspectiveGuide&&!starRevealPlaying}
              editingPhysicalStars={false}
              onPerspectiveInteract={()=>{stopStarReveal();setShowPerspectiveGuide(false)}}
              onHeading={v=>{stopStarReveal();setShowPerspectiveGuide(false);setHeading(wrapWorkshopHeading(v))}}
              onPitch={v=>{stopStarReveal();setShowPerspectiveGuide(false);setPitch(clampWorkshopPitch(v))}}/>
            <div className="at-preview-caption">
              <div><span>LOCATION & DATE</span><strong>{chosenName}</strong>
                <small>{date}</small></div>
              <div><span>CALCULATED SKY</span>
                <strong>{design.stars.length} Hipparcos stars</strong>
                <small>The illuminated stars are selected in Chapter 05.</small></div>
            </div>
            <div className="at-observatory-quick-controls" onPointerDownCapture={stopStarReveal} onKeyDownCapture={stopStarReveal}>
              <details className="at-observatory-disclosure" open>
                <summary><span>Photo framing</span>
                  <small>{frameLabel} · Fit and crop</small></summary>
                <div className="at-balance-box">
                  <p className="at-frame-fit-note">This is the actual print shape. Fit keeps the whole photo with dark margins; Fill crops without stretching.</p>
                  {placement==='above'&&<label>Sky portion <strong>{skyPercent}%</strong>
                    <input type="range" min="20" max="70" value={skyPercent}
                      onChange={e=>setSkyPercent(Number(e.target.value))}/></label>}
                  <div className="at-fit-list">{photoFits.map(item=><button
                    key={item.id} type="button" aria-pressed={photoFit===item.id} className={photoFit===item.id?'is-selected':''}
                    onClick={()=>setPhotoFit(item.id)}>{item.label}</button>)}</div>
                </div>
              </details>
              <details className="at-observatory-disclosure">
                <summary><span>Light & atmosphere</span>
                  <small>{skyTone==='natural'?'Natural darkness':skyTone==='indigo'?
                    'Midnight indigo':'Deep teal'} · {atmosphericGlow?'Glow on':'Glow off'}</small>
                </summary>
                <div className="at-sky-atmosphere-controls">
                  <label className="at-glow-choice"><input type="checkbox"
                    checked={atmosphericGlow}
                    onChange={event=>setAtmosphericGlow(event.target.checked)}/>
                    Horizon glow</label>
                  <fieldset className="at-tone-choice"><legend>Night sky tone</legend>
                    {([['natural','Natural darkness'],['indigo','Midnight indigo'],
                      ['teal','Deep teal']] as const).map(([value,label])=>
                      <button key={value} type="button" aria-pressed={skyTone===value}
                        onClick={()=>setSkyTone(value)}>{label}</button>)}
                  </fieldset>
                  <small>Atmosphere changes the preview, not the calculated star positions.</small>
                </div>
              </details>
            </div>
          </section>
          <aside className="at-preview-sidebar" aria-label="Perspective and workshop controls" onPointerDownCapture={stopStarReveal} onKeyDownCapture={stopStarReveal}>
            <section className="at-observatory-perspective" aria-label="Camera perspective controls">
              <div className="at-side-heading">
                <span className="at-kicker">01 / VIEW CONTROLS</span>
                <h2>Find your viewpoint</h2>
                <p>Face a direction, then fine-tune your view.</p>
              </div>
              <SkyWorkshopOrientation heading={heading} pitch={pitch} fov={fov}
                onHeading={v=>{stopStarReveal();setShowPerspectiveGuide(false);setHeading(wrapWorkshopHeading(v))}}
                onPitch={v=>{stopStarReveal();setShowPerspectiveGuide(false);setPitch(clampWorkshopPitch(v))}}
                onFov={v=>{stopStarReveal();setShowPerspectiveGuide(false);setFov(v)}}
                onReset={()=>{stopStarReveal();setShowPerspectiveGuide(false);setHeading(wrapWorkshopHeading(suggestedObserverHeading(design.stars)));setPitch(18);setFov(105)}}/>
            </section>
            <details className="at-observatory-disclosure at-observatory-edit">
              <summary><span>Change the original details</span>
                <small>Date, location or photograph</small></summary>
              <div className="at-workshop-actions">
                <button type="button" onClick={editMoment}>Change date or location</button>
                <button type="button" onClick={()=>setStage('choice')}>Change photo composition</button>
                {placement==='within'&&<button type="button"
                  onClick={()=>setStage('refine')}>Refine the horizon again</button>}
                <button type="button" onClick={openPhotoReplacement}>Choose another photograph</button>
              </div>
            </details>
            <div className="at-observatory-next">
              <span className="at-kicker">NEXT / YOUR KEEPSAKE</span>
              <strong>Ready to make it yours?</strong>
              <p>Inspect your illuminated keepsake, choose its frame and prepare your order.</p>
              <button type="button" className="at-primary"
                onClick={()=>{
                  setStage('home')
                  window.scrollTo({top:0,behavior:'auto'})
                }}>
                Continue to purchase <span>↗</span>
              </button>
            </div>
          </aside>
        </div>
        <p className="at-science-caveat">Star positions are calculated for your location, date
          and local time. Perspective is adjustable, but not automatically calibrated
          to the camera direction or lens of the photograph. This artistic preview
          is not a manufacturing-ready file. StarKeepsake is not affiliated with NASA.</p>
      </section>}

      {stage==='home'&&<section className="at-home-stage at-appear">
        <div className="at-home-heading">
          <span className="at-kicker">CHAPTER 05 / BRING YOUR NIGHT HOME</span>
          <h1>A memory made<br/><em>to live with.</em></h1>
          <p>Inspect your frame, watch your selected stars come to life, and prepare your order.</p>
        </div>
        <div className="at-home-layout">
          <div className="at-home-left">
            <div className="at-showroom-feature at-product-feature" data-illumination={lightsOn?'on':'off'}>
              <div className="at-showroom-feature-header">
                <div><span className="at-kicker">YOUR FINISHED DESIGN</span>
                  <strong>{customGeometry?customGeometry.profile.label:finish==='walnut'?'Two-tone walnut':finish==='ebony'?'Matte black':'Natural oak (legacy)'}</strong></div>
                <button type="button" className="at-showroom-light-toggle" aria-pressed={lightsOn}
                  onClick={()=>setLightsOn(value=>!value)}>
                  <span className="at-showroom-light-dot" aria-hidden="true"/>
                  {lightsOn?'Night · LEDs on':'Day · LEDs off'}
                </button>
              </div>
            <InteractiveProductFrame finish={customGeometry?.profile.renderFinish??finish} lightsOn={lightsOn} frameAspect={previewAspect}
              previewMaterial={customGeometry?.profile.previewMaterial}
              depthRatio={customGeometry?customGeometry.profile.depthIn/customGeometry.outerWidth:(frameVariant?.depthIn??2.5)/(design.physicalArtwork.widthMm/25.4+2.5)}
              openingWidthIn={customGeometry?.openingWidth??design.physicalArtwork.widthMm/25.4}
              openingHeightIn={customGeometry?.openingHeight??design.physicalArtwork.heightMm/25.4}
              faceIn={customGeometry?.profile.faceIn??1.25}
              matIn={customGeometry?.mat??0} matStyle={customFrame?.mat??'none'} matColor={customFrame?.matColor??'ivory'} innerColor={customFrame?.innerColor??'black'}>
              <SkyWorkshopPreview
                productView={true} showroom={true} lightsOn={lightsOn} finish={finish}
                stars={!customFrame&&physicalInspector&&physicalOnly?(activeDesign.physicalStars??[]):design.stars}
              physicalStarIds={customFrame?customLedIds:physicalStarIds} photoUrl={photoUrl} cutoutUrl={cutoutUrl}
                layout={placement}
                imageAspect={dimensions?dimensions.width/dimensions.height:1} frameAspect={previewAspect}
                heading={heading} pitch={pitch} fov={fov} skyHeight={skyPercent}
                photoFit={previewFit} glow={atmosphericGlow} tone={skyTone}
                maskAlpha={savedAlpha} maskDimensions={dimensions}
                showPerspectiveGuide={false}
                onPerspectiveInteract={()=>{}}
                onHeading={()=>{}} onPitch={()=>{}}/>
            </InteractiveProductFrame>
              <div className="at-showroom-feature-caption">
                <span>Interactive product visualization</span>
                <span>{customFrame?frameSizeLabel(customFrame.width,customFrame.height):frameLabel} artwork · {previewAspect.toFixed(3)}:1</span>
              </div>
              <button type="button" className="at-outline at-showroom-review-jump" onClick={()=>scrollToStudioSection('.at-customer-order')}>{customFrame?'Review preview options':'Review your design'} ↓</button>
            </div>
            {customFrame&&<div className="at-physical-count-total"><strong>✦ {customLedIds.size} preview LED stars</strong><span>Custom configuration · production not yet approved</span></div>}
            {!customFrame&&<>
            {physicalView&&<div className="at-physical-count-total">
              <div style={{display:'flex',alignItems:'center',gap:8}}>
                <strong>✦ {displayedPhysicalLedCount} physical LED stars</strong>
              </div>
              <span role="status">{digitalOnlyCount>0
                ?physicalView.visibleDigitalCount+' stars in view · '+digitalOnlyCount+' digital-only'
                :'Every displayed star is selected for a physical LED.'}</span>
              {digitalOnlyCount>0&&<StarCountHelp view={physicalView}
                manual={design.physicalStarOverrides?.mode==='manual'}/>}
            </div>}
            {physicalView&&(physicalView.physicalSelection.eligibleStars>24||
              digitalOnlyCount>0)&&
              <section className="at-physical-choices"
                aria-label="Choose which stars have real LED lights">
              <div className="at-physical-choices-heading">
                <div><span className="at-kicker">YOUR ILLUMINATED STARS</span>
                  <strong>{physicalView.physicalStars.length} real star lights ·
                    {' '}{physicalView.visibleDigitalCount} stars in view</strong></div>
                <button type="button" aria-expanded={customizingLights}
                  onClick={()=>{setCustomizingLights(v=>!v);setPhysicalMessage('')}}>
                  {customizingLights?'✓ Done choosing':'✦ Choose illuminated stars'}
                </button>
              </div>
              <p>The physical LEDs are selected from stars with safe drilled
                positions and spacing. A star can remain visible digitally but have
                no physical LED. You can review or swap eligible stars below.</p>
              <p className="at-physical-capacity-summary">
                Up to 24 illuminated stars per keepsake. You can fine-tune
                which stars light up using the selection controls below.
              </p>
              <p className="at-physical-choice-mode" role="status">
                {design.physicalStarOverrides?.mode==='manual'
                  ?'Manual star choices active. Only your selected lights will illuminate.'
                  :'Automatic selection active. Your frame preview shows the chosen physical lights.'}
              </p>
              {physicalView.candidates.length===0&&<p className="at-physical-warning" role="status">
                No stars currently qualify for an LED in the print-safe area.
                Return to Chapter 04 to adjust the direction or sky composition,
                and check the foreground mask if stars are woven into your photograph.
              </p>}
              {design.physicalStarOverrides?.mode==='manual'&&physicalView.physicalStars.length===0&&
                <p className="at-physical-warning" role="status">
                  Your manual selection currently contains no visible LED stars.
                  Choose stars below, or restore the automatic selection.
                </p>}
              {design.physicalStarOverrides?.mode==='manual'&&!customizingLights&&
                <button type="button" className="at-physical-reset" onClick={resetPhysicalLights}>
                  ↺ Restore automatic LED selection
                </button>}
              {!customizingLights&&physicalRestoreId>0&&
                design.physicalStarOverrides?.mode!=='manual'&&
                <p key={physicalRestoreId} className="at-auto-restored" role="status">
                  <span className="at-auto-restored-check" aria-hidden="true">✓</span>
                  <span><strong>Automatic choices restored.</strong> {' '}
                    {physicalView.physicalStars.length} physical lights selected from
                    {' '}{physicalView.physicalSelection.eligibleStars} print-safe stars.
                    The frame preview has been updated.</span>
                </p>}
              {physicalView.unavailableForDrilling>0&&<small>
                {physicalView.unavailableForDrilling} visible stars are near the
                print edge or outside the matching print crop, so they cannot
                receive drilled lights without revising the composition.</small>}
              {physicalView.tooClose>0&&<small>
                {physicalView.tooClose} stars were left digital-only because
                their projected holes would be too close together.</small>}
              {customizingLights&&<>
                <div className="at-home-star-edit-preview">
                  <p>Tap an outlined star here to add or remove its physical light.
                    This editing map shows the full digital sky so unlit stars
                    remain available for selection. Gold rings are selected;
                    dashed rings are digital-only.</p>
                  <SkyWorkshopPreview
                    showroom={true} lightsOn={true} finish={finish}
                    stars={design.stars} physicalStarIds={physicalStarIds}
                    photoUrl={photoUrl} cutoutUrl={cutoutUrl}
                    layout={placement}
                    imageAspect={dimensions?dimensions.width/dimensions.height:1} frameAspect={frameAspect}
                    heading={heading} pitch={pitch} fov={fov} skyHeight={skyPercent}
                    photoFit={photoFit} glow={atmosphericGlow} tone={skyTone}
                    maskAlpha={savedAlpha} maskDimensions={dimensions}
                    showPerspectiveGuide={false}
                    editingPhysicalStars={true} onTogglePhysicalStar={togglePhysicalLight}
                    onPerspectiveInteract={()=>{}} onHeading={()=>{}} onPitch={()=>{}}/>
                </div>
                <div className="at-physical-choice-actions">
                  <span>{physicalView.physicalSelection.selectedStars} selected /
                    {' '}{physicalView.physicalSelection.maxPhysicalStars} maximum</span>
                  <button type="button" onClick={resetPhysicalLights}>↺ Restore automatic choices</button>
                </div>
                {physicalRestoreId>0&&design.physicalStarOverrides?.mode!=='manual'&&
                  <p key={physicalRestoreId} className="at-auto-restored" role="status">
                    <span className="at-auto-restored-check" aria-hidden="true">✓</span>
                    <span><strong>Automatic choices restored.</strong> {' '}
                      {physicalView.physicalStars.length} physical lights selected from
                      {' '}{physicalView.physicalSelection.eligibleStars} print-safe stars.
                      The frame preview has been updated.</span>
                  </p>}
                <p>Tap a star in the sky or its row below to include/exclude its
                  physical LED. This does not remove it from the digital sky.
                  The cap and minimum hole spacing still apply.</p>
                <div className="at-physical-choice-list">
                  {physicalView.candidates.map(({star})=><button key={star.hipparcosId}
                    type="button" aria-pressed={physicalStarIds.has(star.hipparcosId)}
                    className={physicalStarIds.has(star.hipparcosId)?'is-lit':''}
                    onClick={()=>togglePhysicalLight(star.hipparcosId)}>
                    <span aria-hidden="true">{physicalStarIds.has(star.hipparcosId)?'✦':'✧'}</span>
                    HIP {star.hipparcosId} <small>Magnitude {star.magnitude.toFixed(2)}</small>
                    <strong>{physicalStarIds.has(star.hipparcosId)?'LED ON':'Digital only'}</strong>
                  </button>)}
                </div>
              </>}
              {physicalMessage&&<p role="status" className="at-physical-message">{physicalMessage}</p>}
              <small>Changes to the viewing direction can hide a chosen star;
                review your selection before saving. Physical registration still
                requires a production proof.</small>
            </section>}
            {physicalView&&physicalView.physicalSelection.eligibleStars===0&&
              <p className="at-home-star-notice" role="status">
                No stars qualify for physical lights in this view. Adjust the sky
                direction or photo composition in Chapter 04.
              </p>}
            {physicalView&&physicalView.physicalSelection.eligibleStars<=24&&
              design.physicalStarOverrides?.mode==='manual'&&
              <div className="at-home-star-notice" role="status">
                <span>This saved design uses manually chosen lights.</span>
                <button type="button" onClick={resetPhysicalLights}>
                  ↺ Restore automatic star selection
                </button>
              </div>}
            {physicalInspector&&<section className="at-physical-inspector"
              aria-label="Development physical LED star inspector">
              <div className="at-inspector-header">
                <strong>MANUFACTURING STAR INSPECTOR · DEV ONLY</strong>
                <label><input type="checkbox" checked={physicalOnly}
                  onChange={e=>setPhysicalOnly(e.target.checked)}/>
                  Show physical LED stars only in the showroom</label>
              </div>
              <p>{design.physicalStarOverrides?.mode==='manual'?'Manual':'Automatic'} ·
                {' '}{activeDesign.physicalStars?.length??0} selected /
                {' '}{activeDesign.physicalSelection?.eligibleStars??'unknown'} in view and print-safe ·
                {' '}configured maximum {activeDesign.physicalSelection?.maxPhysicalStars??'unknown'} ·
                {' '}{design.stars.length} digital display stars</p>
              {!design.physicalSelection&&<p role="status">
                This saved design predates physical-star selection. Recalculate the night
                to obtain a verified physical subset; no legacy assumptions were made.</p>}
              {activeDesign.physicalStars&&<div className="at-inspector-table-wrap">
                <table><thead><tr><th>LED</th><th>HIP</th><th>Mag.</th>
                  <th>X mm</th><th>Y mm</th><th>Priority / reason</th></tr></thead>
                  <tbody>{activeDesign.physicalStars.map(star=><tr key={star.hipparcosId}>
                    <td>{star.ledIndex}</td><td>{star.hipparcosId}</td>
                    <td>{star.magnitude.toFixed(2)}</td><td>{(star.printXMm??star.xMm).toFixed(3)}</td>
                    <td>{(star.printYMm??star.yMm).toFixed(3)}</td>
                    <td>{star.selectionReason} ({star.selectionPriority.toFixed(2)})</td>
                  </tr>)}</tbody></table>
              </div>}
              {(activeDesign.physicalStars?.length??0)===0&&<p role="status">
                Zero LEDs selected. Inspect the print-safe candidate count above,
                restore automatic selections if manual mode is active, or adjust
                your sky perspective in Chapter 04.
              </p>}
              <small>Projected print coordinates for this camera view, not a drill-ready plan.
                Compare against the physical printed proof.</small>
            </section>}
            </>}
            <p className="at-home-render-note">Selected stars gently twinkle; other stars are printed. Illustrative preview: final materials, depth and brightness may differ.</p>
          </div>
          <aside className="at-home-right">
            <div className="at-home-spec">
              <span className="at-kicker">MADE FROM YOUR MOMENT</span>
              <h2>Your night, <em>framed.</em></h2>
              <CustomFrameControls value={customFrame} standardFinish={finish}
                standardLabel={id=>{const quote=frameQuoteFor(frameQuotes,id);return quote?.mode==='catalog'&&quote.priceCents!=null?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(quote.priceCents/100)+' · Orderable':'Orderable · Price on Etsy'}}
                recommended={suggestedOpening} busy={reviewBusy}
                onSelect={id=>{
                  if(id==='walnut'||id==='ebony'){
                    setCustomFrame(null);
                    const choice=WOOD_OPTIONS.find(option=>option.id===id)
                    if(choice){setFinish(choice.id);setRoom(choice.scene)}
                    return
                  }
                  if(customFrame){setCustomFrame({...customFrame,profile:id});return}
                  setCustomPhotoFit(photoFit)
                  setCustomFrame({...initialCustomFrame(naturalAspect,finish),profile:id})
                }}
                onStart={()=>{setCustomPhotoFit(photoFit);setCustomFrame(initialCustomFrame(naturalAspect,finish))}} onChange={setCustomFrame} onReset={()=>setCustomFrame(null)}/>
              <div className="at-frame-catalog-summary">
                <span className="at-kicker">{customFrame?'CUSTOM ARTWORK OPENING':'ARTWORK SIZE'}</span>
                <strong>{customFrame?frameSizeLabel(customFrame.width,customFrame.height):frameLabel}</strong>
                <small>{customFrame?'Custom size · Preview only':supportedOrder?'Standard artwork opening':'This restored size is not available to order'}</small>
                <small>Whole photo preserves the image with dark print margins if needed. Fill frame crops without stretching.</small>
                <div className="at-fit-list">{photoFits.map(item=><button key={item.id} type="button" aria-pressed={previewFit===item.id}
                  disabled={reviewBusy} className={previewFit===item.id?'is-selected':''} onClick={()=>customFrame?setCustomPhotoFit(item.id):setPhotoFit(item.id)}>{item.label}</button>)}</div>
                <small>{customFrame?'Custom fit changes preview stars only.':'Changing fit updates the visible stars and LED selection. Review before saving.'}</small>
              </div>
              <button type="button" className="at-home-back"
                disabled={reviewBusy} onClick={()=>{setCustomFrame(null);goToChapter(3)}}>
                ← Adjust my sky and perspective
              </button>
            </div>
            {customFrame?<div className="at-customer-order"><strong>Custom design preview</strong><p>Additional supplier styles, custom sizes and mats are not yet available to order. Your standard design remains intact.</p><button className="at-primary at-wide" type="button" onClick={()=>setCustomFrame(null)}>Return to orderable frame</button></div>:<div className="at-customer-order">
              <span className="at-kicker">YOUR KEEPSAKE / FINAL REVIEW</span>
              <h2 className="at-review-heading">Review your keepsake</h2>
              <p className="at-review-intro">Check your framed preview and these choices before ordering. You can still make changes.</p>
              <div className="at-review-summary" aria-label="Your design summary">
                <div className="at-review-photo">
                  <img src={photoUrl} alt="Your selected photograph"/>
                  <div><strong>{placement==='within'?'Sky woven into your photo':'Sky above your photo'}</strong>
                    <button type="button" disabled={reviewBusy} onClick={()=>goToChapter(1)}>Edit photograph &amp; composition</button></div>
                </div>
                <dl>
                  <div><dt>Your moment</dt><dd>{activeDesign.moment.date} · {activeDesign.moment.exactTimeUnknown?'Time unknown':activeDesign.moment.time??'Time not specified'}<small>{activeDesign.moment.location?.displayName??chosenName}{activeDesign.moment.location?.timeZoneId?' · '+activeDesign.moment.location.timeZoneId:''}</small><button type="button" disabled={reviewBusy} onClick={()=>goToChapter(2)}>Edit moment</button></dd></div>
                  <div><dt>Frame &amp; artwork</dt><dd>{finish==='walnut'?'Two-tone walnut':finish==='ebony'?'Matte black':'Natural oak'}<small>{frameLabel} · {photoFits.find(item=>item.id===photoFit)?.label??'Whole photo'} · No mat</small><button type="button" disabled={reviewBusy} onClick={()=>scrollToStudioSection('.at-custom-frame')}>Edit frame</button></dd></div>
                  <div className="at-order-led-count"><dt>Illuminated stars</dt><dd><strong>{displayedPhysicalLedCount} physical LED stars</strong><small>Other stars remain printed.</small><button type="button" disabled={reviewBusy} onClick={()=>goToChapter(3)}>Edit your sky</button></dd></div>
                  <div><dt>Price</dt><dd>{frameQuote?.mode==='catalog'&&supportedOrder?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(frameQuote.priceCents/100):'Price on Etsy'}<small>Confirm the final total and delivery on Etsy.</small></dd></div>
                </dl>
              </div>
              {orderBlockReason&&<p className="at-review-warning" role="status">{orderBlockReason}</p>}
              <button type="button" className="at-review-help" onClick={()=>helpDialog.current?.showModal()}>Questions about your design or order?</button>
              <label htmlFor="at-order-inscription">A short inscription (optional)</label>
              <input id="at-order-inscription" type="text" maxLength={65}
                disabled={reviewBusy}
                value={inscription} placeholder="e.g. The night our story began"
                onChange={event=>setInscription(event.target.value)}/>
              <button type="button" className="at-outline at-wide" disabled={reviewBusy||savedCurrent||!skyMatchesMoment} aria-busy={saveBusy} data-saved={savedCurrent?'true':undefined}
                onClick={()=>void saveDesignNow()}>
                {saveBusy?'Saving design…':savedCurrent?'✓ Design saved for later':'Save design for later'}
              </button>
              {savedCurrent&&<p className="at-review-state" role="status">Your design is saved privately. No purchase has been made.</p>}
              {savedDesign&&!savedCurrent&&<p className="at-review-state" role="status">You have unsaved changes. Save again to keep this version.</p>}
              {saveError&&<p role="alert" className="at-error">{saveError}</p>}
              {!currentOrder&&<button type="button" className="at-primary at-wide"
                disabled={reviewBusy||Boolean(orderBlockReason)} aria-busy={orderBusy} onClick={()=>void buildOrderPacket()}>
                {orderBusy?<><span className="at-order-button-spinner" aria-hidden="true"/>
                  Preparing your keepsake…</>:
                  <>Prepare Etsy order <span aria-hidden="true">✦</span></>}
              </button>}
              {orderBusy&&<div className="at-order-preparing" role="status" aria-live="polite">
                <span className="at-order-preparing-orbit" aria-hidden="true">✦</span>
                <div>
                  <strong>{orderPreparingStep==='save'?'Saving your photograph and choices…':
                    orderPreparingStep==='render'?'Preparing your sky and print files…':
                    'Securely archiving your finished design…'}</strong>
                  <small>{orderPreparingStep==='save'?'Keeping your original photo and frame details together.':
                    orderPreparingStep==='render'?'Including your selected illuminated stars and production references.':
                    'Almost there. Your Etsy Design ID will appear when everything is saved.'}</small>
                  <div className="at-order-preparing-track at-review-progress" aria-label="Preparing order" role="progressbar"><span/></div>
                  <small>Step {orderPreparingStep==='save'?1:orderPreparingStep==='render'?2:3} of 3</small>
                </div>
              </div>}
              {!currentOrder&&<small className="at-order-intro-note">
                We'll securely save your design, including your photograph, stars and frame
                selection. You'll only need your Design ID to finish ordering on Etsy.
              </small>}
              {orderError&&<p role="alert" className="at-error">{orderError}</p>}
              {currentOrder&&<div className="at-ready-packet at-etsy-simple" role="status">
                <div className="at-order-ready-heading">
                  <strong>✓ Ready for Etsy</strong>
                  <small>{currentOrder.manifest.manufacturing?.selectedPhysicalStars}
                    {' '}illuminated stars included. Your design is saved, but not purchased.
                    Follow the two steps below — no photo upload on Etsy.</small>
                </div>
                <div className="at-etsy-handoff-step">
                  <span className="at-etsy-handoff-number">01</span>
                  <div>
                    <strong>Copy your Design ID</strong>
                    <small>This code tells us exactly which photograph, sky and frame
                      you designed.</small>
                    <span className="at-order-reference" aria-label="Your unique Design ID">
                      {currentOrder.manifest.reference}
                    </span>
                    <button type="button" className="at-etsy-copy-id" data-copied={copied==='order'?'true':undefined} onClick={()=>
                      void copyWithFeedback(currentOrder.manifest.reference,'order')}>
                      {copied==='order'?'✓ Copied! Ready to paste on Etsy':'Copy my Design ID'}
                    </button>
                  </div>
                </div>
                <div className="at-etsy-handoff-step">
                  <span className="at-etsy-handoff-number">02</span>
                  <div>
                    <strong>Open Etsy and complete your order</strong>
                    <small>Paste your code into <b>“StarKeepsake Design ID”</b> on Etsy
                      and check out. Your {finish==='walnut'?'Two-tone walnut':'Matte black'}
                      {' '}frame and all design choices are already saved. You don't need to upload
                      your photo or choose a frame again.</small>
                    {etsyCheckoutReady&&selectedEtsyListing
                      ?<a className="at-etsy-checkout" href={selectedEtsyListing.url}
                        target="_blank" rel="noopener noreferrer"
                        onClick={()=>{void navigator.clipboard?.writeText(currentOrder.manifest.reference)
                          .then(()=>setCopied('order')).catch(()=>{})}}>
                        Continue to Etsy ↗</a>
                      :<p className="at-checkout-pending">
                        {selectedEtsyListing
                          ?'Your design has changed. Prepare the latest version before ordering.'
                          :'Your design is saved. Etsy checkout is not available for this frame finish yet.'}
                      </p>}
                    <small>Etsy opens in a new tab. Payment and shipping are handled
                      securely by Etsy.</small>
                  </div>
                </div>
                <small className="at-etsy-unpaid-note">This design is saved, not purchased.
                  We'll connect your Etsy order to it once payment is confirmed using
                  the same Design ID. Enter it exactly as shown. If you enter the wrong code,
                  contact us through Etsy Messages with your order number and the correct Design ID.</small>
                {ownerMode&&<details className="at-maker-backup">
                  <summary>Optional · Keep a copy of your complete design files</summary>
                  <p>Your files are already saved securely for our workshop.
                    This download is just an optional personal backup, not something
                    you need to send to Etsy.</p>
                  <button type="button" onClick={()=>downloadFile(currentOrder.zip,
                    currentOrder.manifest.reference+'-maker-packet.zip')}>
                    Download complete design backup (ZIP)</button>
                </details>}
              </div>}
              {ownerMode&&<div className="at-owner-simulate">
                <span className="at-kicker">OWNER TESTING · NO PAYMENT</span>
                <button type="button" className="at-owner-simulate-toggle"
                  disabled={simulationBusy||orderBusy||saveBusy||restoreBusy}
                  aria-expanded={simulationOpen}
                  onClick={()=>{setSimulationOpen(value=>!value);setSimulationError('')}}>
                  Simulate Etsy Purchase <span aria-hidden="true">↗</span>
                </button>
                <small>For the store owner only. Saves your exact current design
                  as a simulated work order to test the admin manufacturing process.
                  This does not buy anything or contact Etsy.</small>
                {simulationOpen&&<form className="at-owner-simulate-form"
                  onSubmit={event=>void simulateEtsyPurchase(event)}>
                  <label htmlFor="at-test-owner-key">Owner admin access key</label>
                  <input id="at-test-owner-key" type="password" autoComplete="off"
                    minLength={32} required value={simulationKey}
                    disabled={simulationBusy||orderBusy}
                    onChange={event=>setSimulationKey(event.target.value)}
                    placeholder="Your existing Production Studio access key"/>
                  <button type="submit" disabled={simulationBusy||orderBusy}>
                    {simulationBusy?'Preparing test purchase…':
                      'Create simulated purchase in admin'}
                  </button>
                  {simulationBusy&&<div className="at-owner-simulate-progress"
                    role="status" aria-live="polite">
                    <span className="at-order-button-spinner" aria-hidden="true"/>
                    <span>{simulationStage==='authorize'?'Checking owner access…':
                      simulationStage==='prepare'?'Preparing or reusing your private maker archive…':
                      'Registering your TEST work order in Production Studio…'}</span>
                  </div>}
                  <small>The key is used once to authorize this test and is not
                    stored in your browser. Test orders can be deleted in Production Studio.</small>
                </form>}
                {simulationError&&<p role="alert" className="at-owner-simulate-error">
                  {simulationError}</p>}
                {simulationDone===savedDesign?.receipt.designId&&savedCurrent&&
                  <div className="at-owner-simulate-success" role="status">
                    <strong>✓ Test purchase saved · {simulationDone}</strong>
                    <small>This is NOT a real Etsy payment. Your exact design can now
                      be inspected, assembled on paper and checked off in the test work order.</small>
                    <a href={'/admin/production?testDesign='+encodeURIComponent(simulationDone)}
                      target="_blank" rel="noopener noreferrer">
                      Open this test work order in Production Studio ↗
                    </a>
                  </div>}
              </div>}
              {savedCurrent&&savedDesign&&<EtsyDesignConfirmation key={savedDesign.receipt.designId} receipt={savedDesign.receipt}/>}
              {savedCurrent&&savedDesign&&<details className="at-saved-design at-saved-design-private" open>
                <summary>Keep editing later · private reopening link</summary>
                <strong>Saved design: {savedDesign.receipt.designId}</strong>
                <p>Keep this link private. It lets you reopen and edit the design
                  but is not the code to paste into Etsy.</p>
                <button type="button" className="at-outline" onClick={()=>
                  void copyWithFeedback(privateDesignLink(window.location.origin+'/',savedDesign.receipt),'link')}>
                  {copied==='link'?'✓ Private link copied!':'Copy private editing link'}
                </button>
                {copied==='link'&&<span className="at-copy-confirmation" role="status">
                  <span aria-hidden="true">✓</span> Private editing link copied.
                </span>}
                <label className="at-private-link-label">Private editing link
                  <input readOnly value={privateDesignLink(window.location.origin+'/',savedDesign.receipt)} onFocus={event=>event.currentTarget.select()} aria-label="Private editing link" />
                </label>
                <small>Changing choices and saving again creates a new Design ID.
                  Anyone with the private link can reopen your design.</small>
              </details>}
            </div>}
          </aside>
        </div>
      </section>}
    </main>
    <footer className="at-footer"><span>✳ STARKEEPSAKE</span><span>THE BEAUTY OF A NIGHT, HELD FOREVER.</span><button type="button" className="at-footer-help" onClick={()=>helpDialog.current?.showModal()}>Help, contact &amp; policies</button></footer>
    <CustomerHelp dialogRef={helpDialog}/>
    {stage==='refine'&&photo&&<SkyMaskEditor key={photoUrl} file={photo} relightingStyle={relightingStyle} initialRelightOpen={openRelight}
      onUseRelit={useRelitPhoto} onRestoreOriginal={restoreOriginalPhoto}
      initialMask={savedAlpha} initialDarkness={horizonDarkness} initialReflection={reflectionDarkness}
      initialProtectCenter={reflectionProtectCenter} initialSubjectMask={subjectProtectionMask} detectedMask={detected}
      showPolishGuide={showPolishGuide} onDismissPolishGuide={()=>setShowPolishGuide(false)}
      onChapterNavigate={goToChapter} chapterNotice={chapterNotice}
      onApply={saveMask} onClose={()=>{detectionVersion.current++;setStage('choice')}}/>}
    <input ref={upload} type="file" accept="image/jpeg,image/png,image/webp"
      className="at-hidden-file" aria-label="Upload your photograph"
      onChange={event=>{void acceptPhoto(event.currentTarget.files?.[0]);event.currentTarget.value=''}}/>
  </div>
}
