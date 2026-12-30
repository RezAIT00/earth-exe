import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  Box3, Group, InstancedMesh, Matrix4, PerspectiveCamera, Vector3,
} from 'three'
import { contains, orientedBox, prepareCity } from '../../src/core/city'
import { prepareLandmarks } from '../../src/systems/landmarks/sites'
import type { City, Context, Footprint, Frame, MapData, Tier, XZ } from '../../src/core/types'
import create, { triangleBudget } from '../../src/systems/roofs'
import { Tile } from '../../src/systems/roofs/atlas'
import { RoofBatches } from '../../src/systems/roofs/batches'
import { fitDeck } from '../../src/systems/roofs/footprint'
import { ledge, serviceArea } from '../../src/systems/roofs/service'
import { plansFor } from '../../src/systems/roofs/layout'
import { geometries, levels, restMatrix, Shape, stride, triangles } from '../../src/systems/roofs/parts'
import type { Plan } from '../../src/systems/roofs/parts'

function lot(x = 0, z = 0, w = 30, d = 22, height = 51, yaw = .432): Footprint {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const outline = [[-1,-1], [1,-1], [1,1], [-1,1]].map(([u,v]): XZ =>
    [x + (u*w*c + v*d*s)/2, z + (v*d*c - u*w*s)/2])
  return { outline, height }
}

function cityOf(...buildings: Footprint[]) {
  return prepareCity({ id: 'nyc', radius: 1700, buildings, areas: [], roads: [] } as unknown as MapData)
}

function context(city: City, tier: Tier = 'high') {
  const camera = new PerspectiveCamera(48, 16 / 9, .15, 14000)
  camera.position.set(0, 95, 90)
  camera.lookAt(0, 50, 0)
  const frame = { time: 0, mode: 'orbit', reducedMotion: false } as Frame
  return { camera, root: new Group(), tier, city, frame } as Context
}

function meshes(ctx: Context) {
  return ctx.root.children[0].children as InstancedMesh[]
}

function tally(ctx: Context) {
  let tris = 0
  for (const mesh of meshes(ctx)) {
    assert.ok(mesh.count >= 0 && mesh.count <= mesh.instanceMatrix.count)
    assert.equal(mesh.visible, mesh.count > 0)
    const g = mesh.geometry
    tris += mesh.count * (g.index?.count ?? g.getAttribute('position').count) / 3
  }
  return tris
}

test('lot fit uses the measured survey ring, rejects irregular lots and landmarks', () => {
  const b = cityOf(lot(754, -182)).buildings[0]
  b.w = b.d = 999
  b.yaw = -.6
  const deck = fitDeck(b)!
  assert.ok(Math.abs(deck.width - 29.88) < 1e-5 && Math.abs(deck.depth - 21.88) < 1e-5)
  const [a, c] = b.outline
  b.outline.splice(1, 0, [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2])
  b.outline.push(a)
  b.outline.reverse()
  assert.ok(Math.abs(fitDeck(b)!.yaw - deck.yaw) < 1e-5)
  b.landmark = 'spire'
  assert.equal(fitDeck(b), undefined)
  b.landmark = undefined
  for (const outline of [
    [[0,0], [12,0], [7,8]],
    [[0,0], [8,0], [8,4], [12,4], [12,9], [0,9]],
    [[0,0], [21,0], [10,15], [0,15]],
    [[0,0], [8,8], [0,8], [8,0]],
    [[0,0], [8,0], [NaN,8], [0,8]],
  ]) {
    b.outline = outline as XZ[]
    assert.equal(fitDeck(b), undefined)
  }
})

