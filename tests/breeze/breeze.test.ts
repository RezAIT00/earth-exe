import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, City, Frame, Hit, MapData, Tier } from '../../src/core/types'
import create from '../../src/systems/breeze'
import { Curbs } from '../../src/systems/breeze/curb'
import { Drift } from '../../src/systems/breeze/drift'

function fixture(tier:Tier='high'){
  const map:MapData={id:'wind',name:'site',country:'US',lat:0,lon:0,radius:255,
    roads:[{kind:'residential',width:7.6,path:[[-140,0],[-80,0],[0,0],[120,0]]},
      {kind:'service',width:4,path:[[17,-80],[17,90]]},
      {kind:'residential',width:8,path:[[-80,24],[80,24]],bridge:true}],
    buildings:[],areas:[],attribution:''}
  const city=prepareCity(map)
  const frame={time:0,wind:new T.Vector2(6,-2),daylight:1,sun:new T.Vector3(-.77,.44,.5),
    disasters:[],paused:false,mode:'street'} as unknown as Frame
  const camera=new T.PerspectiveCamera()
  camera.position.set(0,1.72,4.5)
  const ctx={city,root:new T.Group(),camera,tier,mobile:tier==='low',frame,waterHeight:()=>-1.8} as unknown as Context
  return ctx
}
const pulse:Hit={type:'collapse',x:-27,y:.1,z:1,energy:1.2,radius:71,seed:19}

test('drain lattice crosses way subdivisions and resets at intersecting asphalt',()=>{
  const {city}=fixture()
  const curbs=new Curbs(city,false)
  const first=curbs.collect(0,0,35)
  assert.equal(curbs.bed(-140+4*31.9+10.15,3.8-.302),.042)
  assert.equal(curbs.bed(-140+4*31.9-5.25,-3.8+.302),.042)
  assert.equal(curbs.bed(17,4.3),.025)
  assert.equal(curbs.bed(0,4.3),.16)
  assert.equal(curbs.bed(0,24),-1)
  assert.ok(first.some(p=>p.bed===.16 && p.size<.085))
  assert.ok(first.some(p=>p.tile>=5))
  const moved=new Map(curbs.collect(5,0,35).map(p=>[p.id,p]))
  for(const p of first)if(Math.hypot(p.x-5,p.z)<34)assert.deepEqual(moved.get(p.id),p)
  const low=new Curbs(city,true)
  low.collect(0,0,35)
  assert.equal(low.bed(-140+4*31.9+10.15,3.8-.302),.025)
})

test('no releases in water, on bridges or inside a standing wall',()=>{
  const {city}=fixture()
  city.waterAt=(x)=>x<0
  city.at=(x)=>x>10?{} as City['buildings'][number]:undefined
  const sites=new Curbs(city,false).collect(0,0,39)
  assert.ok(sites.length>0)
  assert.ok(sites.every(p=>p.x>=0 && p.x<=10 && Math.abs(p.z)<6))
})

test('front advances before lift, inertia displaces leaves and they settle under gravity',()=>{
  const ctx=fixture()
  ctx.frame.wind.set(0,0)
  const d=new Drift(ctx,false)
  d.sync()
  const seed=d.blades.find(p=>p.x>0&&p.x<6&&p.bed===.025)!
  const start=seed.x
  d.hit(pulse)
  function step(n:number) {
    for(let i=0;i<n;i++){ctx.frame.time+=1/60;d.step(1/60)}
  }
  step(10)
  assert.equal(seed.x,start)
  assert.equal(seed.y,seed.bed)
  step(13)
  assert.ok(seed.y>seed.bed+.04)
  assert.ok(seed.x>start)
  const x=seed.x
  ctx.frame.paused=true
  d.step(1/60)
  assert.equal(seed.x,x)
  ctx.frame.paused=false
  step(161)
  assert.equal(seed.lost,false)
  assert.equal(seed.y,seed.bed)
  assert.ok(seed.x>x)
  ctx.groundDamage=()=>-.7
  step(12)
  assert.ok(d.blades.every(p=>p.lost))
  d.reset()
  d.sync()
  assert.equal(d.blades.length,0)
})

