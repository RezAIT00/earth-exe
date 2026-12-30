import { Matrix4, Vector3 } from 'three'
import { contains } from '../../core/city'
import { clamp, saturate } from '../../core/math'
import type { Building, Context, Section, XZ } from '../../core/types'
import { Bearing, seat } from './bearing'
import { variation } from './load'

const corner = new Vector3()
const contactVertex = new Vector3()

interface Impact {
  s: Section
  b: Building
  joint: { crown: number, lean: number, house: boolean }
  seed: number
  cx: number
  cz: number
  x: number
  y: number
  z: number
  vx: number
  vz: number
  impact: number
  mass: number
  roll: number
  scatter: number
}

// Vertical extent of the plate along an arbitrary affine row. In particular
// this accounts for the width, not the storey height, on an overturned slab.
function extent(plan: XZ[], s: Section, x: number, y: number, z: number) {
  let lo = Infinity, hi = -Infinity
  for (const a of plan) {
    const u = a[0] * x + a[1] * z
    lo = Math.min(lo, u)
    hi = Math.max(hi, u)
  }
  return hi - lo + Math.abs(y) * (s.y1 - s.y0)
}

// The columns fold in the direction of travel. The broken diaphragm skids,
// racks sideways and wedges on the crushed material at one end. Do this in
// world space, so a rolled frame can also come to rest on its side.
export function landing(p: Impact, end: Matrix4) {
  const { b, s, seed } = p
  const shell = s.plan ?? b.outline
  const e = s.matrix.elements, a = end.copy(s.matrix).elements
  const steel = b.style === 0 || b.style === 4
  const brittle = b.style === 1 || b.style === 2
  const energy = saturate(p.impact / 54)
  const direction = Math.atan2(p.vz, p.vx)
  const twist = 0.21 * p.scatter + (variation(seed ^ 215) - 0.5) * 0.23
  const c = Math.cos(twist), t = Math.sin(twist)
  const span = Math.max(extent(shell, s, e[0], e[4], e[8]), extent(shell, s, e[2], e[6], e[10]))
  const size = Math.min(1, 42 / Math.max(1, span)) * (1 - 0.12 * energy)
  const across = size * (0.46 + variation(seed ^ 819) * 0.33)
  const along = size * (0.54 + variation(seed ^ 257) * 0.26)
  const rake = (p.joint.house ? .36 : .095 + .22 * energy) * size
  const grade = direction + p.roll * (p.joint.lean ? 2.78 : 2.15)
  const tilt = (0.065 + 0.103 * variation(seed ^ 7291)) * (p.joint.house ? 1.38 : brittle ? 0.81 : 1)
  const slopeX = Math.cos(grade) * tilt, slopeZ = Math.sin(grade) * tilt
  const depth = extent(shell, s, e[1], e[5], e[9])
  // Lower storeys of a tall frame can telescope almost in place. The
  // weight still coming down above them crushes columns even when their
  // own short drop contributed little kinetic energy.
  const overburden = saturate((p.joint.crown - s.y1 - 48) / 175) * (1 - energy)
  const thickness = (1 - .48 * overburden) * Math.min(0.38,
    (steel ? 0.236 : brittle ? 0.17 : 0.213) * (1.05 + 0.26 * p.roll - 0.36 * energy) + 0.04)
  const reach = Math.min(1, 42 / Math.max(1, depth))
  for (let i = 0; i < 12; i += 4) {
    a[i] = across * c * e[i] - along * t * e[i + 2] + rake * Math.cos(direction) * e[i + 1]
    a[i + 2] = along * c * e[i + 2] + across * t * e[i] + rake * Math.sin(direction) * e[i + 1]
    a[i + 1] = thickness * reach * e[i + 1] - slopeX * a[i] - slopeZ * a[i + 2]
  }

  // A nearly horizontal diaphragm bears along its face. Dissipate most
  // of the incoming roll, retaining a crooked wedge on the broken frame.
  // Subtracting a plane preserves volume, even for an overturned storey.
  const face = a[0] * a[10] - a[2] * a[8]
  const flat = saturate((Math.abs(face) / Math.max(.001, across * along) - .42) / .42)
  if (flat > 0) {
    const k = flat * thickness * reach * .84 / face
    const dx = k * (e[1] * a[10] - e[9] * a[2])
    const dz = k * (e[9] * a[0] - e[1] * a[8])
    for (let i = 0; i < 12; i += 4) a[i + 1] -= dx * a[i] + dz * a[i + 2]
  }
  const rise = extent(shell, s, a[1], a[5], a[9])
  const height = Math.min(5.85, (s.y1 - s.y0) * (0.14 + 0.139 * variation(seed ^ 882))
    + 1.55 - .94 * energy)
  const scale = Math.min(1, height / Math.max(0.01, rise),
    0.174 / Math.max(0.001, end.determinant()))
  a[1] *= scale
  a[5] *= scale
  a[9] *= scale
  // The original section centre must remain the pivot, including at offsets of
  // kilometres from the origin. Friction dissipates the remaining lateral speed.
  const speed = Math.hypot(p.vx, p.vz)
  const slip = clamp(speed * .21 / p.mass, 0, Math.min(4.3, span * .14))
  // One edge digs in before the other. A fast, broad floor plate can skid
  // crosswise on impact. Avoid projecting every storey onto the same line.
  const skid = Math.min(span * .21, 11) * saturate(speed / 18 + (p.joint.lean ? .49 * energy : 0)) * energy *
    (.61 * p.scatter + .39 * p.roll)
  const mid = (s.y0 + s.y1) / 2
  a[12] = p.x + Math.cos(direction) * slip - Math.sin(direction) * skid - a[0] * p.cx - a[4] * mid - a[8] * p.cz
  a[13] = p.y - a[1] * p.cx - a[5] * mid - a[9] * p.cz
  a[14] = p.z + Math.sin(direction) * slip + Math.cos(direction) * skid - a[2] * p.cx - a[6] * mid - a[10] * p.cz
  return new Bearing(s, shell, end)
}

