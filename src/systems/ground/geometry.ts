import { BufferAttribute, BufferGeometry } from 'three'
import type { MapData, XZ } from '../../core/types'
import { groundLayers } from './roads'
import type { Run } from './roads'
import { sweep } from './sweep'
import type { Output, Surface } from './sweep'

export type Family = 'street' | 'paving' | 'masonry'
export type Piece = { family: Family; geometry: BufferGeometry }
const type = { land: 0, walk: 1, plaza: 2, park: 3, sand: 4, industrial: 5, rail: 6, asphalt: 0, water: 0 }
const SOFFIT = -.64

// Persistent storage per vertex: 28 B for paving and roads, 27 B for quay and curb faces.
// No per-vertex Vector3, color or tangent objects. Only vertical faces need explicit normals.
class Batch {
  private n = 0
  private count = 0
  private capacity = 4096
  private xyz = new Float32Array(this.capacity * 3)
  private uv = new Float32Array(this.capacity * 2)
  private tag = new Int16Array(this.capacity * 2)
  private index = new Uint32Array(this.capacity * 2)
  private normal?: Int8Array
  private limits?: Int16Array
  constructor(readonly family: Family) {
    if (family === 'masonry') this.normal = new Int8Array(this.capacity * 3)
    if (family !== 'masonry') this.limits = new Int16Array(this.capacity * 2)
  }

  begin() {
    if (this.n + 4 > this.capacity) {
      this.capacity *= 2
      const xyz = new Float32Array(this.capacity * 3)
      const uv = new Float32Array(this.capacity * 2)
      const tag = new Int16Array(this.capacity * 2)
      const index = new Uint32Array(this.capacity * 2)
      xyz.set(this.xyz)
      uv.set(this.uv)
      tag.set(this.tag)
      index.set(this.index)
      this.xyz = xyz
      this.uv = uv
      this.tag = tag
      this.index = index
      if (this.normal) {
        const array = new Int8Array(this.capacity * 3)
        array.set(this.normal)
        this.normal = array
      }
      if (this.limits) {
        const array = new Int16Array(this.capacity * 2)
        array.set(this.limits)
        this.limits = array
      }
    }
    return this.n
  }

  vertex(p: XZ, y: number, u: number, v: number, half: number, kind: number, nx = 0, ny = 1, nz = 0) {
    const i = this.n++, j = i * 3, k = i * 2
    this.xyz[j] = p[0]
    this.xyz[j + 1] = y
    this.xyz[j + 2] = p[1]
    this.uv[k] = u
    this.uv[k + 1] = v
    this.tag[k] = Math.round(half * 100)
    this.tag[k + 1] = kind
    if (this.normal) {
      this.normal[j] = Math.round(nx * 127)
      this.normal[j + 1] = Math.round(ny * 127)
      this.normal[j + 2] = Math.round(nz * 127)
    }
  }

  flat(f: Surface, p: XZ) {
    const r = f.run
    if (!r) {
      this.vertex(p, f.y, p[0], p[1], 0, type[f.kind])
      return
    }
    const x = p[0] - r.x, z = p[1] - r.z
    const t = z * r.dx - x * r.dz, s = r.s + x * r.dx + z * r.dz
    if (this.limits && (this.family === 'street' || (r.half > 0 && r.mode > 0 && r.mode < 3))) {
      this.limits[this.n * 2] = Math.max(-32768, Math.min(32767, Math.round(r.start * 8)))
      this.limits[this.n * 2 + 1] = Math.max(-32768, Math.min(32767, Math.round(r.end * 8)))
    }
    // The low three bits retain the surface kind. Two six-bit material parameters
    // fit above them in the same signed short, without another vertex stream.
    const kind = this.family === 'street' ? (r.parkway ? 0 : r.mode) : r.parkway ? 7 : type.walk
    this.vertex(p, f.y, t, s, r.half, kind + (r.finish ?? 0) * 8)
  }

  private triangle(i: number, j: number, k: number) {
    // Intersections closer than a Float32 ulp collapse at upload. Test the actual packed
    // coordinates to avoid emitting zero-area or inverted triangles on those tiny slivers.
    const a = i * 3, b = j * 3, c = k * 3, v = this.xyz
    const x = v[b] - v[a], z = v[b + 2] - v[a + 2]
    const u = v[c] - v[a], w = v[c + 2] - v[a + 2]
    const up = z*u - x*w
    if (this.normal) {
      const y = v[b + 1] - v[a + 1], h = v[c + 1] - v[a + 1]
      if ((y*w-z*h)*this.normal[a] + up*this.normal[a+1] + (x*h-y*u)*this.normal[a+2] <= 0) return
    } else if (up <= 0) return
    this.index[this.count++] = i
    this.index[this.count++] = j
    this.index[this.count++] = k
  }

