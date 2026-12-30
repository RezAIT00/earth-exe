import earcut from 'earcut'
import {cutaway,type Span} from './draw'
import { BufferAttribute, BufferGeometry } from 'three'
import type { Building, Section, Tier, XZ } from '../../core/types'
import { rng } from '../../core/math'
import { bayCount, hasCondenser, packLayer, measured } from './layout'

/** Numeric surface tags are shared with the vertex and fragment shaders. */
export const Face = {
  wall: 0, roof: 1, fractureTop: 2, fractureBottom: 3, soffit: 4,
  cornice: 5, coping: 6, vent: 7, casing: 8,
} as const

export function styleKey(b: Building) {
  // An exact binary fraction, even after adding the style number in float32.
  return b.style + (Math.imul(b.seed ^ (b.seed >>> 16), 0x9e3779b1) >>> 16) / 65536
}

/** The small detached home gets a wider sash spacing, leaving room for a
 * pair of louvred shutters. Layer 8 reuses the brick atlas's sash interiors. */
export function panelFor(b:Building) {
  const smallHouse = /^(house|detached|semidetached_house|terrace|bungalow)$/.test(b.kind??'')
  const apartment = b.style===5 && b.height<=11.8 && (!b.kind || /^(apartments|residential)$/.test(b.kind))
  if(b.height<=13 && Math.max(b.w,b.d)<22 && (smallHouse || apartment))
    return Math.fround(128+3.23+(b.seed&7)*.053)
  return packLayer(styleKey(b))
}

const pitch = [3.91, 3.57, 3.22, 3.68, 3.94, 3.12, 4.72]
const bays = [1.62, 2.76, 2.83, 3.58, 1.84, 3.04, 4.27]

export function moduleSize(b: Building) {
  const index = b.style
  const variation = styleKey(b) - index - .5
  const height = b.sections[b.sections.length - 1].y1 - b.sections[0].y0
  const levels = Math.max(1, Math.round(height / ((pitch[index] ?? 3.6) + variation * .38)))
  return { height, level: height / levels, bay: (bays[index] ?? 3) + variation * .64, levels }
}

interface Edge {
  x: number; z: number; tx: number; tz: number; length: number
  start: number; pieces: number
}
interface Unit { edge: Edge; along: number; y: number; section: number }
interface Shell {
  b: Building; levels: Section[]; edges: Edge[]; points: number[]; triangles: number[]
  cornice?: XZ[]; units: Unit[]
}

const distance = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1])

export function ring(source: XZ[]) {
  const outline: XZ[] = []
  for (const point of source) {
    if (!Number.isFinite(point[0] + point[1])) return []
    if (!outline.length || distance(point, outline[outline.length - 1]) > .005) outline.push(point)
  }
  if (outline.length > 1 && distance(outline[0], outline[outline.length - 1]) < .005) outline.pop()
  // Preserve lot lines and small returns, but don't restart a window bay at every survey sample.
  for (let i = outline.length - 1; i >= 0 && outline.length > 3; --i) {
    const a = outline[(i + outline.length - 1) % outline.length], p = outline[i]
    const c = outline[(i + 1) % outline.length]
    const x = p[0] - a[0], z = p[1] - a[1], dx = c[0] - p[0], dz = c[1] - p[1]
    if (x * dx + z * dz > 0 && Math.abs(x * dz - z * dx) < .003 * distance(a, c)) outline.splice(i, 1)
  }
  let area = 0
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], p = outline[(i + 1) % outline.length]
    area += a[0] * p[1] - p[0] * a[1]
  }
  if (Math.abs(area) < .005) return []
  return area < 0 ? outline.reverse() : outline
}

// A consistent offset at shared corners prevents daylight showing through the fascia.
// Reject spikes and short returns where a projected cornice would intersect itself.
function offset(edges: Edge[], depth: number) {
  const result: XZ[] = []
  for (let i = 0; i < edges.length; i++) {
    const a = edges[(i + edges.length - 1) % edges.length], p = edges[i]
    const denom = 1 + a.tx * p.tx + a.tz * p.tz
    if (denom < .22 || p.length < depth * 4) return
    result.push([p.x + (a.tz + p.tz) * depth / denom, p.z - (a.tx + p.tx) * depth / denom])
  }
  return result
}

