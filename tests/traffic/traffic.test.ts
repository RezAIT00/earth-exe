import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { ShaderLib, type InstancedMesh, type WebGLRenderer } from 'three'
import { prepareCity } from '../../src/core/city'
import { Director, FIXED } from '../../src/core/disasters'
import type { Disaster, Power } from '../../src/core/types'
import create from '../../src/systems/traffic'
import { buildLanes, red } from '../../src/systems/traffic/network'
import { Traffic, fleet } from '../../src/systems/traffic/simulation'
import { materials } from '../../src/systems/traffic/materials'
import { Finish } from '../../src/systems/traffic/coachwork'
import { fixture } from './fixture'

function run(sim:Traffic,seconds:number) {
  for(let i=0;i<seconds*60;i++) sim.step(FIXED)
}

test('lane builder splits true crossings, skips footpaths and clips both sides of a thin wall',()=>{
  const {ctx}=fixture()
  const map=ctx.city.map
  map.roads=[
    {path:[[-100,0],[100,0]],kind:'primary',width:10},
    {path:[[0,-100],[0,100]],kind:'residential',width:8},
    {path:[[40,-90],[40,90]],kind:'footway',width:6}
  ]
  map.buildings=[{outline:[[68,-9],[70,-9],[70,9],[68,9]],height:14}]
  const city=prepareCity(map), lanes=buildLanes(city)
  assert.equal(lanes.filter(l=>l.end?.arms===4).length,4)
  const east=lanes.find(l=>l.dx===1 && l.end?.arms===4)!
  const south=lanes.find(l=>l.dz===1 && l.end?.arms===4)!
  assert.ok(east.z>0 && south.x<0)
  assert.equal(red(east,0),false)
  assert.equal(red(south,0),true)
  assert.equal(red(south,12),false)
  assert.ok(lanes.some(l=>l.dx>0 && l.x>69))
  for(const l of lanes) {
    assert.ok(l.length>0 && l.x!==40)
    for(let i=0;i<l.length;i+=0.3) assert.equal(city.at(l.x+i*l.dx,l.z+i*l.dz),undefined)
  }
})

test('bounded deterministic fleet, moving queues, turns, braking, pause and reset',()=>{
  const {ctx}=fixture()
  const sim=new Traffic(ctx)
  assert.ok(sim.cars.length>500 && sim.cars.length<=2500)
  assert.equal(new Set(sim.cars.map(c=>c.model)).size,Object.keys(fleet).length)
  const state=()=>sim.cars.map(c=>[c.model,c.x,c.y,c.z,c.yaw,c.speed,c.brake,c.wheel])
  const initial=state(),firstLanes=sim.cars.map(c=>c.lane)
  sim.step(0)
  assert.deepEqual(state(),initial)
  run(sim,9)
  const later=state()
  assert.ok(sim.cars.filter(c=>c.lane!==firstLanes[c.id]).length>150)
  assert.ok(sim.cars.some(c=>c.brake>0.8 && c.speed<0.3))
  assert.ok(sim.cars.some(c=>c.s>c.lane.length))
  assert.ok(sim.cars.every(c=>Number.isFinite(c.yaw) && c.speed>=0 && c.y<2))
  sim.onEvent({kind:'ui',action:'reset'})
  assert.deepEqual(state(),initial)
  run(sim,9)
  assert.deepEqual(state(),later)
})

