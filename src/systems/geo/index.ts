import { classifyRings } from '@mapbox/vector-tile'
import RBush from 'rbush'
import type { Area, CityInfo, Footprint, MapData, Road, XZ } from '../../core/types'
import { agent, cover, decodeTile, districtGrid, planet } from './tiles'
import type { Grid, Tile } from './tiles'
import { area, clipPath, clipPolygon, compact, contains, outside, round, simpleRing, stitch } from './clip'
import type { Box } from './clip'
import { Surround } from './surround'
import { backdrop } from './background'
import { measuredTiers } from './profiles'
import { splitComplex } from './complex'

type Layers = ReturnType<typeof decodeTile>
type Part = { outline: XZ[]; height: number; base: number; parent: boolean; pixel: number }
type Indexed = Part & { minX: number; minY: number; maxX: number; maxY: number; size: number }
const widths: Record<string, number> = {
  motorway: 11.5, trunk: 10.5, primary: 12, secondary: 10.5, tertiary: 9.5,
  minor: 7.6, service: 4.5, living_street: 6.5, residential: 7.6, unclassified: 7.5,
}
const minArea = { park: 100, plaza: 110, sand: 65, industrial: 600, rail: 600, water: 70 }

function indexed(p: Part): Indexed {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const [x,z] of p.outline) {
    minX = Math.min(minX,x)
    minY = Math.min(minY,z)
    maxX = Math.max(maxX,x)
    maxY = Math.max(maxY,z)
  }
  return { ...p, minX, minY, maxX, maxY, size: area(p.outline) }
}

function assemble(parts: Part[], radius: number, fringe:Surround) {
  const records: Indexed[] = []
  const bounds: Box = [-radius, -radius, radius, radius]
  for (const p of parts) {
    p.outline = simpleRing(p.outline)
    const b = indexed(p)
    if (b.size < 38 || b.size > 440000) continue
    if (outside([(b.minX+b.maxX)/2, (b.minY+b.maxY)/2], bounds)) { fringe.building(b);continue }
    records.push(b)
  }
  // OpenMapTiles marks parent plans hide_3d when it also carries building
  // parts. Fold those parts back into a single destructible footprint.
  const parents = new RBush<Indexed>().load(records.filter(b => b.parent))
  const removed = new Set<Indexed>(), children=new Map<Indexed,Indexed[]>()
  for (const b of records) {
    if (b.parent) continue
    const x = (b.minX+b.maxX)/2, z = (b.minY+b.maxY)/2
    for (const parent of parents.search(b)) {
      if (b.size > 1.1*parent.size || !contains(parent.outline, x, z)) continue
      if (b.size >= Math.min(160, .05*parent.size)) parent.height = Math.max(parent.height, b.height)
      const owned=children.get(parent)
      if(owned)owned.push(b)
      else children.set(parent,[b])
      removed.add(b)
      break
    }
  }
  const buildings: Footprint[] = []
  const seen = new Set<string>()
  for (const b of records.sort((a,b) => b.height*b.size - a.height*a.size)) {
    if (removed.has(b) || b.base > 30 || b.base >= b.height - 1) continue
    const key = [b.minX, b.minY, b.maxX, b.maxY, Math.round(b.size)].join('/')
    if (seen.has(key)) continue
    seen.add(key)
    const f: Footprint = { outline: b.outline, height: b.height }
    if (b.base > 0) f.minHeight = b.base
    const owned=children.get(b)
    if(owned&&b.size<38000){
      const steps=measuredTiers(b,owned)
      if(steps)f.steps=steps
    }
    if (b.size>38000&&b.height<=47) buildings.push(...splitComplex(f,radius))
    else if (b.size<=180000)buildings.push(f)
    if (buildings.length >= 6800) {buildings.length=6800;break}
  }
  return buildings
}