function placeUnits(b: Building, edges: Edge[]) {
  const units: Unit[] = []
  if (b.style !== 2 && b.style !== 5) return units
  const random = rng(b.seed ^ 0x1ae58c3)
  const { level, levels } = moduleSize(b)
  const packed = panelFor(b)
  if(packed>=128)return units
  const [xs, ys] = measured[Math.floor(packed / 16)]
  const base = b.sections[0].y0
  for (const edge of edges) {
    if (levels < 2 || edge.length < 5.5 || units.length >= 5) continue
    // Width is rounded identically to the panel attribute.
    const columns = bayCount(edge.length, packed)
    const count = Math.min(3, Math.floor(random() + columns * Math.min(levels - 1, 7) * .042))
    for (let k = 0; k < count && units.length < 5; k++) {
      const col = Math.floor(random() * columns)
      const row = Math.floor(random() * Math.min(8, levels - 2)) + 2
      if(Math.floor(packed/16)===1&&hasCondenser(row,col))continue
      const along = (col + xs[col % xs.length].center) * edge.length / columns
      const y = base + (row + ys[row % ys.length].start) * level + .06
      const section = b.sections.find(s => y > s.y0 + 1.2 && y < s.y1 - 1.7)
      if (section && !units.some(u => u.edge === edge && u.along === along && u.y === y))
        units.push({ edge, along, y, section: section.id })
    }
  }
  return units
}

// Triangulate the original corners first. Direct ear clipping of a long row
// of collinear fracture samples can produce slivers that flip in Float32.
// Split the boundary triangle instead, retaining every vertex on both skins.
function triangulate(edges: Edge[], points: number[]) {
  const corners = new Float32Array(edges.length * 2)
  const steps = new Uint8Array(points.length / 2)
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i]
    corners[i * 2] = e.x
    corners[i * 2 + 1] = e.z
    steps[e.start] = e.pieces
  }
  const base = earcut(corners)
  const triangles: number[] = []
  const n = steps.length
  function add(a: number, b: number, c: number) {
    if (steps[a] > 1 && (a + steps[a]) % n === b) {
      for (let j = 0; j < steps[a]; j++) add(a + j, (a + j + 1) % n, c)
    } else if (steps[b] > 1 && (b + steps[b]) % n === c) add(b,c,a)
    else if (steps[c] > 1 && (c + steps[c]) % n === a) add(c,a,b)
    else triangles.push(a,b,c)
  }
  for (let i = 0; i < base.length; i += 3) {
    add(edges[base[i]].start, edges[base[i + 1]].start, edges[base[i + 2]].start)
  }
  return triangles
}

function prepare(b: Building, high: boolean, levels: Section[]): Shell | undefined {
  if (b.landmark || !b.sections.length) return
  const outline = ring(levels[0].plan ?? b.outline)
  if (outline.length < 3) return
  const edges: Edge[] = [], points: number[] = []
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], p = outline[(i + 1) % outline.length]
    const length = distance(a, p)
    const tx = (p[0] - a[0]) / length, tz = (p[1] - a[1]) / length
    // Shared perimeter samples give broken storeys a silhouette, without per-floor geometry.
    const pieces = high && b.sections.length > 1 ? Math.min(5, Math.max(1, Math.round(length / 14))) : 1
    edges.push({ x: a[0], z: a[1], tx, tz, length, start: points.length / 2, pieces })
    for (let j = 0; j < pieces; j++) {
      points.push(a[0] + (p[0] - a[0]) * j / pieces, a[1] + (p[1] - a[1]) * j / pieces)
    }
  }
  const triangles = triangulate(edges, points)
  if (triangles.length < 3) return
  const top = levels[levels.length - 1]
  const period = b.style === 1 || b.style === 2
  const cornice = high && top.y1 - top.y0 > 2 && edges.length <= (period ? 18 : 8)
    && (period || b.height > 18)
    ? offset(edges, period ? .34 : .16) : undefined
  return { b, levels, edges, points, triangles, cornice, units: high && !levels[0].index ? placeUnits(b, edges).filter(u=>u.section<=top.id) : [] }
}

// Normally 26 bytes per vertex. Panel coordinates use fixed-point metres
// on walls and local UVs on accessory faces. No per-section geometry allocation.
class Writer {
  positions: Float32Array
  normals: Int16Array
  panels: Uint16Array | Float32Array
  indices: Uint16Array | Uint32Array
  vertex = 0
  index = 0

  constructor(shells: Shell[]) {
    let vertices = 0, indices = 0, largestId = 0
    for (const { b, levels, edges, points, triangles, cornice, units } of shells) {
      largestId = Math.max(largestId, b.sections[b.sections.length - 1].id)
      const quads = (cornice ? edges.length * 3 : 0) + units.length * 5
      vertices += levels.length * (2 * points.length + 2 * edges.length) + 4 * quads
      indices += levels.length * (3 * points.length + 2 * triangles.length) + 6 * quads
    }
    this.positions = new Float32Array(vertices * 3)
    this.normals = new Int16Array(vertices * 3)
    this.panels = largestId > 65535 ? new Float32Array(vertices * 4) : new Uint16Array(vertices * 4)
    this.indices = vertices < 65535 ? new Uint16Array(indices) : new Uint32Array(indices)
  }

