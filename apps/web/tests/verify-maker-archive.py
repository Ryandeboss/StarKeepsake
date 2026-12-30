"""Independent, offline review of a synthetic maker ZIP. Never extract files.
Candidate verifier: structural/metadata/source parity, not a trusted renderer or
physical approval. A CRC or checksum supplied by a client is not authenticity.
"""
from io import BytesIO
from pathlib import Path
import json, math, re, sys, zipfile
MAX=150*1024*1024
PLAN="manufacturing-job-plan.json"
ARTWORK=("print-artwork-exact-11x14.png","print-artwork-bleed-1-8.png","print-artwork-bleed-1-4.png")
FIXED={"order.json","order-sheet.png","photo-quality-report.json",PLAN,
       "physical-star-map.csv","candidate-parts.csv","assembly-checklist.json","HOW-TO-ORDER.txt",
       *ARTWORK,"print-spec-exact.json","print-spec-bleed-1-8.json","print-spec-bleed-1-4.json",
       "print-guide-exact.svg","print-guide-bleed-1-8.svg","print-guide-bleed-1-4.svg"}
def require(ok,reason):
    if not ok: raise ValueError(reason)
def validate(blob, saved, original):
    require(len(blob)<=MAX,"archive too large")
    with zipfile.ZipFile(BytesIO(blob)) as z:
        infos=z.infolist(); names=[i.filename for i in infos]
        require(1<=len(infos)<=24 and len(set(names))==len(names),"duplicate or excessive entries")
        require(all(re.fullmatch(r"[A-Za-z0-9_.-]{1,120}",n) and n not in (".","..") for n in names),"unsafe filename")
        require(all(i.compress_type==zipfile.ZIP_STORED and not i.flag_bits&1 and i.file_size==i.compress_size and 0<i.file_size<=MAX for i in infos),"unexpected compression, encryption or size")
        require(sum(i.file_size for i in infos)<=MAX,"expanded archive too large")
        require(z.testzip() is None,"CRC failure")
        def metadata(n):
            require(n in names and z.getinfo(n).file_size<=2*1024*1024,"missing/oversized metadata")
            return json.loads(z.read(n))
        m=metadata("order.json"); p=metadata(PLAN); d=saved["design"]; prefs=saved["preferences"]; ident=saved["designId"]
        require(m["reference"]==m["design"]["designId"]==p["designId"]==ident,"wrong Design ID")
        require(m["format"]=="starkeepsake-order-v1" and m["status"]=="UNPAID_PREVIEW" and m["manufacturing"]["status"]=="PROOF_REQUIRED" and p["status"]=="HOLD_FOR_MANUFACTURING_APPROVAL","manufacturing/payment hold changed")
        require(m["preferences"]==prefs,"preferences differ from saved design")
        for key in ("moment","astronomy","physicalArtwork","physicalStars","physicalSelection"):
            require(m["design"].get(key)==d.get(key),"saved design mismatch: "+key)
        stars=d["physicalStars"]; n=len(stars)
        require(1<=n<=24 and n==len(p["stars"])==p["physicalCount"]==m["manufacturing"]["selectedPhysicalStars"]==m["manufacturing"]["candidatePlan"]["physicalCount"],"physical count mismatch")
        require(len({s["hipparcosId"] for s in stars})==n,"duplicate stars")
        for index,(a,b) in enumerate(zip(stars,p["stars"])):
            require(a["ledIndex"]==b["ledIndex"]==index and a["hipparcosId"]==b["hipparcosId"],"star identity mismatch")
            for field in ("printXMm","printYMm","holeSizeMm"):
                require(isinstance(a[field],(float,int)) and isinstance(b[field],(float,int)) and math.isfinite(a[field]) and math.isfinite(b[field]) and abs(a[field]-b[field])<=1e-6,"registration mismatch")
        product=p["product"]
        require(product["frameFinish"]==prefs["finish"] and product["skyLayout"]==prefs["layout"] and product["inscription"]==prefs["inscription"] and product["trimWidthMm"]==d["physicalArtwork"]["widthMm"] and product["trimHeightMm"]==d["physicalArtwork"]["heightMm"],"product mismatch")
        ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[m["original"]["mime"]]
        photo="original-photo."+ext
        expected=FIXED|{photo}
        if prefs["layout"]=="within": expected.add("prepared-foreground.png")
        if prefs.get("photoSource")=="relit": expected.add("relit-photo.png")
        if p["geometryValidated"]: expected.add("drill-template-1to1-DRAFT.svg")
        require(set(names)==expected and set(m["expectedFiles"])==expected-{"order.json","HOW-TO-ORDER.txt"},"missing or unexpected archive entries")
        require(z.read(photo)==original and m["original"]["bytes"]==len(original),"original image substituted")
        for filename in ARTWORK:
            require(z.read(filename)[:8]==b"\x89PNG\r\n\x1a\n","artwork not PNG")
        return n

