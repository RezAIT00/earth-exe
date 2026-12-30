import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { prepareCity } from '../../src/core/city'
import { Director } from '../../src/core/disasters'
import type { Context, Disaster, Footprint, Hit, XZ } from '../../src/core/types'
import fracture from '../../src/systems/fracture'
import create from '../../src/systems/powers/laser'
import { pulse } from '../../src/systems/powers/laser/pulse'

function outline(a: number, b: number): XZ[] {
  return [[a,-8],[b,-8],[b,8],[a,8]]
}

function fixture(buildings: Footprint[] = [], low = false) {
  const city = prepareCity({ id:'cut', radius:2000, buildings, areas:[], roads:[],
    name:'Test', lat:0, lon:0, country:'', attribution:'' })
  const hits: Hit[] = []
  const ctx = {
    city, mobile:false, tier:low ? 'low' : 'high',
    root:new THREE.Group(), camera:new THREE.PerspectiveCamera(48,1,.35,14000),
    frame:{disasters:[],dt:1/60,time:0,daylight:1,mode:'orbit',paused:false,
      wind:new THREE.Vector2(5,-2),sun:new THREE.Vector3(1,1,0),reducedMotion:false},
    hit(h: Hit) { hits.push(h) }, waterHeight:()=>-1.8,emit(){},shake(){},
  } as unknown as Context
  return {ctx,hits}
}

function cutter(strength=1, id=1): Disaster {
  return {id,type:'laser',age:0,duration:7,dx:1,dz:0,strength,radius:29*(.24+.76*strength),
    x:0,y:0,z:0,ox:0,oz:0,seed:(268435457*id)>>>0}
}

function layer(ctx: Context, name: string) {
  return ctx.root.getObjectByName('Laser / '+name) as THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>
}

function contents(ctx: Context, name: string) {
  const g = layer(ctx,name).geometry
  const {data} = g.getAttribute('origin') as THREE.InterleavedBufferAttribute
  assert.ok(g.instanceCount <= data.count)
  return Array.from(data.array.subarray(0,g.instanceCount*data.stride))
}

function advance(ctx: Context, fx: ReturnType<typeof create>, tick: number, render = true) {
  ctx.frame.time = tick/60
  for (const d of ctx.frame.disasters) {
    d.age = tick/60
    pulse(ctx,d,tick)
  }
  fx.step!(1/60)
  if (render) fx.update!(ctx.frame)
}

test('exact contact ticks, strength, bearing, pick and replay seed across the full sweep',()=>{
  function run(strength:number) {
    const {ctx,hits} = fixture()
    const d = Object.assign(cutter(strength),{x:11,ox:11,z:-9,oz:-9,y:43.27,dx:-.8,dz:.6})
    for (let tick=1; tick<=420; tick++) {
      d.age=tick/60
      const before = hits.length
      pulse(ctx,d,tick)
      assert.equal(d.ox,11)
      assert.equal(d.oz,-9)
      const travel = Math.min(22,Math.max(0,tick-12)/14)*.48*d.radius
      assert.ok(Math.abs(d.x-(11-.8*travel)) < 1e-8 && Math.abs(d.z-(-9+.6*travel)) < 1e-8)
      const strike = tick>=12 && tick<=320 && (tick-12)%14===0
      assert.equal(hits.length-before,Number(strike))
      if (strike) assert.deepEqual(hits.at(-1),{
        type:'laser',x:d.x,y:tick===12 ? 43.27 : 0,z:d.z,dx:-.8,dz:.6,radius:.4*d.radius,
        energy:(tick===12 ? 1.36 : 1.17)*strength,seed:(d.seed^Math.imul(tick,991))>>>0,
      })
    }
    assert.equal(hits.length,23)
    assert.equal(new Set(hits.map(h=>h.seed)).size,hits.length)
    return hits
  }
  for (const strength of [.5,1,1.6]) assert.deepEqual(run(strength),run(strength))
})

test('selects the highest standing roof at setbacks, through shear, then across open ground and water',()=>{
  const {ctx,hits} = fixture([{outline:outline(7,65),height:70,steps:[[18,outline(21,50)]]},
    {outline:outline(10,60),height:11}])
  const d = cutter()
  d.y = 9.4
  ctx.groundDamage = x=>x>66 && x<79 ? -3 : undefined
  ctx.city.waterAt = x=>x>80
  const top = ctx.city.buildings[0].sections.at(-1)!
  for (let tick=1; tick<=96; tick++) {
    if (tick===41) top.phase='falling'
    if (tick===56) ctx.city.buildings[0].collapsed=true
    pulse(ctx,d,tick)
  }
  assert.deepEqual(hits.map(h=>h.y),[9.4,18,70,top.y0,11,-3,-1.8])
})

