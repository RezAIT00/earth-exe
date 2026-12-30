import { Frustum, Matrix4, Sphere } from 'three'
import { contains } from '../../../core/city'
import { rng, saturate } from '../../../core/math'
import type { Context, Disaster, Frame, System } from '../../../core/types'
import { batches } from './batches'
import { along, bearing, count, strike, surface, sweepSpeed, type Surface } from './track'

interface Drop {
  x: number
  z: number
  site: Surface
  seed: number
  mass: number
  kind: number
  time: number
  hop: number
  range: number
  coating: boolean
}

interface Cell {
  d: Disaster
  dx: number
  dz: number
  tops: number
  start: number
  age: number
  visible: boolean
  major: Drop[]
  minor: Drop[]
}

function makeDrop(ctx: Context, cell: Cell, x: number, z: number, mass: number, kind: number,
  seed: number, time: number, site: Surface): Drop {
  const random = rng(seed ^ 0x1cea01)
  const hop = site.water ? 0 : .34 + .295 * kind + .37 * random()
  let range = hop * (4.1 + random() * 4.7 + kind * 1.9)
  let coating = !site.water
  if (site.roof) {
    const plan = site.roof.plan ?? ctx.city.buildings[site.roof.buildingId].outline
    // Don't paint an elevated crust past a roof edge. Shorten the rebound
    // across narrow parapets and leave only loose airborne fragments there.
    while (range > .25 && !contains(x + cell.dx * range, z + cell.dz * range, plan)) range *= .5
    for (let j = 0; j < 8 && coating; ++j) {
      const a = j * Math.PI / 4, r = mass * 1.9
      const u = x + Math.cos(a) * r, v = z + Math.sin(a) * r
      coating = contains(u, v, plan) && contains(u + cell.dx * range, v + cell.dz * range, plan)
    }
  }
  return { x, z, mass, kind, seed, time, site, hop, range, coating }
}

function start(ctx: Context, d: Disaster, now: number): Cell {
  const { dx, dz } = bearing(d)
  let tops = 235 + d.radius * .59
  for (const b of ctx.city.nearby(d.ox, d.oz, d.radius)) tops = Math.max(tops, b.height + 184)
  const cell: Cell = { d, dx, dz, start: now - d.age, age: d.age, visible: false, tops, major: [], minor: [] }
  for (let i = 0; i < count; ++i) {
    const { tick, hit, giant, size, site } = strike(ctx, d, i)
    cell.major.push(makeDrop(ctx, cell, hit.x, hit.z, size, giant ? 2 : 1, hit.seed, tick / 60, site))
  }
  return cell
}

// The minor fall is indexed by landing time. Sample a column only when
// it comes into view, then reuse the same contact for bounce and melt.
function small(ctx: Context, cell: Cell, i: number, density: number) {
  const { d, dx, dz } = cell
  const seed = (d.seed ^ Math.imul(i + 1, 0x41c64e6d)) >>> 0, random = rng(seed)
  const time = .34 + (i + random()) / density
  const azimuth = random() * 2 * Math.PI, r = Math.sqrt(random()) * d.radius
  const u = along(d, time) + .29 * r * Math.cos(azimuth), v = .49 * r * Math.sin(azimuth)
  const x = d.ox + u * dx - v * dz, z = d.oz + u * dz + v * dx
  const size = (.115 + .79 * random() ** 2.6) * Math.sqrt(d.radius / 163)
  return makeDrop(ctx, cell, x, z, size, 0, seed, time, surface(ctx, x, z))
}

const melt = 23
function cover(age: number, t: number, duration: number) {
  return saturate((melt - t) / 7) * saturate((duration + 14 - age) / 5)
}