test('a measured stair and exposed floor get their own roof groups and fracture transforms', () => {
  const shape = lot(21,-70,44,36,79,0)
  const stair = lot(29,-72,9,10,79,0).outline
  shape.steps = [[74,stair]]
  const city = cityOf(shape)
  const plans = plansFor(city, 'high')
  const upper = plans.find(p => p.section.y1===79)!
  const exposed = plans.find(p => p.section.y1===74)!
  assert.ok(upper && exposed)
  assert.equal(upper.section.plan,stair)
  assert.notEqual(upper.section,exposed.section)
  assert.ok(upper.deck.width < 10 && upper.deck.depth < 9)
  for (const p of plans) checkSupports(p,false)
  for (let i = 0; i < exposed.parts.length; i+=stride) {
    const px = exposed.parts[i+12], pz = exposed.parts[i+14]
    assert.equal(contains(px,pz,stair),false)
    assert.equal(contains(px,pz,shape.outline),true)
  }
  const ctx = context(city)
  ctx.camera.position.set(20,129,-50)
  ctx.camera.lookAt(21,74,-70)
  const sys = create(ctx)
  const total = tally(ctx)
  upper.section.phase = 'gone'
  sys.update!(ctx.frame)
  assert.ok(tally(ctx)>0 && tally(ctx)<total)
  exposed.section.phase = 'gone'
  sys.update!(ctx.frame)
  assert.equal(tally(ctx),0)
  sys.dispose()
})

test('service ledges reject narrow and obstructed setbacks', () => {
  const lower = lot(0,0,25,23,65,0).outline
  assert.equal(ledge(lower, lot(0,0,22,20,65,0).outline), undefined)
  const upper: XZ[] = [[-10,-10],[10,-10],[10,10],[1,10],[1,2],[-1,2],[-1,10],[-10,10]]
  assert.equal(ledge(lower,upper),undefined)
  const small = lot(0,0,10,9,65,0).outline
  const shelf = ledge(lower,small)!
  assert.ok(shelf)
  const c = Math.cos(shelf.yaw), s = Math.sin(shelf.yaw)
  for (const i of [-1,1]) for (const j of [-1,1]) {
    const x = shelf.x+c*i*shelf.width*.5+s*j*shelf.depth*.5
    const z = shelf.z-s*i*shelf.width*.5+c*j*shelf.depth*.5
    assert.ok(contains(x,z,lower) && !contains(x,z,small))
  }
})

test('a deep U-shaped top keeps its plant in a real wing for either winding', () => {
  const ring:XZ[]=[[0,0],[82,0],[82,65],[69,65],[69,7],[12,7],[12,65],[0,65]]
  for(const outline of [ring,ring.slice().reverse()]) {
    const b=cityOf({outline,height:113,minHeight:2}).buildings[0]
    const deck=serviceArea(b,outline)!
    assert.ok(deck.width>46 && deck.depth>9 && deck.court)
    const c=Math.cos(deck.yaw),s=Math.sin(deck.yaw)
    for(let i=-4;i<=4;i++) for(let j=-4;j<=4;j++) {
      const u=i*deck.width/8, v=j*deck.depth/8
      assert.ok(contains(deck.x+c*u+s*v,deck.z-s*u+c*v,outline))
    }
  }
})

test('geometry triangle accounting, UVs and outward face normals', () => {
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3()
  geometries().forEach((g, shape) => {
    const pos = g.getAttribute('position'), normal = g.getAttribute('normal')
    const count = g.index?.count ?? pos.count
    assert.equal(count, triangles[shape] * 3)
    assert.equal(g.getAttribute('uv').count, pos.count)
    for (let i = 0; i < count; i += 3) {
      const j = g.index?.getX(i) ?? i
      a.fromBufferAttribute(pos, j)
      b.fromBufferAttribute(pos, g.index?.getX(i+1) ?? i+1).sub(a)
      c.fromBufferAttribute(pos, g.index?.getX(i+2) ?? i+2).sub(a)
      n.fromBufferAttribute(normal, j)
      assert.ok(b.cross(c).dot(n) > .000001, Shape[shape])
    }
    g.dispose()
  })
})

