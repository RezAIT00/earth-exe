import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Group, InstancedMesh, Mesh, PerspectiveCamera, Ray, Vector3 } from 'three'
import type { Context, MapData, SimEvent, Tier } from '../../src/core/types.ts'
import bridges, { prepareBridges } from '../../src/systems/bridges/index.ts'
import { at, crossings, grade, river, towerCrossing } from '../../src/systems/bridges/sites.ts'

function near(x:number,y:number,delta=.01){assert.ok(Math.abs(x-y)<delta,`${x} differs from ${y}`)}
const brooklyn=crossings.nyc[0]

function make(id:string,tier:Tier='high'){
  const prior=(_ray:Ray,limit:number)=>limit>500?500:undefined
  const ctx={
    root:new Group(),camera:new PerspectiveCamera(),tier,mobile:tier==='low',canvas:{height:800},
    city:{map:{id},impactSurface:prior},frame:{time:0,daylight:1,storm:0},
  } as unknown as Context
  const system=bridges(ctx)
  ctx.root.updateMatrixWorld(true)
  const tick=(t:number)=>{ctx.frame.time=t;system.update?.(ctx.frame)}
  return {ctx,system,prior,tick}
}

test('preparation removes only flat duplicates before city indices are built',()=>{
  for(const [id,nRoad,nTower] of [['nyc',6,4],['sf',3,1],['chicago',0,0]] as const){
    const map:MapData=JSON.parse(readFileSync('public/geo/'+id+'.json','utf8'))
    const {roads,buildings}=map
    prepareBridges(map)
    assert.equal(roads.length-map.roads.length,nRoad)
    assert.equal(buildings.length-map.buildings.length,nTower)
    assert.deepEqual(map.roads.filter(r=>!r.bridge),roads.filter(r=>!r.bridge))
    assert.deepEqual(map.buildings.filter(b=>b.name),buildings.filter(b=>b.name))
    prepareBridges(map)
    assert.equal(roads.length-map.roads.length,nRoad)
    assert.equal(buildings.length-map.buildings.length,nTower)
  }
  const other=make('custom')
  assert.equal(other.ctx.root.children.length,0)
  assert.equal(other.ctx.city.impactSurface,other.prior)
  other.system.dispose()
})

test('stationing, grades and central anchorage match on both Bay Bridge spans',()=>{
  const [west,east]=crossings.sf
  const [bx,bz]=at(brooklyn,brooklyn.span)
  near(bx,1429.9,.4);near(bz,600.7,.4)
  near(grade(brooklyn,brooklyn.span/2),41.8)
  const [x,z]=at(west,west.end),[u,v]=at(east,east.start)
  near(x,u);near(z,v)
  near(grade(west,west.end),54)
  near(grade(east,east.start),54)
  for(const b of [...crossings.nyc,...crossings.sf]){
    near(Math.hypot(b.dx,b.dz),1)
    for(let s=b.start;s<b.end;s++)
      assert.ok(Math.abs(grade(b,s+1)-grade(b,s))<.1)
  }
  assert.equal(new Set(river.map(x=>x.name)).size,20)
})

test('ray picking finds the deck and pier but preserves the open vault and existing ground callback',()=>{
  const {ctx,system,prior,tick}=make('nyc')
  const pick=ctx.city.impactSurface!
  const b=brooklyn
  const ray=(s:number,h:number,w:number,dir=new Vector3(b.dx,0,b.dz))=>{
    const [x,z]=at(b,s,w)
    return new Ray(new Vector3(x,h,z),dir)
  }
  assert.equal(pick(ray(-15,52,7.7),30),undefined)
  near(pick(ray(-15,52,0),30)!,8.26,.18)
  near(pick(ray(b.span/2,90,7.3,new Vector3(0,-1,0)),100)!,90-grade(b,b.span/2),.08)
  assert.equal(pick(ray(-100,130,80),700),500)
  const group=ctx.root.children[0]
  const details=group.children.filter(m=>m.name.startsWith('Railings'))
  ctx.camera.position.set(b.x,40,b.z);tick(0)
  assert.ok(details.some(m=>m.visible)&&details.some(m=>!m.visible))
  ctx.camera.position.set(0,1300,0);tick(.5)
  assert.ok(details.every(m=>!m.visible))
  let freed=0
  for(const mesh of group.children as Mesh[])mesh.geometry.addEventListener('dispose',()=>freed++)
  system.dispose()
  assert.equal(freed,group.children.length)
  assert.equal(ctx.city.impactSurface,prior)
  assert.equal(ctx.root.children.length,0)
})

test('same seeded strike replays exactly, a frozen frame holds cars and damage, reset restores the structure',()=>{
  const {ctx,system,tick}=make('nyc','low')
  ctx.camera.position.set(1094,41,248)
  tick(0)
  const mesh=ctx.root.getObjectByName('Brooklyn Bridge') as Mesh
  const cars=ctx.root.getObjectByName('Distant bridge traffic') as InstancedMesh
  const wires=ctx.root.getObjectByName('Suspenders and diagonal stays') as Mesh
  const pos=mesh.geometry.attributes.position.array,wire=wires.geometry.attributes.position.array
  const before=pos.slice(),stays=wire.slice(),traffic=cars.instanceMatrix.array.slice()
  const hit:SimEvent={kind:'hit',hit:{type:'meteor',radius:140,energy:2.62,x:1094,y:40,z:248,seed:297}}
  system.onEvent?.(hit);tick(1.5)
  assert.ok(pos[1]<before[1]-4)
  assert.notEqual(wire[1],stays[1])
  assert.notEqual(cars.instanceMatrix.array[12],traffic[12])
  const falling=pos.slice(),atPause=cars.instanceMatrix.array.slice()
  ctx.frame.paused=true
  ctx.frame.realTime=8
  tick(1.5)
  assert.deepEqual(pos,falling)
  assert.deepEqual(cars.instanceMatrix.array,atPause)
  ctx.frame.paused=false
  tick(7)
  system.onEvent?.({kind:'ui',action:'reset'});tick(0)
  assert.deepEqual(pos,before)
  assert.deepEqual(wire,stays)
  assert.deepEqual(cars.instanceMatrix.array,traffic)
  system.onEvent?.(hit);tick(1.5)
  assert.deepEqual(pos,falling)
  system.dispose()
})

