import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Group, PerspectiveCamera, type InstancedMesh } from 'three'
import { prepareCity } from '../../src/core/city'
import { evacuationRoute } from '../../src/core/escape'
import type { Context, MapData, XZ } from '../../src/core/types'
import { Residents } from '../../src/systems/crowds/people'
import { crowdRenderer } from '../../src/systems/crowds/render'

// No browser, renderer or timers required. Timing here measures CPU work in
// Node only. Run after exporting the district fixtures.
for (const id of ['nyc', 'chicago', 'sf']) {
  const map: MapData = JSON.parse(readFileSync('public/geo/' + id + '.json', 'utf8'))
  const city = prepareCity(map), route = evacuationRoute(city)
  assert.ok(route)
  for (const tier of ['high', 'low']) {
    const camera = new PerspectiveCamera(64, 1.6, .15, 14000)
    const ctx = { root: new Group(), city, tier, camera, frame: { mode: 'street', disasters: [] },
      waterHeight: () => -1.8 } as unknown as Context
    const [x, z]: XZ = route.points[0]
    const [ex, ez]: XZ = route.points[route.marks[0]]
    camera.position.set(x, 1.7, z)
    camera.lookAt(ex, 1.7, ez)
    const begin = performance.now()
    const residents = new Residents(ctx)
    const view = crowdRenderer(ctx, residents)
    const startup = performance.now() - begin
    const initial = residents.available
    assert.ok(initial <= (tier === 'high' ? 8500 : 4800))
    const park = residents.people.filter(p => p.path.park).length
    assert.ok(park > 0 && park < initial)
    const samples: number[] = [], near = residents.within(x, z, 60, false)
    const peaks = [0, 0, 0, 0]
    let invalid = 0
    for (let i = 0; i < 1200; i++) {
      if (i === 600) {
        ctx.frame.mode = 'orbit'
        camera.position.set(0, 300, 0)
        camera.lookAt(0, 0, 0)
        camera.fov = 48
        camera.updateProjectionMatrix()
      }
      const start = performance.now()
      residents.step(1 / 60)
      view.draw(ctx.frame)
      samples.push(performance.now() - start)
      const meshes = ctx.root.children[0].children as InstancedMesh[]
      for (let j = 0; j < meshes.length; j++) peaks[j] = Math.max(peaks[j], meshes[j].count)
      if (!(i % 60)) {
        for (const p of residents.people) if (city.waterAt(p.x, p.z) || city.at(p.x, p.z, 1)) invalid++
      }
    }
    samples.sort((a, b) => a - b)
    const rescue: number[] = route.marks.map(k => {
      const [px, pz] = route.points[k]
      const count = residents.within(px, pz, 92, true)
      assert.equal(residents.within(px, pz, 92, true), 0)
      return count
    })
    assert.ok(rescue.every(n => n > 0))
    assert.equal(residents.available + residents.evacuated, initial)
    residents.reset()
    assert.equal(residents.available, initial)
    assert.equal(residents.within(x, z, 60, false), near)
    view.dispose()
    assert.equal(ctx.root.children.length, 0)
    console.log({ id, tier, initial, park, near, invalid, rescue, peaks, startup: +startup.toFixed(2),
      median: +samples[600].toFixed(3), p95: +samples[1140].toFixed(3) })
    assert.equal(invalid, 0)
  }
}