// The contact test uses local axis-aligned bounds. Deliberate cantilevers
// must have a path to a real wall or roof at every cumulative detail level.
const cube = new Box3(new Vector3(-.5,-.5,-.5), new Vector3(.5,.5,.5))
const plane = new Box3(new Vector3(-.5,0,-.5), new Vector3(.5,0,.5))
function checkSupports(plan: Plan, noOverhangs: boolean) {
  const { deck, section, ends, parts } = plan
  const inv = new Matrix4().makeRotationY(deck.yaw).setPosition(deck.x, section.y1, deck.z).invert()
  const mat = new Matrix4()
  const shell = new Box3(new Vector3(-deck.width/2, section.y0 - section.y1, -deck.depth/2),
    new Vector3(deck.width/2, 0, deck.depth/2))
  const anchored = [shell]
  const pending: { box: Box3; id: number }[] = []
  for (let layer = 0; layer < levels; layer++) {
    for (let i = ends[layer]; i < ends[layer+1]; i++) {
      const j = i * stride
      restMatrix(parts, j, mat).premultiply(inv)
      assert.ok(mat.determinant() > 0)
      const shape = parts[j]
      const box = (shape === Shape.Flat ? plane : cube).clone().applyMatrix4(mat)
      if (noOverhangs && deck.court) {
        // A setback's parapet follows the actual wall beyond its machine pad.
        // The synthetic fixtures here use rectangular lower and upper floors.
        const lower=orientedBox(section.plan??plan.building.outline)
        const upper=plan.building.sections[section.index+1].plan!
        const point=new Vector3()
        restMatrix(parts,j,mat)
        for (const x of [-.5,.5]) for(const z of [-.5,.5]) for(const y of [-.5,.5]) {
          point.set(x,y,z).applyMatrix4(mat)
          const dx=point.x-lower.x, dz=point.z-lower.z
          const c=Math.cos(lower.yaw), s=Math.sin(lower.yaw)
          assert.ok(Math.abs(dx*c-dz*s)<=lower.w*.5+.042)
          assert.ok(Math.abs(dx*s+dz*c)<=lower.d*.5+.042)
          assert.ok(!contains(point.x,point.z,upper))
        }
      } else if (noOverhangs) {
        const msg = 'off lot ' + plan.building.id + ' ' + Shape[shape] + ' #' + i
        assert.ok(box.min.x >= shell.min.x - .042 && box.max.x <= shell.max.x + .042, msg)
        assert.ok(box.min.z >= shell.min.z - .042 && box.max.z <= shell.max.z + .042, msg)
      }
      if (shape === Shape.Flat) continue
      // Perimeter walls on irregular towers stand on the real roof beyond
      // the service court. Check the bottom of each against its own footprint.
      if (deck.court && box.min.y <= .004 &&
          contains(parts[j+12],parts[j+14],section.plan ?? plan.building.outline))
        anchored.push(box.expandByScalar(.004))
      else pending.push({ box: box.expandByScalar(.004), id: i })
    }
    let before = -1
    while (pending.length && before !== pending.length) {
      before = pending.length
      for (let i = pending.length - 1; i >= 0; i--) {
        const { box } = pending[i]
        if (!anchored.some(bound => bound.intersectsBox(box))) continue
        pending.splice(i, 1)
        anchored.push(box)
      }
    }
    assert.equal(pending.length, 0, 'unanchored ' + plan.building.id + ' L' + layer + ' ' +
      pending.map(({id}) => Shape[parts[id*stride]] + ' #' + id).join(', '))
  }
}

test('deterministic layouts stay inside rotated footprints and keep supports at every LOD', () => {
  const lots = Array.from({ length: 460 }, (_, i) =>
    lot((i%24)*80 - 950, Math.floor(i/24)*80 - 760, 5 + (i*7)%49, 3 + (i*13)%33,
      [7, 17, 41, 49, 105, 177, 229][i%7], (i * .176) % Math.PI))
  const city = cityOf(...lots)
  for (const b of city.buildings) b.style = b.id % 7
  const first = plansFor(city, 'high')
  const low = plansFor(city, 'low')
  const tops=first.filter(p=>p.section===p.building.sections.at(-1))
  assert.equal(tops.length, lots.length)
  assert.equal(new Set(tops.map(p=>p.building.id)).size,lots.length)
  assert.equal(first.length,low.length)
  assert.ok(first.length>lots.length+80,'generated setbacks should have separate ledge groups')
  assert.deepEqual(first[119].parts, plansFor(city, 'high')[119].parts)
  for (let i = 0; i < first.length; i++) {
    const plan = first[i]
    assert.deepEqual(plan.parts.subarray(0, plan.ends[3] * stride), low[i].parts)
    checkSupports(plan, false)
  }
  // Simulated party walls suppress the two designs intentionally overhanging the facade.
  city.at = () => city.buildings[0]
  for (const plan of plansFor(city, 'high')) checkSupports(plan, true)
})

