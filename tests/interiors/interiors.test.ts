import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Group, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three'
import { prepareCity } from '../../src/core/city'
import type { Building, Context, MapData, Section, System } from '../../src/core/types'
import { Finish, worldAt, type Plan } from '../../src/systems/homes/contract'
import { homeSites, prepareHomes } from '../../src/systems/homes/layout'
import fracture from '../../src/systems/fracture'
import create from '../../src/systems/interiors'
import { framing } from '../../src/systems/interiors/frame'

function residence(id = 0, x = 0, z = 0, yaw = 0) {
  const dwelling: Plan = {
    x, z, yaw, seed: 3798634289 + id, w: 9.3, d: 12, garage: false, doorX: -.6,
    foundation: .72, floorHeight: 3, floors: 2, eave: 6.72, ridge: 9,
    roof: 'gable', paint: 0xbbc8c3, wall: Finish.Clapboard, trim: 0xeee4db,
    shingles: 0x434a4e, accent: 0x875142, drive: 0, pathX: -.6, porchWidth: 3,
    porchDepth: 1, front: 6, left: 2, right: 4, street: 'Fixture',
  }
  const sections: Section[] = [0, 1].map(index => ({
    id: id*2+index, buildingId: id, index, y0: index ? 3.72 : 0,
    y1: index ? 9 : 3.72, matrix: new Matrix4(), phase: 'intact', integrity: 1, heat: 0,
  }))
  const b: Building & {dwelling: Plan} = {
    ...dwelling, dwelling, sections, id, outline: [], landmark: 'residence',
    style: 5, integrity: 1, height: 9, collapsed: false,
  }
  return b
}

function start(buildings: Building[], low = false, id = 'evanston') {
  const camera = new PerspectiveCamera(62,1.7,.1,1500)
  camera.position.set(0,2,16)
  const root = new Group()
  const ctx = {
    root, camera, tier: low ? 'low' : 'high', mobile: low,
    city: {map: {id}, buildings, sections: buildings.flatMap(b => b.sections)},
    frame: {time: 2, paused: false, daylight: 1},
  } as Context
  const system: System = create(ctx)
  const update = () => system.update?.(ctx.frame)
  const meshes = root.children as Mesh[]
  return {system, ctx, meshes, update}
}

test('only a damaged Evanston residence is eligible, with a strict .75 threshold', () => {
  const b = residence(), store = residence(1,7)
  store.landmark = 'shop'
  store.sections[0].phase = 'falling'
  const {system, update, meshes} = start([b,store])
  update()
  assert.equal(meshes.length,0)
  b.sections[0].integrity = .75
  update()
  assert.equal(meshes.length,0)
  b.sections[0].integrity = .7499
  update()
  assert.equal(meshes.length,1)
  b.sections[0].integrity = 1
  update()
  assert.equal(meshes.length,0)
  system.dispose()
  b.sections[0].phase = 'gone'
  const other = start([b],false,'chicago')
  other.update()
  assert.equal(other.meshes.length,0)
  other.system.dispose()
})

test('impact side respects local yaw, framing stays on the last support at world rest', () => {
  const b = residence(0,2,-2,Math.PI/2)
  const [lower, upper] = b.sections
  const {system, update, meshes} = start([b])
  const [x,z] = worldAt(b.dwelling, 4.65,-6)
  system.onEvent?.({kind:'glass',b,s:upper,x,y:5,z,force:.95,seed:9})
  update()
  assert.equal(meshes.length,0)
  upper.phase = 'falling'
  upper.matrix.makeTranslation(20,42,120)
  update()
  const box = new Box3().setFromObject(meshes[0],true)
  assert.ok(box.min.y > 3 && box.min.y < upper.y0)
  assert.ok(box.max.y < b.height)
  assert.deepEqual(meshes[0].scale.toArray(),[1,1,-1])
  assert.ok(box.min.x > b.x - 2 && box.max.x > b.x + 5.7 && box.max.x < b.x + 6)
  assert.ok(box.max.z < b.z + b.dwelling.w/2)
  const geometry = meshes[0].geometry
  upper.phase = 'settled'
  update()
  assert.equal(meshes[0].geometry,geometry)
  lower.phase = 'gone'
  update()
  assert.notEqual(meshes[0].geometry,geometry)
  const grounded = new Box3().setFromObject(meshes[0],true)
  assert.ok(grounded.min.y <= .13 && grounded.max.y < upper.y0)
  assert.equal(upper.matrix.elements[13],42)
  assert.equal(b.integrity,1)
  system.dispose()
})

test('burn tint persists, crater removes unsupported footings and reset releases the mesh', () => {
  const b = residence()
  const {system, update, meshes, ctx} = start([b])
  b.sections[0].phase = 'settled'
  update()
  const first = meshes[0]
  const values = (m: Mesh) => {
    let sum = 0
    for (const v of m.geometry.getAttribute('color').array) sum += v
    return sum
  }
  const pristine = values(first)
  b.sections[0].heat = .89
  update()
  const charred = meshes[0]
  assert.ok(values(charred) < pristine * .65)
  b.sections[0].heat = 0
  ctx.frame.paused = true
  ctx.frame.daylight = 0
  update()
  assert.equal(meshes[0],charred)
  ctx.groundDamage = () => -.92
  update()
  assert.equal(meshes.length,0)
  ctx.groundDamage = () => undefined
  update()
  assert.deepEqual(values(meshes[0]),values(charred))
  const mat = meshes[0].material as MeshStandardMaterial
  let geometryDisposals = 0, materialDisposals = 0, textureDisposals = 0
  meshes[0].geometry.addEventListener('dispose',() => geometryDisposals++)
  mat.addEventListener('dispose',() => materialDisposals++)
  mat.map!.addEventListener('dispose',() => textureDisposals++)
  system.onEvent?.({kind:'ui',action:'reset'})
  b.sections[0].phase = 'intact'
  update()
  assert.equal(meshes.length,0)
  assert.equal(geometryDisposals,1)
  b.sections[0].phase = 'settled'
  update()
  assert.equal(values(meshes[0]),pristine)
  system.dispose()
  assert.equal(meshes.length,0)
  assert.deepEqual([materialDisposals,textureDisposals],[1,1])
})

