// Verify untrusted client-created ZIPs against the authoritative saved snapshot.
// Never extract to disk; only the exact stored ZIP format produced by our builder.
// This is structural/source/registration verification, NOT proof of rendered
// pixel equivalence or physical manufacturing approval.
import {isDeepStrictEqual} from 'node:util';
import {buildManufacturingJobPlan,makerStarMapCsv,makerPartsCsv,makerChecklistJson,makerDrillTemplateSvg} from '../src/manufacturingJobPlan.ts';
import {PRINT_VARIANTS,DEFAULT_PRINT_SETTINGS,printSpecification,trimSafeGuideSvg} from '../src/manufacturingPrint.ts';
import {PrivateAccessError} from './archiveAccess.js';

const MAX_ZIP=150*1024*1024,MAX_IMAGE=10*1024*1024,MAX_JSON=2*1024*1024;
const decoder=new TextDecoder('utf-8',{fatal:true});
const pngSignature=[137,80,78,71,13,10,26,10];
function require(ok){if(!ok)throw new PrivateAccessError('Manufacturing archive failed verification. Hold this design for review.',409)}
const crcTable=Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++)n=(n>>>1)^(0xedb88320&-(n&1));
  return n>>>0;
});
function crc32(bytes){
  let c=0xffffffff;
  for(const b of bytes)c=(c>>>8)^crcTable[(c^b)&255];
  return (c^0xffffffff)>>>0;
}
const normalized=value=>JSON.parse(JSON.stringify(value));
const equal=(a,b)=>isDeepStrictEqual(a,b);
const sameBytes=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
function filesFromZip(bytes){
  require(bytes instanceof Uint8Array&&bytes.length>=52&&bytes.length<=MAX_ZIP);
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),end=bytes.length-22;
  require(v.getUint32(end,true)===0x06054b50&&v.getUint16(end+4,true)===0&&v.getUint16(end+6,true)===0&&v.getUint16(end+20,true)===0);
  const count=v.getUint16(end+10,true),dir=v.getUint32(end+16,true),dirSize=v.getUint32(end+12,true);
  require(count>=1&&count<=24&&v.getUint16(end+8,true)===count&&dir+dirSize===end&&dir>0);
  const entries=new Map();let offset=0,central=dir;
  for(let i=0;i<count;i++){
    require(offset+30<=dir&&central+46<=end);
    require(v.getUint32(offset,true)===0x04034b50&&v.getUint32(central,true)===0x02014b50);
    const flags=v.getUint16(offset+6,true),crc=v.getUint32(offset+14,true),size=v.getUint32(offset+18,true);
    const n=v.getUint16(offset+26,true),start=offset+30+n;
    require(flags===0x0800&&v.getUint16(offset+8,true)===0&&size>0&&size===v.getUint32(offset+22,true)&&v.getUint16(offset+28,true)===0&&n>=1&&n<=120&&start+size<=dir);
    require(v.getUint16(central+8,true)===flags&&v.getUint16(central+10,true)===0&&v.getUint32(central+16,true)===crc&&v.getUint32(central+20,true)===size&&v.getUint32(central+24,true)===size&&v.getUint16(central+28,true)===n&&v.getUint16(central+30,true)===0&&v.getUint16(central+32,true)===0&&v.getUint16(central+34,true)===0&&v.getUint32(central+42,true)===offset&&central+46+n<=end);
    const rawName=bytes.subarray(offset+30,start);
    require(sameBytes(rawName,bytes.subarray(central+46,central+46+n)));
    const name=decoder.decode(rawName);
    require(/^[a-zA-Z0-9_.-]{1,120}$/.test(name)&&name!=='.'&&name!=='..'&&!entries.has(name));
    const data=bytes.subarray(start,start+size);
    require(crc32(data)===crc);
    entries.set(name,data);
    offset=start+size;central+=46+n;
  }
  require(offset===dir&&central===end);
  return entries;
}
function text(entries,name,limit=MAX_JSON){
  const data=entries.get(name);require(data&&data.length<=limit);
  return decoder.decode(data);
}
function pngDimensions(data){
  require(data&&data.length>=33&&pngSignature.every((b,i)=>data[i]===b));
  const v=new DataView(data.buffer,data.byteOffset,data.byteLength);
  require(v.getUint32(8)===13&&v.getUint32(12)===0x49484452);
  const width=v.getUint32(16),height=v.getUint32(20);
  require(width>=1&&height>=1&&width<=20000&&height<=20000&&width*height<=100_000_000);
  return {width,height};
}
export function validateMakerArchive(bytes,saved,assets){
  try{
    const entries=filesFromZip(bytes);
    const m=JSON.parse(text(entries,'order.json')),p=JSON.parse(text(entries,'manufacturing-job-plan.json'));
    const {design:d,preferences:prefs,designId:id}=saved;
    require(m.format==='starkeepsake-order-v1'&&m.status==='UNPAID_PREVIEW'&&m.reference===id&&m.design.designId===id&&p.designId===id&&m.manufacturing.status==='PROOF_REQUIRED'&&p.status==='HOLD_FOR_MANUFACTURING_APPROVAL');
    require(equal(m.preferences,prefs));
    for(const key of ['moment','astronomy','physicalArtwork','physicalStars','physicalSelection','skySettings','regions','framePresetId','schemaVersion'])
      require(equal(m.design[key],d[key]));
    const stars=d.physicalStars;
    require(Array.isArray(stars)&&stars.length>=1&&stars.length<=24&&new Set(stars.map(s=>s.hipparcosId)).size===stars.length);
    require(stars.every((s,i)=>s.ledIndex===i&&Number.isInteger(s.hipparcosId)&&s.hipparcosId>0&&['printXMm','printYMm','holeSizeMm'].every(k=>Number.isFinite(s[k]))));
    require(d.physicalSelection?.selectedStars===undefined||d.physicalSelection.selectedStars===stars.length);
    const expected=buildManufacturingJobPlan({...d,designId:id},prefs);
    require(equal(p,normalized(expected))&&p.physicalCount===stars.length&&m.manufacturing.selectedPhysicalStars===stars.length&&m.manufacturing.candidatePlan.physicalCount===stars.length&&m.manufacturing.candidatePlan.productionStatus===expected.status&&m.manufacturing.candidatePlan.version===expected.version);
    // Reproduce deterministic manufacturing tables and SVGs from authoritative
    // metadata. Arbitrary executable SVGs or altered drilling/parts files fail.
    require(text(entries,'physical-star-map.csv')===makerStarMapCsv(expected));
    require(text(entries,'candidate-parts.csv')===makerPartsCsv(expected));
    require(text(entries,'assembly-checklist.json')===makerChecklistJson(expected));
    const originalName='original-photo.'+({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[m.original.mime]||'invalid');
    require(assets.original&&assets.original.mime===m.original.mime&&m.original.bytes===assets.original.bytes.length&&entries.has(originalName)&&sameBytes(entries.get(originalName),assets.original.bytes));
    const names=new Set(['order.json','order-sheet.png','photo-quality-report.json','manufacturing-job-plan.json','physical-star-map.csv','candidate-parts.csv','assembly-checklist.json','HOW-TO-ORDER.txt',originalName]);
    if(expected.geometryValidated){names.add('drill-template-1to1-DRAFT.svg');require(text(entries,'drill-template-1to1-DRAFT.svg')===makerDrillTemplateSvg(expected))}
    if(prefs.layout==='within'){
      names.add('prepared-foreground.png');require(assets.foreground&&assets.foreground.mime==='image/png'&&entries.has('prepared-foreground.png')&&sameBytes(entries.get('prepared-foreground.png'),assets.foreground.bytes));
    }
    if(prefs.photoSource==='relit'){
      names.add('relit-photo.png');require(assets.relit&&assets.relit.mime==='image/png'&&entries.has('relit-photo.png')&&sameBytes(entries.get('relit-photo.png'),assets.relit.bytes));
    }
    for(const variant of PRINT_VARIANTS){
      const spec=printSpecification(d.physicalArtwork.widthMm,d.physicalArtwork.heightMm,{...DEFAULT_PRINT_SETTINGS,bleedIn:variant.bleedIn});
      for(const name of [variant.artwork,variant.spec,variant.guide])names.add(name);
      require(equal(JSON.parse(text(entries,variant.spec)),spec));
      require(text(entries,variant.guide)===trimSafeGuideSvg(spec));
      require(equal(pngDimensions(entries.get(variant.artwork)),spec.documentPixels));
    }
    require(entries.size===names.size&&[...entries.keys()].every(name=>names.has(name)));
    require(Array.isArray(m.expectedFiles)&&new Set(m.expectedFiles).size===m.expectedFiles.length&&equal(new Set(m.expectedFiles),new Set([...names].filter(n=>n!=='order.json'&&n!=='HOW-TO-ORDER.txt'))));
    pngDimensions(entries.get('order-sheet.png'));
    return {physicalCount:stars.length,verification:'SOURCE_AND_REGISTRATION_VERIFIED_PHYSICAL_PROOF_REQUIRED'};
  }catch(error){
    if(error instanceof PrivateAccessError)throw error;
    throw new PrivateAccessError('Manufacturing archive failed verification. Hold this design for review.',409);
  }
}
export async function boundedBytes(stream,limit,exact=null){
  require(stream&&Number.isSafeInteger(limit)&&limit>0&&(exact===null||(Number.isSafeInteger(exact)&&exact>0&&exact<=limit)));
  const reader=stream.getReader(),chunks=[];let size=0;
  const output=exact===null?null:new Uint8Array(exact);
  try{
    while(true){
      const {done,value}=await reader.read();if(done)break;
      const next=size+value.byteLength;
      if(next>limit||(output&&next>output.length)){await reader.cancel().catch(()=>{});require(false)}
      if(output)output.set(value,size);else chunks.push(value);
      size=next;
    }
  }finally{reader.releaseLock()}
  require(size>0&&(exact===null||size===exact));
  if(output)return output;
  const data=new Uint8Array(size);let offset=0;
  for(const c of chunks){data.set(c,offset);offset+=c.length}
  return data;
}
/** Download validates each authoritative source before releasing any ZIP bytes.
 * No archive content is used for choosing the access key or upstream path. */
export async function verifiedArchiveBytes(stream,size,saved,fetchAsset){
  const bytes=await boundedBytes(stream,MAX_ZIP,size),assets={};
  for(const name of ['original',...(saved.preferences.layout==='within'?['foreground']:[]),...(saved.preferences.photoSource==='relit'?['relit']:[])]){
    const response=await fetchAsset(name);
    if(!response?.ok||!response.body)throw new PrivateAccessError('Authoritative private photograph unavailable. Hold this design for review.',409);
    const mime=response.headers.get('content-type')?.split(';')[0].trim();
    require(['image/png','image/jpeg','image/webp'].includes(mime));
    assets[name]={mime,bytes:await boundedBytes(response.body,MAX_IMAGE)};
  }
  validateMakerArchive(bytes,saved,assets);
  return bytes;
}
export function archiveStream(bytes){
  let cursor=0;
  return new ReadableStream({pull(controller){
    if(cursor===bytes.length){controller.close();return}
    const end=Math.min(bytes.length,cursor+64*1024);
    controller.enqueue(bytes.subarray(cursor,end));cursor=end;
  }});
}