  point(x: number, y: number, z: number, nx: number, ny: number, nz: number,
        id: number, face: number, u: number, v: number) {
    const i = this.vertex++
    this.positions[3 * i] = x
    this.positions[3 * i + 1] = y
    this.positions[3 * i + 2] = z
    this.normals[3 * i] = Math.round(nx * 32767)
    this.normals[3 * i + 1] = Math.round(ny * 32767)
    this.normals[3 * i + 2] = Math.round(nz * 32767)
    this.panels[4 * i] = id
    this.panels[4 * i + 1] = face
    this.panels[4 * i + 2] = Math.min(65535, Math.max(0, Math.round(u * 32)))
    this.panels[4 * i + 3] = Math.min(65535, Math.max(0, Math.round(v * 32)))
  }

  triangle(a: number, b: number, c: number) {
    this.indices[this.index++] = a
    this.indices[this.index++] = b
    this.indices[this.index++] = c
  }

  walls({ points, edges }: Shell, s: Section) {
    for (const edge of edges) {
      for (let j = 0; j <= edge.pieces; j++) {
        const p = (2 * (edge.start + j)) % points.length
        const i = this.vertex, u = edge.length * j / edge.pieces
        this.point(points[p], s.y0, points[p + 1], edge.tz, 0, -edge.tx, s.id, Face.wall, u, edge.length)
        this.point(points[p], s.y1, points[p + 1], edge.tz, 0, -edge.tx, s.id, Face.wall, u, edge.length)
        if (j) {
          this.triangle(i - 2, i - 1, i)
          this.triangle(i - 1, i + 1, i)
        }
      }
    }
  }

  cap({ points, triangles, b }: Shell, s: Section, top: boolean, deck = false) {
    const face = top
      ? (deck || s.index === b.sections.length - 1 ? Face.roof : Face.fractureTop)
      : (s.index === 0 ? Face.soffit : Face.fractureBottom)
    const base = this.vertex, c = Math.cos(b.yaw), sn = Math.sin(b.yaw)
    for (let i = 0; i < points.length; i += 2) {
      const dx = points[i] - b.x, dz = points[i + 1] - b.z
      this.point(points[i], top ? s.y1 : s.y0, points[i + 1], 0, top ? 1 : -1, 0,
        s.id, face, 1024 + dx * c - dz * sn, 1024 + dx * sn + dz * c)
    }
    // Earcut's positive XZ winding has a downward-facing normal in Three.
    for (let i = 0; i < triangles.length; i += 3) {
      this.triangle(base + triangles[i], base + triangles[i + (top ? 2 : 1)], base + triangles[i + (top ? 1 : 2)])
    }
  }

  vertical(a: XZ, p: XZ, y: number, height: number, id: number, face: number) {
    const dx = p[0] - a[0], dz = p[1] - a[1], len = Math.hypot(dx, dz)
    const i = this.vertex
    this.point(a[0], y, a[1], dz / len, 0, -dx / len, id, face, 0, 0)
    this.point(a[0], y + height, a[1], dz / len, 0, -dx / len, id, face, 0, 1)
    this.point(p[0], y + height, p[1], dz / len, 0, -dx / len, id, face, len, 1)
    this.point(p[0], y, p[1], dz / len, 0, -dx / len, id, face, len, 0)
    this.triangle(i, i + 1, i + 2)
    this.triangle(i, i + 2, i + 3)
  }

  horizontal(a: XZ, p: XZ, outerP: XZ, outerA: XZ, y: number, ny: number, id: number, face: number) {
    const i = this.vertex, len = distance(a, p)
    this.point(a[0], y, a[1], 0, ny, 0, id, face, 0, 0)
    this.point(p[0], y, p[1], 0, ny, 0, id, face, len, 0)
    this.point(outerP[0], y, outerP[1], 0, ny, 0, id, face, len, 1)
    this.point(outerA[0], y, outerA[1], 0, ny, 0, id, face, 0, 1)
    const j = i + (ny > 0 ? 1 : 3), k = i + (ny > 0 ? 3 : 1)
    this.triangle(i, j, i + 2)
    this.triangle(i, i + 2, k)
  }

