import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate} from 'node:timers/promises'
import {Texture} from 'three'
import {DetailStream} from '../../src/core/detail'
import {surveyReady, type Atlas} from '../../src/systems/forest'

test('detail buffers wait for the first playable view and share one response',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(new Uint8Array([1,2,3])))
  const stream=new DetailStream()
  const a=stream.read('/people.bin')
  const b=stream.read('/people.bin')
  assert.equal(a,b)
  await setImmediate()
  assert.equal(fetch.mock.callCount(),0)
  stream.open()
  stream.open()
  const data=await a
  assert.deepEqual(Array.from(new Uint8Array(data)),[1,2,3])
  assert.equal(await stream.read('/people.bin'),data)
  assert.equal(fetch.mock.callCount(),1)
  await stream.read('/truck.bin')
  assert.equal(fetch.mock.callCount(),2)
  stream.dispose()
})

test('closing an unopened district cancels queued reads and prevents new requests',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response())
  const stream=new DetailStream()
  const reading=stream.read('/rider.bin')
  stream.dispose()
  stream.dispose()
  await assert.rejects(reading,{name:'AbortError'})
  await assert.rejects(stream.read('/new.bin'),{name:'AbortError'})
  assert.equal(fetch.mock.callCount(),0)
})

test('closing a district propagates cancellation into active network requests',async t=>{
  const stream=new DetailStream()
  const request=t.mock.method(globalThis,'fetch',(_url:unknown,init:RequestInit)=>new Promise((_,reject)=>{
    init.signal!.addEventListener('abort',()=>reject(init.signal!.reason),{once:true})
  }))
  stream.open()
  const reading=stream.read('/crossing.bin')
  await setImmediate()
  assert.equal(request.mock.callCount(),1)
  stream.dispose()
  await assert.rejects(reading,{name:'AbortError'})
})

test('a missing detail resource identifies both the model and response status',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:404}))
  const stream=new DetailStream()
  stream.open()
  await assert.rejects(stream.read('/taxi.bin'),/taxi\.bin \(404\)/)
  stream.dispose()
})

test('trees need a complete set of scans, branchlets, and a plant bank to skip the fallback',()=>{
  const images=Array.from({length:4},()=>new Texture())
  const atlas:Atlas={images,width:128,tips:new ArrayBuffer(442368),dispose(){images.forEach(t=>t.dispose())}}
  assert.equal(surveyReady(undefined,true),false)
  assert.equal(surveyReady(atlas,false),false)
  assert.equal(surveyReady({...atlas,tips:undefined},true),false)
  assert.equal(surveyReady({...atlas,images:images.slice(0,3)},true),false)
  assert.equal(surveyReady(atlas,true),true)
  atlas.dispose()
})