test('localized hit launches, tumbles, damages and parks a car, throttling vehicle events',()=>{
  const {ctx,events}=fixture()
  const sim=new Traffic(ctx)
  const car=sim.cars.find(c=>c.model==='sedan')!
  const {x,y,z}=car
  sim.onEvent({kind:'hit',hit:{x,y,z,radius:7,energy:1.5,type:'meteor',seed:9}})
  assert.equal(car.loose,true)
  assert.ok(car.vy>9 && car.damage>0)
  run(sim,0.5)
  assert.ok(car.y>y+3 && Math.abs(car.roll)+Math.abs(car.pitch)>0.01)
  run(sim,17)
  assert.ok(car.sleeping && car.y<2 && car.vx===0 && car.vz===0)
  assert.ok(events.some(e=>e.kind==='vehicle'))
  events.length=0
  sim.onEvent({kind:'ui',action:'reset'})
  for(let i=0;i<30;i++) {
    sim.onEvent({kind:'hit',hit:{x:0,y:0,z:0,radius:1600,energy:1.6,type:'meteor',seed:i}})
    sim.step(FIXED)
  }
  assert.ok(events.length>=1 && events.length<=5)
  assert.ok(events.every(e=>e.kind==='vehicle'))
})

test('braking compresses the front suspension, settles at rest and leaves tyre contact level',()=>{
  const {ctx}=fixture()
  const sim=new Traffic(ctx)
  const car=sim.cars.find(c=>c.model==='sedan' && c.speed>4 && c.lane.length-c.s>15)!
  const y=car.y
  car.hold=4
  run(sim,.23)
  assert.ok(car.pitch>.006 && car.pitch<.027)
  assert.equal(car.y,y)
  const before=[car.wheel,car.roll,car.pitch,car.pitchRate,car.rollRate,car.steer]
  sim.step(0)
  assert.deepEqual([car.wheel,car.roll,car.pitch,car.pitchRate,car.rollRate,car.steer],before)
  run(sim,2.6)
  assert.ok(car.speed===0 && Math.abs(car.pitch)<.0001)
  assert.ok(sim.cars.some(c=>Math.abs(c.roll)>.004 && Math.abs(c.steer)>.1))
  assert.ok(sim.cars.every(c=>Math.abs(c.roll)<.04 && Math.abs(c.steer)<=.48))
  sim.onEvent({kind:'ui',action:'reset'})
  assert.ok(sim.cars.every(c=>c.pitch===0 && c.roll===0 && c.steer===0 && c.pitchRate===0 && c.rollRate===0))
})

test('the director triggers evasive driving, localized quake skids and lightning impacts',()=>{
  for (const power of ['quake','lightning'] as const) {
    const {ctx}=fixture()
    const sim=new Traffic(ctx)
    const car=sim.cars.find(c=>c.model==='sedan')!
    const {x,y,z}=car
    const director=new Director(ctx)
    ctx.emit=e=>sim.onEvent(e)
    ctx.hit=hit=>sim.onEvent({kind:'hit',hit})
    ctx.shake=()=>{}
    director.trigger(director.plan(power,x,y,z,1,0,1,0))
    assert.ok(car.fear>0 && car.hold>0)
    for(let i=0;i<17;i++) { director.step(); sim.step(FIXED) }
    assert.ok(car.loose)
    if (power==='quake') assert.ok(Math.hypot(car.vx,car.vz)>0.2)
  }
})

function field(type:Power) {
  const {ctx}=fixture()
  const sim=new Traffic(ctx)
  const car=sim.cars.find(c=>c.model==='sedan')!
  const x=car.x+4,z=car.z
  const d:Disaster={id:1,type,x,y:type==='singularity'?130:0,z,ox:x,oz:z,dx:1,dz:0,age:3,duration:18,radius:160,seed:2,strength:1}
  ctx.frame.disasters=[d]
  sim.onEvent({kind:'start',disaster:d})
  return {ctx,sim,car,d}
}

test('tornado spins cars off the road and singularity captures nearby traffic',()=>{
  const {sim,car}=field('tornado')
  run(sim,1)
  assert.ok(car.loose && car.y>5 && Math.abs(car.spin)>0.2)
  const hole=field('singularity')
  run(hole.sim,1)
  assert.ok(hole.car.y>15)
  run(hole.sim,2)
  assert.ok(hole.car.lost)
})