test('only the owning top section moves the details, collapse clears them and reset restores them', () => {
  const city = cityOf(lot())
  const ctx = context(city)
  const sys = create(ctx)
  const top = city.sections.at(-1)!
  const initial = tally(ctx)
  assert.ok(initial > 100)
  const records = meshes(ctx).map(m => ({
    version: m.instanceMatrix.version, matrix: Array.from({ length: m.count }, (_, j) => {
      const matrix = new Matrix4()
      m.getMatrixAt(j, matrix)
      return matrix
    }),
  }))
  city.sections[0].matrix.makeTranslation(10, 0, 8)
  sys.update!(ctx.frame)
  meshes(ctx).forEach((m, i) => assert.equal(m.instanceMatrix.version, records[i].version))
  top.phase = 'falling'
  top.integrity = .08
  top.matrix.makeRotationZ(.23).setPosition(3, -1, 2)
  sys.update!(ctx.frame)
  assert.equal(tally(ctx), initial)
  meshes(ctx).forEach((m, i) => {
    for (let j = 0; j < m.count; j++) {
      const matrix = new Matrix4()
      m.getMatrixAt(j, matrix)
      const expected = records[i].matrix[j].clone().premultiply(top.matrix)
      matrix.elements.forEach((v, k) => assert.ok(Math.abs(v - expected.elements[k]) < 1e-4))
    }
  })
  top.phase = 'gone'
  sys.update!(ctx.frame)
  assert.equal(tally(ctx), 0)
  top.phase = 'intact'
  top.matrix.identity()
  top.integrity = 1
  sys.update!(ctx.frame)
  assert.equal(tally(ctx), initial)
  city.buildings[0].collapsed = true
  sys.update!(ctx.frame)
  assert.equal(tally(ctx), 0)
  sys.dispose()
  assert.equal(ctx.root.children.length, 0)
})

test('dense slot swaps preserve the owning roof across interleaved moves and removals', () => {
  const city = cityOf(lot(-80), lot(-20), lot(50), lot(130))
  const plans = plansFor(city, 'high')
  const pools = new RoofBatches(plans, triangleBudget.high, true)
  const key = (values: ArrayLike<number>) => Array.from(values, x => x.toFixed(3)).join(' ')
  const matrix = new Matrix4()
  const clock = [ [5, 5, 5, 5], [0, 3, 0, 4], [1, 0, 2, 5], [3, 1, 4, 0], [5, 5, 5, 5] ]
  for (let i = 0; i < clock.length; i++) {
    const target = Uint8Array.from(clock[i])
    plans[i % plans.length].section.matrix.makeTranslation(0, -i, i)
    pools.apply(target, i, false)
    const expected: string[] = [], actual: string[] = []
    plans.forEach((plan, n) => {
      for (let j = 0; j < plan.ends[target[n]]; j++) {
        restMatrix(plan.parts, j * stride, matrix).premultiply(plan.section.matrix)
        expected.push(key(new Float32Array(matrix.elements)))
      }
    })
    for (const mesh of pools.group.children as InstancedMesh[]) {
      for (let j = 0; j < mesh.count; j++) {
        mesh.getMatrixAt(j, matrix)
        actual.push(key(matrix.elements))
      }
    }
    assert.deepEqual(actual.sort(), expected.sort())
  }
  pools.dispose()
})