  trim({ b, levels, edges, cornice, units }: Shell) {
    if (cornice) {
      const s = levels[levels.length - 1]
      const height = b.style === 1 || b.style === 2 ? .54 : .32
      for (let i = 0; i < edges.length; i++) {
        const j = (i + 1) % edges.length
        const a: XZ = [edges[i].x, edges[i].z], p: XZ = [edges[j].x, edges[j].z]
        this.vertical(cornice[i], cornice[j], s.y1 - height, height, s.id, Face.cornice)
        this.horizontal(a, p, cornice[j], cornice[i], s.y1, 1, s.id, Face.coping)
        this.horizontal(a, p, cornice[j], cornice[i], s.y1 - height, -1, s.id, Face.coping)
      }
    }
    for (const { edge: e, along, y, section } of units) {
      const point = (u: number, v: number): XZ => [
        e.x + e.tx * (along + u) + e.tz * v, e.z + e.tz * (along + u) - e.tx * v,
      ]
      const a = point(-.39, -.035), p = point(.39, -.035)
      const left = point(-.39, .42), right = point(.39, .42)
      this.vertical(left, right, y, .44, section, Face.vent)
      this.vertical(a, left, y, .44, section, Face.casing)
      this.vertical(right, p, y, .44, section, Face.casing)
      this.horizontal(a, p, right, left, y + .44, 1, section, Face.casing)
      this.horizontal(a, p, right, left, y, -1, section, Face.casing)
    }
  }

  finish() {
    const result = new BufferGeometry()
    result.setAttribute('position', new BufferAttribute(this.positions, 3))
    result.setAttribute('normal', new BufferAttribute(this.normals, 3, true))
    result.setAttribute('aPanel', new BufferAttribute(this.panels, 4))
    result.setIndex(new BufferAttribute(this.indices, 1))
    result.computeBoundingSphere()
    return result
  }
}

export interface Batch {
  geometry:BufferGeometry; buildings:Building[]; exteriorCount:number
  shell?:BufferGeometry; detailed?:boolean; coarseCount?:number
  pack?:(states:Uint8Array)=>void
}

export function buildBatches(buildings: Building[], radius: number, tier: Tier, compact=false): Batch[] {
  const cols = compact?(tier==='high'?8:7):(tier==='high'?4:3)
  const rows = compact?(tier==='high'?7:5):3
  const groups: Building[][] = Array.from({ length: cols * rows }, () => [])
  const cell = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor((.5 + .5 * v / radius) * n)))
  for (const b of buildings) {
    if (!b.landmark && b.sections.length) groups[cell(b.x, cols) + cell(b.z, rows) * cols].push(b)
  }
  const batches: Batch[] = []
  for (const group of groups) {
    if (!group.length) continue
    const shells: Shell[] = []
    for (const b of group) {
      for(let i=0;i<b.sections.length;){
        let j=i+1
        while(j<b.sections.length && b.sections[j].plan===b.sections[i].plan)j++
        const shell=prepare(b,tier==='high',b.sections.slice(i,j))
        if(shell)shells.push(shell)
        i=j
      }
    }
    if (!shells.length) continue
    const writer = new Writer(shells)
    const outer:number[]=[],accessories:number[]=[],walls:Span[]=[]
    for (const shell of shells) {
      const levels = shell.levels
      // When intact, two triangles cover the entire height of a facade bay.
      // Reference the exact first and last vertices in the fracture buffer, so
      // switching to an exposed stack cannot change UVs or the silhouette.
      const first=writer.vertex,from=writer.index
      for (const s of levels) writer.walls(shell, s)
      if(compact){
        const hullStart=outer.length
        let left=first
        const top=(writer.vertex-first)/levels.length*(levels.length-1)+1
        for(const edge of shell.edges){
          const right=left+edge.pieces*2
          outer.push(left,left+top,right,left+top,right+top,right)
          left=right+2
        }
        walls.push({from,end:writer.index,first:levels[0].id,last:levels.at(-1)!.id,hullStart,hullEnd:outer.length})
      }
      const start=writer.index
      if(!levels[0].index)writer.cap(shell, levels[0], false)
      writer.cap(shell, levels[levels.length - 1], true, true)
      const roofEnd=writer.index
      writer.trim(shell)
      if(compact){
        for(let i=start;i<roofEnd;i++)outer.push(writer.indices[i])
        for(let i=roofEnd;i<writer.index;i++)accessories.push(writer.indices[i])
      }
    }
    // Keep normally buried fracture planes outside the intact draw range.
    const exteriorCount = writer.index
    for (const shell of shells) {
      const levels = shell.levels
      if(levels[0].index)writer.cap(shell,levels[0],false)
      for (let i = 1; i < levels.length; i++) {
        writer.cap(shell, levels[i - 1], true)
        writer.cap(shell, levels[i], false)
      }
    }
    const geometry = writer.finish()
    geometry.setDrawRange(0, exteriorCount)
    const batch:Batch={geometry,buildings:[...new Set(shells.map(shell=>shell.b))],exteriorCount}
    if(compact){
      const hull=batch.shell=new BufferGeometry()
      for(const id of Object.keys(geometry.attributes))hull.setAttribute(id,geometry.attributes[id])
      batch.coarseCount=outer.length
      hull.setIndex(outer.concat(accessories))
      hull.boundingSphere=geometry.boundingSphere!.clone()
      batch.pack=cutaway(geometry,hull,walls)
    }
    batches.push(batch)
  }
  return batches
}