  end(i: number) {
    this.triangle(i, i + 1, i + 2)
    if (this.n === i + 4) this.triangle(i, i + 2, i + 3)
  }

  face(f: Surface, a: XZ, b: XZ, c: XZ, d: XZ) {
    const ab = Math.fround(a[1]) !== Math.fround(b[1]) || Math.fround(a[0]) !== Math.fround(b[0])
    const cd = Math.fround(c[1]) !== Math.fround(d[1]) || Math.fround(c[0]) !== Math.fround(d[0])
    if (!ab && !cd) return
    const i = this.begin()
    this.flat(f, a)
    if (ab) this.flat(f, b)
    this.flat(f, c)
    if (cd) this.flat(f, d)
    this.end(i)
  }

  panel(a: XZ, b: XZ, low: number, high: number, kind: number) {
    const x = b[0] - a[0], z = b[1] - a[1], len = Math.sqrt(x * x + z * z)
    if (len < .0001 || high <= low) return
    const nx = -z / len, nz = x / len
    const u = a[0] * nz - a[1] * nx, v = u + len
    const i = this.begin()
    this.vertex(a, low, u, low, 0, kind, nx, 0, nz)
    this.vertex(b, low, v, low, 0, kind, nx, 0, nz)
    this.vertex(b, high, v, high, 0, kind, nx, 0, nz)
    this.vertex(a, high, u, high, 0, kind, nx, 0, nz)
    this.end(i)
  }

  horizontal(a: XZ, b: XZ, c: XZ, d: XZ, y: number, kind: number, up = 1) {
    const i = this.begin()
    this.vertex(a, y, a[0], a[1], 0, kind, 0, up)
    this.vertex(b, y, b[0], b[1], 0, kind, 0, up)
    this.vertex(c, y, c[0], c[1], 0, kind, 0, up)
    this.vertex(d, y, d[0], d[1], 0, kind, 0, up)
    this.end(i)
  }

  finish(): Piece | undefined {
    if (!this.count) return
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(this.xyz.slice(0, this.n * 3), 3))
    g.setAttribute('groundUV', new BufferAttribute(this.uv.slice(0, this.n * 2), 2))
    g.setAttribute('groundCode', new BufferAttribute(this.tag.slice(0, this.n * 2), 2))
    if (this.normal) g.setAttribute('normal', new BufferAttribute(this.normal.slice(0, this.n * 3), 3, true))
    if (this.limits) g.setAttribute('stationLimits', new BufferAttribute(this.limits.slice(0, this.n * 2), 2))
    const ids = this.index.subarray(0, this.count)
    g.setIndex(new BufferAttribute(this.n <= 65534 ? new Uint16Array(ids) : ids.slice(), 1))
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return { family: this.family, geometry: g }
  }
}

class District implements Output {
  street = new Batch('street')
  paving = new Batch('paving')
  masonry = new Batch('masonry')
  constructor(private radius: number, private piers: XZ[]) {}

  top(f: Surface, overWater: boolean, a: XZ, b: XZ, c: XZ, d: XZ) {
    const batch = f.kind === 'asphalt' ? this.street : this.paving
    batch.face(f, a, b, c, d)
    if (overWater) {
      this.masonry.horizontal(d, c, b, a, SOFFIT, 4, -1)
      if (f.run && f.kind === 'asphalt') this.supports(f.run, [a,b,c,d])
    }
  }

