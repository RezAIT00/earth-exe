import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { prepareCity } from '../../src/core/city'
import type { MapData } from '../../src/core/types'
import { DetailKit } from '../../src/systems/homes/builder'
import { Finish as F, type Home, type Level } from '../../src/systems/homes/contract'
import { prepareHomes, homeSites } from '../../src/systems/homes/layout'
import build from '../../src/systems/porches'
import { porchPlan } from '../../src/systems/porches/plan'

const map: MapData = JSON.parse(readFileSync(new URL('../../public/geo/evanston.json',import.meta.url),'utf8'))
prepareHomes(map)
const city = prepareCity(map)
const sites = homeSites(city)
const houses = sites.filter(h=>porchPlan(h))
const sample = houses.find(h=>h.porchDepth>1.65 && h.porchWidth>5)!
const levels: Level[] = [0,1,2]

function mesh(h: Home, level: Level, kit = new DetailKit()) {
  kit.level = level
  kit.start(h)
  build(kit,h)
  return kit.build()
}

test('no projections on garages, walls without a deck or obstructed thresholds', () => {
  const kit = new DetailKit()
  const garage = sites.find(h=>h.garage)!
  for (const h of [garage,{...sample,front:.5},{...sample,porchDepth:0},{...sample,porchWidth:0}]) {
    for (const level of levels) {
      kit.level=level
      kit.start(h)
      build(kit,h)
      assert.equal(kit.used,0)
    }
  }
})

test('the street elevation includes five architectural families and all four canopy choices', () => {
  const styles = new Set<string>(), shapes = new Set<string>()
  for (const h of houses) {
    const p = porchPlan(h)!
    styles.add(p.style)
    shapes.add(p.canopy)
    assert.ok(p.run>0 && p.run<=1.34 && p.treads>=1 && p.treads<=4)
    assert.ok(p.depth<=h.porchDepth && p.run+p.depth<h.front-.15)
    assert.ok(p.head>=h.foundation+2.19)
  }
  assert.deepEqual([...styles].sort(),['colonial','craftsman','iron','prairie','victorian'])
  assert.deepEqual([...shapes].sort(),['gable','hip','open','shed'])
})

test('each layer can be streamed in any order, without moving a support or mutating the home', () => {
  const kit = new DetailKit()
  const h = Object.freeze({...sample})
  const near = mesh(h,2,kit)
  const base = mesh(h,0,kit)
  const mid = mesh(h,1,kit)
  const again = mesh(h,2,kit)
  assert.ok(base.index!.count>0 && mid.index!.count>base.index!.count && near.index!.count>mid.index!.count)
  for (const name of ['position','normal','color','finish','uv','partIndex']) {
    assert.deepEqual(near.attributes[name].array,again.attributes[name].array)
  }
  assert.deepEqual(near.index!.array,again.index!.array)
  assert.ok(mid.attributes.finish.array.includes(F.Lamp))
  assert.ok(near.attributes.finish.array.includes(F.Shiny))
  for (const g of [near,base,mid,again]) g.dispose()
})

test('a compact threshold still fits its steps and the landing matches the real door centre', () => {
  const h = {...sample,x:0,z:0,yaw:0,doorX:-.9,pathX:-.9,front:1.19,porchDepth:1.74,porchWidth:2.2}
  const p = porchPlan(h)!
  assert.equal(p.canopy,'open')
  const g = mesh(h,1)
  const a = g.getAttribute('position')
  const edges: number[] = []
  for(let i=0; i<a.count; ++i) {
    const d = a.getZ(i)-h.d/2
    if (Math.abs(d-p.depth-p.run-.024)<.0001) edges.push(a.getX(i))
    assert.ok(d < h.front-.14)
  }
  assert.ok(Math.abs(Math.min(...edges)-h.pathX+.78)<.0001)
  assert.ok(Math.abs(Math.max(...edges)-h.pathX-.78)<.0001)
  g.dispose()
})

test('real district geometry clears the entry and side lots, stays on the ground section and respects average budgets', () => {
  const kit = new DetailKit()
  const totals = [0,0,0]
  for (const h of houses) {
    const cs = Math.cos(h.yaw), sn = Math.sin(h.yaw)
    for (const level of levels) {
      const g = mesh(h,level,kit)
      const a = g.getAttribute('position'), normal = g.getAttribute('normal'), uv = g.getAttribute('uv')
      const part = g.getAttribute('partIndex')
      totals[level] += g.index!.count/3
      for (let i=0; i<a.count; ++i) {
        const u = a.getX(i)-h.x, v = a.getZ(i)-h.z, y = a.getY(i)
        const x = u*cs-v*sn, z = u*sn+v*cs-h.d/2
        const norm = normal.getX(i)**2+normal.getY(i)**2+normal.getZ(i)**2
        const inside = Math.abs(x-h.doorX)<.56 && y>h.foundation+.05 && y<h.foundation+2.18
        const overWalk = Math.abs(x-h.pathX)<.775 && y>h.foundation+.045 && y<h.foundation+1.96
        if (!(z>=-.0002 && z<=h.porchDepth+1.34 && z<h.front-.15 && Math.abs(x)<h.w*.5 &&
          y>=.128 && y<h.b.sections[0].y1 && part.getX(i)===h.b.sections[0].id &&
          Math.abs(norm-1)<.024 && Number.isFinite(uv.getX(i)+uv.getY(i)) && !inside && !overWalk)) {
          assert.fail(JSON.stringify({home:h.b.id,level,i,x,y,z,norm,inside,overWalk}))
        }
      }
      g.dispose()
    }
  }
  const mean = totals.map(n=>Math.round(n/houses.length))
  console.log({homes:houses.length,meanTrianglesByLayer:mean})
  assert.ok(mean[0]>=10 && mean[0]<=52)
  assert.ok(mean[1]>=200 && mean[1]<=620)
  assert.ok(mean[2]>=850 && mean[2]<=3800)
})
