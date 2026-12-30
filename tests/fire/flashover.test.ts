import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import * as T from 'three'
import { bayCount, measured } from '../../src/systems/facades/layout'
import { moduleSize, panelFor } from '../../src/systems/facades/geometry'
import { buildWreck, coreTriangles, distantTriangles, Finish } from '../../src/systems/facades/wreckGeometry'
import { residentSlabs, tornVents, wallVents } from '../../src/systems/fire/flashoverAnchors'
import { fireTransfer } from '../../src/systems/fire/transport'
import { fixture, impact } from './fixture'

type Setup = ReturnType<typeof fixture>

function batch(f: Setup) {
  const object = f.meshes.find(m=>m.geometry.hasAttribute('mouth'))
  assert.ok(object)
  return object
}

function rows(f: Setup) {
  const g = batch(f).geometry
  const data = (g.getAttribute('mouth') as T.InterleavedBufferAttribute).data
  return Array.from({length:g.instanceCount},(_,i)=>Array.from(data.array.slice(i*12,i*12+12)))
}

function ignite(f: Setup) {
  f.section.heat = .98
  f.section.integrity = .1
  f.event({kind:'glass',b:f.building,s:f.section,x:1,y:6,z:11,force:.9,seed:42})
  f.step(15)
}

test('the structural pass has no cold draw, supports pause and reset, and releases its GPU data', () => {
  for (const low of [true,false]) {
    const f = fixture(low)
    f.aim(0,6,42,6)
    f.event({kind:'hit',hit:impact})
    f.step()
    assert.equal(f.root.children.length,2)
    ignite(f)
    const mesh = batch(f), initial = rows(f)
    assert.equal(f.root.children.length,3)
    assert.ok(initial.length>0 && initial.length<=(low ? 5 : 10))
    assert.ok(initial.every(a=>a.every(Number.isFinite)))
    assert.equal(mesh.material.blendSrcAlpha,T.ZeroFactor)
    assert.equal(mesh.material.blendDstAlpha,T.OneMinusSrcAlphaFactor)
    assert.equal(mesh.material.depthWrite,false)
    assert.equal(mesh.material.side,T.BackSide)
    const t = mesh.material.uniforms.clock.value
    f.frame.wind.set(-5,2)
    f.step(2,0)
    assert.deepEqual(rows(f),initial)
    assert.equal(mesh.material.uniforms.clock.value,t)
    assert.deepEqual(mesh.material.uniforms.wind.value.toArray(),[-5,2])
    f.frame.mode = 'globe'
    f.step()
    assert.equal(mesh.visible,false)
    f.frame.mode = 'orbit'
    f.step()
    assert.equal(mesh.visible,true)
    f.event({kind:'ui',action:'reset'})
    f.step(2)
    assert.equal(rows(f).length,0)
    const disposed = new Set()
    for (const resource of [mesh.geometry,mesh.material,mesh.material.uniforms.eddies.value]) {
      resource.addEventListener('dispose',()=>disposed.add(resource))
    }
    f.dispose()
    assert.equal(disposed.size,3)
    assert.equal(f.root.children.length,0)
  }
})

test('vents fit measured glass on either winding of a setback, with separate exposed lip outlets', () => {
  const f = fixture()
  const {section:s,building:b} = f
  s.plan = [[-7,-6],[7,-6],[7,6],[-7,6]]
  for (const style of [0,1,2,4,5,6]) {
    b.style = style
    s.plan.reverse()
    const apertures = wallVents(b,s,new T.Vector3(1,6,6),false)
    const facade = apertures.filter(v=>v.normal.z===1)
    assert.ok(facade.length)
    const packed = panelFor(b), [xs,ys] = measured[Math.floor(packed/16)]
    const pitch = 14/bayCount(14,packed), {level} = moduleSize(b)
    for (const v of facade) {
      assert.equal(v.origin.z,6)
      const u = (7-v.origin.x)/pitch, y = v.origin.y/level
      const col = Math.floor(u), row = Math.floor(y)
      assert.ok(Math.abs(u-col-xs[col%xs.length].center)<1e-5)
      const window = ys[row%ys.length]
      assert.ok(y-row>window.start && y-row<window.end)
      assert.ok(v.threshold>=.09 && v.threshold<.93)
    }
    assert.ok(apertures.every(v=>v.jet===1))
    assert.ok(wallVents(b,s,undefined,true).some(v=>v.jet<1 && v.origin.y>s.y1-.6))
  }
  f.dispose()
})