test('tree releases are occasional and cease after a trunk has fallen',()=>{
  const ctx=fixture()
  const tree=new T.InstancedMesh(new T.BufferGeometry(),new T.MeshBasicMaterial(),1)
  tree.name='streets/tree'
  tree.setMatrixAt(0,new T.Matrix4().makeTranslation(3,.16,4))
  ctx.root.add(tree)
  const d=new Drift(ctx,false)
  d.sync()
  const initial=d.blades.length
  for(let i=1;i<=33;i++){ctx.frame.time=i/60;d.step(1/60)}
  assert.equal(d.blades.length,initial+1)
  assert.ok(d.blades[initial].y>3)
  tree.setMatrixAt(0,new T.Matrix4().makeRotationZ(1.52))
  for(let i=34;i<=705;i++){ctx.frame.time=i/60;d.step(1/60)}
  assert.equal(d.blades.length,initial+1)
  tree.geometry.dispose()
  tree.material.dispose()
  tree.dispose()
})

test('storm gusts pick up more leaves and reduced motion leaves the gutter quiet',()=>{
  const activity=(storm:number,reducedMotion:boolean)=>{
    const ctx=fixture()
    ctx.frame.storm=storm
    ctx.frame.reducedMotion=reducedMotion
    const drift=new Drift(ctx,false)
    let airborne=0
    for(let i=1;i<240;i++){
      ctx.frame.time=i/60
      drift.step(1/60)
      for(const p of drift.blades) {
        assert.ok(Number.isFinite(p.x+p.y+p.z+p.roll))
        if(!p.lost && p.y>p.bed+.03)airborne++
      }
    }
    return airborne
  }
  const calm=activity(0,false)
  assert.ok(activity(.92,false)>calm)
  assert.equal(activity(.92,true),0)
})

for(const tier of ['low','high'] as const) {
  test(tier+' pause, repeat, darkness, flood, camera range and disposal',()=>{
    const ctx=fixture(tier), f=ctx.frame
    const s=create(ctx)
    const root=ctx.root.getObjectByName('Breeze') as T.Group
    const [leaves,contact,air]=root.children as T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>[]
    assert.equal(root.children.length,3)
    assert.equal(leaves.geometry,contact.geometry)
    const data=leaves.geometry.attributes.drop
    const run=()=>{
      s.onEvent!({kind:'hit',hit:pulse})
      for(let i=0;i<91;i++){
        f.time=(i+1)/60
        s.step!(1/60)
        if(i%5===0)s.update!(f)
      }
      assert.ok(leaves.geometry.instanceCount>0)
      assert.ok(leaves.geometry.instanceCount<=(tier==='low'?100:232))
      assert.ok(air.geometry.instanceCount>0)
      assert.ok(air.geometry.instanceCount<=(tier==='low'?42:94))
      return data.array.slice(0,4*leaves.geometry.instanceCount)
    }
    const first=run()
    assert.ok(first.every(Number.isFinite))
    f.paused=true
    s.step!(1/60)
    s.update!(f)
    assert.deepEqual(data.array.slice(0,first.length),first)
    f.paused=false
    f.time=0
    s.onEvent!({kind:'ui',action:'reset'})
    assert.equal(root.visible,false)
    assert.deepEqual(run(),first)
    f.storm=1
    s.update!(f)
    assert.ok(air.material.uniforms.clear.value<.07)
    f.daylight=0
    s.update!(f)
    assert.equal(air.visible,false)
    ctx.waterHeight=()=>30
    for(let i=0;i<13;i++)s.step!(1/60)
    s.update!(f)
    assert.equal(leaves.visible,false)
    ctx.camera.position.y=65
    s.update!(f)
    assert.equal(root.visible,false)
    let released=0
    for(const owned of [leaves.geometry,air.geometry,leaves.material,contact.material,air.material,
            air.material.uniforms.sheet.value as T.Texture])owned.addEventListener('dispose',()=>released++)
    s.dispose();s.dispose()
    assert.equal(ctx.root.children.length,0)
    assert.equal(released,6)
  })
}

test('real map checks in all four offline districts',()=>{
  for(const id of ['evanston','chicago','sf','nyc']){
    const map=JSON.parse(readFileSync('public/geo/'+id+'.json','utf8')) as MapData
    const city=prepareCity(map)
    const k=new Curbs(city,false)
    let surveyed=0
    for(const road of map.roads) {
      if(road.bridge||road.width<5)continue
      const [x,z]=road.path[0]
      const points=k.collect(x,z,36)
      if(!points.length)continue
      for(const p of points) {
        assert.ok(!city.waterAt(p.x,p.z) && !city.at(p.x,p.z,.45))
        assert.equal(p.bed,k.bed(p.x,p.z))
        assert.ok(p.size>.03 && p.size<.2)
      }
      if(++surveyed===20)break
    }
    assert.equal(surveyed,20,id)
  }
})
