import assert from 'node:assert/strict'
import test from 'node:test'
import {PerspectiveCamera,Vector2} from 'three'
import type {Context,Frame,Hit,SimEvent,Power} from '../../src/core/types'
import {Director,powers} from '../../src/core/disasters'
import create, {unlockAudio} from '../../src/systems/audio'
import {currentBank,type Sound} from '../../src/systems/audio/bank'
import {TestContext,type Emitter} from './clock'

test('each new power has a distinct audible cue, one blast per atomic event and no loops after restore',async t=>{
  let ac!:TestContext
  const old=Object.getOwnPropertyDescriptor(globalThis,'AudioContext')
  Object.defineProperty(globalThis,'AudioContext',{configurable:true,value:class extends TestContext{
    constructor(){super();ac=this}
  }})
  t.after(()=>{
    if(old)Object.defineProperty(globalThis,'AudioContext',old)
    else Reflect.deleteProperty(globalThis,'AudioContext')
  })
  t.mock.method(globalThis,'fetch',async()=>new Response(new Uint8Array([1])))
  unlockAudio()
  await new Promise(resolve=>setImmediate(resolve))
  const bank=currentBank()!
  const camera=new PerspectiveCamera()
  camera.position.set(0,2,0)
  camera.updateMatrixWorld()
  const frame={wind:new Vector2(4,-2),speed:1,volume:1,time:0,mode:'street',
    muted:false,paused:false,daylight:1,dt:1/60,disasters:[]} as unknown as Frame
  const ctx={camera,frame,mobile:true,tier:'low',city:{map:{id:'test'},nearby:()=>[],waterAt:()=>false},
    emit:(e:SimEvent)=>audio.onEvent(e),shake(){},hit:(hit:Hit)=>audio.onEvent({kind:'hit',hit})} as unknown as Context
  const audio=create(ctx)
  const director=new Director(ctx)
  const step=()=>{
    director.step()
    audio.update(frame)
    ac.advance(1/60)
    frame.time+=1/60
  }
  step()
  const beds=[...ac.playing].filter(s=>s.loop).length
  const cues:Partial<Record<Power,Sound[]>>={
    shatter:['tinkle1','tinkle2'],ignite:['inferno'],geyser:['main'],wrecking:['links'],
    boulder:['roll'],sinkhole:['plate'],laser:['beam'],hail:['pellets'],volcano:['distant'],atomic:['blast']
  }
  for(const type of powers.slice(6)){
    const takes=new Set<Emitter>()
    const buffers=cues[type]!.map(s=>bank.get(s) as unknown)
    assert.ok(director.trigger(director.plan(type,8,15,-21,0,-1,1,0)))
    for(let j=0;j<220;j++){
      step()
      for(const s of ac.playing)if(buffers.includes(s.buffer))takes.add(s)
    }
    assert.ok(takes.size>0,type+' never played its cue')
    if(type==='atomic')assert.equal(takes.size,1,'the radial damage fronts repeated the audio')
    frame.disasters.length=0
    audio.onEvent({kind:'ui',action:'reset'})
    for(let j=0;j<30;j++)step()
    assert.equal([...ac.playing].filter(s=>s.loop).length,beds,type+' retained a loop')
  }
  audio.dispose()
  ac.advance(.2)
  assert.equal(ac.playing.size,0)
})
