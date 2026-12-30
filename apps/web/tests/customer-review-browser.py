"""Run the actual customer studio with a synthetic local draft; no real API writes.
Screenshots and assertions cover the Day 3 review and frame selection on desktop/mobile.
"""
from pathlib import Path
from email import policy
from email.parser import BytesParser
import json
import os
import subprocess
import time
import tempfile
import urllib.request
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"visual-test-results"
OUT.mkdir(exist_ok=True)
URL="http://127.0.0.1:4173"
# Explicit synthetic listing; no browser navigation to Etsy or external writes.
server=subprocess.Popen(["npm","exec","--","vite","--host","127.0.0.1","--port","4173","--strictPort"],cwd=ROOT,env={**os.environ,"VITE_ETSY_LISTING_URL":"https://www.etsy.com/listing/1234567890/synthetic-browser-test","VITE_ETSY_LISTING_WALNUT_URL":"","VITE_ETSY_LISTING_EBONY_URL":""})
try:
    for _ in range(60):
        try:
            with urllib.request.urlopen(URL,timeout=1): break
        except OSError: time.sleep(1)
    else: raise RuntimeError("Vite did not start")
    with sync_playwright() as p:
        browser=p.chromium.launch(args=["--enable-webgl","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        page=browser.new_page(viewport={"width":1440,"height":1000},reduced_motion="reduce")
        errors=[]
        page.on("pageerror",lambda error: errors.append(str(error)))
        # Isolated local app: no live API, no provider, no payment.
        def intercept(route):
            url=route.request.url
            if url.startswith(URL) and "/api/" not in url: route.continue_()
            else: route.fulfill(status=503,content_type="application/json",body='{"error":"Offline synthetic browser test"}')
        page.route("**/*",intercept)
        page.goto(URL)
        expect(page.get_by_role("button",name="Upload your photograph",exact=False)).to_be_visible(timeout=20000)
        page.screenshot(path=str(OUT/"day3-01-welcome.png"),animations="disabled")
        # Seed the same IndexedDB format used by real customer resume.
        page.evaluate("""async () => {
          const {writeLocalWorkshopDraft}=await import('/src/localWorkshopDraft.ts');
          const {createTrialPhoto,fallbackTrialStars,fallbackTrialCalculation,TRIAL_DATE,TRIAL_TIME}=await import('/src/trialOrderFixture.ts');
          const {INITIAL_DESIGN_SPEC}=await import('/src/designSpec.ts');
          const {SAMPLE_LOCATIONS,resolveSampleMoment}=await import('/src/sampleLocationFallback.ts');
          const photo=await createTrialPhoto();
          const selected=SAMPLE_LOCATIONS[0];
          const moment=resolveSampleMoment(TRIAL_DATE,TRIAL_TIME,false,selected);
          const stars=fallbackTrialStars();
          const design={...INITIAL_DESIGN_SPEC,moment,photoAspectRatio:4/3,stars,displayStars:stars,astronomy:fallbackTrialCalculation(moment.utcDateTime)};
          await writeLocalWorkshopDraft({version:1,savedAtMs:Date.now(),photo,design,stage:'home',dimensions:{width:3600,height:2700},placement:'above',detected:null,cutout:null,savedAlpha:null,showMask:true,date:TRIAL_DATE,time:TRIAL_TIME,unknownTime:false,query:selected.displayName,selected,offline:false,heading:180,pitch:18,fov:105,skyPercent:42,photoFit:'fit',atmosphericGlow:true,skyTone:'natural',lightsOn:true,finish:'walnut',room:'warm',inscription:'Synthetic browser test'});
        }""")
        page.reload()
        review=page.locator(".at-customer-order")
        expect(review.get_by_role("heading",name="Review your keepsake")).to_be_visible(timeout=30000)
        expect(review.get_by_text("Chicago, Illinois",exact=False)).to_be_visible()
        expect(review.locator(".at-review-summary")).to_contain_text("Two-tone walnut")
        expect(review.locator("#at-order-inscription")).to_have_value("Synthetic browser test")
        expect(page.locator(".at-owner-simulate")).to_have_count(0)
        expect(page.locator(".at-maker-backup")).to_have_count(0)
        expect(page.locator(".at-preview-collection")).not_to_have_attribute("open","")
        def wait_clear_header(page,selector):
            page.wait_for_function("""selector=>{
                const el=document.querySelector(selector),header=document.querySelector('.at-header');
                if(!el||!header)return false;
                const r=el.getBoundingClientRect(),h=header.getBoundingClientRect();
                return r.top>=Math.max(0,h.bottom)-2&&r.top<innerHeight-40;
            }""",arg=selector,timeout=10000)
        page.get_by_role("button",name="Review your design").click()
        wait_clear_header(page,".at-customer-order")
        page.screenshot(path=str(OUT/"day3-02-review.png"),animations="disabled")
        review.get_by_role("button",name="Questions about your design or order?").click()
        help_dialog=page.get_by_role("dialog",name="A little guidance.")
        expect(help_dialog).to_be_visible()
        help_dialog.get_by_text("Will all the stars light up?",exact=True).click()
        expect(help_dialog.locator(".sk-help-questions:not(.sk-help-policies)").get_by_text("Up to 24 selected stars",exact=False)).to_be_visible()
        expect(help_dialog.get_by_role("link",name="ryanclark173@gmail.com")).to_have_attribute("href","mailto:ryanclark173@gmail.com")
        help_dialog.get_by_text("Shop policies",exact=True).click()
        expect(help_dialog.get_by_text("Request cancellation through Etsy Messages within 24 hours",exact=False)).to_be_visible()
        help_dialog.get_by_text("Privacy and data retention",exact=True).click()
        expect(help_dialog.get_by_text("Server-side automatic deletion is not yet active",exact=False)).to_be_visible()
        help_dialog.get_by_role("button",name="Return to your design").click()
        expect(help_dialog).not_to_be_visible()
        expect(review.locator("#at-order-inscription")).to_have_value("Synthetic browser test")
        page.screenshot(path=str(OUT/"day3-02-full-desktop.png"),full_page=True,animations="disabled")
        page.locator(".at-preview-collection summary").click()
        expect(page.locator(".at-catalog-grid button")).to_have_count(26)
        page.locator(".at-custom-profiles button").filter(has_text="Silver").first.click()
        expect(review.get_by_text("Custom design preview",exact=True)).to_be_visible()
        expect(review.get_by_role("button",name="Prepare Etsy order",exact=False)).to_have_count(0)
        expect(page.locator(".at-preview-style-list")).to_be_visible()
        assert page.locator(".at-preview-style-list").evaluate("(el)=>el.scrollHeight>el.clientHeight")
        page.get_by_role("button",name="View selected frame").click()
        wait_clear_header(page,".at-product-feature")
        page.screenshot(path=str(OUT/"day3-03-custom-preview.png"),animations="disabled")
        review.get_by_role("button",name="Return to orderable frame").click()
        expect(review.get_by_role("heading",name="Review your keepsake")).to_be_visible()
        page.locator(".at-custom-profiles button").filter(has_text="Ultra deep matte black").first.click()
        expect(review.locator(".at-review-summary")).to_contain_text("Matte black")
        # A restored above-photo draft can revisit its sky without re-running detection.
        review.get_by_role("button",name="Edit your sky").click()
        expect(page.locator("[data-workshop-stage=preview]")).to_be_visible(timeout=20000)
        page.get_by_role("button",name="Chapter 5: YOUR KEEPSAKE").click()
        expect(review.get_by_role("heading",name="Review your keepsake")).to_be_visible()
        expect(review.locator(".at-review-summary")).to_contain_text("Matte black")
        # Reject an invalid replacement; the draft stays intact.
        page.locator("input[type=file]").set_input_files({"name":"corrupt.png","mimeType":"image/png","buffer":b"invalid png"})
        expect(page.locator(".at-upload-feedback")).to_contain_text("previous work is unchanged",timeout=20000)
        expect(review.locator("#at-order-inscription")).to_have_value("Synthetic browser test")
        expect(review.locator(".at-review-summary")).to_contain_text("Matte black")
        page.get_by_role("button",name="Dismiss photograph error").click()
        # Revisit the same moment without recomputing astronomy or changing the frame.
        review.get_by_role("button",name="Edit moment").click()
        expect(page.locator("[data-workshop-stage=moment]")).to_be_visible()
        expect(page.locator(".at-place-confirm")).to_contain_text("America/Chicago")
        page.get_by_role("button",name="Reveal my night",exact=False).click()
        expect(page.locator("[data-workshop-stage=preview]")).to_be_visible()
        page.get_by_role("button",name="Chapter 5: YOUR KEEPSAKE").click()
        expect(review.locator(".at-review-summary")).to_contain_text("Matte black")
        # Mock a failed save, then a successful receipt (no real backend request).
        save=review.get_by_role("button",name="Save design for later")
        save.click()
        expect(review.get_by_role("alert")).to_contain_text("Please retry",timeout=20000)
        receipt={"designId":"SK-0123456789ABCDEF","accessKey":"A"*43,"createdAtUtc":"2026-12-19T00:00:00Z","status":"SAVED_UNPAID"}
        saved={}
        def save_mock(route):
            req=route.request
            assert req.method=="POST"
            message=BytesParser(policy=policy.default).parsebytes(("Content-Type: "+req.headers["content-type"]+"\r\nMIME-Version: 1.0\r\n\r\n").encode()+req.post_data_buffer)
            fields={part.get_param("name",header="content-disposition"):part.get_payload(decode=True) for part in message.iter_parts()}
            saved.update(design=json.loads(fields["design"]),preferences=json.loads(fields["preferences"]),photo=fields["photo"])
            route.fulfill(status=200,json=receipt)
        page.route("**/api/designs",save_mock)
        save.click()
        expect(review.get_by_text("Your design is saved privately.",exact=False)).to_be_visible(timeout=20000)
        expect(review.get_by_role("textbox",name="Private editing link")).to_be_visible()
        expect(review.get_by_role("link",name="Continue to Etsy",exact=False)).to_have_count(0)
        # Reopen the exact captured saved snapshot in a fresh browser context.
        private_link=review.get_by_role("textbox",name="Private editing link").input_value()
        fresh=browser.new_page(viewport={"width":1100,"height":900},reduced_motion="reduce")
        fresh.route("**/*",intercept)
        def reopen_mock(route):
            assert route.request.headers.get("x-design-access-key")==receipt["accessKey"]
            if route.request.url.endswith("/assets/original"):
                route.fulfill(status=200,content_type="image/png",body=saved["photo"])
            else:
                route.fulfill(status=200,json={**receipt,"design":{**saved["design"],"designId":receipt["designId"]},"preferences":saved["preferences"],"hasPreparedForeground":False})
        # Explicit endpoint paths: a trailing ** does not reliably span URL slashes.
        fresh.route("**/api/designs/"+receipt["designId"],reopen_mock)
        fresh.route("**/api/designs/"+receipt["designId"]+"/assets/original",reopen_mock)
        fresh.on("pageerror",lambda error: print("Reopen page error:",str(error)))
        fresh.goto(private_link)
        reopened=fresh.locator(".at-customer-order")
        try:
            expect(reopened.get_by_role("heading",name="Review your keepsake")).to_be_visible(timeout=60000)
        except AssertionError:
            fresh.screenshot(path=str(OUT/"day3-reopen-failure.png"),animations="disabled")
            print("Reopen visible text:",fresh.locator("body").inner_text()[:1500])
            raise
        expect(reopened.locator(".at-review-summary")).to_contain_text("Matte black")
        expect(reopened.locator("#at-order-inscription")).to_have_value("Synthetic browser test")
        expect(reopened.get_by_text("Your design is saved privately.",exact=False)).to_be_visible()
        assert reopened.locator(".at-order-led-count strong").inner_text()==review.locator(".at-order-led-count strong").inner_text()
        fresh.screenshot(path=str(OUT/"day3-05-reopened.png"),animations="disabled")
        # Generate real local print/ZIP exports from the captured snapshot, never upload or buy.
        exported=fresh.evaluate("""async ({design,prefs,id,key})=>{
          const {createCustomerPacket}=await import('/src/customerOrder.ts');
          const response=await fetch('/api/designs/'+id+'/assets/original',{headers:{'X-Design-Access-Key':key}});
          const photo=new File([await response.blob()],'synthetic.png',{type:'image/png'});
          const url=URL.createObjectURL(photo);
          try{
            const result=await createCustomerPacket({design,prefs,photo,photoUrl:url,cutoutUrl:'',savedDesignId:id});
            // Retain this synthetic artifact only inside the browser test session.
            window.__syntheticMakerZip=result.zip;
            const bytes=new Uint8Array(await result.zip.arrayBuffer()),view=new DataView(bytes.buffer),decoder=new TextDecoder();
            const entries={};let offset=0;
            while(offset+30<=bytes.length&&view.getUint32(offset,true)===0x04034b50){
              const size=view.getUint32(offset+18,true),nameLen=view.getUint16(offset+26,true),extra=view.getUint16(offset+28,true);
              const name=decoder.decode(bytes.subarray(offset+30,offset+30+nameLen));
              const start=offset+30+nameLen+extra;
              if(name==='manufacturing-job-plan.json'||name==='physical-star-map.csv')entries[name]=decoder.decode(bytes.subarray(start,start+size));
              offset=start+size;
            }
            return {manifest:result.manifest,plan:JSON.parse(entries['manufacturing-job-plan.json']),csv:entries['physical-star-map.csv'],bytes:bytes.length,variants:Object.keys(result.printVariants)};
          }finally{URL.revokeObjectURL(url)}
        }""",{"design":saved["design"],"prefs":saved["preferences"],"id":receipt["designId"],"key":receipt["accessKey"]})
        # Independent verification of the actual browser-generated ZIP bytes.
        # No customer photo, private key, or ZIP is uploaded as a CI artifact.
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            with fresh.expect_download() as dl:
                fresh.evaluate("""()=>{
                  const a=document.createElement('a');
                  const url=URL.createObjectURL(window.__syntheticMakerZip);
                  a.href=url;a.download='synthetic-maker.zip';document.body.appendChild(a);a.click();a.remove();
                  setTimeout(()=>URL.revokeObjectURL(url),1000);
                  delete window.__syntheticMakerZip;
                }""")
            dl.value.save_as(folder/"maker.zip")
            (folder/"snapshot.json").write_text(json.dumps({"designId":receipt["designId"],"design":saved["design"],"preferences":saved["preferences"]}))
            (folder/"photo.bin").write_bytes(saved["photo"])
            subprocess.run(["python",str(ROOT/"tests/verify-maker-archive.py"),str(folder/"maker.zip"),str(folder/"snapshot.json"),str(folder/"photo.bin")],check=True)
            subprocess.run(["node","--experimental-strip-types",str(ROOT/"tests/verify-maker-archive-server.mjs"),str(folder/"maker.zip"),str(folder/"snapshot.json"),str(folder/"photo.bin")],check=True)
        manifest,plan=exported["manifest"],exported["plan"]
        assert exported["bytes"]>0 and len(exported["variants"])==3
        assert manifest["reference"]==plan["designId"]==receipt["designId"]
        assert manifest["status"]=="UNPAID_PREVIEW" and plan["status"]=="HOLD_FOR_MANUFACTURING_APPROVAL"
        assert plan["product"]["frameFinish"]==saved["preferences"]["finish"]
        assert plan["product"]["inscription"]==saved["preferences"]["inscription"]
        expected=saved["design"]["physicalStars"]
        assert len(expected)==plan["physicalCount"]==manifest["manufacturing"]["selectedPhysicalStars"]
        assert len(exported["csv"].splitlines())==len(expected)+1
        for star,job in zip(expected,plan["stars"]):
            for field in ("hipparcosId","ledIndex","printXMm","printYMm","holeSizeMm"):
                assert star[field]==job[field],field
        # Actual customer prepare button: archive failure blocks Etsy, retry with
        # an already-frozen synthetic design unlocks only its matching listing.
        archive_ready=False
        def freeze_mock(route):
            assert route.request.method=="GET"
            assert route.request.headers.get("x-design-access-key")==receipt["accessKey"]
            if not archive_ready:
                route.fulfill(status=503,json={"error":"Synthetic archive outage"})
            else:
                route.fulfill(status=200,json={"archived":True,"verified":True,"frozenAt":"2026-12-19T00:00:00Z","bytes":exported["bytes"]})
        fresh.route("**/api/production/freeze?designId="+receipt["designId"],freeze_mock)
        reopened.get_by_role("button",name="Prepare Etsy order",exact=False).click()
        expect(reopened.get_by_text("Secure manufacturing archive is unavailable",exact=False)).to_be_visible(timeout=90000)
        expect(reopened.get_by_role("link",name="Continue to Etsy",exact=False)).to_have_count(0)
        archive_ready=True
        reopened.get_by_role("button",name="Prepare Etsy order",exact=False).click()
        etsy=reopened.get_by_role("link",name="Continue to Etsy",exact=False)
        expect(etsy).to_have_attribute("href","https://www.etsy.com/listing/1234567890/synthetic-browser-test",timeout=90000)
        expect(reopened.get_by_text("Your Matte black frame and all design choices are already saved.",exact=False)).to_be_visible()
        expect(reopened.get_by_text("If you enter the wrong code",exact=False)).to_be_visible()
        expect(reopened.get_by_text("Your design is saved, but not purchased.",exact=False)).to_be_visible()
        expect(reopened.locator(".at-order-reference")).to_have_text(receipt["designId"])
        fresh.screenshot(path=str(OUT/"day3-06-synthetic-etsy-ready.png"),animations="disabled")
        reopened.locator("#at-order-inscription").fill("New version after preparing")
        expect(etsy).to_have_count(0)
        fresh.close()
        review.locator("#at-order-inscription").fill("Edited synthetic design")
        expect(review.get_by_text("You have unsaved changes.",exact=False)).to_be_visible()
        expect(review.get_by_role("button",name="Save design for later")).to_be_enabled()
        if page.locator(".at-preview-collection").get_attribute("open") is not None:
            page.locator(".at-preview-collection summary").click()
        page.set_viewport_size({"width":390,"height":844})
        page.get_by_role("button",name="Review your design").click()
        wait_clear_header(page,".at-customer-order")
        page.screenshot(path=str(OUT/"day3-04-mobile-review.png"),animations="disabled")
        review.get_by_role("button",name="Prepare Etsy order",exact=False).evaluate("(el)=>el.scrollIntoView({block:'center',behavior:'instant'})")
        page.screenshot(path=str(OUT/"day3-04-mobile-order-actions.png"),animations="disabled")
        page.screenshot(path=str(OUT/"day3-04-full-mobile.png"),full_page=True,animations="disabled")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+2"),"Mobile horizontal overflow"
        assert not errors, errors
        page.wait_for_timeout(500)
        page.goto(URL+"/owner/workshop")
        expect(page.get_by_role("button",name="Simulate Etsy Purchase",exact=False)).to_be_visible(timeout=30000)
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=15)