test('the director reaches a standing tower before the cut descends through its floors',()=>{
  const {ctx,hits} = fixture([{outline:outline(75,115),height:130,kind:'landmark:test'}])
  const director = new Director(ctx), structure = fracture(ctx), fx = create(ctx)
  director.trigger(director.plan('laser',0,0,0,1,0,1,0))
  const contacts: Hit[] = []
  for (let tick=1; tick<=420; tick++) {
    ctx.frame.time = tick/60
    director.step()
    for (const hit of hits.splice(0)) {
      structure.onEvent!({kind:'hit',hit})
      if (hit.type==='laser') contacts.push(hit)
    }
    structure.step!(1/60)
    fx.step!(1/60)
    if (tick%4===0) fx.update!(ctx.frame)
    if (tick===96) {
      const h = contacts.at(-1)!
      assert.equal(h.y,130)
      assert.deepEqual(contents(ctx,'cutter').slice(0,3),[Math.fround(h.x),130,0])
    }
  }
  assert.equal(contacts.length,23)
  assert.ok(contacts[7].y < contacts[6].y && contacts[7].y > 0)
  assert.ok(ctx.city.buildings[0].sections.some(s=>s.phase!=='intact'))
  assert.equal(ctx.frame.disasters.length,0)
  assert.equal(contents(ctx,'cutter').length,0)
  fx.dispose()
  structure.dispose()
})

test('focus, molten seam and ejection origins agree with the hit, pause and replay across frame groupings',()=>{
  const {ctx,hits} = fixture([{outline:outline(7,70),height:30}])
  const fx = create(ctx)
  function run(stride:number) {
    ctx.frame.disasters = [cutter()]
    ctx.frame.paused=false
    for (let tick=1; tick<=54; tick++) advance(ctx,fx,tick,tick%stride===0 || tick===54)
    const h = hits.at(-1)!
    assert.equal(h.y,30)
    const anchor = [h.x,h.y,h.z].map(Math.fround)
    const beam = contents(ctx,'cutter'), seam = contents(ctx,'fused cut')
    assert.deepEqual(beam.slice(0,3),anchor)
    assert.deepEqual(beam.slice(12,15),anchor)
    assert.deepEqual(seam.slice(-12,-9),[anchor[0],Math.fround(30.09),anchor[2]])
    const sparks = contents(ctx,'spatter')
    assert.deepEqual(sparks.slice(-12,-9),[anchor[0],Math.fround(30.26),anchor[2]])
    return [beam,seam,sparks,contents(ctx,'vapour')]
  }
  const snap = run(1)
  const data = (layer(ctx,'cutter').geometry.getAttribute('origin') as THREE.InterleavedBufferAttribute).data
  const version = data.version
  ctx.frame.paused=true
  fx.step!(0)
  fx.update!(ctx.frame)
  assert.equal(data.version,version)
  assert.deepEqual(contents(ctx,'cutter'),snap[0])
  ctx.frame.disasters=[]
  fx.onEvent!({kind:'ui',action:'reset'})
  assert.ok(ctx.root.children.every(m=>(m as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry.instanceCount===0))
  assert.deepEqual(run(11),snap)
  // Fracture matrices act on rest-world coordinates, including the pivot.
  const roof = ctx.city.buildings[0].sections.at(-1)!
  roof.phase='falling'
  roof.matrix.makeTranslation(3,-2,1)
  advance(ctx,fx,55)
  const end = contents(ctx,'fused cut').slice(-12,-9)
  assert.deepEqual(end,[Math.fround(3+13.92*3),Math.fround(28.09),1])
  fx.dispose()
  assert.equal(ctx.root.children.length,0)
})

test('bounded batches at full stacking, reduced motion, water, cooldown and removal',()=>{
  for (const low of [false,true]) {
    const {ctx} = fixture([],low)
    const fx = create(ctx)
    ctx.frame.disasters = Array.from({length:8},(_,i)=>cutter(1.6,i+1))
    for (let tick=1; tick<=320; tick++) {
      advance(ctx,fx,tick)
      for (const obj of ctx.root.children) {
        const g = (obj as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry
        assert.ok(g.instanceCount <= g.getAttribute('origin').count)
      }
    }
    assert.equal(ctx.root.children.length,4)
    assert.equal(layer(ctx,'cutter').geometry.instanceCount,16)
    const sparks = contents(ctx,'spatter').length
    ctx.frame.reducedMotion=true
    fx.update!(ctx.frame)
    assert.ok(contents(ctx,'spatter').length<sparks)
    advance(ctx,fx,328)
    assert.equal(contents(ctx,'cutter').length,0)
    assert.ok(contents(ctx,'fused cut').length>0)
    ctx.frame.disasters=[]
    fx.step!(1/60)
    fx.update!(ctx.frame)
    for (const name of ['fused cut','spatter','cutter','vapour']) assert.equal(contents(ctx,name).length,0)
    ctx.city.waterAt=()=>true
    ctx.frame.disasters=[cutter()]
    for (let tick=1; tick<=90; tick++) advance(ctx,fx,tick,tick===90)
    assert.equal(contents(ctx,'fused cut').length,0)
    assert.equal(contents(ctx,'spatter').length,0)
    assert.ok(contents(ctx,'vapour').length>0)
    fx.dispose()
  }
})
