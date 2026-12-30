import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import type { Disaster, SimEvent } from '../../src/core/types'
import fracture from '../../src/systems/fracture'
import { model } from '../../src/systems/debris/models'
import { slopeLimit } from '../../src/systems/debris/cover'
import { Air, Body, integrate, Pavement, supportPoints } from '../../src/systems/debris/physics'
import { setup } from './fixture'

const meteor: SimEvent = { kind:'hit',hit:{type:'meteor',x:1,z:-7,y:.1,radius:50,energy:1.55,seed:242} }

test('a broken display window never also ejects large pavement fragments',()=>{
  const {system,send,draw,mesh}=setup('high')
  for(const type of ['shatter','ignite'] as const)send({kind:'hit',hit:{...meteor.hit,type,y:1.7,energy:.085}})
  draw()
  assert.equal(mesh('chip').count,0)
  assert.equal(mesh('concrete').count,0)
  system.dispose()
})

test('ground bands, area holes, walkways, deck over water and neighbouring facade impacts', () => {
  const {ctx,system,b} = setup('low',true)
  ctx.city.map.areas.push({
    kind:'park',outline:[[65,0],[84,0],[84,14],[65,14]],holes:[[[70,3],[72,3],[72,5],[70,5]]],
  })
  ctx.city.map.roads.push({kind:'path',width:4,path:[[92,0],[92,60]]},
    {kind:'primary',width:8,path:[[160,-100],[160,100]],bridge:true})
  const ground = new Pavement(ctx.city)
  assert.equal(ground.level(60,12),0)
  assert.equal(ground.level(67,6),.16)
  assert.equal(ground.level(71,4),0)
  assert.equal(ground.level(92,8),.16)
  assert.equal(ground.level(160,10),.025)
  assert.equal(ground.level(175,10),-1.8)
  const body = new Body()
  body.size.set(2,1.5,.3)
  body.p.set(2.8,15,4)
  body.v.set(-11,-5,3)
  ground.deflect(body,1/20)
  assert.ok(body.v.x>0 && body.v.x<11 && body.p.x>3 && body.v.z<3)
  b.collapsed = true
  body.p.set(2.8,15,4)
  body.v.set(-11,-5,3)
  ground.deflect(body,1/20)
  assert.equal(body.v.x,-11)
  system.dispose()
})

test('unforced drag, angular motion, decreasing rebound speed and mesh-derived pavement contact', () => {
  const {ctx,system} = setup()
  const air = new Air(ctx), ground = new Pavement(ctx.city)
  ctx.frame.wind.set(0,0)
  air.read(ctx.frame)
  assert.equal(ground.level(40.51,0),.025)
  assert.equal(ground.level(40.49,0),.16)
  const beam = model('girder',false), points = supportPoints(beam)
  const b = new Body()
  b.size.set(6,.4,.23)
  b.p.set(45,17,-20)
  b.v.set(0,0,8)
  b.spin.set(3,2,2)
  b.resistance = .009
  b.keep = true
  b.radius = 6
  const rebounds: number[] = []
  for (let i=0; i<600; i++) {
    const before = b.v.y
    const result = integrate(b,1/60,air,ground,points,false)
    assert.ok(Math.abs(b.rotation.length()-1)<1e-6)
    if (i===10) {
      assert.ok(b.v.z<8 && b.v.z>7.5 && b.v.y<0)
      assert.ok(b.rotation.w<1)
    }
    if (before < 0 && b.v.y > 0) rebounds.push(b.v.y)
    if (result === 'park') break
    assert.equal(result,'moving')
    assert.ok(i<599,'did not come to rest')
  }
  assert.ok(rebounds.length>=2 && rebounds[1]<rebounds[0])
  let lowest = Infinity
  for (let i=0; i<points.length; i+=3) {
    const p = new Vector3().fromArray(points,i).multiply(b.size).applyQuaternion(b.rotation).add(b.p)
    lowest = Math.min(lowest,p.y)
  }
  assert.ok(Math.abs(lowest-ground.level(b.p.x,b.p.z)-.001)<1e-5)
  beam.dispose()
  system.dispose()
})

test('wind, suction, vortex and wave advection affect active fragments', () => {
  const {ctx,system} = setup()
  const air = new Air(ctx)
  const d: Disaster = {
    id:1, type:'singularity', x:30,y:40,z:0, radius:100,strength:1,age:4,duration:10,dx:1,dz:0,seed:4,ox:30,oz:0,
  }
  const b = new Body()
  b.resistance = .05
  air.read(ctx.frame)
  air.advect(b,1/60)
  assert.ok(b.v.x>0 && b.v.z<0 && b.v.y<0)
  ctx.frame.disasters.push(d)
  air.read(ctx.frame)
  b.v.setScalar(0)
  assert.equal(air.advect(b,1/60),true)
  assert.ok(b.v.x>0 && b.v.y>0)
  b.p.set(d.x,d.y,d.z)
  assert.equal(air.advect(b,1/60),false)
  d.age = 8.01
  air.read(ctx.frame)
  assert.equal(air.advect(b,1/60),true)
  d.type = 'tornado'
  b.p.setScalar(0)
  b.v.setScalar(0)
  air.read(ctx.frame)
  air.advect(b,1/60)
  assert.ok(b.v.y>0 && Math.abs(b.v.z)>1)
  d.type = 'wave'
  b.v.setScalar(0)
  ctx.waterHeight = () => 5
  air.read(ctx.frame)
  air.advect(b,1/60)
  assert.ok(b.v.x>2 && b.v.y>0)
  system.dispose()
})

