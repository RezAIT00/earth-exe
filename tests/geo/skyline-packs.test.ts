import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadMap,skylineCities,surveyed,offline} from '../../src/core/catalog'
import {decodePack} from '../../src/core/map-pack'
import {prepareLandmarks} from '../../src/systems/landmarks/sites'
import {prepareBridges} from '../../src/systems/bridges/sites'
import {prepareCity} from '../../src/core/city'

const controller=new AbortController()
const packs=(id:string)=>new Uint8Array(readFileSync('public/geo/'+id+'.json'))

for(const place of skylineCities)test(place.name+' reconstructs its district, skyline and background from one local request',async()=>{
  const previous=globalThis.fetch,urls:string[]=[]
  globalThis.fetch=async path=>{
    urls.push(String(path))
    return new Response(packs(place.id))
  }
  try{
    assert.equal(offline(place.id),place)
    assert.equal(surveyed(place.id),undefined)
    assert.ok(place.offline)
    const map=await loadMap(place,controller.signal)
    assert.equal(map.name,place.name)
    assert.ok(map.buildings.length>100&&map.roads.length>20)
    assert.strictEqual(await loadMap(place,controller.signal),map)
    assert.deepEqual(urls,['/geo/'+place.id+'.json'])
    const f=map.fringe!
    assert.ok(f.land instanceof Int16Array&&f.roads instanceof Int16Array)
    assert.ok(f.background instanceof Int16Array&&f.background.length)
    assert.ok(f.records instanceof DataView&&f.count>100&&f.count===f.records.getUint32(4,true))
    prepareBridges(map)
    prepareLandmarks(map)
    assert.ok(prepareCity(map).buildings.some(b=>b.landmark))
    const abort=new AbortController()
    abort.abort()
    await assert.rejects(loadMap(place,abort.signal),{name:'AbortError'})
  }finally{globalThis.fetch=previous}
})

test('the map decoder accepts plain JSON responses and rejects mismatched snapshots and missing assets',async()=>{
  const [a,b]=skylineCities
  const data=packs(a.id)
  const read=()=>new Response(new Uint8Array(data))
  const {signal}=controller
  const decoded=await decodePack(read(),a,signal)
  assert.equal(decoded.id,a.id)
  await assert.rejects(decodePack(read(),b,signal),/does not match/)
  await assert.rejects(decodePack(new Response('',{status:404}),a,signal),/could not be loaded/)
  const f=JSON.parse(new TextDecoder().decode(data))
  f.fringe.records[3]=9
  await assert.rejects(decodePack(new Response(JSON.stringify(f)),a,signal),/could not be read/)
})

test('district reads work on older browsers without streaming decompression',async()=>{
  const info=skylineCities[1],original=globalThis.DecompressionStream
  try{
    Object.defineProperty(globalThis,'DecompressionStream',{value:undefined,configurable:true,writable:true})
    const map=await decodePack(new Response(packs(info.id)),info,controller.signal)
    assert.equal(map.id,info.id)
    assert.ok(map.fringe!.records.byteLength>8)
  }finally{
    Object.defineProperty(globalThis,'DecompressionStream',{value:original,configurable:true,writable:true})
  }
})
