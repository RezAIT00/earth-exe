import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Orbit, radial, wrap } from '../../src/systems/globe/orbit.ts'

const near = (a: number, b: number, tolerance = 1e-6) =>
  assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`)

test('Greenwich, east, north and the antimeridian have the expected world axes', () => {
  const p = new Vector3()
  near(radial(p, 0, 0).z, 1)
  near(radial(p, 0, 90).x, 1)
  near(radial(p, 90, -135).y, 1)
  near(radial(p, 0, 180).z, -1)
  assert.equal(wrap(-181), 179)
  assert.equal(wrap(540), -180)
})

test('all camera positions keep the selected city centered and reject the back hemisphere', () => {
  const orbit = new Orbit()
  for (const [width, height] of [[1680, 945], [390, 844], [900, 900]]) {
    orbit.resize(width, height)
    for (const [lat, lon] of [[40.7095, -74.0113], [41.886, -87.626], [37.7925, -122.3989],
      [-34, 151], [0, 179.99], [-89.99, -179.99], [90, 21], [-90, -16]]) {
      orbit.focus(lat, lon, true)
      for (let step = 0; step <= 20; step++) {
        orbit.zoomToCity(step / 20)
        const p = orbit.project(lat, lon)
        near(p.x, width / 2)
        near(p.y, height / 2)
        assert.equal(p.visible, true)
        assert.equal(orbit.project(-lat, lon + 180).visible, false)
        const picked = orbit.pick(p.x, p.y)
        assert.ok(picked)
        near(picked.lat, lat, .00002)
        if (Math.abs(lat) < 90) near(wrap(picked.lon - lon), 0)
      }
    }
  }
})

test('ray picks and projection agree through the tilted horizon, on desktop and mobile', () => {
  const orbit = new Orbit()
  let hits = 0, misses = 0
  for (const [w, h] of [[1600, 900], [375, 812]]) {
    orbit.resize(w, h)
    for (const [lat, lon] of [[0, 179], [75, -112], [40.7, -74]]) {
      orbit.focus(lat, lon, true)
      for (const t of [0, .2, .5, .85, 1]) {
        orbit.zoomToCity(t)
        for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) {
          const x = w * i / 24, y = h * j / 24
          const point = orbit.pick(x, y)
          if (!point) { misses++; continue }
          hits++
          const p = orbit.project(point.lat, point.lon)
          assert.ok(p.visible)
          near(p.x, x)
          near(p.y, y)
        }
      }
    }
  }
  assert.ok(hits > 5000 && misses > 1500)
})

test('horizon culling is perspective-correct and viewport clipping applies after zoom', () => {
  const orbit = new Orbit()
  orbit.resize(1200, 800)
  orbit.focus(0, 0, true)
  const angle = Math.acos(1 / orbit.camera.position.length()) * 180 / Math.PI
  assert.ok(orbit.project(0, angle - .001).visible)
  assert.ok(!orbit.project(0, angle + .001).visible)
  near(orbit.project(0, angle).x - 600, .437 * 800)
  assert.equal(orbit.pick(0, 0), null)
  assert.ok(orbit.project(1, 0).y < 400)
  assert.ok(orbit.project(0, 1).x > 600)
  orbit.zoomToCity(1)
  assert.ok(!orbit.project(0, 40).visible)
})

test('animated focus follows the short arc across the date line', () => {
  const orbit = new Orbit()
  orbit.resize(900, 900)
  orbit.focus(30, 179, true)
  orbit.focus(32, -179)
  for (let step = 0; step < 150; step++) {
    orbit.advance(1 / 60, false)
    assert.ok(Math.abs(orbit.lon) >= 179 - 1e-6)
  }
  near(orbit.lon, -179)
  near(orbit.lat, 32)
})

test('drag follows the grabbed surface point and inertia is independent of frame rate', () => {
  const orbit = new Orbit()
  orbit.resize(1280, 850)
  orbit.focus(44, 175, true)
  const place = orbit.pick(722, 393)!
  orbit.drag(620, 433, -102, 40, .08)
  const after = orbit.project(place.lat, place.lon)
  near(after.x, 620)
  near(after.y, 433)
  const initialLon = orbit.lon
  orbit.advance(.2, true)
  near(orbit.lon, initialLon)
  const other = new Orbit()
  other.resize(1280, 850)
  other.focus(44, 175, true)
  other.drag(620, 433, -102, 40, .08)
  for (let i = 0; i < 60; i++) orbit.advance(1/60, false)
  for (let i = 0; i < 30; i++) other.advance(1/30, false)
  assert.ok(wrap(orbit.lon - initialLon) > 1)
  near(other.lon, orbit.lon)
  near(other.lat, orbit.lat)
})

test('scroll zoom preserves the point beneath a noncentral cursor', () => {
  const orbit = new Orbit()
  orbit.resize(1220, 800)
  const start = orbit.distance
  const point = orbit.pick(725, 349)!
  orbit.zoomBy(1.5, 725, 349)
  for (let i = 0; i < 80; i++) {
    orbit.advance(1/60, false)
    const p = orbit.project(point.lat, point.lon)
    near(p.x, 725)
    near(p.y, 349)
  }
  assert.ok(orbit.distance < start * .3)
})
