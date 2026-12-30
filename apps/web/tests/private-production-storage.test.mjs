import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DESIGN_RE,KEY_RE,NUMBER_RE,frozenPath,
  checklistPrefix,STEP_IDS} from '../server/archiveAccess.js'
import {SUPPLIER_CANDIDATES,supplierCandidateFor} from '../src/supplierCandidates.ts'
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8')

test('immutable archived ZIP path is tied to server SK-ID and has no public access',()=>{
  assert.equal(DESIGN_RE.test('SK-0123456789ABCDEF'),true)
  assert.equal(DESIGN_RE.test('TRIAL-NO-ETSY-PAYMENT'),false)
  assert.equal(KEY_RE.test('a'.repeat(43)),true)
  assert.equal(KEY_RE.test('tiny'),false)
  assert.equal(frozenPath('SK-0123456789ABCDEF'),
    'production/designs/SK-0123456789ABCDEF/frozen-v1.zip')
  const source=read('../api/production/freeze.js')
  assert.match(source,/allowedContentTypes:\['application\/zip'\]/)
  assert.match(source,/allowOverwrite:false/)
  assert.match(source,/await authorizeDesign/)
  assert.match(source,/onUploadCompleted/)
  assert.match(read('../src/frozenPacket.ts'),/access:'private'/)
})

