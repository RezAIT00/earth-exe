import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Group, Matrix4, PerspectiveCamera, Vector2, Vector3, type InstancedMesh } from 'three'
import { actorPath } from '../../src/systems/crowds/parts'
import { prepareCity } from '../../src/core/city'
import { PropGrid } from '../../src/core/props'
import type { Context, Hit, MapData } from '../../src/core/types'
import { prepareHomes } from '../../src/systems/homes/layout'
import { layout } from '../../src/systems/streets/layout'
import { unpack } from '../../src/systems/crowds/actors'
import cycling from '../../src/systems/cycling'
import { bicycle } from '../../src/systems/cycling/bicycle'
import { Part, tau, wheel } from '../../src/systems/cycling/builder'
import { parking, pose, support } from '../../src/systems/cycling/parking'
import { cyclePose, fit, pedal, sole, wrist } from '../../src/systems/cycling/rider'
import { circuits, locate } from '../../src/systems/cycling/routes'

const map:MapData=JSON.parse(readFileSync('public/geo/evanston.json','utf8'))
prepareHomes(map)
const city=prepareCity(map), sites=layout(city)
function context(low=false) {
  const root=new Group(), streets=new Group()
  streets.name='streets'; streets.userData.sites=sites
  root.add(streets)
  const camera=new PerspectiveCamera(64,1.6,.15,14000)
  // Surveyed street furniture is concentrated around the busier corridors.
  camera.position.set(quake.x+2.1,1.14,quake.z+2.8);camera.lookAt(quake.x,.75,quake.z)
  return {root,camera,city,props:new PropGrid(),tier:low?'low':'high',mobile:low,waterHeight:()=>-1.8,
    frame:{mode:'street',time:0,paused:false,storm:0,daylight:1,wind:new Vector2(),disasters:[]}} as unknown as Context
}
const quake:Hit={type:'quake',x:-19.36,z:-577.65,y:.1,radius:18,energy:.91,seed:54}

test('both bicycles have valid metric surfaces and two wheel planes with a common ground',()=>{
  for(const detail of [false,true]) {
    const g=bicycle(detail), {position:p,normal:n,fitting:f}=g.attributes
    assert.ok(g.index!.count/3 < (detail?31000:7200))
    assert.ok(g.index!.array.every(i=>i<p.count))
    assert.equal(p.count,f.count)
    for(let k=0;k<p.count;k++){
      assert.ok(Math.abs(Math.hypot(n.getX(k),n.getY(k),n.getZ(k))-1)<.0001)
    }
    for(const part of [Part.Back,Part.Front]){
      let lo=Infinity,hi=-Infinity
      for(let i=0;i<p.count;i++)if(f.getX(i)===part) {
        lo=Math.min(lo,p.getY(i));hi=Math.max(hi,p.getY(i))
      }
      assert.ok(Math.abs(lo)<.001 && Math.abs(hi-2*wheel)<.001)
    }
    g.dispose()
  }
})

test('feet stay on opposing pedals, wrists stay on bars and knee and elbow chains stay joined',()=>{
  const pivots=[
    [1,2,.138242,.513692,.021783],[2,3,.157476,.148642,-.007337],
    [5,6,-.145925,.509839,.021783],[6,7,-.164917,.144993,-.002715],
    [13,14,.311053,1.151119,-.072077],[14,15,.472334,.947597,-.037571],
    [21,22,-.330247,1.147285,-.071724],[22,23,-.47617,.947597,-.038785],
  ]
  for(let i=0;i<=64;i++) {
    const t=tau*i/64,bones=cyclePose(t)
    for(const [a,b,x,y,z] of pivots){
      const p=new Vector3(x,y,z)
      assert.ok(p.clone().applyMatrix4(bones[a]).distanceTo(p.applyMatrix4(bones[b]))<1e-5)
    }
    for(const k of [1,-1]){
      assert.ok(sole(k).applyMatrix4(bones[k>0?3:7]).distanceTo(pedal(k,t))<1e-5)
      const palm=new Vector3(k>0?.472334:-.47617,.947597,k>0?-.037571:-.038785)
      assert.ok(palm.applyMatrix4(bones[k>0?15:23]).distanceTo(wrist(k))<1e-5)
    }
  }
  for(const tier of ['near','mid'] as const) {
    const g=unpack(Uint8Array.from(readFileSync('public/'+actorPath('man-in-t-shirt',tier))))
    fit(g)
    assert.ok(g.attributes.position.array.every(Number.isFinite))
    assert.ok(g.attributes.normal.array.every(Number.isFinite))
    g.dispose()
  }
})