test('broad slab tops carry visible skyline masses, mechanical banks and rail-mounted maintenance units', () => {
  // The raised base keeps the sample towers free of generated setbacks.
  const city=cityOf(...Array.from({length:84},(_,i)=>({
    ...lot((i%10-5)*166,(Math.floor(i/10)-4)*159,[32,48,69,89][i%4],
      21+i%18,[74,110,191][i%3],.14*i),minHeight:2,
  })))
  for(const b of city.buildings)b.style=b.id%5
  let fans=0,cranes=0,crowns=0
  const high=plansFor(city,'high'), low=plansFor(city,'low')
  assert.equal(high.length,city.buildings.length)
  for(const [i,p] of high.entries()) {
    const {parts,ends,section}=p
    assert.deepEqual(parts.subarray(0,ends[3]*stride),low[i].parts)
    let fan=false,crane=false,crown=false,area=0
    for(let k=0;k<ends[3]*stride;k+=stride) {
      const shape=parts[k], y=parts[k+13]-section.y1, height=parts[k+7]
      if(y < -1) {
        assert.ok(k>=ends[2]*stride)
        assert.ok(parts[k+13]-height*.5>=section.y0)
        crane=true
      }
      if(k>=ends[1]*stride || shape!==Shape.Mass)continue
      if((parts[k+2]&255)===Tile.Fan)fan=true
      const w=Math.hypot(parts[k+3],parts[k+5]), d=Math.hypot(parts[k+9],parts[k+11])
      if (y-height*.5<.01)area+=w*d
      else if(w>2 && d>2 && height>1.7)crown=true
    }
    if(fan)fans++
    if(crane)cranes++
    if(crown)crowns++
    assert.ok(area>p.deck.width*p.deck.depth*.047,'empty slab '+p.building.id)
    checkSupports(p,false)
  }
  assert.ok(fans>=67 && cranes>=25 && crowns>=26,JSON.stringify({fans,cranes,crowns}))
  city.at=()=>city.buildings[0]
  for(const p of plansFor(city,'high'))checkSupports(p,true)
})

test('authored crowns keep their supports, clear the roof edge and yield to landmark replacement', () => {
  const names = [
    ['chicago', '875 N Michigan'], ['chicago', 'Two Prudential Plaza'],
    ['nyc', '200 Liberty Street'], ['nyc', '225 Liberty Street'],
    ['nyc', 'One Liberty Plaza'], ['nyc', '55 Water Street'],
    ['sf', 'California Center'], ['sf', 'Park Tower at Transbay'],
    ['nyc', '70 Pine Street'], ['nyc', '14 Wall Street'], ['nyc','28 Liberty'],
    ['chicago','311 South Wacker Drive'], ['chicago','900 North Michigan'],
    ['sf','181 Fremont Tower'], ['sf','555 California Street'],
  ]
  for (const [id, name] of names) {
    const city = cityOf({ ...lot(0, 0, 78, 44, 192), name })
    city.map.id = id
    const plan = plansFor(city, 'high')[0]
    checkSupports(plan, true)
    const shapes = Array.from(plan.parts).filter((_, i) => i % stride === 0)
    if (name === '875 N Michigan') assert.equal(shapes.filter(s => s === Shape.Lamp).length, 2)
    if (name === 'Two Prudential Plaza') assert.ok(shapes.includes(Shape.Pyramid))
    if (name === '311 South Wacker Drive') assert.equal(shapes.filter(s=>s===Shape.Tank).length,5)
    if (name === '900 North Michigan') assert.equal(shapes.filter(s=>s===Shape.Pyramid).length,4)
    if (name === '14 Wall Street') assert.equal(plan.ends[1],8)
    if (name === '70 Pine Street' || name === '181 Fremont Tower') assert.ok(shapes.includes(Shape.Lamp))
    city.buildings[0].landmark = 'replacement'
    assert.equal(plansFor(city, 'high').length, 0)
  }
})