test('original ZIP must be frozen before Etsy-ready state is displayed',()=>{
  const app=read('../src/pages/ExperiencePage.tsx')
  const freeze=app.indexOf('withDeadline(freezeManufacturingPacket(receipt,packet)')
  const ready=app.indexOf('setPreparedOrder({key,packet})')
  assert.ok(freeze>0 && ready>freeze)
  assert.match(app,/currentOrder\.manifest\.manufacturing\?\.selectedPhysicalStars/)
  assert.match(app,/illuminated stars included\. Your design is saved, but not purchased\./)
  assert.match(app,/\{ownerMode&&<details className="at-maker-backup">/)
  assert.match(app,/Download complete design backup \(ZIP\)/)
  assert.doesNotMatch(app,/etsyDesignCardFilename|Download design card again/)
  assert.match(app,/Copy my Design ID/)
  assert.match(app,/Continue to Etsy/)
})

test('checklist is 23 paid-job-scoped durable records, not browser localStorage',()=>{
  assert.equal(STEP_IDS.size,23)
  assert.equal(NUMBER_RE.test('17'),true)
  assert.equal(NUMBER_RE.test('../etc'),false)
  assert.equal(checklistPrefix('17','42','SK-0123456789ABCDEF'),
    'production/checklists/17/42/SK-0123456789ABCDEF/')
  const code=read('../api/production/checklist.js')
  const ui=read('../src/pages/OwnerManufacturingPlan.tsx')
  assert.match(code,/await authorizePaidJob/)
  assert.match(code,/allowOverwrite:true/)
  assert.match(ui,/serverReady/)
  assert.match(ui,/updateStep/)
  assert.doesNotMatch(ui,/localStorage/)
})
test('owner must verify matched paid Etsy item before Blob read/write',()=>{
  const auth=read('../server/archiveAccess.js')
  assert.match(auth,/\/api\/admin\/production\/jobs\//)
  assert.match(auth,/\/api\/admin\/production\/orders/)
  assert.match(auth,/awaiting_review/)
  const file=read('../api/production/archive.js')
  assert.match(file,/authorizePaidJob/)
  assert.match(file,/get\(pathname,\{access:'private'/)
  assert.match(file,/privateHeaders/)
})

test('no anonymous request can access any storage function',async()=>{
  const freeze=(await import('../api/production/freeze.js')).default
  const archive=(await import('../api/production/archive.js')).default
  const checklist=(await import('../api/production/checklist.js')).default
  const samples=[
    [freeze,'/api/production/freeze?designId=SK-0123456789ABCDEF'],
    [archive,'/api/production/archive?receiptId=77&transactionId=88'],
    [checklist,'/api/production/checklist?receiptId=77&transactionId=88'],
  ]
  for(const [handler,path] of samples){
    const response=await handler.fetch(new Request('https://example.invalid'+path))
    assert.equal(response.status,401)
    assert.equal(response.headers.get('Cache-Control'),'private, no-store')
  }
  const response=await checklist.fetch(new Request('https://example.invalid'+samples[2][1],{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({stepId:'frame',checked:true}),
  }))
  assert.equal(response.status,401)
})

test('Vite SPA routing excludes Vercel production endpoints',()=>{
  const route=JSON.parse(read('../vercel.json'))
  assert.equal(route.rewrites[0].source,'/api/:path*')
  assert.equal(route.rewrites[0].destination,'/api/:path*')
})
test('supplier research never implies validated stock or power safety',()=>{
  assert.ok(SUPPLIER_CANDIDATES.length>=8)
  assert.ok(SUPPLIER_CANDIDATES.every(s=>s.status==='LISTED_NOT_BUILD_VALIDATED'&&
    new URL(s.url).protocol==='https:'))
  assert.match(supplierCandidateFor('star_led')?.product??'',/LED3FWAW/)
  assert.equal(supplierCandidateFor('wall_power')?.buildValidation,'Research Candidate')
  assert.equal(supplierCandidateFor('fuse')?.buildValidation,'Research Candidate')
  assert.match(supplierCandidateFor('fuse')?.notes??'',/Holder only/i)
})

test('owner-only simulated orders cannot be created, listed or deleted anonymously',async()=>{
  const simulator=(await import('../api/production/simulate.js')).default
  const url='https://example.invalid/api/production/simulate'
  for(const [method,query] of [['GET',''],['DELETE','?designId=SK-0123456789ABCDEF']]){
    const res=await simulator.fetch(new Request(url+query,{method}))
    assert.equal(res.status,401)
    assert.equal(res.headers.get('Cache-Control'),'private, no-store')
  }
  const noOwner=await simulator.fetch(new Request(url,{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({designId:'SK-0123456789ABCDEF',accessKey:'a'.repeat(43)})}))
  assert.equal(noOwner.status,401)
})
test('test purchases require owner key, actual saved design and already frozen archive',()=>{
  const server=read('../api/production/simulate.js')
  const auth=read('../server/archiveAccess.js')
  assert.match(server,/await authorizeOwner\(request\)/)
  assert.match(server,/await authorizeDesign\(body\.designId,body\.accessKey\)/)
  assert.match(server,/findBlob\(frozenPath\(body\.designId\)\)/)
  assert.match(server,/status:'SIMULATED_NOT_PAID'/)
  assert.match(server,/production\/simulations\/orders\//)
  assert.match(server,/STEP_IDS/)
  assert.match(server,/view==='checklist'/)
  assert.match(server,/await del\(\[pathFor\(id\),/)
  assert.match(server,/DO NOT delete the saved design/)
  assert.doesNotMatch(server,/api\/admin\/production\/sync|api\/webhooks\/etsy/)
  assert.match(auth,/export async function authorizeOwner/)
  assert.match(auth,/\/api\/admin\/designs/)
})
test('real Etsy authorization and simulated checklist use distinct validated paths',()=>{
  const original=read('../src/pages/OwnerProductionFiles.tsx')
  const plan=read('../src/pages/OwnerManufacturingPlan.tsx')
  const dash=read('../src/pages/ProductionDashboardPage.tsx')
  assert.match(original,/simulated=false/)
  assert.match(original,/simulationUrl\+'\&view=design'/)
  assert.match(original,/simulationUrl\+'\&view=archive'/)
  assert.match(original,/URL\.createObjectURL\(prepared\.sheet\)/)
  assert.match(plan,/simulated=false/)
  assert.match(plan,/view=checklist/)
  assert.match(plan,/await fetch\(endpoint/)
  assert.match(dash,/Your simulated purchases/)
  assert.match(dash,/deleteTestOrder/)
  assert.match(dash,/simulated materials=\{materials\}/)
  assert.match(dash,/setTestOrders\(orders=>orders\.filter/)
  assert.match(dash,/purchasedDesigns=useMemo/)
})

test('simulated order supports fast owner authentication and per-ID reconciliation',()=>{
  const server=read('../api/production/simulate.js')
  const ui=read('../src/pages/ExperiencePage.tsx')
  assert.match(server,/view==='auth'/)
  assert.match(server,/authorized:true/)
  assert.match(server,/request.method==='GET'&&!view/)
  assert.match(server,/order:publicOrder\(record\)/)
  assert.match(ui,/Checking owner access/)
  assert.match(ui,/withDeadline\(getFrozenStatus/)
  assert.match(ui,/encodeURIComponent\(receipt\.designId\)/)
  assert.doesNotMatch(server,/\/api\/admin\/production\/sync/)
})

// Regression: credentials are sent only to the configured HTTPS authority.
test('private upstream authorization rejects redirects and invalid backend configuration',async()=>{
  const {authorizeDesign,authorizePaidJob,authorizeOwner,authorizedDesignAsset}=await import('../server/archiveAccess.js')
  const originalFetch=globalThis.fetch
  const originalBackend=process.env.VITE_API_BASE_URL
  const calls=[]
  const id='SK-0123456789ABCDEF',key='a'.repeat(43),owner='b'.repeat(43)
  const req=new Request('https://example.invalid/api/production/archive',{
    headers:{'X-Starkeepsake-Admin-Key':owner}
  })
  try{
    process.env.VITE_API_BASE_URL='https://authority.example.invalid/'
    globalThis.fetch=async(url,options)=>{
      calls.push({url,options})
      // Model fetch's redirect:error behavior without making an external request.
      if(options.redirect==='error')throw new TypeError('Redirect rejected')
      throw new Error('Credential-bearing fetch did not reject redirects')
    }
    for(const action of [()=>authorizeDesign(id,key),()=>authorizePaidJob(req,'77','88'),
      ()=>authorizeOwner(req),()=>authorizedDesignAsset(id,key,'original')]){
      await assert.rejects(action,/Redirect rejected/)
    }
    assert.equal(calls.length,4)
    for(const {url,options} of calls){
      assert.equal(new URL(url).origin,'https://authority.example.invalid')
      assert.equal(options.redirect,'error')
      assert.equal(options.cache,'no-store')
      assert.ok(options.signal instanceof AbortSignal)
    }
    const count=calls.length
    await assert.rejects(()=>authorizeDesign('../private',key),/Invalid saved-design/)
    await assert.rejects(()=>authorizePaidJob(req,'../77','88'),/Invalid Etsy receipt/)
    assert.equal(calls.length,count)
    for(const invalid of ['http://authority.example.invalid','https://user:pass@authority.example.invalid','https://authority.example.invalid/?redirect=1','https://authority.example.invalid/#key']){
      process.env.VITE_API_BASE_URL=invalid
      await assert.rejects(()=>authorizeDesign(id,key),/authorization service unavailable/)
    }
    assert.equal(calls.length,count)
    process.env.VITE_API_BASE_URL='https://authority.example.invalid'
    globalThis.fetch=async()=>Response.json({designId:'SK-FFFFFFFFFFFFFFFF',design:{},preferences:{}})
    await assert.rejects(()=>authorizeDesign(id,key),/Saved design does not match/)
  }finally{
    globalThis.fetch=originalFetch
    if(originalBackend===undefined)delete process.env.VITE_API_BASE_URL
    else process.env.VITE_API_BASE_URL=originalBackend
  }
})
test('studio response headers prevent framing and suppress referrer information',()=>{
  const config=JSON.parse(read('../vercel.json'))
  const headers=Object.fromEntries(config.headers.find(rule=>rule.source==='/:path*').headers.map(h=>[h.key.toLowerCase(),h.value]))
  assert.equal(headers['x-frame-options'],'DENY')
  assert.equal(headers['x-content-type-options'],'nosniff')
  assert.equal(headers['referrer-policy'],'no-referrer')
})

test('private JSON control payloads have a real byte limit and fail safely',async()=>{
 const {readBoundedJson}=await import('../server/archiveAccess.js')
 const request=(body,headers={})=>new Request('https://example.invalid',{method:'POST',body,headers})
 assert.deepEqual(await readBoundedJson(request('{"checked":true}'),128),{checked:true})
 await assert.rejects(()=>readBoundedJson(request(JSON.stringify({v:'x'.repeat(500)})),128),e=>e.status===413)
 await assert.rejects(()=>readBoundedJson(request('{"x":1}',{'content-length':'10000'}),128),e=>e.status===413)
 await assert.rejects(()=>readBoundedJson(request('not JSON'),128),e=>e.status===400)
 const freeze=(await import('../api/production/freeze.js')).default
 const res=await freeze.fetch(request(JSON.stringify({v:'x'.repeat(70*1024)})))
 assert.equal(res.status,413)
 assert.equal(res.headers.get('Cache-Control'),'private, no-store')
})

test('private download paths validate authoritative archive bytes before release',()=>{
  for(const name of ['archive','simulate']){
    const source=read('../api/production/'+name+'.js')
    assert.match(source,/await verifiedArchiveBytes/)
    assert.match(source,/new Response\(archiveStream\(bytes\)/)
  }
})
test('stream byte bounds reject truncated and oversized content',async()=>{
  const {boundedBytes}=await import('../server/makerArchiveValidation.js')
  const stream=bytes=>new Blob([bytes]).stream()
  assert.deepEqual(await boundedBytes(stream('abc'),3,3),new Uint8Array([97,98,99]))
  await assert.rejects(()=>boundedBytes(stream('abc'),2),e=>e.status===409)
  await assert.rejects(()=>boundedBytes(stream('abc'),4,4),e=>e.status===409)
})

test('checkout and correction require a private receipt matching the exact archive identity',async()=>{
 const {validVerification,verificationPath}=await import('../server/frozenVerification.js')
 const id='SK-0123456789ABCDEF',blob={pathname:'production/designs/'+id+'/frozen-v1.zip',size:123,uploadedAt:new Date('2026-12-30T00:00:00Z')}
 const receipt={version:'maker-source-registration-v1',designId:id,path:blob.pathname,size:blob.size,uploadedAt:blob.uploadedAt.toISOString(),sha256:'a'.repeat(64)}
 assert.equal(validVerification(receipt,id,blob),true)
 for(const other of [{...blob,size:124},{...blob,uploadedAt:new Date('2026-12-31T00:00:00Z')},{...blob,pathname:'wrong.zip'}])
   assert.equal(validVerification(receipt,id,other),false)
 assert.equal(validVerification({...receipt,designId:'SK-FFFFFFFFFFFFFFFF'},id,blob),false)
 assert.equal(validVerification({...receipt,sha256:'bad'},id,blob),false)
 assert.notEqual(verificationPath(id),blob.pathname)
 assert.match(read('../api/production/freeze.js'),/await verifiedArchiveBytes/)
 assert.match(read('../api/production/freeze.js'),/await recordVerification/)
 assert.match(read('../api/production/correct-design.js'),/await findVerification/)
 assert.match(read('../src/frozenPacket.ts'),/status\.archived&&status\.verified!==true/)
})
