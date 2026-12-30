import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Box3, PerspectiveCamera, Vector3 } from 'three'
import { prepareCity } from '../../src/core/city'
import { Director, FIXED } from '../../src/core/disasters'
import type { Context, Footprint, Hit, MapData, Tier } from '../../src/core/types'
import { prepareBridges } from '../../src/systems/bridges/sites'
import fracture from '../../src/systems/fracture'
import { prepareLandmarks } from '../../src/systems/landmarks/sites'
import { dryRadius, surfaceHeight, type Basin } from '../../src/systems/scars'

// Same survey, crater profile, camera and action seed as the Manhattan
// reference view. Measure projected bounds independently of Bearing.
function impact(tier: Tier) {
  const map: MapData = JSON.parse(readFileSync(new URL('../../public/geo/nyc.json', import.meta.url), 'utf8'))
  const survey: Record<number, Footprint['steps']> = JSON.parse(
    readFileSync(new URL('../../public/geo/nyc-survey.json', import.meta.url), 'utf8'))
  for (const key in survey) map.buildings[+key].steps = survey[+key]
  prepareBridges(map)
  prepareLandmarks(map)
  const city = prepareCity(map)
  const pending: Hit[] = []
  const camera = new PerspectiveCamera(48, 16/9, .5, 14000)
  camera.position.set(13.286848, 73.299502, 105.538243)
  camera.lookAt(-24, 6, -15)
  camera.updateMatrixWorld()
  let crater: Basin | undefined
  const ctx = {
    city, tier, camera, frame: {time: 0, dt: FIXED, disasters: []},
    emit() {}, shake() {},
    hit(h: Hit) { pending.push(h) },
    groundDamage(x: number, z: number) { return crater && surfaceHeight(crater, x, z) }
  } as unknown as Context
  const system = fracture(ctx), director = new Director(ctx)
  director.trigger(director.plan('meteor', -24, 0, -15, -182, -811, 1.42, 32))
  for (let i = 0; i < 1340; i++) {
    ctx.frame.time += FIXED
    director.step()
    for (const hit of pending.splice(0, 64)) {
      system.onEvent!({kind: 'hit', hit})
      if (hit.type === 'meteor') {
        crater = {...hit, size: dryRadius(city, hit.x, hit.z, hit.radius * .37)}
      }
    }
    system.step!(FIXED)
  }
  assert.ok(city.sections.every(s => s.phase !== 'falling' && s.matrix.elements.every(Number.isFinite)))
  const down = city.buildings.filter(b => b.sections.some(s => s.phase !== 'intact')).length
  assert.ok(down >= 55 && down <= 80, `unexpected district damage ${down}`)
  const tower = city.buildings.find(b => b.name === '4 World Trade Center')!
  const bounds = tower.sections.map(s => {
    assert.equal(s.phase, 'settled')
    const box = new Box3()
    for (const [x, z] of s.plan ?? tower.outline) {
      for (const y of [s.y0, s.y1]) box.expandByPoint(new Vector3(x, y, z).applyMatrix4(s.matrix))
    }
    return box
  })
  const columns = bounds.map(box => box.getCenter(new Vector3()).project(camera).x * 768)
  assert.ok(Math.max(...bounds.map(box => box.max.y)) < 15)
  assert.ok(bounds.filter(box => Math.abs(box.min.y - .12) < .01).length >= 7)
  assert.ok(Math.max(...columns) - Math.min(...columns) > 85)
  system.dispose()
}

for (const tier of ['high', 'low'] as const) {
  test(`Manhattan crater distributes the tower across the rim and street on ${tier} tier`, () => impact(tier))
}
