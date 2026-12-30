import { hash } from '../../core/math'
import type { Context, Hit } from '../../core/types'
import { burned, impact, ground } from '../streets/fall'
import { layout, type Site } from '../streets/layout'

export const lampY = ground + 7.35
export const arm = 3.09

export interface Fitting {
  site: Site
  x: number
  z: number
  dx: number
  dz: number
  warmth: number
  output: number
  damage: number
  index: number
}

export type Cell = { x: number; z: number; lights: Fitting[] }
const pitch = 64
const key = (x: number, z: number) => x * 65536 + z

/** The streets renderer stops drawing poles around 480 m. Use the same physical
 * layout out to the skyline, including placements rejected near water or walls.
 * Accept the existing placements if the fixture system exposes its site list. */
export function sources(ctx: Context): Site[] {
  return ctx.root.getObjectByName('streets')?.userData.sites ?? layout(ctx.city)
}

export class Circuit {
  readonly cells = new Map<number, Cell>()
  readonly lamps: Fitting[] = []
  readonly signals: Fitting[] = []

  constructor(sites: readonly Site[]) {
    for (const s of sites) {
      if (s.kind !== 'lamp' && s.kind !== 'signal') continue
      const c = Math.cos(s.yaw), v = Math.sin(s.yaw)
      const lamp = s.kind === 'lamp'
      const line = lamp ? this.lamps : this.signals
      const circuit = hash(s.street || (Math.floor(s.x / 111) + '/' + Math.floor(s.z / 111)))
      const section = Math.floor((s.x * c - s.z * v) / 159)
      const retrofitted = ((circuit + section * 139) >>> 0) % 101 < 29
      const tint = ((s.seed >>> 0) % 1171) / 1171
      const source: Fitting = {
        site: s, x: s.x + v * (lamp ? arm : 4.29), z: s.z + c * (lamp ? arm : 4.29),
        dx: v, dz: c, damage: 0, index: line.length,
        warmth: retrofitted ? .04 + .16 * tint : .67 + .33 * tint,
        output: .8 + .38 * (((s.seed >>> 8) % 379) / 379),
      }
      line.push(source)
      const i = Math.floor(s.x / pitch), j = Math.floor(s.z / pitch)
      const id = key(i, j)
      let cell = this.cells.get(id)
      if (!cell) {
        cell = { x: (i + .5) * pitch, z: (j + .5) * pitch, lights: [] }
        this.cells.set(id, cell)
      }
      cell.lights.push(source)
    }
  }

  private visit(x: number, z: number, r: number, apply: (lamp: Fitting) => void) {
    const x0 = Math.floor((x - r) / pitch), x1 = Math.floor((x + r) / pitch)
    const z0 = Math.floor((z - r) / pitch), z1 = Math.floor((z + r) / pitch)
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const cell = this.cells.get(key(i, j))
      if (cell) for (const l of cell.lights) apply(l)
    }
  }

  nearby(x: number, z: number, r: number, apply: (lamp: Fitting) => void) {
    this.visit(x, z, r + 5, apply)
  }

  strike(ctx: Context, h: Hit, cut: (lamp: Fitting) => void) {
    if (!(h.radius > 0 && h.energy > 0) || !Number.isFinite(h.x + h.z + h.y + h.radius)) return
    this.visit(h.x, h.z, Math.min(h.radius, 3 * ctx.city.map.radius), l => {
      if (l.damage >= 1) return
      const s = l.site
      // Exactly the pole's resistance, altitude attenuation and accumulated
      // damage in streets/fall. A removed foot also breaks the circuit.
      l.damage = impact(s, h, l.damage)
      if (burned(s,h) && ctx.groundDamage?.(s.x, s.z) !== undefined) l.damage = 1
      if (l.damage >= 1) cut(l)
    })
  }

  reset(restore: (lamp: Fitting) => void) {
    for (const list of [this.lamps, this.signals]) for (const l of list) {
      if (l.damage >= 1) restore(l)
      l.damage = 0
    }
  }
}