test('the London crossing replaces flat duplicates, carries walkers, breaks in sections and sends impacts into the river',()=>{
  const map={lat:51.508,lon:-.082,radius:1120,id:'g2643743',buildings:[],roads:[]} as unknown as MapData
  const b=towerCrossing(map)!
  const road={name:'Tower Bridge',bridge:true,width:10.5,kind:'secondary',path:[at(b,-117),at(b,106)]}
  map.roads=[road,{...road,path:[at(b,11,28),at(b,92,28)]}]
  const outline=[at(b,-4.8,-10),at(b,4.8,-10),at(b,4.8,10),at(b,-4.8,10)]
  map.buildings=[{outline,height:47},{outline:road.path,height:118}]
  prepareBridges(map)
  prepareBridges(map)
  assert.equal(map.buildings.length,1)
  assert.equal(map.roads.length,1)
  const captured:SimEvent[]=[]
  const original=(x:number)=>x>800?.175:undefined
  const ctx={root:new Group(),camera:new PerspectiveCamera(),tier:'high',mobile:false,
    city:{map,waterAt:()=>true},frame:{time:0,daylight:1,storm:0},canvas:{height:720},
    emit:(e:SimEvent)=>captured.push(e),walkSurface:original} as unknown as Context
  const game=bridges(ctx)
  const update=(t:number)=>{
    ctx.frame.time=t
    game.step?.(1/60)
    game.update?.(ctx.frame)
  }
  const [x,z]=at(b,b.span/2)
  const floor=ctx.walkSurface!
  near(floor(x,z)!,grade(b,b.span/2)+.025)
  assert.equal(floor(820,820),.175)
  assert.equal(floor(...at(b,b.span/2,12)),undefined)
  ctx.root.updateMatrixWorld(true)
  const ray=new Ray(new Vector3(x,80,z),new Vector3(0,-1,0))
  near(ctx.city.impactSurface!(ray,120)!,80-grade(b,b.span/2),.18)
  const mesh=ctx.root.getObjectByName('Tower Bridge') as Mesh
  const finishes=mesh.geometry.attributes.bridgeKind.array
  const powered=finishes.slice()
  assert.ok(finishes.every(k=>k<32))
  const initial=mesh.geometry.attributes.position.array.slice()
  const cars=ctx.root.getObjectByName('Distant bridge traffic') as InstancedMesh
  update(0)
  const count=cars.count
  assert.ok(count>4)
  game.onEvent?.({kind:'hit',hit:{type:'meteor',radius:65,energy:3.45,x:b.x,y:25,z:b.z,seed:2385}})
  for(let n=1;n<=360;n++)update(n/60)
  assert.equal(floor(x,z),undefined)
  assert.ok(cars.count<count)
  assert.ok(captured.length>0&&captured.every(e=>e.kind==='plunge'&&e.y===-1.8))
  assert.notDeepEqual(mesh.geometry.attributes.position.array,initial)
  assert.ok(finishes.some(k=>k>=32))
  assert.ok(finishes.some(k=>k<32))
  assert.ok(finishes.every((k,i)=>(k&31)===powered[i]))
  const impacts=captured.length
  for(let n=361;n<=540;n++)update(n/60)
  assert.equal(captured.length,impacts)
  game.onEvent?.({kind:'ui',action:'reset'})
  update(0)
  assert.deepEqual(mesh.geometry.attributes.position.array,initial)
  assert.deepEqual(finishes,powered)
  assert.equal(cars.count,count)
  near(floor(x,z)!,grade(b,b.span/2)+.025)
  game.dispose()
  assert.equal(ctx.walkSurface,original)
})
test('visible batches remain bounded and finite on desktop and mobile',()=>{
  for(const id of ['chicago','sf','nyc'])for(const tier of ['low','high'] as const){
    const {ctx,system,tick}=make(id,tier)
    const hero=id==='chicago'?river[0]:crossings[id][0]
    ctx.camera.position.set(hero.x,47,hero.z)
    ctx.frame.storm=1;ctx.frame.daylight=0
    tick(17)
    let count=0,triangles=0
    for(const mesh of ctx.root.children[0].children as Mesh[]){
      const g=mesh.geometry
      assert.ok(Number.isFinite(g.boundingSphere?.radius))
      assert.ok(g.attributes.position.array.every(Number.isFinite))
      assert.ok(g.attributes.normal.array.every(Number.isFinite))
      if(mesh instanceof InstancedMesh){
        assert.ok(mesh.count<=mesh.instanceMatrix.count)
        assert.ok(mesh.instanceMatrix.array.every(Number.isFinite))
      }
      if(mesh.visible){
        count++
        triangles+=g.index!.count/3*(mesh instanceof InstancedMesh?mesh.count:1)
      }
    }
    assert.ok(count<=19,`${id} uses ${count} batches`)
    assert.ok(triangles<(tier==='low'?135000:360000),`${id} ${tier} draws ${triangles} triangles`)
    system.dispose()
  }
})