test('actual resident core and distant wreck triangles anchor outlets on their torn upper edges', () => {
  for (const distant of [false,true]) {
    const f = fixture()
    const {section:s,building:b} = f
    const triangles = distant ? distantTriangles : coreTriangles
    const data = new Float32Array(triangles*12)
    const end = buildWreck(data,0,triangles,b,s,distant?'distant':'core')
    assert.ok(end>0)
    const buffer = new T.InterleavedBuffer(data,4)
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position',new T.InterleavedBufferAttribute(buffer,3,0))
    geometry.setAttribute('rTag',new T.InterleavedBufferAttribute(buffer,1,3))
    const material = new T.MeshBasicMaterial()
    const mesh = new T.Mesh(geometry,material)
    mesh.name = distant ? 'Distant fractures' : 'Fractured floor plates'
    f.root.add(mesh)
    const slabs = new Map()
    residentSlabs(f.root,slabs)
    const vents = tornVents(b,s,slabs.get(s.id))
    assert.ok(vents.length>1)
    const edges: T.Line3[] = []
    for (let i=0; i<end; i+=12) {
      if (((data[i+3]>>>4)&15)===Finish.edge) {
        edges.push(new T.Line3(new T.Vector3().fromArray(data,i+4),new T.Vector3().fromArray(data,i+8)))
      }
    }
    for (const v of vents) {
      assert.ok(edges.some(l=>l.closestPointToPoint(v.origin,true,new T.Vector3()).distanceTo(v.origin)<1e-5))
    }
    mesh.removeFromParent()
    geometry.dispose()
    material.dispose()
    f.dispose()
  }
})

test('jets move with the current section, then fade when submerged, cold, or removed', () => {
  const f = fixture()
  f.aim(0,6,75,6)
  ignite(f)
  const before = rows(f)
  f.section.matrix.makeTranslation(3,4,0)
  f.step()
  const after = rows(f)
  assert.equal(after.length,before.length)
  assert.ok(before.every(([x,y,z],i)=>Math.abs(after[i][0]-x-3)<1e-5 &&
    Math.abs(after[i][1]-y-4)<1e-5 && after[i][2]===z))
  f.section.phase = 'falling'
  f.section.matrix.makeScale(1,.16,1)
  f.step(16)
  f.section.phase = 'settled'
  f.section.heat = 0
  f.step(30)
  assert.ok(rows(f).length)
  assert.equal(f.section.heat,0)
  f.ctx.floodFlow = (_x,_z,out)=>{ out.x=out.z=0; return 4 }
  f.step()
  assert.equal(rows(f).length,0)
  f.ctx.floodFlow = undefined
  f.step()
  assert.ok(rows(f).length)
  f.section.phase = 'gone'
  f.step()
  assert.equal(rows(f).length,0)
  f.dispose()
})

test('a paused aerial to street cut selects burning rooms immediately and the afterburn expires', () => {
  const f = fixture()
  f.aim(0,110,1280,6)
  ignite(f)
  assert.equal(f.root.children.length,2)
  f.frame.mode = 'street'
  f.aim(0,5,44,6)
  f.step(1,0)
  assert.ok(rows(f).length>0)
  f.section.phase = 'settled'
  f.section.heat = 0
  f.step(1,.5)
  assert.ok(rows(f).length>0)
  f.step(21,1)
  assert.equal(rows(f).length,0)
  f.dispose()
})

test('overlapping hot sections respect the instance and projected screen budgets on both tiers', () => {
  for (const low of [false,true]) {
    const f = fixture(low)
    for (let id=1; id<64; id++) {
      const matrix = new T.Matrix4().makeTranslation((id%8-4)*3,Math.floor(id/8)*1.6,0)
      f.ctx.city.sections.push({...f.section, id, heat:1, integrity:.13, matrix})
    }
    f.aim(0,12,184,12)
    ignite(f)
    const mesh = batch(f)
    assert.equal(mesh.geometry.instanceCount,low ? 52 : 112)
    let lit = 0
    f.ctx.fireTransfer = {...fireTransfer(low), vent(v) {
      assert.ok(v.energy>0 && v.span>0 && v.height>0)
      lit++
    }}
    f.aim(0,6,23,7)
    f.step()
    assert.equal(lit,mesh.geometry.instanceCount)
    let cost = 0, previous = Infinity
    const projection = f.camera.projectionMatrix.elements
    for (const [x,y,z,width,,,,height] of rows(f)) {
      const depth = -new T.Vector3(x,y,z).applyMatrix4(f.camera.matrixWorldInverse).z
      assert.ok(depth<=previous+.001)
      previous = depth
      cost+=Math.min(1,projection[0]*projection[5]*width*height/(depth*depth))
    }
    assert.ok(cost>.3 && cost<=(low ? .371 : .661))
    f.dispose()
  }
})
