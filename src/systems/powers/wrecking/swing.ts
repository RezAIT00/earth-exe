import type { City, Disaster } from '../../../core/types'
import { clamp, lerp } from '../../../core/math'

// Length in ball radii, measured from the trunnion to the centre of mass.
export const LENGTH = 5.48
const CONTACT = -.195
const CRUSH = 11
export const BLOWS = [77, 218, 334] as const
const apex = [0, 161, 287, 411]

// Integrate the free arc once in pendulum time (sqrt(L/g) seconds per unit).
// Velocity Verlet conserves the drop energy up to O(h²), even at large angles.
// A powered winch changes the time scale at rest on each successive return.
function arc(amplitude: number) {
  const h = 1 / 256
  let angle = -amplitude, speed = 0
  const table = [angle]
  while (angle < CONTACT) {
    speed -= .5 * h * Math.sin(angle)
    angle += h * speed
    speed -= .5 * h * Math.sin(angle)
    table.push(angle)
  }
  const span = table.length - 1 - (angle - CONTACT) / (angle - table[table.length - 2])
  return {
    slope: span * h * Math.sqrt(2 * (Math.cos(CONTACT) - Math.cos(amplitude))),
    angle(u: number) {
      const i = span * clamp(u, 0, 1), j = Math.floor(i)
      return lerp(table[j], table[j + 1] ?? CONTACT, i - j)
    }
  }
}
const arcs = [1.03, .86, .785, .64].map(arc)

export function swingAngle(tick: number) {
  for (let i = 0; i < BLOWS.length; i++) {
    const elapsed = tick - BLOWS[i]
    const inbound = BLOWS[i] - apex[i]
    const outbound = apex[i + 1] - BLOWS[i] - CRUSH
    if (elapsed < 0) return arcs[i].angle(1 + elapsed / inbound)
    if (elapsed < CRUSH) {
      // Hermite continuation through the yielding wall. Match both incoming
      // and rebound velocities, crossing the contact plane only once each way.
      const u = elapsed / CRUSH
      return CONTACT + CRUSH * u * (1 - u) * lerp(arcs[i].slope / inbound, arcs[i + 1].slope / outbound, u)
    }
    if (tick <= apex[i + 1]) return arcs[i + 1].angle((apex[i + 1] - tick) / outbound)
  }
  return arcs[3].angle(0)
}

// Only the immutable footprint is used. The first blow can already have
// dislodged an entire section before the next displayed frame.
export function target(d: Pick<Disaster,'radius'|'dx'|'dz'|'ox'|'oz'|'y'|'seed'>, city: City) {
  const r = .60 * d.radius
  let nx = d.dx, nz = d.dz, closest = .04, roof = d.y <= .01
  if (!roof) for (const b of city?.nearby?.(d.ox, d.oz, 1) ?? []) {
    for (const section of b.sections) {
      if (d.y < section.y0 - .01 || d.y > section.y1 + .01) continue
      const p = section.plan ?? b.outline
      let inside = false
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const [x, z] = p[j], [x1, z1] = p[i]
        const a = x1 - x, b = z1 - z, u = d.ox - x, v = d.oz - z
        if ((z > d.oz) !== (z1 > d.oz) && u < a * v / b) inside = !inside
        const length = Math.hypot(a, b)
        if (length < 1e-5) continue
        const t = clamp((u * a + v * b) / (length * length), 0, 1)
        const distance = Math.hypot(u - a * t, v - b * t)
        if (distance >= closest) continue
        const sign = b * d.dx - a * d.dz > 0 ? 1 : -1
        closest = distance
        nx = sign * b / length
        nz = -sign * a / length
      }
      if (inside && Math.abs(section.y1 - d.y) < .01) roof = true
    }
  }
  // Come in obliquely so the falling arc reads across the screen. Bias
  // towards the wall normal on a grazing pick, avoiding a back-side hit.
  const yaw = Math.atan2(d.dx, d.dz)
  const offset = Math.atan2(nx * d.dz - nz * d.dx, nx * d.dx + nz * d.dz)
  const side = Math.abs(offset) > .06 ? Math.sign(offset) : (d.seed & 1 ? 1 : -1)
  const heading = yaw + side * Math.max(.66, Math.abs(offset) * .69)
  const dx = Math.sin(heading), dz = Math.cos(heading)
  const up = roof && closest > .001 ? 1 : Math.max(0, 1 - d.y / r)
  const lateral = Math.sqrt(1 - up * up)
  const lead = LENGTH * Math.sin(CONTACT)
  return {
    r, heading, dx, dz, nx, nz, up,
    px: d.ox - r * (nx * lateral + dx * lead),
    py: d.y + r * (up + LENGTH * Math.cos(CONTACT)),
    pz: d.oz - r * (nz * lateral + dz * lead)
  }
}

export type Target = ReturnType<typeof target>
