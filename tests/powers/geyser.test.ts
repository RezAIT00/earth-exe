import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import * as T from 'three'
import { Director } from '../../src/core/disasters'
import type { Context, Disaster, Frame, Hit } from '../../src/core/types'
import create from '../../src/systems/powers/geyser'
import { discharge } from '../../src/systems/powers/geyser/pulse'

function run(strength:number, seed:number) {
  const hits:{tick:number; hit:Hit}[]=[]
  let tick=0
  const director=new Director({
    frame:{disasters:[]},emit:()=>{},hit:(hit:Hit)=>hits.push({tick,hit}),
  } as unknown as Context)
  director.trigger({type:'geyser',x:3,y:140,z:-12,dx:.6,dz:.8,strength,tick:0,seed})
  const d=director.active[0]
  assert.equal(d.y,0)
  assert.equal(d.duration,11)
  for (tick=1; tick<=680; tick++) director.step()
  assert.equal(director.active.length,0)
  return hits
}

test('one ground rupture, 26 confined pressure pulses, then only falling water',()=>{
  const expected=Array.from({length:27},(_,i)=>9+18*i)
  for (const s of [.5,1,1.6]) {
    const trace=run(s,0xfde071)
    assert.deepEqual(trace.map(r=>r.tick),expected)
    assert.deepEqual(run(s,0xfde071),trace)
    assert.notDeepEqual(run(s,999),trace)
    assert.equal(new Set(trace.map(r=>r.hit.seed)).size,27)
    const radius=29*(.24+.76*s)
    for (const {tick,hit:h} of trace) {
      assert.deepEqual([h.type,h.x,h.y,h.z,h.dx,h.dz],['geyser',3,0,-12,.6,.8])
      assert.ok(h.energy>0 && h.radius>0)
      const head=discharge((tick-9)/60)
      assert.equal(h.radius,radius*(tick===9 ? .62 : .16+.225*head))
      assert.equal(h.energy,s*(tick===9 ? .92 : .117*head))
    }
    assert.ok(trace[26].hit.energy<trace[1].hit.energy*.25)
  }
  assert.equal(discharge(-.01),0)
  assert.equal(discharge(8.4),0)
})

function fixture(low=false,sea=false) {
  const camera=new T.PerspectiveCamera(48,1,.1,5000)
  const root=new T.Group()
  const frame:Frame={mode:'orbit',time:0,dt:0,realTime:0,realDt:0,speed:1,daylight:1,paused:false,
    wind:new T.Vector2(6,-2),sun:new T.Vector3(-.56,.52,.65).normalize(),disasters:[],
    reducedMotion:false,shake:0,volume:0,muted:true}
  const forbidden=()=>assert.fail('renderer modified simulation')
  const ctx={root,camera,frame,canvas:{height:720},tier:'high',mobile:low,hit:forbidden,emit:forbidden,
    shake:forbidden,city:{map:{roads:[{path:[[-90,0],[90,0]],width:9,kind:'residential'}],areas:[]},
      waterAt:()=>sea},waterHeight:()=>-1.8} as unknown as Context
  const system=create(ctx)
  function aim(x:number) {
    camera.position.set(10,26,79)
    camera.lookAt(x,19,0)
    camera.updateMatrixWorld()
  }
  aim(0)
  function start(id=1) {
    const d:Disaster={type:'geyser',x:0,y:0,z:0,ox:0,oz:0,dx:0,dz:-1,age:0,strength:1,duration:11,
      radius:29,id,seed:7870+id}
    frame.disasters.push(d)
    system.onEvent!({kind:'start',disaster:d})
  }
  const update=(t:number)=>{
    frame.dt=t-frame.time
    frame.paused=frame.dt===0
    frame.time=t
    frame.realTime+=1/60
    for (const d of frame.disasters) d.age=t
    if (t>=11) frame.disasters.length=0
    system.update!(frame)
  }
  function reset() {
    frame.disasters.length=0
    frame.time=0
    system.onEvent!({kind:'ui',action:'reset'})
  }
  const group=()=>root.getObjectByName('Geyser')!
  const mesh=(name:string)=>group().getObjectByName('Geyser / '+name) as T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>
  const instances=(name:string)=>mesh(name).geometry.instanceCount
  const buffer=(name:string)=>(mesh(name).geometry.getAttribute('origin') as T.InterleavedBufferAttribute).data
  const drops=()=>Array.from({length:instances('Spray')},(_,i)=>Array.from(buffer('Spray').array.slice(12*i,12*i+12)))
  const asphalt=()=>group().getObjectByName('Geyser / Asphalt') as T.InstancedMesh
  return {system,ctx,root,frame,start,aim,update,reset,group,mesh,instances,buffer,drops,asphalt}
}

