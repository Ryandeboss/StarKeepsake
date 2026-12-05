import {mkdir,writeFile,stat} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import path from 'node:path'

// Public CC0 source material only; no customer data, API key or browser request.
// Fetch once at deployment build, not on each customer's device. An unavailable
// external asset must never prevent the site from building.
const assets=[
 {name:'walnut-diffuse.jpg',asset:'walnut_veneer',map:'diff'},
 {name:'matte-micrograin.jpg',asset:'white_plaster_02',map:'rough'},
]
const target=fileURLToPath(new URL('../public/showroom/materials/',import.meta.url))
await mkdir(target,{recursive:true})
async function download(asset){
 const dest=path.join(target,asset.name)
 if((await stat(dest).catch(()=>null))?.size>4096){console.log('[frame-textures] cached '+asset.name);return}
 for(const resolution of ['1k','4k']){
  const url='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/'+resolution+'/'+asset.asset+'/'+asset.asset+'_'+asset.map+'_'+resolution+'.jpg'
  try{
   const response=await fetch(url,{signal:AbortSignal.timeout(12000)})
   if(!response.ok)throw Error('HTTP '+response.status)
   const size=Number(response.headers.get('content-length')||0)
   if(size>8*1024*1024)throw Error('asset exceeds 8 MB limit')
   const bytes=new Uint8Array(await response.arrayBuffer())
   if(bytes.length<4096||bytes.length>8*1024*1024||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)throw Error('invalid JPEG')
   await writeFile(dest,bytes)
   console.log('[frame-textures] loaded '+asset.name+' '+resolution+' ('+bytes.length+' bytes)')
   return
  }catch(e){console.warn('[frame-textures] '+asset.name+' '+resolution+': '+e.message)}
 }
 console.warn('[frame-textures] local procedural fallback retained for '+asset.name)
}
await Promise.all(assets.map(download))
