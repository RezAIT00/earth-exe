import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { prepareCity } from '../../src/core/city'
import { Director, FIXED } from '../../src/core/disasters'
import type { Context, Frame, MapData, Tier, XZ } from '../../src/core/types'
import spindrift from '../../src/systems/spindrift'
import { simulation, type Burst } from '../../src/systems/spindrift/simulation'
import { seaLevel, waveLevel } from '../../src/systems/water/surface'

const rect=(x:number,z:number,u:number,v:number):XZ[]=>[[x,z],[u,z],[u,v],[x,v]]
const sample:MapData={
  radius:1300,id:'bay',name:'Bay',lat:0,lon:0,country:'',roads:[],attribution:'',
  buildings:[{height:152,outline:rect(110,-90,170,90).reverse(),steps:[[38,rect(117,-80,163,80)]]}],
  areas:[{kind:'water',outline:rect(-1300,-1300,0,1300),holes:[rect(-180,-60,-120,60)]}]
}
function setup(tier:Tier='high',map=sample) {
  const frame:Frame={
    time:0,dt:FIXED,realTime:0,realDt:FIXED,paused:false,mode:'orbit',speed:1,disasters:[],
    reducedMotion:false,shake:0,volume:0,muted:true,daylight:1,wind:new T.Vector2(6,-2),
    sun:new T.Vector3(-1,.4,.58).normalize()
  }
  const city=prepareCity(map)
  const camera=new T.PerspectiveCamera(48,1.8,.3,10000)
  camera.position.set(-550,96,380)
  camera.lookAt(-550,0,0)
  const ctx:Context={
    city,frame,tier,camera,scene:new T.Scene(),root:new T.Group(),mobile:false,
    renderer:{} as T.WebGLRenderer,canvas:{} as HTMLCanvasElement,
    emit(){},hit(){},shake(){},
    waterHeight(x,z) {
      let rise=0
      for(const d of frame.disasters) if(d.type==='wave') rise=Math.max(rise,waveLevel(d,x,z))
      return seaLevel(x,z,frame.time)+rise
    }
  }
  const sim=simulation(ctx,tier==='low'), director=new Director(ctx)
  function run(ticks:number) {
    const all=new Set<Burst>()
    for(let n=0;n<ticks;n++) {
      frame.time+=FIXED
      director.step()
      sim.step(FIXED)
      assert.ok(sim.bursts.length<=sim.capacity)
      for(const b of sim.bursts) all.add(b)
    }
    return [...all]
  }
  function wave() {
    assert.ok(director.trigger(director.plan('wave',0,0,0,1,0,1,0)))
  }
  return {ctx,sim,run,wave,frame}
}
const car={kind:'vehicle',x:-550,y:-1,z:0,seed:9292,force:1.2} as const
const meteor={type:'meteor',x:-550,y:0,z:0,radius:210,energy:2.42,seed:1287} as const

test('only exposed, incoming walls and real shores throw jets as the toe and lip pass',()=>{
  for(const tier of ['low','high'] as const) {
    const {wave,run,ctx}=setup(tier)
    wave()
    assert.deepEqual(run(65),[])
    const all=run(357), walls=all.filter(b=>b.source==='wall'), coast=all.filter(b=>b.source==='shore')
    assert.ok(coast.some(b=>Math.abs(b.x+180)<1),'island edge')
    assert.ok(coast.some(b=>Math.abs(b.x)<1),'mainland')
    assert.ok(coast.every(b=>b.nx===-1 && ctx.city.waterAt(b.x,b.z) && !ctx.city.waterAt(b.x+1,b.z)))
    assert.ok(walls.some(b=>b.y>45 && b.up>35),'tower lip')
    assert.ok(walls.some(b=>b.y<14),'first surge')
    for(const b of walls) {
      const face=b.y>38?117:110
      assert.ok(b.start>4.9 && b.start<6 && b.x<face && b.x>face-1 && Math.abs(b.z)<90)
      assert.equal(b.nx,-1)
      assert.ok(ctx.city.at(b.x+1,b.z,b.y))
      assert.ok(!ctx.city.at(b.x,b.z,b.y))
    }
  }
})

test('open water seams, vanished walls and unknown dry impacts stay quiet',()=>{
  const {wave,run,ctx,sim}=setup('high',{...sample,areas:[
    {kind:'water',outline:rect(-1300,-1300,0,1300)},
    {kind:'water',outline:rect(0,-1300,1300,1300).reverse()}
  ]})
  wave()
  run(65)
  ctx.city.buildings[0].collapsed=true
  assert.deepEqual(run(460),[])
  const dry=setup().sim
  dry.onEvent({...car,x:65})
  dry.onEvent({...car,y:17})
  dry.onEvent({kind:'hit',hit:{...meteor,x:350}})
  dry.onEvent({kind:'hit',hit:{...meteor,y:140}})
  assert.equal(dry.bursts.length,0)
  sim.onEvent({kind:'hit',hit:{...meteor,type:'wave'}})
  assert.equal(sim.bursts.length,0)
})

test('an oblique impact retains lateral motion and replays with identical contacts',()=>{
  function fired() {
    const {frame,ctx,run}=setup()
    const director=new Director(ctx)
    director.trigger(director.plan('wave',105,0,0,.8,.6,1.6,0))
    const fronts=run(505).filter(b=>b.source==='wall')
    assert.ok(fronts.length>0 && fronts.some(b=>b.y>78 && b.up>45))
    assert.ok(fronts.some(b=>b.nx===-1 && b.slide<0))
    assert.ok(fronts.every(b=>b.nx*frame.disasters[0].dx+b.nz*frame.disasters[0].dz<0))
    return fronts
  }
  assert.deepEqual(fired(),fired())
})