test('dense skyline respects both budgets during pans, evictions and LOD changes', () => {
  const lots = Array.from({ length: 3800 }, (_, i) =>
    lot((i%76-38)*9, (Math.floor(i/76)-25)*8, 8.6, 7.6, 42 + i%5, 0))
  const city = cityOf(...lots)
  for (const tier of ['high','low'] as const) {
    const ctx = context(city, tier)
    const sys = create(ctx)
    const limit = triangleBudget[tier]
    assert.ok(meshes(ctx).length <= 15)
    let peak = 0
    for (let i = 0; i < 18; i++) {
      ctx.camera.position.set(250 * Math.sin(i), 540 - 18*i, 22)
      ctx.camera.lookAt(0, 40, 0)
      sys.update!(ctx.frame)
      peak = Math.max(peak, tally(ctx))
    }
    assert.ok(peak <= limit && peak > limit*.96, tier + ' peak ' + peak)
    ctx.camera.position.set(0, 4100, 1100)
    ctx.camera.lookAt(0, 40, 0)
    sys.update!(ctx.frame)
    assert.ok(tally(ctx) < peak * .35)
    ctx.frame.mode = 'globe'
    sys.update!(ctx.frame)
    assert.equal(ctx.root.children[0].visible, false)
    sys.dispose()
  }
})

function district(id:string):MapData {
  const data = JSON.parse(readFileSync(new URL('../../public/geo/' + id + '.json', import.meta.url), 'utf8'))
  if (id === 'nyc') {
    const survey = JSON.parse(readFileSync(new URL('../../public/geo/nyc-survey.json', import.meta.url), 'utf8'))
    for (const key in survey) if (data.buildings[key]) data.buildings[key].steps = survey[key]
  }
  return data
}

test('district data yields water towers, green terraces, factory monitors and radio beacons', () => {
  for (const id of ['nyc','chicago','sf']) {
    const city = prepareCity(district(id))
    const plans = plansFor(city, 'high')
    const types = new Set<number>()
    for (const p of plans) {
      for (let i = 0; i < p.parts.length; i += stride) types.add(p.parts[i])
    }
    assert.ok(plans.length > 0)
    assert.ok(plans.every(p=>p.section.buildingId===p.building.id && !p.building.landmark))
    assert.ok(plans.some(p=>p.section !== p.building.sections.at(-1)))
    for (const shape of [Shape.Cap, Shape.Plant, Shape.Ridge, Shape.Lamp]) assert.ok(types.has(shape), id)
    for (const plan of plans) checkSupports(plan, false)
  }
})

test('registered districts keep rooftop silhouettes and bound draws during orbit sweeps',()=>{
  const views = {nyc:[182,394,812],chicago:[997,509,-288],sf:[0,550,-860]}
  for(const [id,position] of Object.entries(views)) {
    const data=district(id)
    prepareLandmarks(data)
    const city=prepareCity(data)
    for(const tier of ['high','low'] as const) {
      const ctx=context(city,tier), camera=ctx.camera
      camera.position.fromArray(position)
      camera.lookAt(0,85,0)
      const sys=create(ctx)
      const opening=tally(ctx)
      let peak=opening,draws=0
      assert.ok(opening>30000)
      for(let i=0;i<90;i++) {
        const a=2*Math.PI*i/30, r=120+(i%15)*120
        const tilt=[.18,.42,.83][Math.floor(i/30)]
        camera.position.set(r*Math.cos(a)*Math.cos(tilt),85+r*Math.sin(tilt),r*Math.sin(a)*Math.cos(tilt))
        camera.lookAt(0,85,0)
        sys.update!(ctx.frame)
        peak=Math.max(peak,tally(ctx))
        const visible=meshes(ctx).filter(m=>m.visible)
        draws=Math.max(draws,visible.length)
        assert.ok(visible.filter(m=>m.castShadow).length<=(tier==='high'?4:0))
      }
      assert.ok(peak<=triangleBudget[tier])
      assert.ok(draws<=14)
      console.log({id,tier,opening,peak,draws})
      sys.dispose()
    }
  }
})
