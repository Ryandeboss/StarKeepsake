import type { DesignSpec } from './designSpec'
import type { AbovePhotoFitMode } from './frameSkyBalance'
import { PRINT_VARIANTS } from './manufacturingPrint.ts'
import type { PrintSpecification,PrintVariantId } from './manufacturingPrint'
import type { PhotoQualityReport } from './photoPrintQuality'

export type OrderPreferences={
  layout:'above'|'within'; heading:number; pitch:number; fov:number
  skyHeight:number; photoFit:AbovePhotoFitMode
  tone:'natural'|'indigo'|'teal'; glow:boolean
  finish:'walnut'|'oak'|'ebony'; inscription:string
  /** Optional for older saved designs; applied to prepared foreground pixels. */
  horizonDarkness?:number
  reflectionDarkness?:number
  reflectionProtectCenter?:boolean
  subjectProtectionMask?:string
  photoSource?:'relit'
  relightingStyle?:'blue_hour'|'moonlight'|'midnight'
}
export type OrderManifest={
  format:'starkeepsake-order-v1'; reference:string; status:'UNPAID_PREVIEW'
  generatedAt:string; design:DesignSpec; preferences:OrderPreferences
  original:{name:string;bytes:number;mime:string}
  relit?:{name:string;bytes:number;mime:string}
  /** Historical website estimate only; not proof of payment or the Etsy sale price. */
  pricing?:{priceCents:number;currency:'USD';mode:'planning'|'catalog';
    revision:string;updatedAtUtc:string|null;binding:false}
  manufacturing?: {print:PrintSpecification;
    printVariants?:{id:PrintVariantId;spec:PrintSpecification}[];
    photoQuality?:PhotoQualityReport;
    candidatePlan?:{version:string;physicalCount:number;
      geometryValidated:boolean;productionStatus:string;holds:string[]};
    frameVariant?:import('./frameCatalog').FrameVariant|null;
    selectedPhysicalStars:number|null;
    physicalMax:number|null;physicalSelectionVersion:string|null;
    status:'PROOF_REQUIRED';warning:string}
  expectedFiles:string[]
}
const encoder=new TextEncoder()
/** Not a database lookup key: it only matches the files the buyer submits. */
export async function orderReference(design:DesignSpec,prefs:OrderPreferences,
  photo:Uint8Array):Promise<string>{
  const metadata=encoder.encode(JSON.stringify({design,prefs}))
  const data=new Uint8Array(metadata.length+photo.length)
  data.set(metadata);data.set(photo,metadata.length)
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data))
  return 'SK-'+[...digest.slice(0,6)].map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase()
}
export function makeOrderManifest(ref:string,design:DesignSpec,prefs:OrderPreferences,
  original:{name:string;bytes:number;mime:string},when:string):OrderManifest{
  return {format:'starkeepsake-order-v1',reference:ref,status:'UNPAID_PREVIEW',
    generatedAt:when,
    design:{...design,designId:ref,customText:{...design.customText,value:prefs.inscription}},
    preferences:{...prefs},original,expectedFiles:['order-sheet.png','original-photo.'+
      (original.mime==='image/png'?'png':original.mime==='image/webp'?'webp':'jpg'),
      ...(prefs.layout==='within'?['prepared-foreground.png']:[]),
      ...PRINT_VARIANTS.flatMap(v=>[v.artwork,v.guide,v.spec])]}
}
export function orderPersonalization(manifest:OrderManifest):string{
  return ['Reference: '+manifest.reference,'Date: '+manifest.design.moment.date,
    'Time: '+(manifest.design.moment.time??'Unknown'),
    'Location: '+(manifest.design.moment.location?.displayName??'Unknown'),
    'Style: '+manifest.preferences.layout,'Frame: '+manifest.preferences.finish,
    'Inscription: '+(manifest.preferences.inscription||'None'),
    'Please see uploaded order sheet and photo.'].join('\n')
}
// The maker ZIP contains multiple full-resolution 300-DPI PNGs. A per-bit
// CRC32 loop does eight branch/shift iterations *per image byte* and can keep
// Chapter 05 in a loading state for a very long time. Use a standard 256-entry
// table instead: same ZIP CRC32, roughly one table lookup per byte.
const CRC32_TABLE=(()=>{
  const table=new Uint32Array(256)
  for(let n=0;n<256;n++){
    let value=n
    for(let bit=0;bit<8;bit++)value=(value>>>1)^(0xedb88320&-(value&1))
    table[n]=value>>>0
  }
  return table
})()
function crc(bytes:Uint8Array):number{
  let value=0xffffffff
  for(let i=0;i<bytes.length;i++)
    value=CRC32_TABLE[(value^bytes[i])&0xff]^(value>>>8)
  return (value^0xffffffff)>>>0
}
/** Uncompressed ZIP (no dependencies): complete data and raw photo retained. */
export function zipFiles(files:{name:string;data:Uint8Array}[]):Uint8Array{
  if(!files.length||files.length>24)throw Error('Invalid ZIP file count.')
  const local:Uint8Array[]=[],central:Uint8Array[]=[]
  let offset=0
  for(const {name,data} of files){
    if(!/^[a-z0-9_.-]+$/i.test(name)||name.length>120)throw Error('Invalid filename.')
    const n=encoder.encode(name),c=crc(data)
    const a=new Uint8Array(30+n.length),v=new DataView(a.buffer)
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true)
    v.setUint16(6,0x0800,true);v.setUint32(14,c,true)
    v.setUint32(18,data.length,true);v.setUint32(22,data.length,true)
    v.setUint16(26,n.length,true);a.set(n,30)
    const d=new Uint8Array(46+n.length),w=new DataView(d.buffer)
    w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true)
    w.setUint16(6,20,true);w.setUint16(8,0x0800,true)
    w.setUint32(16,c,true);w.setUint32(20,data.length,true)
    w.setUint32(24,data.length,true);w.setUint16(28,n.length,true)
    w.setUint32(42,offset,true);d.set(n,46)
    local.push(a,data);central.push(d);offset+=a.length+data.length
  }
  const dirLength=central.reduce((n,c)=>n+c.length,0)
  const footer=new Uint8Array(22),f=new DataView(footer.buffer)
  f.setUint32(0,0x06054b50,true);f.setUint16(8,files.length,true)
  f.setUint16(10,files.length,true);f.setUint32(12,dirLength,true)
  f.setUint32(16,offset,true)
  const parts=[...local,...central,footer]
  const result=new Uint8Array(parts.reduce((n,x)=>n+x.length,0))
  let index=0;for(const part of parts){result.set(part,index);index+=part.length}
  return result
}