  // Only place a support when its centre is inside the actual over-water portion of a deck.
  private supports(r: Run, ring: XZ[]) {
    let lo = Infinity, hi = -Infinity
    for (const p of ring) {
      const s = r.s + (p[0]-r.x)*r.dx + (p[1]-r.z)*r.dz
      lo = Math.min(lo,s)
      hi = Math.max(hi,s)
    }
    for (let s = 21 + Math.ceil((lo-21)/42)*42; s <= hi; s += 42) {
      const x = r.x + (s-r.s)*r.dx, z = r.z + (s-r.s)*r.dz
      if (Math.max(Math.abs(x),Math.abs(z)) + r.half + 2 > this.radius) continue
      if (!ring.every((a,i) => {
        const b = ring[(i+1)%4]
        return (b[0]-a[0])*(z-a[1]) - (b[1]-a[1])*(x-a[0]) <= 1e-7
      })) continue
      if (this.piers.some(p => (p[0]-x)**2 + (p[1]-z)**2 < 64)) continue
      this.piers.push([x,z])
      const point = (t: number, q: number): XZ => [x+t*r.dx-q*r.dz,z+t*r.dz+q*r.dx]
      const w = Math.max(.62, r.half * .65)
      const pts = [point(-.87,-w+.3),point(-.87,w-.3),point(-.57,w),point(.57,w),
        point(.87,w-.3),point(.87,-w+.3),point(.57,-w),point(-.57,-w)]
      for (let i = 0; i < pts.length; i++) this.masonry.panel(pts[i],pts[(i+1)%8],-3,SOFFIT,5)
    }
  }

  edge(a: XZ, b: XZ, minus: Surface | null, plus: Surface | null, wetMinus: boolean, wetPlus: boolean) {
    const m = this.masonry
    if (wetMinus !== wetPlus) {
      // The exposed quay continues below the deck at an abutment.
      if (wetMinus) m.panel(b, a, -3, plus?.y ?? 0, 1)
      else m.panel(a, b, -3, minus?.y ?? 0, 1)
      return
    }
    if (minus && plus) {
      if (minus.y > plus.y) m.panel(a, b, plus.y, minus.y, 0)
      if (plus.y > minus.y) m.panel(b, a, minus.y, plus.y, 0)
      return
    }
    if (minus) this.parapet(a, b, minus.y)
    if (plus) this.parapet(b, a, plus.y)
  }

  private parapet(a: XZ, b: XZ, deck: number) {
    const m = this.masonry
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz)
    if (len < .0001) return
    const clamp = (x: number) => Math.max(-this.radius, Math.min(this.radius, x))
    const u = .2 * dz / len, v = -.2 * dx / len
    const c: XZ = [clamp(b[0] + u), clamp(b[1] + v)]
    const d: XZ = [clamp(a[0] + u), clamp(a[1] + v)]
    m.panel(a, b, SOFFIT, 1.02, 2)
    m.panel(c, d, deck, 1.02, 3)
    m.horizontal(a, b, c, d, 1.02, 3)
  }
}

/** Four spatial batches at most per surface type. No per-frame geometry work. */
export function buildGround(map: Pick<MapData, 'radius' | 'areas' | 'roads'> & {id?: string}, details?:Output): Piece[] {
  const piers: XZ[] = []
  const tiles = Array.from({ length: 4 }, () => new District(map.radius, piers))
  const at = (p: XZ) => tiles[+(p[0] > 0) + 2 * +(p[1] > 0)]
  sweep(map.radius, groundLayers(map.areas, map.roads, map.id === 'evanston'), {
    top(f, w, a, b, c, d) {
      at(a).top(f, w, a, b, c, d)
      if (details && f.kind==='asphalt') details.top(f,w,a,b,c,d)
    },
    edge(a, b, minus, plus, wm, wp) {
      at(a).edge(a, b, minus, plus, wm, wp)
      details?.edge(a,b,minus,plus,wm,wp)
    },
  })
  const pieces: Piece[] = []
  for (const tile of tiles) {
    for (const batch of [tile.paving, tile.street, tile.masonry]) {
      const part = batch.finish()
      if (part) pieces.push(part)
    }
  }
  return pieces
}

/**
 * The sweep merges long straight edges. A rasterizer can round a T-junction by a
 * fraction of a pixel and show bright sky through it. A separate subgrade follows
 * the same water mask with no road cuts. It stays behind every visible surface.
 */
export function subgrade(map: Pick<MapData,'radius'|'areas'>) {
  const bottom = new Batch('paving')
  const asphaltBase: Surface = { kind:'land', y:-.32 }
  const water = map.areas.filter(a => a.kind === 'water')
  sweep(map.radius, groundLayers(water, []), {
    top(_f,_wet,a,b,c,d) { bottom.face(asphaltBase,a,b,c,d) },
    edge() {},
  })
  const geometry = bottom.finish()?.geometry
  if (geometry) {
    geometry.deleteAttribute('groundUV')
    geometry.deleteAttribute('groundCode')
    geometry.deleteAttribute('stationLimits')
  }
  return geometry
}
