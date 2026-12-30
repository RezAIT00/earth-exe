import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicMaterial, Vector2 } from 'three'
import { prepareCity } from '../../src/core/city'
import { prepareHomes } from '../../src/systems/homes/layout'
import { layout } from '../../src/systems/streets/layout'
import { Drop, Main } from '../../src/systems/hydrants/flow'
import { fixture, hit, site } from './fixture'

test('surveyed curb, actual prop sites, and one rupture per street fixture',()=>{
  const map=JSON.parse(readFileSync('public/geo/evanston.json','utf8'))
  prepareHomes(map)
  const sites=layout(prepareCity(map))
  const hydrants=sites.filter(s=>s.kind==='hydrant').sort((a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z))
  assert.ok(hydrants.length>100)
  const source=hydrants[0], main=new Main(source)
  main.locate(map.roads)
  assert.ok(main.curb>=.88 && main.curb<=1.04)
  const f=fixture(false,sites)
  f.ctx.city.map={...map}
  f.ctx.camera.position.set(source.x-6,2,source.z+6)
  f.ctx.camera.lookAt(source.x,2,source.z)
  f.ctx.camera.updateMatrixWorld()
  const direct={...hit,x:source.x,z:source.z,radius:.5}
  f.strike({...direct,type:'meteor'})
  f.strike(direct)
  f.update(3)
  assert.equal(f.iron.count,1)
  assert.equal(f.streams().length,3)
  for (const [x,,z] of f.streams()) {
    assert.ok(Math.hypot(x-source.x,z-source.z)<.001)
  }
  f.dispose()
})

test('idle, distant, burn, non-hydrant and weak hits cannot produce a jet',()=>{
  const f=fixture(false,[site,{...site,kind:'lamp',x:21}])
  for(const h of [{...hit,x:21},{...hit,type:'burn' as const},{...hit,radius:NaN},
    {...hit,y:200},{...hit,energy:0},{...hit,type:'quake' as const,energy:.22}]) f.strike(h)
  f.update(.9)
  assert.equal(f.group.visible,false)
  assert.equal(f.streams().length,0)
  for(let i=0;i<7;i++) f.strike({...hit,type:'quake',energy:.21})
  f.update(2)
  assert.ok(f.group.visible)
  assert.equal(f.iron.count,1)
  assert.ok(f.drops().length>25)
  f.dispose()
})

test('pressure bleeds off, pavement stays wet, the socket persists and reset is exact',()=>{
  const f=fixture()
  f.strike()
  f.update(3.5)
  const jets=f.streams(), drops=f.drops()
  assert.ok(drops.some(p=>p[8]===2))
  assert.ok(drops.some(p=>p[8]===3))
  assert.ok(drops.some(p=>p[8]===4))
  assert.ok(drops.every(p=>p.every(Number.isFinite)))
  f.update(3.5)
  assert.deepEqual(f.drops(),drops)
  f.strike({...hit,seed:9})
  f.update(16)
  assert.ok(f.streams()[0][5]<jets[0][5])
  f.update(44)
  assert.equal(f.streams().length+f.drops().length,0)
  assert.ok(f.film.geometry.drawRange.count>0)
  f.update(75)
  assert.equal(f.film.geometry.drawRange.count,0)
  assert.equal(f.iron.count,1)
  f.strike()
  f.update(78)
  assert.equal(f.streams().length,0)
  f.reset()
  assert.equal(f.group.visible,false)
  assert.equal(f.iron.count,0)
  f.strike()
  f.update(3.5)
  assert.deepEqual(f.streams(),jets)
  assert.deepEqual(f.drops(),drops)
  f.dispose()
})

test('water follows damaged terrain, strikes a raised water surface and disappears under a surge',()=>{
  const f=fixture()
  f.ctx.groundDamage=()=>-.76
  f.ctx.waterHeight=(_x,z)=>z>1 ? .36 : -1.8
  f.strike()
  f.update(3.71)
  assert.ok(Math.abs(f.streams()[0][1]+.664)<.001)
  const down=f.drops().filter(p=>p[2]>1)
  assert.ok(down.some(p=>p[8]===4 && Math.abs(p[1]-.368)<.01))
  assert.ok(down.every(p=>p[1]>=.3599))
  f.ctx.waterHeight=()=>4
  f.update(4)
  assert.equal(f.group.visible,false)
  assert.equal(f.streams().length+f.drops().length,0)
  f.ctx.waterHeight=()=>-1.8
  f.update(9)
  assert.ok(f.streams().length>0)
  f.dispose()
})

