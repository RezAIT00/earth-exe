import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import type { Context, Disaster, Hit } from '../../src/core/types'
import create from '../../src/systems/powers/volcano'
import { bombs, moundAt, pulse } from '../../src/systems/powers/volcano/pulse'
import { course, floor, spread, strikeAngle, surface } from '../../src/systems/powers/volcano/terrain'

function vent(id=1,strength=1):Disaster {
  return {id, type:'volcano', x:310*id, ox:310*id, y:0,z:-86,oz:-86, dx:.6,dz:-.8,
    duration:19,age:0,strength,radius:260*(.24+.76*strength),seed:(id*1773311)>>>0}
}
function fixture(low=false) {
  const hits:Hit[]=[], shakes:number[]=[]
  const ctx={ root:new T.Group(), camera:new T.PerspectiveCamera(),
    tier:low?'low':'high', mobile:low,
    frame:{disasters:[],daylight:1,time:0,wind:new T.Vector2(6,-2),sun:new T.Vector3(0,1,0)},
    hit:(h:Hit)=>hits.push(h),shake:(s:number)=>shakes.push(s)
  } as unknown as Context
  return {ctx,hits,shakes}
}
function near(a:number,b:number,tolerance=1e-6) {
  assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`)
}
function transform(d:Disaster) {
  return new T.Matrix4().makeRotationY(strikeAngle(d.seed))
    .scale(new T.Vector3(spread(d.seed)*d.radius,d.radius,d.radius)).setPosition(d.x,d.y,d.z)
}

test('fixed steps reproduce all 66 strikes with unique seeds and no displacement',()=>{
  function run(strength:number,reducedMotion:boolean) {
    const {ctx,hits,shakes}=fixture()
    ctx.frame.reducedMotion=reducedMotion
    const d=vent(3,strength)
    const events=new Map<number,Hit>()
    for(let tick=1;tick<=1140;tick++) {
      d.age=tick/60
      const count=hits.length
      pulse(ctx,d,tick)
      if(count===hits.length) continue
      assert.equal(hits.length,count+1)
      const h=hits[count]
      assert.equal(h.type,'volcano')
      assert.ok(h.radius>0 && h.energy>0)
      near(Math.hypot(h.dx!,h.dz!),1)
      assert.equal(h.y,d.y)
      events.set(tick,h)
    }
    assert.equal(d.x,d.ox)
    assert.equal(d.z,d.oz)
    assert.equal(events.size,66)
    assert.equal(new Set(hits.map(h=>h.seed)).size,66)
    assert.equal(shakes.length,reducedMotion ? 0 : 4)
    for(const [tick,r,e] of [[12,.17,1.42],[52,.38,2.24],[106,.57,2.12],[172,.69,1.06]]){
      const h=events.get(tick)!
      assert.equal(h.x,d.x)
      assert.equal(h.z,d.z)
      near(h.radius,r*d.radius)
      near(h.energy,e*d.strength)
    }
    for(const b of bombs) {
      const h=events.get(b.tick)!
      const target=new T.Vector3(b.x,0,b.z).applyMatrix4(transform(d))
      near(h.x,target.x)
      near(h.z,target.z)
      near(h.energy,b.energy*strength)
      near(h.radius,b.radius*d.radius)
    }
    for(let i=0;i<5;i++) for(let j=0;j<10;j++) {
      const second=j>=7
      const tick=second ? 834+13*i+65*(j-7) : 292+15*i+75*j
      const p=course(i,second ? .5+.19*(j-7) : .34+.1*j)
      const target=new T.Vector3(p.x,0,p.z).applyMatrix4(transform(d))
      const h=events.get(tick)!
      near(h.x,target.x)
      near(h.z,target.z)
      near(h.radius,(second ? .111 : .082)*d.radius)
      near(h.energy,(second ? .98 : .72)*strength)
      d.age=tick/60
      assert.ok((moundAt(d,h.x,h.z)??0)>.1,'a lava front hit an unraised part of the street')
    }
    return events
  }
  for(const strength of [.5,1,1.6]) assert.deepEqual(run(strength,false),run(strength,true))
})

test('walk height matches the rendered triangle interiors throughout uplift and cooling',()=>{
  const {points,timing,triangles}=surface()
  for(const d of [vent(1,.5),vent(49,1.6)]) {
    assert.equal(moundAt(d,d.x,d.z),undefined)
    const matrix=transform(d)
    for(const age of [.7,1.31,2.28,6,12.4,19,29]) {
      d.age=age
      assert.equal(moundAt(d,d.x+d.radius*1.2,d.z),undefined)
      for(let j=0;j<triangles.length;j+=3*47) {
        const p=new T.Vector3()
        for(let k=0;k<3;k++) {
          const n=triangles[j+k], v=new T.Vector3().fromArray(points,n*3)
          const t=timing[2*n]
          v.y=T.MathUtils.lerp(floor,v.y,T.MathUtils.smoothstep(age,t,t+timing[2*n+1]))
          p.addScaledVector(v,[.19,.37,.44][k])
        }
        p.applyMatrix4(matrix)
        const sampled=moundAt(d,p.x,p.z)
        if(p.y<-.001) assert.equal(sampled,undefined)
        if(p.y>.001) near(sampled!,p.y,.001)
      }
    }
  }
})

for(const low of [false,true]) test((low?'low':'high')+' pools active vents and retains exactly the newest three on expiry',()=>{
  const {ctx,hits}=fixture(low)
  const system=create(ctx), f=ctx.frame
  const visible=()=>{
    const result:T.Mesh<T.BufferGeometry,T.ShaderMaterial>[]=[]
    ctx.root.traverseVisible(o=>{if(o instanceof T.Mesh) result.push(o)})
    return result
  }
  assert.equal(visible().length,0)
  const vents=Array.from({length:8},(_,i)=>vent(i+1))
  for(const d of vents){
    f.disasters.push(d)
    system.onEvent!({kind:'start',disaster:d})
    d.age=7.8
  }
  system.update!(f)
  const live=visible()
  assert.equal(live.length,40)
  const geometries=new Set(live.map(o=>o.geometry))
  assert.equal(geometries.size,5)
  for(const g of geometries) {
    for(const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite))
    if(g instanceof T.InstancedBufferGeometry) assert.equal(g.instanceCount,g.attributes.path.count)
  }
  ctx.root.updateMatrixWorld()
  const jets=live.find(o=>o.name==='Strombolian jets')!
  const {path,flight}=jets.geometry.attributes
  const controls=jets.material.uniforms
  assert.equal(controls.age.value,7.8)
  // The actual renderer's head instances must land at the pulse positions.
  for(const b of bombs) {
    const n=Array.from({length:path.count},(_,i)=>i)
      .find(i=>path.getW(i)===0 && Math.round((flight.getX(i)+flight.getY(i))*60)===b.tick)!
    const p=new T.Vector3(path.getX(n),0,path.getY(n)).applyMatrix4(jets.matrixWorld)
    pulse(ctx,vents[0],b.tick)
    near(hits.at(-1)!.x,p.x,.0001)
    near(hits.at(-1)!.z,p.z,.0001)
  }
  f.paused=true
  f.realTime=300
  f.reducedMotion=true
  system.update!(f)
  assert.equal(controls.age.value,7.8)
  assert.ok(controls.motion.value<.5)
  assert.equal(hits.length,bombs.length)
  f.disasters=[]
  system.update!(f)
  const relics=visible()
  assert.equal(relics.length,6)
  assert.deepEqual(relics.filter(o=>o.name==='Basalt and overflows').map(o=>o.parent!.position.x),
    vents.slice(-3).map(d=>d.x))
  system.onEvent!({kind:'ui',action:'reset'})
  assert.equal(visible().length,0)
  f.disasters=[vent()]
  f.disasters[0].age=7.8
  system.update!(f)
  assert.equal(visible().length,5)
  assert.ok(visible().every(o=>geometries.has(o.geometry)))
  let count=0
  for(const g of geometries) g.addEventListener('dispose',()=>count++)
  controls.field.value.addEventListener('dispose',()=>count++)
  system.dispose()
  assert.equal(count,6)
  assert.equal(ctx.root.children.length,0)
})