const samples = new Float64Array(32 * 4)
const slopeLimit = .27

// If the lowest corner clears a rigid parapet but the mass is still over
// the roof, the slab rolls onto its broad face. A steeper slab can instead
// come to rest along a supported edge of its transformed prism.
export function roofSeat(pad: Bearing, ledge: Bearing, end: Matrix4, witness: Vector3) {
  const lift = seat(pad, ledge, witness, true)
  if (lift === undefined) return
  const e = end.elements
  const y = e[5] < 0 ? pad.section.y1 : pad.section.y0
  let inside = false
  for (const v of pad.plan) {
    corner.set(v[0], y, v[1]).applyMatrix4(end)
    if (!contains(corner.x, corner.z, ledge.plan)) continue
    if (corner.y - pad.minY < 1e-5) {
      witness.set(corner.x, ledge.maxY, corner.z)
      return ledge.maxY - pad.minY
    }
    if (!inside) {
      inside = true
      contactVertex.copy(corner)
    }
  }
  const area = e[0] * e[10] - e[2] * e[8]
  if (inside && Math.abs(area) > 1e-6) {
    const dx = (e[2] * e[9] - e[1] * e[10]) / area
    const dz = (e[8] * e[1] - e[0] * e[9]) / area
    if (dx * dx + dz * dz < .16) {
      pad.incline(end, dx, dz)
      witness.set(contactVertex.x, ledge.maxY, contactVertex.z)
      return ledge.maxY - pad.minY
    }
  }
  return lift
}

function ground(ctx: Context, x: number, z: number) {
  return ctx.groundDamage?.(x,z) ?? ctx.soilHeight?.(x,z) ?? (ctx.city.waterAt(x,z) ? -1.8 : .12)
}