test('tsunami waits for water, then drifts and settles after recession',()=>{
  const {ctx,sim,car,d}=field('wave')
  sim.onEvent({kind:'hit',hit:{...d,type:'wave',energy:0.445}})
  run(sim,0.2)
  assert.equal(car.loose,false)
  const x=car.x
  ctx.waterHeight=()=>4
  run(sim,2.1)
  assert.ok(car.flooded && car.x>x+5 && car.y>3 && car.y<5)
  ctx.frame.disasters.length=0
  ctx.waterHeight=()=>-1.8
  run(sim,14)
  assert.ok(!car.flooded && car.sleeping && car.y<2)
})

test('a deep bore cannot catapult submerged vehicles into the sky',()=>{
  const {ctx,sim,car}=field('wave')
  ctx.waterHeight=()=>93
  run(sim,1.6)
  assert.ok(car.flooded && car.y>3 && car.y<16)
  assert.ok(car.vy<11)
  ctx.waterHeight=()=>7
  run(sim,2.8)
  assert.ok(car.flooded&&car.y>6&&car.y<8)
  ctx.frame.disasters.length=0
  ctx.floodFlow=(_x,_z,vel)=>{vel.x=0;vel.z=4;return 2}
  const z=car.z
  run(sim,2)
  assert.ok(car.z>z+3)
})

test('drivers stop at the lip of a road cut and heat visibly marks struck cars',()=>{
  const {ctx}=fixture()
  const sim=new Traffic(ctx)
  const car=sim.cars.find(c=>c.lane.length-c.s>38&&!c.parked)!
  const {x,y,z,dx,dz}=car
  car.speed=10
  ctx.groundDamage=(a,b)=>(a-x)*dx+(b-z)*dz>16?-1.1:undefined
  run(sim,3)
  assert.ok(!car.loose&&car.speed<.1)
  assert.ok((car.x-x)*dx+(car.z-z)*dz<16-car.size.l*.48)
  sim.onEvent({kind:'hit',hit:{type:'meteor',radius:9,x:car.x,y,z:car.z,energy:1.9,seed:19}})
  assert.ok(car.charred>.88)
  ctx.groundDamage=undefined
  sim.onEvent({kind:'ui',action:'reset'})
  assert.ok(sim.cars.every(c=>c.charred===0))
})

test('a crater detaches a driver and sets the support height of a sleeping wreck',()=>{
  const {ctx}=fixture()
  const sim=new Traffic(ctx)
  const car=sim.cars.find(c=>c.model==='sedan')!
  const {x,z,y}=car
  ctx.groundDamage=(a,b)=>Math.hypot(a-x,b-z)<48?-2.5:undefined
  run(sim,.34)
  assert.ok(car.loose && car.y<y)
  run(sim,10)
  assert.ok(car.sleeping)
  assert.ok(Math.abs(car.y+2.5-.5*car.size.h)<.01)
  ctx.groundDamage=undefined
  sim.onEvent({kind:'ui',action:'reset'})
  assert.equal(sim.cars[car.id].y,y)
})