test('Evanston circuits are continuous through bends, pause and repeated laps',()=>{
  const loops=circuits(city)
  assert.ok(loops.length>=4 && loops.length<=7)
  for(const route of loops) {
    const p={...route.points[0]}
    const start=locate(route,0,{...p})
    const next=locate(route,route.duration,{...p})
    assert.ok(Math.hypot(next.x-start.x,next.z-start.z)<.001)
    assert.ok(Math.abs(next.s-start.s-route.length)<.001)
    for(let i=0;i<=route.duration*10;i++) {
      const x=p.x,z=p.z,s=p.s
      locate(route,i/10,p)
      if(i)assert.ok(Math.hypot(p.x-x,p.z-z)<.55&&p.s>s)
      assert.ok(!city.at(p.x,p.z,1)&&!city.waterAt(p.x,p.z))
      assert.deepEqual(locate(route,i/10,{...p}),p)
    }
  }
})

test('parked bikes use actual rack hoops, move once with shock damage, release props and reset',()=>{
  const ctx=context(), fleet=parking(ctx,sites)
  const rackCount=sites.filter(s=>s.kind==='rack').length
  assert.ok(fleet.bikes.length>.4*rackCount&&fleet.bikes.length<2*rackCount)
  for(const b of fleet.bikes) {
    const {rack}=b
    assert.equal(rack.kind,'rack')
    const dx=b.x-rack.x,dz=b.z-rack.z
    const lateral=dx*Math.cos(rack.yaw)-dz*Math.sin(rack.yaw)
    assert.ok(Math.min(Math.abs(lateral+.184),Math.abs(lateral-.666))<.0001)
    assert.ok(!city.at(b.x,b.z,.8)&&!city.waterAt(b.x,b.z))
  }
  const b=fleet.bikes.find(b=>Math.hypot(b.x-quake.x,b.z-quake.z)<4)!
  assert.ok(b,'bike at the Forest Avenue rack')
  const body=ctx.props!.at(b.x,b.z).find(p=>p.x===b.x&&p.z===b.z)!
  assert.ok(body.present())
  fleet.hit(quake)
  const m=b.motion!
  assert.ok(m&&!body.present())
  fleet.hit(quake)
  assert.equal(b.motion,m)
  const settled=pose(new Matrix4(),b,4,ctx)
  assert.ok(settled.elements.every(Number.isFinite))
  assert.ok(support(b,m.roll,m.pitch)>0)
  assert.deepEqual(settled.elements,pose(new Matrix4(),b,20,ctx).elements)
  fleet.reset()
  assert.equal(b.motion,undefined)
  assert.ok(body.present())
  ctx.groundDamage=()=>-1.9
  fleet.hit({...quake,type:'meteor'})
  assert.ok(b.gone&&!body.present())
  fleet.dispose()
  assert.ok(!body.present())
})

test('bounded instancing on both tiers, culling, reset, disposal and district isolation',()=>{
  for(const low of [true,false]) {
    const ctx=context(low), system=cycling(ctx)
    const group=ctx.root.getObjectByName('Cycling')!
    const children=group.children as InstancedMesh[]
    assert.ok(children.length+children.filter(m=>m.castShadow).length<=3) // headless excludes rider
    const near=children.find(m=>m.name==='cycling/near')!
    assert.ok(near.count>0&&near.count<=(low?1:4))
    const saved=near.instanceMatrix.array.slice()
    ctx.frame.paused=true
    system.update!(ctx.frame)
    assert.deepEqual(near.instanceMatrix.array,saved)
    system.onEvent!({kind:'hit',hit:quake})
    ctx.frame.time=2;system.update!(ctx.frame)
    assert.notDeepEqual(near.instanceMatrix.array,saved)
    system.onEvent!({kind:'ui',action:'reset'})
    ctx.frame.time=0;system.update!(ctx.frame)
    assert.deepEqual(near.instanceMatrix.array,saved)
    ctx.frame.mode='globe';system.update!(ctx.frame)
    assert.equal(group.visible,false)
    system.dispose()
    assert.equal(ctx.root.getObjectByName('Cycling'),undefined)
  }
  const ctx=context()
  ctx.city={...ctx.city,map:{...ctx.city.map,id:'nyc'}}
  cycling(ctx).dispose()
  assert.equal(ctx.root.children.length,1)
})