def run_fixture_tests():
    star={"ledIndex":0,"hipparcosId":7,"printXMm":22,"printYMm":33,"holeSizeMm":1.2}
    d={"designId":"SK-0000000000000001","moment":{"date":"2024-01-01"},"astronomy":{"catalog":"hipparcos"},"physicalArtwork":{"widthMm":279.4,"heightMm":355.6},"physicalStars":[star],"physicalSelection":{"selectedStars":1}}
    prefs={"finish":"walnut","layout":"above","inscription":"Synthetic"}
    saved={"designId":d["designId"],"design":d,"preferences":prefs}; original=b"synthetic photo"
    p={"designId":d["designId"],"status":"HOLD_FOR_MANUFACTURING_APPROVAL","physicalCount":1,"stars":[star],"geometryValidated":False,"product":{"frameFinish":"walnut","skyLayout":"above","inscription":"Synthetic","trimWidthMm":279.4,"trimHeightMm":355.6}}
    expected=FIXED|{"original-photo.jpg"}
    m={"format":"starkeepsake-order-v1","reference":d["designId"],"design":d,"preferences":prefs,"status":"UNPAID_PREVIEW","manufacturing":{"status":"PROOF_REQUIRED","selectedPhysicalStars":1,"candidatePlan":{"physicalCount":1}},"original":{"mime":"image/jpeg","bytes":len(original)},"expectedFiles":sorted(expected-{"order.json","HOW-TO-ORDER.txt"})}
    files={n:b"synthetic" for n in expected}
    for name in ARTWORK: files[name]=b"\x89PNG\r\n\x1a\n"+"synthetic".encode()
    files.update({"order.json":json.dumps(m).encode(),PLAN:json.dumps(p).encode(),"original-photo.jpg":original})
    def build(changes={},remove=()):
        out=BytesIO()
        with zipfile.ZipFile(out,"w",compression=zipfile.ZIP_STORED) as z:
            for n,b in {**files,**changes}.items():
                if n not in remove:z.writestr(n,b)
        return out.getvalue()
    assert validate(build(),saved,original)==1
    mutations=[({"../outside":b"x"},()),({"original-photo.jpg":b"substituted"},()),({},(PLAN,)),({PLAN:json.dumps({**p,"stars":[{**star,"printXMm":23}]}).encode()},()),({PLAN:json.dumps({**p,"designId":"SK-0000000000000002"}).encode()},()),({PLAN:json.dumps({**p,"status":"APPROVED"}).encode()},())]
    for changes,remove in mutations:
        try:validate(build(changes,remove),saved,original)
        except (ValueError,KeyError,zipfile.BadZipFile):continue
        raise AssertionError("Tampered archive accepted")
    print("Synthetic maker ZIP: valid baseline and six rejected mutations")
if __name__=="__main__":
    if len(sys.argv)==1:run_fixture_tests()
    else:
        packet,snapshot,photo=map(Path,sys.argv[1:])
        print("Actual browser maker ZIP verified; physical stars:",validate(packet.read_bytes(),json.loads(snapshot.read_text()),photo.read_bytes()))