function streets(layers: Layers, project: (extent: number, x: number, z: number) => XZ, bounds: Box, roads: Road[], fringe:Surround) {
  const layer = layers.transportation, labels = layers.transportation_name
  if (!layer) return
  const byWay = new Map<number,string>(), bySegment = new Map<string,string>()
  const segment = (x:number,z:number,u:number,v:number) =>
    x < u || (x === u && z < v) ? x+','+z+','+u+','+v : u+','+v+','+x+','+z
  for (let i = 0; labels && i < labels.length; i++) {
    const f = labels.feature(i)
    const name = f.properties.name_en || f.properties.name
    if (f.type !== 2 || typeof name !== 'string' || !(String(f.properties.class) in widths)) continue
    if (f.id) byWay.set(Math.floor(f.id/10), name)
    for (const line of f.loadGeometry()) {
      for (let j = 1; j < line.length; j++) {
        const a = line[j-1], b = line[j]
        bySegment.set(segment(a.x,a.y,b.x,b.y), name)
      }
    }
  }
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i)
    if (f.type !== 2) continue
    const t = f.properties, cls = String(t.class)
    if (!Object.hasOwn(widths, cls) || t.brunnel === 'tunnel' || Number(t.layer) < 0 || t.indoor) continue
    if (cls === 'service' && /parking_aisle|driveway|drive-through/.test(String(t.service))) continue
    const kind = t.ramp ? cls+'_link' : cls === 'minor' ? 'residential' : cls
    const width = t.ramp ? 5.5 : round(widths[cls] * (t.oneway && cls !== 'motorway' ? .78 : 1))
    for (const line of f.loadGeometry()) {
      let name = f.id ? byWay.get(Math.floor(f.id / 10)) : undefined
      for (let j = 1; !name && j < line.length; j++) {
        const a = line[j-1], b = line[j]
        name = bySegment.get(segment(a.x,a.y,b.x,b.y))
      }
      const projected=line.map(p=>project(f.extent,p.x,p.y))
      fringe.road(width,[projected])
      for (const path of clipPath(projected, bounds)) {
        const road: Road = { kind, width, path }
        if (name) road.name = name
        if (t.brunnel === 'bridge') road.bridge = true
        roads.push(road)
      }
    }
  }
}

function consume(layers: Layers, grid: Grid, tile: Tile, radius: number,
                 parts: Part[], cut: Map<string, Part[]>, roads: Road[], areas: Area[], fringe:Surround) {
  const ox = (tile.x-grid.cx)*grid.size, oz = (tile.y-grid.cy)*grid.size
  const core: Box = [ox, oz, ox+grid.size, oz+grid.size]
  const bounds: Box = [Math.max(-radius, ox), Math.max(-radius, oz),
    Math.min(radius, core[2]), Math.min(radius, core[3])]
  const project = (extent:number, x:number, z:number): XZ =>
    [ox+x*grid.size/extent, oz+z*grid.size/extent]
  const layer = layers.building
  for (let i = 0; layer && i < layer.length; i++) {
    const f = layer.feature(i)
    const t = f.properties
    if (f.type !== 3 || Number(t.render_height) < 0) continue
    const height = Math.min(900, Math.max(3, Number(t.render_height) || 8))
    const base = Math.max(0, Number(t.render_min_height) || 0)
    for (const [ring] of classifyRings(f.loadGeometry())) {
      const raw = ring.map(p=>project(f.extent,p.x,p.y))
      const sliced = raw.some(p => outside(p, core))
      const outline = sliced ? clipPolygon([raw], core).sort((a,b) => area(b[0])-area(a[0]))[0]?.[0] : compact(raw)
      if (!outline || outline.length < 3 || area(outline) < 1) continue
      const part = { outline, height, base, parent: !!t.hide_3d, pixel: grid.size / f.extent }
      if (!sliced) {
        parts.push(part)
        continue
      }
      // The same MVT feature id can encode thousands of disjoint buildings.
      // Only weld plans with opposite coincident edges on a tile boundary.
      const key = [height, base, part.parent].join('/')
      const group = cut.get(key) ?? []
      for (let i = group.length - 1; i >= 0; i--) {
        const joined = stitch(group[i].outline, part.outline, part.pixel + .2)
        if (!joined) continue
        part.outline = joined
        group.splice(i, 1)
      }
      group.push(part)
      cut.set(key, group)
    }
  }
  streets(layers, project, bounds, roads, fringe)
  const water: Area[] = []
  for (const { kind, rings } of cover(layers, grid, tile)) {
    fringe.area(kind,rings)
    if (kind === 'pier') continue
    if (area(rings[0]) < minArea[kind]) continue
    for (const [outer, ...inner] of clipPolygon(rings, bounds)) {
      const outline = simpleRing(outer)
      if (area(outline) < minArea[kind]) continue
      const holes = inner.map(simpleRing).filter(r=>area(r)>10)
      const patches = kind === 'water' ? water : areas
      patches.push(holes.length ? { kind, outline, holes } : { kind, outline })
    }
  }
  // A tidal river and the sea can describe the same surface. Compare each
  // shoreline against larger bodies in this tile, allowing one grid cell.
  const kept: Area[] = []
  const eps = grid.size / 4096
  for (const patch of water.sort((a,b)=>area(b.outline)-area(a.outline))) {
    if (kept.some(old => (Math.abs(area(old.outline) - area(patch.outline)) < .01 &&
      old.outline.some(([x,z]) => x === patch.outline[0][0] && z === patch.outline[0][1])) ||
      patch.outline.every(([x,z]) =>
      [[0,0],[eps,eps],[eps,-eps],[-eps,eps],[-eps,-eps]].some(([dx,dz]) =>
        contains(old.outline,x+dx,z+dz) && !old.holes?.some(h=>contains(h,x+dx,z+dz)))))) continue
    kept.push(patch)
  }
  areas.push(...kept)
}