test('many simultaneous failures stream under a hard limit and evict off-camera sites', () => {
  const houses = Array.from({length:45},(_,i) => residence(i, (i%5-2)*11, -Math.floor(i/5)*13))
  for (const b of houses) b.sections[0].phase = 'falling'
  for (const low of [true,false]) {
    const {system, update, meshes, ctx} = start(houses,low)
    update()
    assert.ok(meshes.length > 0 && meshes.length <= 2)
    for (let i=0;i<22;i++) update()
    assert.equal(meshes.length,low ? 7 : 15)
    assert.equal(new Set(meshes.map(m => m.material)).size,1)
    const saved = meshes.slice()
    update()
    assert.deepEqual(meshes,saved)
    ctx.camera.position.z = 400
    update()
    assert.equal(meshes.length,0)
    system.dispose()
  }
})

test('material publishes grain once, then uses uniforms for wet weather without rebuilding', () => {
  const b = residence()
  b.sections[0].integrity = .6
  const {system,ctx,meshes,update} = start([b])
  update()
  const first = meshes[0]
  const mat = first.material as MeshStandardMaterial
  const version = mat.map!.version
  for (let i = 1; i < 15; i++) update()
  assert.equal(mat.map!.version,version)
  update()
  assert.equal(mat.map!.version,version+1)
  const normal = mat.roughness
  ctx.frame.storm = 1
  for (let i = 0; i < 20; i++) update()
  assert.ok(mat.roughness < normal && mat.color.r < 1)
  assert.equal(meshes[0],first)
  assert.equal(mat.map!.version,version+1)
  system.dispose()
})

test('real fracture events move the exterior independently and release the remaining floor', () => {
  const b = residence()
  b.outline = [[-4.65,-6],[4.65,-6],[4.65,6],[-4.65,6]]
  const {system,ctx,meshes,update} = start([b])
  ctx.city.nearby = () => [b]
  ctx.city.at = () => undefined
  ctx.city.waterAt = () => false
  ctx.waterHeight = () => -1.8
  ctx.frame.dt = 1/60
  ctx.frame.disasters = []
  ctx.hit = () => {}
  ctx.shake = () => {}
  ctx.emit = e => system.onEvent?.(e)
  const solver = fracture(ctx)
  const strike = (y: number) => {
    solver.onEvent!({kind:'hit',hit:{type:'collapse',energy:2.3,radius:1.35,x:4.5,z:5.9,y,seed:585}})
    for (let i = 0; i < 300; i++) {
      ctx.frame.time += 1/60
      solver.step!(1/60)
      if (i % 6 === 0) update()
    }
  }
  strike(6.2)
  assert.deepEqual(b.sections.map(s => s.phase),['intact','settled'])
  assert.ok(new Box3().setFromObject(meshes[0],true).min.y > 3)
  strike(1.2)
  assert.ok(b.collapsed)
  assert.equal(meshes.length,1)
  assert.ok(new Box3().setFromObject(meshes[0],true).min.y < .14)
  for (const s of [solver,system]) s.onEvent?.({kind:'ui',action:'reset'})
  update()
  assert.equal(meshes.length,0)
  system.dispose()
  solver.dispose()
})

test('real Evanston plans stay in bounds and have finite UVs and unit normals at both levels', () => {
  const map: MapData = JSON.parse(readFileSync(new URL('../../public/geo/evanston.json',import.meta.url),'utf8'))
  prepareHomes(map)
  const sites = homeSites(prepareCity(map))
  assert.ok(sites.length > 1000)
  const sample = sites.filter((_,i) => i%23 === 0)
  assert.equal(new Set(sample.map(h => h.roof)).size,3)
  assert.ok(sample.some(h => h.garage))
  const vector = new Vector3()
  for (const [i,h] of sample.entries()) {
    const exposure = {sx: i%3 ? 1 : -1, sz: i%2 ? 1 : -1, floor: i%h.floors,
      detached: i%4 !== 0, char: 0, close: true}
    const near = framing(h,exposure)
    const far = framing(h,{...exposure,close:false})
    assert.ok(near.index!.count < 33000 && near.index!.count > far.index!.count)
    for (const g of [near,far]) {
      g.computeBoundingBox()
      const {min,max} = g.boundingBox!
      assert.ok(min.x > -h.w/2 && max.x < h.w/2 && min.z > -h.d/2 && max.z < h.d/2, 'footprint '+h.b.id)
      assert.ok(min.y >= -.14 && max.y <= h.ridge, 'height '+h.b.id)
      const n = g.getAttribute('normal')
      for (let j=0;j<n.count;j++) {
        assert.ok(Math.abs(vector.fromBufferAttribute(n,j).lengthSq()-1) < .0001, 'normal '+h.b.id)
      }
      assert.ok(g.getAttribute('uv').array.every(Number.isFinite))
      g.dispose()
    }
  }
})