test('the pressure fan obeys gravity and fine spray couples more strongly to wind',()=>{
  const wind=new Vector2(6,-2)
  const fine=new Drop().fly(.85,0,11,0,1,wind)
  const heavy=new Drop().fly(.85,0,11,0,.1,wind)
  assert.ok(fine.x>heavy.x && fine.z<heavy.z && fine.y<heavy.y)
  assert.ok(heavy.vy<11 && heavy.vy>0)
  assert.ok(heavy.fly(2.5,0,11,0,.1,wind).y<0 && heavy.vy<0)
})

test('night mist picks up only powered street lamps and tracks a cut circuit',()=>{
  const f=fixture()
  const g=new InstancedBufferGeometry()
  g.instanceCount=2
  g.setAttribute('source',new InstancedBufferAttribute(new Float32Array([2,3,0,0,1,1,0,0]),4))
  const lamp=new InstancedBufferAttribute(new Float32Array([1,.5,0,0,1,0,1,0]),4)
  g.setAttribute('lamp',lamp)
  const light=new Mesh(g,new MeshBasicMaterial())
  light.name='Streetlight / photometric pools'
  f.root.add(light)
  f.frame.daylight=.02
  f.strike()
  f.update(3.8)
  const slots=f.spray.material.uniforms.fittings.value
  assert.deepEqual(slots[0].toArray(),[2,3,1,.5])
  assert.equal(slots[1].z,0)
  lamp.setX(0,0)
  f.update(3.9)
  assert.equal(slots[0].z,0)
  f.dispose()
  light.material.dispose()
  g.dispose()
})

test('walking into a spray keeps the broad mist and torn sheets within the screen budget',()=>{
  for(const low of [true,false]) {
    const f=fixture(low)
    f.strike()
    for(const z of [5,3,1,.6]) {
      f.aim(0,1.7,z)
      f.update(3.8)
      const m=f.ctx.camera.matrixWorldInverse.elements, p=f.ctx.camera.projectionMatrix.elements
      let area=0
      const drops=f.drops()
      for(const [x,y,z,r,vx,vy,vz,stretch,kind] of drops){
        if(kind!==0 && kind!==2)continue
        const d=-(m[2]*x+m[6]*y+m[10]*z+m[14])
        const blur=Math.min(2,Math.hypot(vx,vy,vz)*(kind===2?.013:.006)/r)
        area+=p[0]*p[5]*r*r*(stretch+blur)/(d*d)
      }
      assert.ok(area<=(low ? 2.301 : 4.601))
      assert.ok(drops.some(p=>p[8]===1))
    }
    f.dispose()
  }
})

test('limited batches, weather, globe culling, LOD, and disposal on both tiers',()=>{
  for (const low of [true,false]) {
    const f=fixture(low,Array.from({length:40},(_,i)=>({...site,x:i-19,seed:i+19})))
    assert.equal(f.group.children.length,4)
    f.frame.storm=.73
    f.frame.daylight=.09
    f.strike({...hit,radius:100,energy:2})
    f.update(3.8)
    const n=f.spray.geometry.instanceCount
    assert.ok(n>90 && n<=(low ? 302*3 : 768*7))
    assert.equal(f.streams().length,low ? 6 : 21)
    assert.deepEqual(f.spray.material.uniforms.weather.value.toArray(),[.09,.73])
    assert.equal(f.spray.material.depthWrite,false)
    f.aim(0,12,95)
    f.update(3.8)
    assert.ok(f.spray.geometry.instanceCount<n)
    f.frame.mode='globe'
    f.update(3.8)
    assert.equal(f.group.visible,false)
    f.frame.mode='street'
    f.aim(0,12,240)
    f.update(4.2)
    assert.equal(f.group.visible,false)
    let disposed=0
    for (const m of f.group.children as Mesh[]) m.geometry.addEventListener('dispose',()=>disposed++)
    f.spray.material.uniforms.foam.value.addEventListener('dispose',()=>disposed++)
    f.dispose()
    assert.equal(disposed,5)
    assert.equal(f.root.getObjectByName('hydrants'),undefined)
  }
})