/** Live districts only. Curated maps in public/geo never need the network. */
export async function fetchMap(info: CityInfo, signal: AbortSignal): Promise<MapData> {
  signal.throwIfAborted()
  const { lat, lon, radius } = info
  if (!Number.isFinite(lat+lon+radius) || Math.abs(lat)>85 || Math.abs(lon)>180 || radius<=0 || radius>3200) {
    throw new RangeError('Invalid live district coordinates or radius')
  }
  const controller = new AbortController()
  const abort = () => controller.abort(signal.reason)
  signal.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(new Error('Map request timed out')), 30000)
  const options: RequestInit = { signal: controller.signal, credentials: 'omit' }
  if (typeof window === 'undefined') options.headers = { 'User-Agent': agent }
  try {
    const response = await fetch(planet, options)
    if (!response.ok) throw new Error('OpenFreeMap metadata unavailable (' + response.status + ')')
    const template: unknown = (await response.json()).tiles?.[0]
    if (typeof template !== 'string' || !template.startsWith(planet+'/') || !template.includes('{z}/{x}/{y}')) {
      throw new Error('Unsupported map tile source')
    }
    const grid = districtGrid(info, template)
    if (grid.tiles.length > 25) throw new RangeError('Choose a smaller district at this latitude')
    const fringe=new Surround(radius,grid)
    // The coarse layer streams beside the main tiles. It has no bearing on
    // playability and never holds up the primary district download.
    const coast=backdrop(info,template,grid.tiles.length,{...options,signal}).catch(()=>undefined)
    const parts: Part[] = [], cut = new Map<string, Part[]>()
    const roads: Road[] = [], areas: Area[] = []
    let bytes = 0
    // Keep download and decode costs bounded. Always consume in tile order
    // so the same place has the same IDs irrespective of network timing.
    for (let i = 0; i < grid.tiles.length; i += 3) {
      const batch = grid.tiles.slice(i, i+3)
      const buffers = await Promise.all(batch.map(async tile => {
        const r = await fetch(tile.url, options)
        if (r.status === 204) return new Uint8Array()
        if (!r.ok) throw new Error('OpenFreeMap tile unavailable (' + r.status + ')')
        const data = new Uint8Array(await r.arrayBuffer())
        bytes += data.byteLength
        if (bytes > 45000000) throw new RangeError('Live district exceeds download budget')
        return data
      }))
      for (let j = 0; j < batch.length; j++) {
        controller.signal.throwIfAborted()
        if (buffers[j].length) consume(decodeTile(buffers[j]), grid, batch[j], radius, parts, cut, roads, areas, fringe)
      }
    }
    for (const group of cut.values()) parts.push(...group)
    const buildings = assemble(parts, radius, fringe)
    const region=fringe.finish()
    void coast.then(background=>{if(background&&!signal.aborted)region.background=background})
    return { ...info, buildings, roads, areas, fringe:region,
      attribution: 'OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors (ODbL 1.0)',
      source: 'OpenFreeMap ' + template.split('/')[4] + ' · https://opendatacommons.org/licenses/odbl/1-0/' }
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
    controller.abort()
  }
}
