import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {etsyListingForFinish,canContinueToEtsy,trustedEtsyListing,isSavedDesignId}
  from '../src/etsyCheckout.ts'
import {materialsForProductionJob} from '../src/orderFulfillment.ts'
import {makeOrderManifest} from '../src/orderManifest.ts'
import {FRAME_VARIANTS,recommendFrame,frameForTrim,isSellableFrame} from '../src/frameCatalog.ts'
import {proportionalPhotoRect,sourcePointInPhoto,photoClipInsets} from '../src/frameComposition.ts'

const GOOD='SK-0123456789ABCDEF'
const design={physicalArtwork:{widthMm:279.4,heightMm:355.6},moment:{date:'2026-06-16',time:'21:00',location:{displayName:'Joliet'}}}
const prefs={layout:'above',heading:180,pitch:18,fov:105,skyHeight:35,
  photoFit:'fit',tone:'natural',glow:true,finish:'walnut',inscription:''}
const manifest=makeOrderManifest(GOOD,design,prefs,
  {name:'photo.jpg',bytes:3,mime:'image/jpeg'},'2026-11-11T14:00:00Z')
const both={walnut:'https://www.etsy.com/listing/1234567890/walnut-frame',
  ebony:'https://www.etsy.com/listing/2345678901/matte-black-frame'}
