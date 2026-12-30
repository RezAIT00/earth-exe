import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, InstancedMesh, Matrix4, PerspectiveCamera, Vector2, Vector3,
  type Mesh, type InstancedBufferGeometry, type InterleavedBufferAttribute } from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, Disaster, Hit } from '../../src/core/types'
import create from '../../src/systems/powers/boulder'
import { course, pulse, trajectory, submergence } from '../../src/systems/powers/boulder/pulse'
import { block, simulation } from '../fracture/city'

function fixture(low=false) {
  const hits: Hit[] = [], kicks: number[] = []
  const city = prepareCity({id:'test',radius:1500,lat:0,lon:0,name:'',country:'',attribution:'',
    buildings:[],roads:[],areas:[]})
  const camera = new PerspectiveCamera(54,1.6,.3,3000)
  camera.position.set(115,405,520)
  camera.lookAt(26,22,-127)
  const ctx = {root:new Group(),city,camera,mobile:low,tier:'high',
    frame:{mode:'orbit',disasters:[],sun:new Vector3(.68,.72,.13),wind:new Vector2(3,4),
      daylight:1,dt:1/60,paused:false,time:0,reducedMotion:false},
    hit:(h: Hit)=>hits.push(h), shake:(x: number)=>kicks.push(x)} as unknown as Context
  return {ctx,hits,kicks}
}

function boulder(id=1,strength=1): Disaster {
  return {id,type:'boulder',seed:128477*id,dx:.6,dz:-.8,x:21,y:0,z:8,ox:21,oz:8,age:0,
    radius:37*(.24+.76*strength),duration:10,strength}
}

function near(value: number, expected: number, tolerance=1e-7) {
  assert.ok(Math.abs(value-expected) < tolerance, value+' differs from '+expected)
}

test('open-ground strikes are unique, forward, strength scaled and identical on replay',()=>{
  function run(strength:number,reduced:boolean) {
    const {ctx,hits,kicks} = fixture(), d = boulder(1,strength)
    ctx.frame.reducedMotion = reduced
    let last = 0
    const ticks: number[] = []
    for (let tick=1; tick<=600; tick++) {
      d.age = tick/60
      const n = hits.length
      pulse(ctx,d,tick)
      const distance = Math.hypot(d.x-21,d.z-8)
      assert.ok(distance>=last)
      if (tick<=84) assert.equal(distance,0)
      if (tick>510) assert.equal(distance,last)
      near(d.x,21+.6*distance)
      near(d.z,8-.8*distance)
      last = distance
      if (n===hits.length) continue
      ticks.push(tick)
      assert.equal(hits.length,n+1)
      const h = hits[n]
      assert.equal(h.type,'boulder')
      assert.equal(h.dx,d.dx)
      assert.equal(h.dz,d.dz)
      assert.equal(h.x,d.x)
      assert.equal(h.z,d.z)
      assert.equal(h.seed,(d.seed^Math.imul(tick,991))>>>0)
      assert.ok(h.energy>0)
      if (n<3) {
        near(h.energy,[2.19,1.52,1.19][n]*strength)
        near(h.radius,d.radius*1.28)
        near(h.y,.12*d.radius)
      } else {
        near(h.y,.57*d.radius)
        near(h.radius,d.radius*1.095)
        assert.ok(h.energy<hits[n-1].energy)
        assert.ok(Math.hypot(h.x-hits[n-1].x,h.z-hits[n-1].z)<.6*d.radius)
      }
    }
    near(last,d.radius*12.938)
    assert.deepEqual(ticks,[84,156,186,...Array.from({length:18},(_,i)=>201+i*15),480,504])
    assert.equal(kicks.length,reduced ? 0 : 3)
    assert.deepEqual([d.ox,d.oz,d.y],[21,8,0])
    return hits
  }
  for (const strength of [.5,1,1.6]) assert.deepEqual(run(strength,true),run(strength,false))
})

test('water entry gives a single impulse, arrests travel and leaves no phantom strikes',()=>{
  for(const first of [84,156,186,278]){
    const {ctx,hits}=fixture(),d=boulder()
    const splashes:any[]=[]
    ctx.emit=e=>splashes.push(e)
    let tick=0
    ctx.city.waterAt=()=>tick>=first
    for(tick=1;tick<=600;tick++)pulse(ctx,d,tick)
    assert.equal(splashes.length,1)
    const s=splashes[0]
    assert.equal(s.kind,'plunge')
    assert.equal(s.tick,first)
    assert.equal(s.tick,d.plunge)
    assert.ok(s.size>d.radius*2)
    assert.ok(s.force>0)
    assert.ok(hits.every(h=>h.x<s.x&&h.z>s.z))
    near(s.x,d.ox+d.dx*d.radius*course(first).advance)
    assert.ok(Math.hypot(d.x-s.x,d.z-s.z)<d.radius)
    near(trajectory(first,first).advance,course(first).advance)
    near(submergence(first,first),0)
    assert.ok(submergence(first+150,first)>2.4)
    assert.ok(submergence(first+1,first)<submergence(first+2,first))
  }
})

test('a bridge deck can carry a boulder over a water polygon',()=>{
  const {ctx,hits}=fixture(),d=boulder()
  ctx.city.waterAt=()=>true
  ctx.pavingHeight=()=>4.35
  ctx.emit=()=>{throw Error('false water entry')}
  for(let tick=1;tick<=600;tick++)pulse(ctx,d,tick)
  assert.equal(d.plunge,undefined)
  assert.equal(hits.length,23)
})

