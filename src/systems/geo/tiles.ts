import { PbfReader } from 'pbf'
import { VectorTile, classifyRings } from '@mapbox/vector-tile'
import type { CityInfo, XZ } from '../../core/types'

export const planet = 'https://tiles.openfreemap.org/planet'
export const agent = 'EarthExeDistrictBuilder/1.0.0 (offline map extract)'
export const zoom = 14

export interface Tile { x: number; y: number; url: string }
export interface Grid {
  tiles: Tile[]
  size: number
  cx: number
  cy: number
}

export function districtGrid({ lat, lon, radius }: CityInfo, template: string,level=zoom): Grid {
  const nt=1<<level
  const phi = lat * Math.PI / 180
  const size = 2 * Math.PI * 6378137 * Math.cos(phi) / nt
  const cx = (lon / 360 + .5) * nt
  const cy = (.5 - Math.asinh(Math.tan(phi)) / (2 * Math.PI)) * nt
  const tiles: Tile[] = []
  const width = radius / size
  for (let x = Math.floor(cx - width); x <= Math.floor(cx + width); x++) {
    for (let y = Math.floor(cy - width); y <= Math.floor(cy + width); y++) {
      const url = template.replace('{z}', String(level)).replace('{x}', String((x + nt) % nt)).replace('{y}', String(y))
      tiles.push({ x, y, url })
    }
  }
  return { cx, cy, size, tiles }
}

export function decodeTile(bytes: Uint8Array) {
  return new VectorTile(new PbfReader(bytes)).layers
}

export type Cover = 'water' | 'park' | 'sand' | 'pier' | 'rail' | 'industrial' | 'plaza'
export type Patch = { kind: Cover; rings: XZ[][] }

export function cover(layers: ReturnType<typeof decodeTile>, grid: Grid, tile: Tile): Patch[] {
  const patches: Patch[] = []
  for (const key of ['water', 'landcover', 'landuse', 'transportation']) {
    const layer = layers[key]
    if (!layer) continue
    const step = grid.size / layer.extent
    const ox = (tile.x - grid.cx) * grid.size
    const oz = (tile.y - grid.cy) * grid.size
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i)
      if (f.type !== 3) continue
      const { class: cls, subclass, brunnel, indoor, layer: level } = f.properties
      let kind: Cover | undefined
      if (key === 'water' && cls !== 'swimming_pool') kind = 'water'
      if (key === 'landcover') {
        if (cls === 'grass' || cls === 'wood') kind = 'park'
        if (cls === 'sand') kind = 'sand'
      }
      if (key === 'landuse') {
        if (cls === 'cemetery' || cls === 'pitch' || cls === 'playground') kind = 'park'
        if (cls === 'industrial') kind = 'industrial'
        if (cls === 'railway') kind = 'rail'
      }
      if (key === 'transportation') {
        if (cls === 'pier') kind = 'pier'
        if (subclass === 'pedestrian' && !brunnel && !indoor && !(Number(level) < 0)) kind = 'plaza'
      }
      if (!kind) continue
      for (const polygon of classifyRings(f.loadGeometry())) {
        const rings = polygon.map(ring => ring.map(({ x, y }): XZ => [ox + step*x, oz + step*y]))
        patches.push({ kind, rings })
      }
    }
  }
  return patches
}
