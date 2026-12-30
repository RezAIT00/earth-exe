import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Mesh,PerspectiveCamera,Ray,Vector3} from 'three'
import {district} from '../../tools/landmarks/district'
import type {Context,SimEvent} from '../../src/core/types'
import bridges from '../../src/systems/bridges'
import {baharAxis,hasBahar} from '../../src/systems/bridges/bahar'
import {at} from '../../src/systems/bridges/sites'
import {pulse,DROP,REBOUND} from '../../src/systems/powers/boulder/pulse'
import {Residents} from '../../src/systems/crowds/people'
import {Finish,OUTAGE} from '../../src/systems/bridges/model'

for(const tier of ['low','high'] as const)test('pedestrian arches and lights work independently on '+tier,()=>{
  const city=district('g292223')
  const events:SimEvent[]=[]
  assert.ok(hasBahar(city))
  assert.ok(!hasBahar({...city,waterAt:()=>false}))
  assert.ok(!hasBahar({...city,map:{...city.map,id:'custom'}}))
  const root=new Group(),camera=new PerspectiveCamera()
  camera.position.set(236,49,178)
  const ctx={root,camera,city,tier,mobile:tier==='low',canvas:{height:720},
    waterHeight:()=>-1.8,frame:{time:0,disasters:[],storm:0,daylight:.176},
    emit(e:SimEvent){events.push(e)}} as unknown as Context
  const system=bridges(ctx)
  root.updateMatrixWorld(true)
  const crowd=new Residents(ctx)
  const onBridge=crowd.people.filter(p=>p.path.deck)
  assert.ok(onBridge.length>11)
  assert.ok(crowd.people.filter(p=>p.path.footfall&&!p.path.deck).length>36)
  for(const p of onBridge)assert.ok(ctx.walkSurface!(p.x,p.z)!>.1)
  const [x,z]=at(baharAxis,12.84)
  const deck=ctx.walkSurface!,mesh=root.getObjectByName('Souk Al Bahar Bridge') as Mesh
  assert.ok(mesh?.userData.harborReflection)
  const {position,bridgeKind}=mesh.geometry.attributes
  const snapshot=position.array.slice(),lights=bridgeKind.array.slice()
  assert.ok(lights.some(k=>k===Finish.Lamp))
  const ray=new Ray(new Vector3(x,10,z),new Vector3(0,-1,0))
  assert.ok(Math.abs(10-city.impactSurface!(ray,17)!-deck(x,z)!)<.04)
  const near=at(baharAxis,4.2),other=at(baharAxis,53)
  const first=deck(...near),last=deck(...other)
  assert.ok(first!>0&&last!>0)
  const saved=crowd.within(x,z,6,false)
  assert.ok(saved>=2)
  system.onEvent!({kind:'hit',hit:{type:'boulder',x,y:deck(x,z)!,z,radius:3.66,energy:2,seed:871}})
  assert.equal(deck(x,z),undefined)
  assert.equal(crowd.within(x,z,3,false),0)
  const step=(n:number)=>{
    ctx.frame.time=n/60
    system.step!(1/60)
    system.update!(ctx.frame)
    crowd.step(1/60)
  }
  for(let t=1;t<=177;t++)step(t)
  assert.equal(deck(...near),first)
  assert.equal(deck(...other),last)
  assert.equal(events.filter(e=>e.kind==='plunge').length,1)
  assert.ok(bridgeKind.array.some(k=>k===(OUTAGE|Finish.Lamp)))
  assert.ok(bridgeKind.array.some(k=>k===Finish.Lamp))
  assert.ok(position.array.every(Number.isFinite))
  assert.notDeepEqual(position.array,snapshot)
  system.onEvent!({kind:'ui',action:'reset'})
  crowd.reset()
  assert.ok(deck(x,z)!>0)
  assert.deepEqual(bridgeKind.array,lights)
  assert.deepEqual(position.array,snapshot)
  assert.equal(crowd.within(x,z,6,false),saved)
  // Exercise the actual disaster dispatcher over a water polygon. A direct
  // hit alone would miss regressions that treat the deck as open water.
  const rock={id:7,type:'boulder' as const,seed:39,dx:-baharAxis.dz,dz:baharAxis.dx,
    strength:1,duration:16,radius:7,age:0,x,y:deck(x,z)!,z,ox:x,oz:z,plunge:undefined}
  ctx.shake=()=>{}
  ctx.hit=hit=>system.onEvent!({kind:'hit',hit})
  pulse(ctx,rock,DROP)
  assert.equal(rock.plunge,undefined)
  assert.equal(deck(x,z),undefined)
  assert.equal(deck(...other),last)
  pulse(ctx,rock,REBOUND)
  assert.equal(rock.plunge,REBOUND)
  system.dispose()
  assert.equal(ctx.walkSurface,undefined)
  assert.equal(root.children.length,0)
})
