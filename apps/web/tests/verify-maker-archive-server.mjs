import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {validateMakerArchive} from '../server/makerArchiveValidation.js'
const [packet,snapshot,photo]=process.argv.slice(2)
const bytes=readFileSync(packet),saved=JSON.parse(readFileSync(snapshot,'utf8'))
const assets={original:{mime:'image/png',bytes:readFileSync(photo)}}
const result=validateMakerArchive(bytes,saved,assets)
assert.equal(result.physicalCount,saved.design.physicalStars.length)
assert.throws(()=>validateMakerArchive(bytes,{...saved,designId:'SK-FFFFFFFFFFFFFFFF'},assets),/failed verification/)
assert.throws(()=>validateMakerArchive(bytes,saved,{original:{mime:'image/png',bytes:Buffer.from('different photo')}}),/failed verification/)
const broken=Buffer.from(bytes);broken[broken.length-10]^=1
assert.throws(()=>validateMakerArchive(broken,saved,assets),/failed verification/)
console.log('Server verifier accepted actual synthetic ZIP; rejected wrong ID, original and directory mutation.')