// Take at most 14 boundary samples plus intervening edge points, the
// lowest vertex, and the actual underside beneath the mass centre.
export function terrainLift(ctx: Context, pad: Bearing, m: Matrix4, witness: Vector3,
  fit = false, recontact = false) {
  const points = pad.plan, e = m.elements
  const y = e[5] < 0 ? pad.section.y1 : pad.section.y0
  const stride = Math.ceil(points.length / 14)
  let lowest = 0, low = Infinity, count = 0
  let min = Infinity, max = -Infinity
  function sample(x: number, y: number, z: number) {
    const level = ground(ctx, x, z)
    min = Math.min(min, level)
    max = Math.max(max, level)
    samples[count++] = x
    samples[count++] = z
    samples[count++] = level
    samples[count++] = level - y
  }
  for (let i = 0; i < points.length; i++) {
    const a = points[i], level = e[1] * a[0] + e[9] * a[1]
    if (level < low) { low = level; lowest = i }
    if (i % stride) continue
    corner.set(a[0], y, a[1]).applyMatrix4(m)
    sample(corner.x, corner.y, corner.z)
    if (stride === 1 && (ctx.groundDamage || ctx.soilHeight)) {
      const b = points[(i + 1) % points.length]
      corner.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2).applyMatrix4(m)
      sample(corner.x, corner.y, corner.z)
    }
  }
  if (lowest % stride) {
    const a = points[lowest]
    corner.set(a[0], y, a[1]).applyMatrix4(m)
    sample(corner.x, corner.y, corner.z)
  }
  if (ctx.groundDamage || ctx.soilHeight) {
    const middle = pad.surface(pad.cx, pad.cz, true)
    if (middle !== undefined) sample(pad.cx, middle, pad.cz)
  }

  // Fit the remaining clearance, rather than the absolute gradient, so
  // hitting the same crater twice cannot keep adding the slope to the pose.
  let dx = 0, dz = 0
  if (fit && (recontact || max - min > .09)) {
    let mx = 0, mz = 0, xx = 0, zz = 0, xz = 0, xy = 0, zy = 0
    for (let i = 0; i < count; i += 4) {
      mx += samples[i]
      mz += samples[i + 1]
    }
    mx *= 4 / count
    mz *= 4 / count
    for (let i = 0; i < count; i += 4) {
      const x = samples[i] - mx, z = samples[i + 1] - mz
      xx += x*x
      zz += z*z
      xz += x*z
      xy += x*samples[i + 3]
      zy += z*samples[i + 3]
    }
    const det = xx * zz - xz * xz
    if (det > .001) {
      dx = (xy * zz - zy * xz) / det
      dz = (zy * xx - xy * xz) / det
      const scale = Math.min(.88, slopeLimit / Math.max(.001, Math.hypot(dx,dz)))
      dx *= scale
      dz *= scale
      // An isolated high point on a crater rim can hold the whole mean
      // plane in the air. Rock about that contact until an opposing point
      // catches the underside. Reuse the sampled gaps, with no new probes.
      if (max - min > .35) for (let pass = 0; pass < 3; pass++) {
        let high = -Infinity, ax = 0, az = 0
        for (let i = 0; i < count; i += 4) {
          const x = samples[i] - pad.cx, z = samples[i + 1] - pad.cz
          const gap = samples[i + 3] - x * dx - z * dz
          if (gap > high) { high = gap; ax = x; az = z }
        }
        const arm = Math.hypot(ax, az)
        if (arm < .15) break
        ax /= arm
        az /= arm
        // Distance along this tilt direction to the circle of allowed slopes.
        const dot = ax * dx + az * dz
        let step = Math.sqrt(Math.max(0, dot * dot + slopeLimit ** 2 - dx * dx - dz * dz)) - dot
        for (let i = 0; i < count; i += 4) {
          const x = samples[i] - pad.cx, z = samples[i + 1] - pad.cz
          const projection = x * ax + z * az
          if (projection >= 0) continue
          const gap = samples[i + 3] - x * dx - z * dz
          step = Math.min(step, (high - gap) / (arm - projection))
        }
        if (step < .0001) break
        dx += step * ax
        dz += step * az
      }
      pad.incline(m, dx, dz)
    }
  }
  let lift = -Infinity
  for (let i = 0; i < count; i += 4) {
    const x = samples[i], z = samples[i + 1]
    const gap = samples[i + 3] - dx * (x - pad.cx) - dz * (z - pad.cz)
    if (gap > lift) {
      lift = gap
      witness.set(x, samples[i + 2], z)
    }
  }
  return lift
}
