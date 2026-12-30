import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Mesh,PerspectiveCamera,Ray,Vector3} from 'three'
import type {Context,SimEvent} from '../../src/core/types'
import {district} from '../../tools/landmarks/district'
import {grove,treeId} from '../../src/systems/landmarks/garden-site'
import {Residents} from '../../src/systems/crowds/people'
import {hasSkyway,skywayPath} from '../../src/systems/bridges/skyway'
import {OUTAGE} from '../../src/systems/bridges/model'
import create from '../../src/systems/bridges'

test('mapped planting shafts and tapered conservatories stay separate from neighbouring lots',()=>{
  const city=district('g1880252')
  assert.equal(city.buildings.filter(b=>b.landmark?.startsWith('grove-')).length,12)
  assert.equal(city.buildings.filter(b=>b.landmark).length,24)
  for(let i=0;i<grove.length;i++){
    const [x,z,h]=grove[i]
    const b=city.at(x,z,1)
    assert.equal(b?.landmark,treeId(i))
    assert.equal(b?.height,h)
    assert.equal(city.waterAt(x,z),false)
    assert.ok(!city.at(x+9.7,z,2),treeId(i))
    assert.equal(city.at(x+9.7,z,h-.3),b)
  }
  for(const [lot,x,z] of [['flower-dome',852,-58],['cloud-forest',1006,14]] as const){
    assert.equal(city.at(x,z,5)?.landmark,lot)
    assert.equal(city.waterAt(x,z),false)
  }
})

for(const tier of ['high','low'] as const)test('an elevated walkway sheds its supported sections without drowning people on '+tier,()=>{
  const city=district('g1880252')
  assert.ok(hasSkyway(city))
  const root=new Group(),camera=new PerspectiveCamera()
  camera.position.set(742,34,215)
  const events:SimEvent[]=[]
  const ctx={city,root,camera,tier,mobile:tier==='low',canvas:{height:720},waterHeight:()=>-1.8,
    frame:{time:0,disasters:[],storm:0,daylight:.18},
    emit(e:SimEvent){events.push(e)}} as unknown as Context
  const system=create(ctx)
  root.updateMatrixWorld(true)
  const mesh=root.getObjectByName('OCBC Skyway') as Mesh
  const {position,bridgeKind}=mesh.geometry.attributes
  const rest=position.array.slice(),lights=bridgeKind.array.slice()
  const deck=ctx.walkSurface!
  const crowd=new Residents(ctx)
  assert.ok(crowd.people.filter(p=>p.path.deck).length>=7)
  for(let i=1;i<skywayPath.length;i++){
    const a=skywayPath[i-1],b=skywayPath[i]
    const x=(a[0]+b[0])/2,z=(a[1]+b[1])/2
    assert.equal(deck(x,z),22)
    assert.equal(deck(x,z,21.9),22)
    assert.equal(deck(x,z,0),undefined)
    assert.equal(deck(x,z,8),undefined)
    const ray=new Ray(new Vector3(x,25,z),new Vector3(0,-1,0))
    const d=city.impactSurface!(ray,6)
    assert.ok(d!==undefined&&Math.abs(d-3)<.055,'missed deck '+i)
  }
  const b=city.buildings.find(b=>b.landmark===treeId(5))!
  const s=b.sections[0]
  s.phase='falling'
  system.onEvent!({kind:'break',b,s,x:b.x,y:5,z:b.z,seed:991,force:1})
  assert.equal(deck(731.6,233.75),undefined)
  assert.equal(deck(749.9,190.2),22)
  for(let i=0;i<251;i++){
    ctx.frame.time=i/60
    system.step!(1/60)
    system.update!(ctx.frame)
    crowd.step(1/60)
  }
  assert.ok(bridgeKind.array.some(v=>v>=OUTAGE))
  assert.ok(bridgeKind.array.some(v=>v<OUTAGE))
  assert.notDeepEqual(position.array,rest)
  assert.ok(!events.some(e=>e.kind==='plunge'))
  s.phase='intact'
  system.onEvent!({kind:'ui',action:'reset'})
  assert.deepEqual(position.array,rest)
  assert.deepEqual(bridgeKind.array,lights)
  assert.equal(deck(731.6,233.75),22)
  system.onEvent!({kind:'hit',hit:{type:'boulder',x:764,y:22,z:182,radius:4.1,energy:2,seed:42}})
  assert.equal(deck(764,182),undefined)
  assert.equal(deck(731.6,233.75),22)
  system.dispose()
  assert.equal(ctx.walkSurface,undefined)
  assert.equal(city.impactSurface,undefined)
})