test('render batches have bounded counts and valid geometry at all three levels, then dispose',()=>{
  for (const tier of ['high','low'] as const) {
    const {ctx}=fixture()
    ctx.tier=tier
    const sim=new Traffic(ctx), c=sim.cars[0]
    const system=create(ctx)
    const group=ctx.root.children[0], list=group.children as InstancedMesh[]
    assert.ok(list.length<=16 && list.every(m=>m.isInstancedMesh))
    assert.ok(sim.cars.length<=(tier==='high'?2500:1000))
    assert.ok(list.some(m=>m.count>0 && m.name.endsWith('LOD 2')))
    ctx.camera.position.set(c.x+8,c.y+2,c.z+7)
    ctx.camera.lookAt(c.x,c.y,c.z)
    ctx.frame.mode='street'
    system.update!(ctx.frame)
    assert.ok(list.some(m=>m.count>0 && m.name.endsWith('LOD 0')))
    const visible=(n:number)=>list.reduce((sum,m)=>sum+(m.name.endsWith('LOD '+n)?m.count:0),0)
    assert.ok(visible(0)<=(tier==='high'?9:4))
    assert.ok(visible(1)<=(tier==='high'?82:35))
    let disposed=0
    const count=list.length
    for(const mesh of list) {
      const geo=mesh.geometry
      assert.ok(mesh.count<=mesh.instanceMatrix.count)
      for(const attrib of Object.values(geo.attributes)) assert.ok(attrib.array.every(Number.isFinite))
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite))
      const positions=geo.getAttribute('position')
      assert.ok(geo.getIndex()!.array.every(i=>i<positions.count))
      const triangles=geo.getIndex()!.count/3
      if(mesh.name.endsWith('LOD 2')) assert.ok(triangles<=36)
      if(mesh.name.endsWith('LOD 1')) assert.ok(triangles<1500)
      if(mesh.name.endsWith('LOD 0')) {
        assert.ok(triangles>=10000 && triangles<28000,mesh.name+' '+triangles)
        for(let i=0;i<mesh.count;i++) {
          const tire=geo.getAttribute('ride').getW(i)
          assert.ok(tire>=.31 && tire<=.5)
        }
        const livery=geo.getAttribute('livery'), pivot=geo.getAttribute('axle')
        const finishes=new Set<number>()
        let glass=false
        for(const i of geo.getIndex()!.array){
          const f=livery.getW(i)
          finishes.add(f)
          if(f===Finish.Glaze) glass=true
          else assert.equal(glass,false,'glazing must be drawn after solid surfaces')
          if(f===Finish.Print)assert.ok(pivot.getX(i)>=0 && pivot.getX(i)<=1 && pivot.getY(i)>=0 && pivot.getY(i)<=1)
          if(f===Finish.Tread)assert.ok(Math.abs(pivot.getY(i))>.8)
        }
        for(const f of [Finish.Body,Finish.Print,Finish.Tread,Finish.Cabin,Finish.Glaze,Finish.Chrome]) {
          assert.ok(finishes.has(f),mesh.name+' finish '+f)
        }
        geo.computeBoundingBox()
        assert.ok(geo.boundingBox!.min.y< -0.61 && geo.boundingBox!.max.y>0.61)
      }
      geo.addEventListener('dispose',()=>disposed++)
    }
    ctx.frame.mode='globe'
    system.update!(ctx.frame)
    assert.equal(group.visible,false)
    system.dispose()
    assert.equal(disposed,count)
    assert.equal(ctx.root.children.length,0)
  }
})

test('custom PBR and contact shader injections match installed Three shader chunks',()=>{
  const kit=materials()
  const {shell,hero,contact}=kit
  assert.ok(hero.transparent && hero.depthWrite && !shell.transparent)
  for (const [material,base] of [[shell,ShaderLib.standard],[hero,ShaderLib.standard],[contact,ShaderLib.basic]] as const) {
    const input={...base,uniforms:{...base.uniforms}}
    material.onBeforeCompile(input as Parameters<typeof material.onBeforeCompile>[0],{} as WebGLRenderer)
    assert.ok(input.vertexShader.includes(material===contact?'vSpill=spill':'vehicleColor=livery'))
    assert.ok(input.fragmentShader.includes(material===contact?'diffuseColor=vec4(ink':'totalEmissiveRadiance += vehicleLight'))
    assert.equal(input.fragmentShader.includes('streetProbe('),material===hero)
    assert.equal(input.vertexShader.includes('steerWheel'),material===hero)
    assert.equal(input.fragmentShader.includes('texture2D(trafficPrint'),material===hero)
  }
  kit.dispose()
})

test('empty maps produce no meshes or simulation work',()=>{
  const {ctx}=fixture()
  ctx.city.map.roads=[]
  const sys=create(ctx)
  assert.ok(ctx.root.children.length===0)
  sys.dispose()
})