test('only real Etsy listing URLs, not shops, redirects or arbitrary hosts',()=>{
  for(const url of [
    'https://www.etsy.com/shop/StarKeepsake','https://evil.com/listing/1234567',
    'https://www.etsy.com.evil.com/listing/1234567',
    'http://www.etsy.com/listing/1234567',
    'https://www.etsy.com/listing/0',
    'https://www.etsy.com/listing/1234567?checkout=1',
    'https://www.etsy.com/listing/1234567#key=SECRET',
    'https://admin:pass@www.etsy.com/listing/1234567',
  ])assert.equal(trustedEtsyListing(url),null,url)
  assert.equal(trustedEtsyListing(both.walnut),both.walnut)
  assert.equal(trustedEtsyListing('https://etsy.com/listing/1234567890/'),
    'https://www.etsy.com/listing/1234567890')
})
test('selected finish routes to the correct Etsy listing',()=>{
  const walnut=etsyListingForFinish('walnut',both)
  const black=etsyListingForFinish('ebony',both)
  assert.equal(walnut?.url,both.walnut)
  assert.equal(black?.url,both.ebony)
  assert.equal(walnut?.requiresFinishSelection,false)
  assert.equal(etsyListingForFinish('oak',both),null)
})
test('shared Design-ID-only listing requires no buyer frame reselection and overrides obsolete finish links',()=>{
  const q=etsyListingForFinish('ebony',{shared:'https://www.etsy.com/listing/12345'})
  assert.equal(q?.requiresFinishSelection,false)
  assert.equal(etsyListingForFinish('walnut',{...both,shared:'https://www.etsy.com/listing/12345'})?.url,'https://www.etsy.com/listing/12345')
  assert.equal(etsyListingForFinish('ebony',{...both,shared:'https://www.etsy.com/listing/12345'})?.url,'https://www.etsy.com/listing/12345')
  assert.equal(q?.finish,'ebony')
  assert.equal(etsyListingForFinish('walnut',{}),null)
  assert.equal(etsyListingForFinish('walnut',{shared:'https://www.etsy.com/shop/whatever'}),null)
})
test('checkout never activates before a valid server saved SK design and matching packet',()=>{
  const listing=etsyListingForFinish('walnut',both)
  const check=(saved,ref,pkt,choice=listing)=>canContinueToEtsy({
    designSaved:saved,savedDesignId:ref,manifest:pkt,listing:choice
  })
  assert.equal(check(true,GOOD,manifest),true)
  assert.equal(check(true,GOOD,{...manifest,design:{...manifest.design,physicalArtwork:{widthMm:406.4,heightMm:508}}}),false)
  assert.equal(check(false,GOOD,manifest),false)
  assert.equal(check(true,'SK-1234567890AB',manifest),false)
  assert.equal(check(true,GOOD,manifest,etsyListingForFinish('ebony',both)),false)
  assert.equal(check(true,GOOD,{...manifest,reference:'SK-1111111111111111'}),false)
  assert.equal(check(true,GOOD,null),false)
  assert.equal(check(true,GOOD,manifest,null),false)
  assert.equal(isSavedDesignId(GOOD),true)
  assert.equal(isSavedDesignId('SK-1234567890AB'),false)
})
const materials={shopId:1,parts:[{sku:'LED-WW',name:'Warm LEDs',unit:'each',
  on_hand:2,unit_cost_cents:300,supplier_name:null,supplier_url:null}],
  plans:[{shop_id:1,receipt_id:12,transaction_id:99,status:'draft'}],
  lines:[{shop_id:1,receipt_id:12,transaction_id:99,sku:'LED-WW',
    quantity_required:4}],
  purchases:[{purchase_id:'p',sku:'LED-WW',quantity_ordered:3,
    quantity_received:1,status:'partially_received',
    supplier_reference:'Amazon actual order',unit_cost_cents_snapshot:300}]
}
test('owner Etsy order panel shows job BOM and existing incoming orders',()=>{
  const r=materialsForProductionJob(materials,1,12,99)
  assert.equal(r.prepared,true)
  assert.deepEqual(r.rows[0].required,4)
  assert.deepEqual(r.rows[0].physicalOnHand,2)
  assert.deepEqual(r.rows[0].pendingFromSuppliers,2)
})
test('absent or foreign BOM is visibly blocked, not interpreted as no materials',()=>{
  assert.equal(materialsForProductionJob(materials,1,12,12).prepared,false)
  assert.equal(materialsForProductionJob(materials,2,12,99).prepared,false)
  assert.equal(materialsForProductionJob(null,1,12,99).prepared,false)
  const missing={...materials,parts:[]}
  assert.equal(materialsForProductionJob(missing,1,12,99).prepared,false)
})
test('customer builder and owner dashboard keep the linked journey',()=>{
  const source=readFileSync(new URL('../src/pages/ExperiencePage.tsx',import.meta.url),'utf8')
  const owner=readFileSync(new URL('../src/pages/ProductionDashboardPage.tsx',import.meta.url),'utf8')
  assert.match(source,/savedDesignId:receipt\.designId/)
  assert.match(source,/await withDeadline\(saveDesignNow\(\)/)
  assert.match(source,/canContinueToEtsy/)
  assert.match(source,/Copy my Design ID/)
  assert.match(source,/currentOrder\.manifest\.reference/)
  assert.ok(!source.includes('verifiedEtsyLink'))
  assert.match(owner,/materialsForProductionJob/)
  assert.match(owner,/View combined Amazon shopping checklist/)
  assert.match(owner,/Use the frame finish stored in the saved Design ID/)
  assert.match(owner,/Needs attention/)
  assert.match(owner,/designRecoveryMessage/)
  assert.doesNotMatch(source,/select the matching\s/)
})

test('buyer handoff uses Design ID only; PNG and uploads are not required',()=>{
  const source=readFileSync(new URL('../src/pages/ExperiencePage.tsx',import.meta.url),'utf8')
  const maker=readFileSync(new URL('../src/customerOrder.ts',import.meta.url),'utf8')
  const flow=source.split('async function buildOrderPacket()')[1].split('if(!draftReady)')[0]
  const checkout=source.split('className="at-ready-packet at-etsy-simple"')[1]
  assert.match(flow,/await withDeadline\(freezeManufacturingPacket\(receipt,packet\)/)
  assert.match(flow,/setPreparedOrder\(\{key,packet\}\)/)
  assert.doesNotMatch(flow,/downloadFile|etsyDesignCardFilename/)
  assert.match(checkout,/Copy my Design ID/)
  assert.match(checkout,/Continue to Etsy/)
  assert.match(checkout,/StarKeepsake Design ID/)
  assert.match(checkout,/no photo upload on Etsy/)
  assert.match(checkout,/You don't need to upload/)
  assert.doesNotMatch(checkout,/Download design card|PNG|upload this/)
  assert.match(maker,/photo-quality-report\.json/)
  assert.match(source,/currentOrder\.manifest\.reference/)
})

test('frame catalog only recommends enabled variants and retains known size/finish identity',()=>{
  for(const aspect of [.5,11/14,1,2]){
    assert.equal(recommendFrame(aspect,'walnut')?.id,'SK-FR-11X14-WALNUT')
    assert.equal(recommendFrame(aspect,'ebony')?.id,'SK-FR-11X14-EBONY')
  }
  assert.equal(recommendFrame(.8,'oak'),null)
  assert.equal(frameForTrim(279.4,355.6,'ebony')?.depthIn,3.5)
  assert.equal(isSellableFrame(203.2,254,'walnut'),false)
  assert.equal(FRAME_VARIANTS.filter(v=>v.enabled).length,2)
  const hypothetical=FRAME_VARIANTS.map(v=>({...v,enabled:v.finish==='walnut'}))
  assert.equal(recommendFrame(.75,'walnut',hypothetical)?.id,'SK-FR-12X16-WALNUT')
})
test('proportional trim mapping preserves image ratio and excludes bars from woven stars',()=>{
  const target=11/14
  for(const source of [.5,1,16/9])for(const fit of ['fit','center-crop','top-crop','bottom-crop','stretch']){
    const rect=proportionalPhotoRect(source,target,fit)
    assert.ok(Math.abs(rect.width*target/rect.height-source)<1e-9)
    assert.ok(sourcePointInPhoto(.5,.5,rect))
    const insets=photoClipInsets(rect)
    if(fit==='fit'){
      assert.ok(rect.width<=1&&rect.height<=1)
      if(rect.y>0)assert.equal(sourcePointInPhoto(.5,0,rect),null)
      if(rect.x>0)assert.equal(sourcePointInPhoto(0,.5,rect),null)
    }else{
      assert.ok(rect.width>=1&&rect.height>=1)
      assert.ok(insets.every(n=>n<1e-9))
    }
  }
  assert.deepEqual(proportionalPhotoRect(2,target,'stretch'),proportionalPhotoRect(2,target,'center-crop'))
})

test('supplier frame geometry separates artwork, mat and moulding',async()=>{const {initialCustomFrame,customFrameGeometry,recommendedOpening}=await import('../src/supplierFrameProfiles.ts');const c=initialCustomFrame(1.5,'ebony');assert.deepEqual(recommendedOpening(1.5),{width:14,height:9.375});const g=customFrameGeometry({...c,width:11,height:14,mat:'single',border:.5});assert.equal(g.interiorWidth,12);assert.equal(g.interiorHeight,15);assert.equal(g.outerWidth,14.5);assert.equal(g.outerHeight,17.5);assert.equal(g.profile.priceCents,null);assert.equal(customFrameGeometry({...c,profile:'walnut',width:8,height:10}).supplierRangeOk,false)})

test('shadow-box visual layers leave air gap, real 3mm panel and rear clearance',async()=>{
 const {shadowBoxLayers}=await import('../src/shadowBoxGeometry.ts')
 for(const depth of [1,2.5,3.5,8]){
  const g=shadowBoxLayers(depth)
  assert.ok(g.glazingFront>0)
  assert.ok(g.glazingBack>g.glazingFront)
  assert.ok(g.printFront>g.glazingBack)
  assert.ok(Math.abs(g.printFront-g.glazingBack-g.airGap)<1e-9)
  assert.ok(Math.abs((g.sintraBack-g.printFront)*25.4-3)<1e-9)
  assert.ok(g.rearInner>g.sintraBack)
  assert.ok(g.outerDepth>g.rearInner)
 }
 assert.equal(shadowBoxLayers(2.5).airGap,1.15)
 assert.equal(shadowBoxLayers(3.5,{airGapIn:.8}).airGap,.8)
})

test('product wheel zoom is monotonic, bounded and independent of crop',async()=>{
 const {wheelZoom,ZOOM_MIN,ZOOM_MAX}=await import('../src/productZoom.ts')
 assert.ok(wheelZoom(1,-120,0,500)>1)
 assert.ok(wheelZoom(1,120,0,500)<1)
 assert.equal(wheelZoom(ZOOM_MAX,-1000,0,500),ZOOM_MAX)
 assert.equal(wheelZoom(ZOOM_MIN,1000,0,500),ZOOM_MIN)
 assert.equal(wheelZoom(1,-3,1,500),wheelZoom(1,-48,0,500))
 assert.equal(wheelZoom(1,NaN,0,500),1)
})
test('GPU shadow box keeps a single artwork plane at the actual opening and transparent glazing in front',async()=>{
 const {shadowBoxSurfaces}=await import('../src/components/shadowBoxMesh.ts')
 const {shadowBoxLayers}=await import('../src/shadowBoxGeometry.ts')
 for(const [w,h,mat] of [[11,14,0],[16,9,.5],[8,20,1]]){
  const layers=shadowBoxLayers(2.5)
  const surfaces=shadowBoxSurfaces({width:w+2*(1.25+mat),height:h+2*(1.25+mat),openingWidth:w,openingHeight:h,face:1.25,mat,matStyle:mat?'double':'none',matColor:'ivory',innerColor:'black',layers})
  const print=surfaces.filter(s=>s.kind===3)
  assert.equal(print.length,1)
  const x=[],y=[],z=[]
  for(let i=0;i<print[0].data.length;i+=8){x.push(print[0].data[i]);y.push(print[0].data[i+1]);z.push(print[0].data[i+2])}
  assert.equal(Math.max(...x)-Math.min(...x),w)
  assert.equal(Math.max(...y)-Math.min(...y),h)
  assert.ok(z.every(n=>Math.abs(n-(layers.outerDepth/2-layers.printFront+.002))<.00001))
  const glazing=surfaces.filter(s=>s.kind===4)
  assert.ok(glazing.length>=5)
  assert.ok(glazing[0].data[2]>z[0])
  assert.ok(surfaces.every(s=>s.data.length%8===0&&Array.from(s.data).every(Number.isFinite)))
 }
})

test('product zoom accumulates small trackpad deltas and eases monotonically',async()=>{
 const {wheelZoom,easeProductZoom}=await import('../src/productZoom.ts')
 assert.ok(wheelZoom(1,-1,0,500)>1)
 assert.ok(wheelZoom(1,1,0,500)<1)
 let current=1
 for(let i=0;i<120;i++){
  const next=easeProductZoom(current,2,16)
  assert.ok(next>=current&&next<=2);current=next
 }
 assert.equal(current,2)
 let down=2
 for(let i=0;i<120;i++)down=easeProductZoom(down,.75,16)
 assert.equal(down,.75)
 assert.ok(easeProductZoom(1,2,16)<1.3)
 assert.ok(Math.abs(easeProductZoom(easeProductZoom(1,2,16),2,16)-easeProductZoom(1,2,32))<1e-9)
})

 test('product pinch zoom scales proportionally, reverses at limits and rejects invalid contacts',async()=>{
  const {pinchProductZoom,ZOOM_MIN,ZOOM_MAX}=await import('../src/productZoom.ts')
  assert.equal(pinchProductZoom(1,100,150),1.5)
  assert.equal(pinchProductZoom(1.5,150,100),1)
  assert.equal(pinchProductZoom(2,100,200),ZOOM_MAX)
  assert.ok(pinchProductZoom(ZOOM_MAX,200,190)<ZOOM_MAX)
  assert.equal(pinchProductZoom(1,100,20),ZOOM_MIN)
  assert.ok(pinchProductZoom(ZOOM_MIN,20,25)>ZOOM_MIN)
  for(const [a,b] of [[0,100],[100,0],[NaN,100],[100,Infinity],[2,100]])assert.equal(pinchProductZoom(1,a,b),1)
 })

test('supplier collection includes every current public shadowbox style and isolates preview materials',async()=>{
 const {SUPPLIER_PROFILES,customFrameGeometry,initialCustomFrame}=await import('../src/supplierFrameProfiles.ts')
 assert.equal(SUPPLIER_PROFILES.length,26)
 assert.equal(new Set(SUPPLIER_PROFILES.map(p=>p.id)).size,26)
 assert.equal(SUPPLIER_PROFILES.filter(p=>p.depthIn>=1.5).length,10)
 for(const p of SUPPLIER_PROFILES){
  assert.ok(p.faceIn>0&&p.depthIn>0)
  assert.equal(p.priceCents,null)
  const g=customFrameGeometry({...initialCustomFrame(11/14,'walnut'),profile:p.id})
  assert.equal(g.profile.id,p.id)
  assert.equal(g.outerWidth,g.interiorWidth+2*p.faceIn)
 }
 assert.equal(SUPPLIER_PROFILES.find(p=>p.id==='charcoal-satin').depthConflict,true)
 assert.equal(SUPPLIER_PROFILES.find(p=>p.id==='silver').previewMaterial.rgb.length,3)
})

test('owner recovery messages and review reasons remain manual and do not guess IDs',async()=>{
  const {designReviewReason,designRecoveryMessage,needsOrderAttention,SHARED_ETSY_LISTING_ID}=await import('../src/etsyOrderReview.ts')
  assert.equal(SHARED_ETSY_LISTING_ID,4615287450)
  assert.equal(designReviewReason('design_not_found',1,SHARED_ETSY_LISTING_ID),'Design ID not found or expired')
  assert.match(designReviewReason('matched',2,SHARED_ETSY_LISTING_ID),/Quantity needs review/)
  assert.match(designReviewReason('matched',1,99),/Different or unverified/)
  assert.ok(needsOrderAttention('Review design'))
  assert.ok(!needsOrderAttention('Ready for review'))
  const message=designRecoveryMessage(123)
  assert.match(message,/#123/)
  assert.match(message,/19-character/)
  assert.match(message,/Etsy Messages/)
  assert.doesNotMatch(message,/SK-[0-9A-F]{16}/)
})
