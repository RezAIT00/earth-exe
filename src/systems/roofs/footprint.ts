import type { Building, XZ } from '../../core/types'

export interface Deck {
  x: number
  z: number
  width: number
  depth: number
  yaw: number
  // Difference between the fitted edge and the facade, for wall brackets.
  gap: number
  court?: boolean
}

function distance(a: XZ, b: XZ) {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

/** Fit the long axis to the measured lot. Map OBBs are only broad-phase bounds. */
export function fitDeck(b: Building, outline=b.outline): Deck | undefined {
  if (b.landmark || !b.sections.length) return
  const corners: XZ[] = []
  for (const p of outline) {
    if (!Number.isFinite(p[0] + p[1])) return
    if (!corners.length || distance(corners[corners.length - 1], p) > .01) corners.push(p)
  }
  if (corners.length && distance(corners[0], corners[corners.length - 1]) < .01) corners.pop()

  // Strip redundant survey points on straight walls, preserving real notches.
  for (let i = corners.length - 1; i >= 0 && corners.length > 4; --i) {
    const n = corners.length
    const a = corners[(i + n - 1) % n], b = corners[i], c = corners[(i + 1) % n]
    const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]
    if (ux * vx + uz * vz > 0 && Math.abs(ux * vz - uz * vx) < .035 * distance(a, c))
      corners.splice(i, 1)
  }
  if (corners.length !== 4) return

  let longest = 0, yaw = 0
  for (let i = 0; i < 4; i++) {
    const a = corners[i], p = corners[(i + 1) % 4]
    const length = distance(a, p)
    let angle = Math.atan2(a[1] - p[1], p[0] - a[0])
    if (angle < 0) angle += Math.PI
    if (angle >= Math.PI) angle -= Math.PI
    if (length > longest + 1e-6 || (Math.abs(length - longest) < 1e-6 && angle < yaw)) {
      longest = length
      yaw = angle
    }
  }
  const c = Math.cos(yaw), s = Math.sin(yaw)
  let l = Infinity, r = -Infinity, f = Infinity, k = -Infinity
  for (const p of corners) {
    const x = p[0] * c - p[1] * s, z = p[0] * s + p[1] * c
    l = Math.min(l, x)
    r = Math.max(r, x)
    f = Math.min(f, z)
    k = Math.max(k, z)
  }
  const w = r - l, d = k - f
  if (Math.min(w, d) < 1 || !Number.isFinite(w + d)) return
  const x = (l + r) * .5 * c + (f + k) * .5 * s
  const z = (f + k) * .5 * c - (l + r) * .5 * s

  // Inscribe the rectangle in every wall half-plane. A large correction,
  // concavity, or a reversed edge indicates an irregular footprint.
  let scale = 1, winding = 0
  for (let i = 0; i < 4; i++) {
    const a = corners[i], p = corners[(i + 1) % 4]
    const nx = p[1] - a[1], nz = a[0] - p[0]
    const offset = (a[0] - x) * nx + (a[1] - z) * nz
    if (i && offset * winding <= 0) return
    winding = Math.sign(offset)
    const reach = Math.abs(c * nx - s * nz) * w + Math.abs(s * nx + c * nz) * d
    scale = Math.min(scale, 2 * Math.abs(offset) / reach)
  }
  if (!(scale >= .96)) return
  return {
    x, z, yaw, width: w * scale - .12, depth: d * scale - .12,
    gap: (1 - scale) * d * .5 + .06,
  }
}