export default function create(ctx: Context): System {
  const low = ctx.mobile || ctx.tier === 'low'
  const draw = batches(low), u = draw.uniforms
  const cells = new Map<number, Cell>()
  const frustum = new Frustum(), matrix = new Matrix4(), bounds = new Sphere()
  const density = low ? 53 : 146
  let height = ctx.canvas?.height || 800, disposed = false
  ctx.root.add(draw.root)

  // At street scale the crust needs relief. Let a subset of the broken
  // ice settle into the patch, anchored in world space as the eye moves.
  function fragments(cell: Cell, p: Drop) {
    const t = cell.age - p.time
    if (!p.coating || t < 0 || t >= melt || (p.site.roof && p.site.roof.phase !== 'intact')) return
    const eye = ctx.camera.position
    const dx = eye.x - p.x, dz = eye.z - p.z, dy = eye.y - p.site.y
    const distance2 = dx * dx + dz * dz + dy * dy
    if (distance2 > 180 ** 2) return
    const fade = cover(cell.age, t, cell.d.duration) * saturate((180 - Math.sqrt(distance2)) / 82)
    const seed = (p.seed & 65535) / 65536
    const pieces = low ? 11 : 25
    for (let i = 0; i < pieces; ++i) {
      const second = i % 3 !== 0
      const arc = seed * 12 + i * 2.39996
      const f = (i * .61803 + seed) % 1
      const age = t - (second ? p.hop : 0) - .12 - .63 * f
      if (age < 0) continue
      const distance = p.mass * (.27 + 1.31 * f)
      const run = second ? p.range : 0
      const x = p.x + cell.dx * run + Math.cos(arc) * distance
      const z = p.z + cell.dz * run + Math.sin(arc) * distance
      const size = p.mass * (.028 + .092 * (1 - f) ** 2)
      draw.body.add(x, p.site.y + .042, z, size, cell.dx, cell.dz, 0, f,
        0, 0, fade * saturate(age * 9), -1)
    }
  }

  function drawDrop(cell: Cell, p: Drop, crust: boolean, spray: boolean) {
    const { age, dx, dz } = cell
    // The director multiplies by 1/60. Absorb the sub-tick rounding
    // difference from division by 60 before testing the contact boundary.
    const t = Math.abs(age - p.time) < 1e-7 ? 0 : age - p.time
    if (t < -2.25 || t >= melt) return
    if (t < 0 && p.site.roof && p.site.roof.phase !== 'intact') {
      p.site = surface(ctx, p.x, p.z)
      p.coating = !p.site.water && !p.site.roof
    }
    const { x, z, mass, site, kind } = p
    const lost = site.roof && site.roof.phase !== 'intact'
    const hop = lost || site.water ? 0 : p.hop
    const range = hop ? p.range : 0
    const y = site.y, seed = (p.seed & 65535) / 65536
    if (t < hop) {
      const fade = saturate((t + 2.25) * 1.77) * saturate(age * 2.4)
      draw.body.add(x, y, z, mass, dx, dz, t, seed, hop, range, fade, kind)
    }
    if (spray && t >= 0 && t < hop + 1.54) {
      draw.spray.add(x, y, z, mass, dx, dz, t, seed, hop, range, kind ? 1 : .83, kind)
    }
    if (crust && p.coating && !lost && t > -.22) {
      const fade = cover(age, t, cell.d.duration)
      draw.slush.add(x, y, z, mass, dx, dz, t, seed, hop, range, fade, kind)
    }
  }

  function update(frame: Frame) {
    if (disposed) return
    for (const d of frame.disasters) if (d.type === 'hail') {
      const cell = cells.get(d.id)
      if (!cell || cell.d !== d) cells.set(d.id, start(ctx, d, frame.time))
      else cell.start = frame.time - d.age
    }
    if (!cells.size || frame.mode === 'globe') {
      draw.root.visible = false
      return
    }
    const camera = ctx.camera
    camera.updateWorldMatrix(true, false)
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    u.focal.value = Math.max(1, height * .5 * camera.projectionMatrix.elements[5])
    u.sun.value.copy(frame.sun)
    u.day.value = frame.daylight
    u.storm.value = frame.storm ?? 0
    u.motion.value = frame.reducedMotion ? .29 : 1

    let live = 0
    for (const [id, cell] of cells) {
      const { d, tops } = cell
      const age = cell.age = frame.time - cell.start
      // Keep recent deposits after the director releases the storm slot.
      if (age >= d.duration + 14 || (cells.size > 16 && age >= d.duration)) {
        cells.delete(id)
        continue
      }
      bounds.center.set(d.ox, tops * .5, d.oz)
      bounds.radius = Math.hypot(d.radius * 1.94 + .25 * tops, tops * .5)
      cell.visible = frustum.intersectsSphere(bounds)
      if (cell.visible && age < d.duration) ++live
    }
    const stride = Math.max(1, Math.ceil(live * .55))
    for (const cell of cells.values()) {
      if (!cell.visible) continue
      const { d, age, dx, dz, tops } = cell
      const remaining = d.duration - age
      if (remaining > 0) {
        const a = along(d, age), seed = (d.seed & 65535) / 65536
        const cx = d.ox + a * dx, cz = d.oz + a * dz
        const fade = saturate(age / .84) * saturate(remaining / 1.35)
        const strength = Math.sqrt(d.strength) * (low ? 1.27 : 1)
        const speed = Math.abs(a) < d.radius * .64 ? d.radius * sweepSpeed : 0
        draw.curtain.add(d.ox, tops, d.oz, d.radius, dx, dz, age, seed, cx, cz, fade * strength, speed)
        draw.sleet.add(d.ox, tops, d.oz, d.radius, dx, dz, age, seed, cx, cz, fade, speed)
      }
      for (const p of cell.major) drawDrop(cell, p, true, true)
    }
    // Reserve the first instances for every damaging strike, even if an
    // older overlapping cell still has hundreds of melting deposits.
    for (const cell of cells.values()) {
      if (!cell.visible) continue
      const { age } = cell
      const end = Math.min(Math.floor(density * 9.35), Math.ceil((age + 2.25 - .34) * density))
      for (let i = 0; i < end; ++i) {
        const crust = i % 9 === 0, spray = i % (4 * stride) === 0
        if (i % stride !== 0 && !crust) continue
        if (!crust && i < (age - (spray ? 2.3 : .72) - .34) * density - 1) continue
        const p = cell.minor[i] ??= small(ctx, cell, i, density)
        drawDrop(cell, p, crust, spray)
      }
    }
    if (cells.size <= 2) for (const cell of cells.values()) {
      if (cell.visible) for (const p of cell.major) fragments(cell, p)
    }
    draw.commit(live)
  }

  return {
    update,
    resize(_w, h, ratio) { height = h * ratio },
    onEvent(event) {
      if (event.kind === 'hit' && event.hit.type === 'hail') {
        // The actual hit wins if another disaster removed support during
        // the final fixed steps between two displayed frames.
        const hit = event.hit
        for (const cell of cells.values()) {
          const p = cell.major.find(drop => drop.seed === hit.seed)
          if (p) p.site.y = hit.y
        }
      }
      if (event.kind === 'ui' && event.action === 'reset') {
        cells.clear()
        draw.commit(0)
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      cells.clear()
      draw.dispose()
    },
  }
}