test('water entry, flood height and force control the vehicle impulse, then droplets fall back under wind',()=>{
  function flight(wind:number) {
    const {sim,run,frame}=setup()
    frame.wind.set(wind,0)
    sim.onEvent(car)
    const all=run(270)
    assert.equal(all[0].source,'vehicle')
    assert.equal(sim.bursts.length,0)
    const hits=all.filter(b=>b.source==='return')
    assert.ok(hits.length>=1 && hits.length<=2)
    assert.ok(hits.every(b=>b.y<-1.5 && b.start>1 && b.up<all[0].up))
    return hits[0].x
  }
  assert.ok(flight(10)>flight(-10))
  const {sim,ctx}=setup()
  ctx.waterHeight=()=>.9
  sim.onEvent({...car,x:55,y:.75,force:.42})
  sim.onEvent({...car,x:63,y:.75,force:1.21})
  assert.equal(sim.bursts[0].y,.9)
  assert.ok(sim.bursts[0].up<sim.bursts[1].up)
})

test('the transformed slab corner hits the sea before settlement and only launches once',()=>{
  const {ctx,sim,run}=setup()
  const b=ctx.city.buildings[0],s=b.sections[0]
  const e={b,s,x:110,y:0,z:0,force:1,seed:2387}
  s.phase='falling'
  s.matrix.makeTranslation(-425,.3,0)
  sim.onEvent({kind:'break',...e})
  assert.deepEqual(run(3),[])
  s.matrix.makeTranslation(-425,-1.95,0)
  const [hit]=run(3)
  assert.equal(hit.source,'slab')
  assert.ok(hit.x<=-255 && hit.y<-1.5)
  assert.equal(sim.bursts.length,1)
  sim.onEvent({kind:'settle',...e,x:hit.x,z:hit.z,y:-1.8})
  sim.onEvent({kind:'hit',hit:{...meteor,x:hit.x,z:hit.z,type:'collapse',radius:19,energy:.85}})
  assert.equal(sim.bursts.length,1)
})

test('meteor fans are deterministic, bounded and reset clears pending secondary impacts',()=>{
  let high=0
  for(const tier of ['high','low'] as const) {
    const {sim,run,frame}=setup(tier)
    sim.onEvent({kind:'hit',hit:meteor})
    const first=structuredClone(sim.bursts)
    assert.ok(first.length>3 && first.every(b=>b.source==='meteor' && b.up>25))
    assert.ok(first.some(b=>b.nx<0) && first.some(b=>b.nx>0))
    if(tier==='high') high=first.length
    else assert.ok(first.length<high)
    frame.paused=true
    sim.step(FIXED)
    assert.deepEqual(sim.bursts,first)
    frame.paused=false
    for(let i=0;i<100;i++) sim.onEvent({kind:'hit',hit:{...meteor,seed:i}})
    assert.equal(sim.bursts.length,sim.capacity)
    sim.onEvent({kind:'ui',action:'reset'})
    assert.deepEqual(run(760),[])
    frame.time=0
    sim.onEvent({kind:'hit',hit:meteor})
    assert.deepEqual(sim.bursts,first)
  }
})

test('three bounded geometry submissions support pause, lighting, low tier, reset and cleanup',()=>{
  let triangleBudget=0
  for(const tier of ['high','low'] as const) {
    const {ctx,frame}=setup(tier)
    const system=spindrift(ctx)
    const group=ctx.root.getObjectByName('Spindrift')!
    const meshes=group.children as T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>[]
    assert.equal(meshes.length,3)
    let released=0,triangles=0
    const first=meshes[0]
    first.material.uniforms.eddies.value.addEventListener('dispose',()=>released++)
    system.onEvent!(car)
    frame.time=.13
    frame.storm=.65
    frame.daylight=.43
    frame.reducedMotion=true
    system.resize!(1080,640,1.5)
    system.update!(frame)
    for(const {geometry:g,material:m} of meshes) {
      g.addEventListener('dispose',()=>released++)
      m.addEventListener('dispose',()=>released++)
      assert.equal(g.instanceCount,1)
      assert.ok(g.index!.array.every(i=>i<g.getAttribute('position').count))
      for(const attr of Object.values(g.attributes)) assert.ok(attr.array.every(Number.isFinite))
      const capacity=g.getAttribute('base').count
      triangles+=g.index!.count/3*capacity
      assert.equal(m.uniforms.storm.value,.65)
      assert.equal(m.uniforms.daylight.value,.43)
      assert.ok(m.uniforms.motion.value<1 && m.uniforms.focal.value>900)
      assert.equal(m.depthWrite,false)
    }
    if(tier==='high') {triangleBudget=triangles;assert.ok(triangles<70000)}
    else assert.ok(triangles<triangleBudget*.25)
    const timing=first.geometry.getAttribute('timing')
    const frozen=timing.array.slice()
    frame.paused=true
    frame.realTime+=10
    system.update!(frame)
    assert.deepEqual(timing.array,frozen)
    frame.mode='globe'
    system.update!(frame)
    assert.ok(!group.visible)
    system.onEvent!({kind:'ui',action:'reset'})
    assert.equal(first.geometry.instanceCount,0)
    system.dispose();system.dispose()
    assert.equal(released,7)
    assert.equal(ctx.root.children.length,0)
  }
})