test('a tumbling pane presents different drag broadside and edge on', () => {
  const {ctx,system} = setup('low')
  const air = new Air(ctx)
  ctx.frame.wind.set(0,0)
  air.read(ctx.frame)
  const edge = new Body(), broad = new Body()
  edge.rotation.setFromAxisAngle(new Vector3(0,1,0),Math.PI*.5)
  for (const p of [edge,broad]) {
    p.v.z = 24
    p.resistance = .04
    air.advect(p,1/60,true)
  }
  assert.ok((24-broad.v.z) > 4*(24-edge.v.z))
  system.dispose()
})

test('water absorbs debris and elevated settlements do not seed ground piles', () => {
  const {ctx,system,draw,send,advance,mesh,event} = setup()
  ctx.city.waterAt = () => true
  send(meteor)
  draw()
  assert.equal(mesh('chip').count,0)
  send(event('break'))
  send(event('settle'))
  draw()
  assert.equal(mesh('pile').count,0)
  assert.ok(mesh('chip').count>0)
  advance(850)
  assert.equal(mesh('chip').count,0)
  assert.equal(mesh('contact').count,0)
  ctx.city.waterAt = () => false
  const e = event('settle')
  if (e.kind !== 'settle') throw new Error()
  e.y = 30
  send(e)
  draw()
  assert.equal(mesh('pile').count,0)
  system.dispose()
})

test('bounded event floods, pause, replay and complete disposal on both tiers', () => {
  for (const tier of ['low','high'] as const) {
    const {ctx,draw,advance,mesh,matrix,group,event,send,system} = setup(tier)
    const glass = event('glass')
    ctx.frame.paused = true
    send(glass)
    draw()
    assert.equal(mesh('pane').count,0)
    ctx.frame.paused = false
    draw()
    const m = matrix('pane')
    const reset: SimEvent = {kind:'ui',action:'reset'}
    send(reset)
    const events = [glass,event('break'),event('settle'),meteor]
    for (let t=0; t<10; t++) {
      for (let j=0; j<12000; j++) send(events[j%events.length])
      advance(1)
    }
    const num = mesh('pane').count+mesh('splinter').count
    assert.ok(num>(tier==='high' ? 3500 : 900))
    assert.ok(num<=(tier==='high' ? 4352 : 1088))
    assert.equal(group.children.length,16)
    for (const k of ['splinter','pane','chip','concrete','wall','girder','pile','contact']) {
      const g = mesh(k)
      assert.ok(g.count>0 && g.count<=g.instanceMatrix.count)
      assert.ok(g.instanceMatrix.array.every(Number.isFinite))
      assert.ok(g.instanceMatrix.updateRanges.length<=1)
      const v = g.geometry.attributes.position
      for (let j=0; j<g.count; j+=13) {
        const matrixAt = matrix(k,j)
        for (let i=0; i<v.count; i++) {
          const point = new Vector3().fromBufferAttribute(v,i).applyMatrix4(matrixAt)
          assert.ok(g.boundingSphere!.containsPoint(point),k+' clipping')
        }
      }
    }
    send(reset)
    send(glass)
    draw()
    assert.deepEqual(matrix('pane').elements,m.elements)
    send(reset)
    let disposed = 0
    for (const child of group.children) {
      const g = mesh(child.name.slice(7))
      assert.equal(g.count,0)
      g.geometry.addEventListener('dispose', () => { disposed++ })
      g.addEventListener('dispose', () => { disposed++ })
    }
    system.dispose()
    assert.equal(ctx.root.children.length,0)
    assert.equal(disposed,32)
  }
})

test('real fracture sequence emits glass, structure, persistent landslide and contact shading', () => {
  const {ctx,system,send,advance,mesh,draw} = setup()
  const solver = fracture(ctx), seen = new Set<string>()
  ctx.emit = e => { seen.add(e.kind); send(e) }
  ctx.hit = hit => send({kind:'hit',hit})
  send(meteor)
  solver.onEvent!(meteor)
  draw()
  let max = 0
  for (let i=0; i<600; i++) {
    solver.step!(1/60)
    advance(1)
    max = Math.max(max,mesh('pane').count)
  }
  assert.ok(max>0 && seen.has('glass') && seen.has('break') && seen.has('settle'))
  advance(900)
  const parked = ['chip','concrete','wall','girder','pile']
  for (const kind of parked) assert.ok(mesh(kind).count>0,kind)
  const shadows=mesh('contact').count-parked.reduce((n,k)=>n+mesh(k).count,0)
  assert.ok(shadows>=0 && shadows<=slopeLimit(false))
  const version = mesh('chip').instanceMatrix.version
  advance(180)
  assert.equal(mesh('chip').instanceMatrix.version,version,'resting blocks were re-uploaded')
  system.dispose()
  solver.dispose()
})
