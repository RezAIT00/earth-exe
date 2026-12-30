import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { CityInfo, MapData, XZ } from '../../src/core/types'
import { prepareCity, signedArea } from '../../src/core/city'
import { fetchMap } from '../../src/systems/geo/index'
import { area, clipPath, clipPolygon, simpleRing, stitch } from '../../src/systems/geo/clip'
import { districtGrid } from '../../src/systems/geo/tiles'

const locations = [
  ['nyc', 40.7095, -74.0113, 1650, 'One World Trade Center', 417, /Brooklyn Bridge/, -950, 0],
  ['chicago', 41.886, -87.626, 1700, 'Willis Tower', 442, /North Michigan Avenue/, 0, -280],
  ['sf', 37.7925, -122.3989, 1600, 'Salesforce Tower', 326, /Oakland Bay Bridge/, 1100, -800],
] as const

function ring(p: XZ[]) {
  assert.ok(p.length >= 3 && Math.abs(signedArea(p)) > .001)
  for (let i = 0; i < p.length; i++) {
    assert.ok(Number.isFinite(p[i][0]+p[i][1]))
    const prev = p[(i+p.length-1)%p.length]
    assert.ok(p[i][0] !== prev[0] || p[i][1] !== prev[1])
  }
}

for (const [id,lat,lon,radius,landmark,height,bridge,x,z] of locations) {
  test(id + ' offline map retains named towers, bridges, land and water', () => {
    const file = new URL('../../public/geo/'+id+'.json', import.meta.url)
    const map: MapData = JSON.parse(readFileSync(file,'utf8'))
    assert.deepEqual([map.id,map.lat,map.lon,map.radius], [id,lat,lon,radius])
    assert.match(map.attribution, /OpenStreetMap contributors.*ODbL/)
    assert.match(map.source!, /opendatacommons.org/)
    assert.ok(map.buildings.length > 2000 && map.roads.length > 800)
    assert.equal(map.buildings.find(b => b.name === landmark)?.height, height)
    assert.ok(map.roads.some(r => r.bridge && bridge.test(r.name ?? '')))
    assert.ok(map.areas.some(a => a.kind === 'park'))
    assert.ok(map.areas.some(a => a.kind === 'water' && a.holes?.length))
    for (const b of map.buildings) {
      ring(b.outline)
      assert.ok(b.height > (b.minHeight ?? 0) && b.height < 950)
    }
    for (const road of map.roads) {
      assert.ok(road.path.length >= 2 && road.width >= 2 && road.width <= 35)
      for (const [u,v] of road.path) assert.ok(Math.max(Math.abs(u),Math.abs(v)) <= radius)
    }
    for (const a of map.areas) {
      ring(a.outline)
      a.holes?.forEach(ring)
    }
    const city = prepareCity(map)
    assert.equal(city.buildings.length, map.buildings.length)
    assert.ok(city.sections.length < 12000)
    assert.ok(!city.waterAt(0,0))
    assert.ok(city.waterAt(x,z))
  })
}

test('tile clipping splits disconnected lobes and converts a clipped hole to a bay', () => {
  const c: XZ[] = [[0,0],[10,0],[10,2],[2,2],[2,8],[10,8],[10,10],[0,10]]
  const lobes = clipPolygon([c], [5,0,10,10])
  assert.equal(lobes.length, 2)
  assert.equal(lobes.reduce((sum,[p])=>sum+area(p),0), 20)
  const outer: XZ[] = [[0,0],[10,0],[10,10],[0,10]]
  const lake: XZ[] = [[2,2],[2,8],[8,8],[8,2]]
  const bay = clipPolygon([outer, lake], [5,0,10,10])
  assert.equal(bay.length, 1)
  assert.equal(bay[0].length, 1)
  assert.equal(area(bay[0][0]), 32)
  assert.equal(clipPolygon([outer, lake], [-1,-1,11,11])[0].length, 2)
})

test('tile lines and footprints share a boundary without duplicate fragments', () => {
  const left: XZ[] = [[0,0],[5,0],[5,10],[0,10]]
  const right: XZ[] = [[5,0],[10,0],[10,10],[5,10]]
  assert.equal(area(stitch(left,right,.4)!),100)
  assert.deepEqual(clipPath([[-2,1],[2,1],[13,1]], [0,0,10,10]), [[[0,1],[2,1],[10,1]]])
  assert.equal(area(simpleRing([[0,0],[5,0],[5,3],[5,0],[10,0],[10,10],[0,10]])),100)
})

test('live query guards honor cancellation, bounds and antimeridian wrap', async () => {
  const city: CityInfo = { id:'test', name:'Test', country:'', lat:0, lon:179.999, radius:900 }
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(fetchMap(city, controller.signal), { name:'AbortError' })
  await assert.rejects(fetchMap({...city, lat:91}, new AbortController().signal), RangeError)
  const grid = districtGrid(city, '/{z}/{x}/{y}')
  assert.ok(grid.tiles.some(t=>t.url.startsWith('/14/0/')))
  assert.ok(grid.tiles.some(t=>t.url.startsWith('/14/16383/')))
})