test('falling and rebounding contacts require a live section at that elevation',()=>{
  const {ctx,hits} = fixture()
  ctx.city = prepareCity({...ctx.city.map,buildings:[{
    height:360,outline:[[-80,80],[220,80],[220,-170],[-80,-170]]
  }]})
  const d = boulder()
  for (const tick of [24,40,52,62,70,77,102,120,138,171]) {
    const n = hits.length
    pulse(ctx,d,tick)
    assert.equal(hits.length,n+1)
    near(hits[n].y,d.radius*(1+course(tick).lift))
    near(hits[n].radius,d.radius*1.02)
    near(hits[n].energy,tick<84 ? 1.33 : 1.01)
  }
  for (const s of ctx.city.sections) s.phase = 'gone'
  pulse(ctx,boulder(2),52)
  assert.equal(hits.length,10)
})

function layer(ctx: Context, name: string) {
  return ctx.root.getObjectByName('Boulder / '+name) as InstancedMesh
}

test('the director and fracture system crush the rollout corridor and clear a low roof during the bounce',()=>{
  const sim = simulation([block(0,0,12),block(60,0,9),block(122,0,14),block(171,0,15),
    block(230,0,95),block(480,0,32),block(340,93,73),block(-125,0,83)])
  const [start,skipped,next,third,tower,end,beside,behind] = sim.city.buildings
  sim.director.trigger(sim.director.plan('boulder',0,125,0,1,0,1,0))
  sim.run(83,true)
  assert.equal(start.integrity,1)
  sim.run(1,true)
  assert.ok(start.collapsed)
  sim.run(72,true)
  assert.ok(next.collapsed)
  assert.equal(tower.integrity,1)
  sim.run(444,true)
  for (const b of [third,tower,end]) assert.ok(b.collapsed)
  for (const b of [skipped,beside,behind]) assert.equal(b.integrity,1)
  assert.equal(sim.frame.disasters.length,0)
  sim.system.dispose()
})

test('both mesh tiers touch the ground on each blow and throughout rollout, with no tunnelling',()=>{
  for (const low of [false,true]) {
    const {ctx} = fixture(low), d = boulder(), fx = create(ctx)
    const mat = new Matrix4()
    ctx.soilHeight = () => 1.28
    ctx.frame.disasters.push(d)
    for (const tick of [1,83,84,120,156,171,...Array.from({length:404},(_,i)=>i+186)]) {
      d.age = tick/60
      pulse(ctx,d,tick)
      fx.update!(ctx.frame)
      const mesh = layer(ctx,'rolling mass')
      assert.equal(mesh.count,1)
      mesh.getMatrixAt(0,mat)
      const a = mat.elements
      near(a[12],d.x,3e-5)
      near(a[14],d.z,3e-5)
      const p = mesh.geometry.getAttribute('position').array
      let bottom = Infinity
      for (let i=0; i<p.length; i+=3) {
        bottom = Math.min(bottom,a[1]*p[i]+a[5]*p[i+1]+a[9]*p[i+2]+a[13])
      }
      if (tick===120) assert.ok(bottom>34)
      if (tick===171) assert.ok(bottom>5)
      if (tick===84 || tick===156 || tick>=186) near(bottom,1.28,1e-5)
      else assert.ok(bottom>1.28)
    }
    fx.dispose()
    assert.equal(ctx.root.children.length,0)
  }
})

test('rendering is clock driven, pooled over eight instances, resettable and independent of hit dispatch',()=>{
  const {ctx,hits} = fixture(), fx = create(ctx)
  fx.update!(ctx.frame)
  assert.equal(ctx.root.children.length,0)
  ctx.frame.disasters = Array.from({length:8},(_,i)=>boulder(i+1))
  function sample(tick:number) {
    for (const d of ctx.frame.disasters) d.age = tick/60
    fx.update!(ctx.frame)
    const m = layer(ctx,'rolling mass')
    assert.equal(m.count,8)
    const chips = layer(ctx,'spalls')
    const surface = layer(ctx,'contact and striations')
    assert.ok(chips.count>0 && surface.count>8)
    const cloud = ctx.root.children[0].children.find(o =>
      (o as Mesh).geometry.getAttribute('centerRadius') && (o as Mesh).geometry.getAttribute('appearance')
    ) as Mesh<InstancedBufferGeometry>
    const buffer = (cloud.geometry.getAttribute('centerRadius') as InterleavedBufferAttribute).data
    assert.ok(cloud.geometry.instanceCount>0 && cloud.geometry.instanceCount<=buffer.count)
    const arrays = [m,chips,surface].map(mesh => {
      assert.ok(mesh.count<=mesh.instanceMatrix.count)
      return mesh.instanceMatrix.array.slice(0,mesh.count*16)
    })
    arrays.push(buffer.array.slice(0,cloud.geometry.instanceCount*16))
    for (const a of arrays) assert.ok(a.every(Number.isFinite))
    return arrays
  }
  const first = sample(238)
  ctx.frame.dt = 0
  ctx.frame.paused = true
  assert.deepEqual(first,sample(238))
  ctx.frame.paused = false
  sample(350)
  fx.onEvent!({kind:'ui',action:'reset'})
  assert.equal(ctx.root.children[0].visible,false)
  assert.equal(layer(ctx,'spalls').count,0)
  ctx.frame.disasters = ctx.frame.disasters.map(d=>({...d}))
  assert.deepEqual(first,sample(238))
  assert.equal(hits.length,0)
  ctx.frame.disasters.length = 0
  fx.update!(ctx.frame)
  assert.equal(ctx.root.children[0].visible,false)
  fx.dispose()
  assert.equal(ctx.root.children.length,0)
})
