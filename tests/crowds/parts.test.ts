import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DetailStream } from '../../src/core/detail'
import { readRider, readWalker } from '../../src/systems/crowds/parts'
import { unpack } from '../../src/systems/crowds/actors'
import { fit } from '../../src/systems/cycling/rider'

for (const low of [true,false]) test('shared pedestrian and bike streaming at '+(low?'low':'high')+' detail', async t => {
  const stream=new DetailStream()
  const {signal}=new AbortController()
  const urls:string[]=[]
  t.mock.method(globalThis,'fetch',async (url:string)=>{
    urls.push(url)
    return new Response(Uint8Array.from(readFileSync('public'+url)))
  })
  try {
    const actors=Promise.all([readWalker('man-in-t-shirt',low,signal,stream),readRider(low,signal,stream)])
    await Promise.resolve()
    assert.equal(urls.length,0)
    stream.open()
    const [walker,rider]=await actors
    assert.deepEqual(urls.sort(),['mid.bin','color.webp','poses.bin','soles.bin',...low?[]:['near.bin','normal.webp']]
      .map(part=>'/crowds/man-in-t-shirt/'+part).sort())
    assert.equal(rider.color.buffer,walker.color.buffer)
    const shared=low?walker.mid:walker.near!
    assert.notEqual(rider.mesh.buffer,shared.buffer)
    const untouched=shared.slice()
    assert.deepEqual(rider.mesh,untouched)
    const body=unpack(rider.mesh)
    fit(body)
    assert.ok(rider.mesh.some((v,i)=>v!==untouched[i]))
    assert.deepEqual(shared,untouched)
    body.dispose()
  } finally { stream.dispose() }
})

test('interrupted or invalid character downloads cannot create corrupt skins',async t=>{
  const mock=t.mock.method(globalThis,'fetch',async()=>new Response(new Uint8Array(12)))
  await assert.rejects(readWalker('hiker',false,AbortSignal.abort()),{name:'AbortError'})
  assert.equal(mock.mock.callCount(),0)
  await assert.rejects(readWalker('hiker',true,new AbortController().signal),/Invalid pose data/)
})