test('spray rises, drifts and lands, and replay reproduces the same particles after a pause',()=>{
  const f=fixture()
  f.update(0)
  assert.equal(f.root.children.length,0)
  f.start()
  f.update(.1)
  assert.equal(f.instances('Upwelling'),0)
  assert.equal(f.instances('Spray'),0)
  f.update(.45)
  assert.ok(f.instances('Upwelling')>0)
  assert.ok(Math.max(...f.drops().map(p=>p[1]))<15)
  const flying=Array.from(f.asphalt().instanceMatrix.array)
  f.update(4.2)
  const drops=f.drops(), version=f.buffer('Spray').version
  assert.ok(drops.every(p=>p.every(Number.isFinite)))
  assert.ok(drops.some(p=>p[1]>39))
  assert.ok(drops.some(p=>p[5]<-6 && p[1]>4))
  assert.ok(drops.some(p=>p[8]===2 && p[0]>12))
  assert.ok(drops.some(p=>p[8]===4))
  assert.notDeepEqual(Array.from(f.asphalt().instanceMatrix.array),flying)
  f.update(4.2)
  assert.equal(f.buffer('Spray').version,version)
  f.update(10.7)
  assert.equal(f.instances('Upwelling'),0)
  assert.ok(f.instances('Spray')>0)
  f.update(14)
  assert.equal(f.instances('Spray'),0)
  assert.ok(f.instances('Wet pavement')>0 && f.asphalt().count>0)
  const resting=f.asphalt().instanceMatrix.version
  f.update(18)
  assert.equal(f.asphalt().instanceMatrix.version,resting)
  assert.equal(f.mesh('Wet pavement').material.uniforms.seconds.value,18)
  const group=f.group()
  f.reset()
  assert.equal(group.visible,false)
  assert.equal(f.asphalt().count,0)
  f.start()
  f.update(4.2)
  assert.deepEqual(f.drops(),drops)
  assert.equal(f.group(),group)
  f.system.dispose()
  f.system.dispose()
  assert.equal(f.root.children.length,0)
})

test('bounded shared layers across a full stack, with reduced motion and mobile detail',()=>{
  const f=fixture(), small=fixture(true)
  for (const scene of [f,small]) {scene.start();scene.update(3)}
  assert.ok(small.instances('Spray')<f.instances('Spray'))
  const n=f.instances('Spray')
  f.frame.reducedMotion=true
  f.update(3)
  assert.ok(f.instances('Spray')<n)
  f.reset()
  for (let i=0;i<8;i++) f.start(i+1)
  f.update(5.3)
  assert.ok(f.group().children.length<8)
  assert.ok(f.instances('Upwelling')>=8)
  assert.ok(f.instances('Spray')<=f.buffer('Spray').count)
  assert.ok(f.drops().every(p=>p.every(Number.isFinite)))
  f.frame.mode='globe'
  f.update(5.3)
  assert.equal(f.group().visible,false)
  f.system.dispose()
  small.system.dispose()
})

test('uses flood free surface and omits the pavement when selected on open water',()=>{
  const f=fixture(false,true)
  f.ctx.waterHeight=()=>1.35
  f.start()
  f.update(3)
  assert.equal(f.asphalt().count,0)
  assert.equal(f.instances('Wet pavement'),0)
  assert.ok(Math.abs(f.buffer('Upwelling').array[1]-1.35)<1e-6)
  f.system.dispose()
})
