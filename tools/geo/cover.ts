import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { districtGrid, planet, zoom, cover, agent, decodeTile } from '../../src/systems/geo/tiles'
import type { CityInfo } from '../../src/core/types'

const [cache, snapshot, ...args] = process.argv.slice(2)
if (!/^\d{8}_\d{6}_pt$/.test(snapshot)) throw new Error('Invalid snapshot')
const template = planet + '/' + snapshot + '/{z}/{x}/{y}.pbf'
let total = 0
for (const json of args) {
  const city: CityInfo = JSON.parse(json)
  const grid = districtGrid(city, template)
  if (grid.tiles.length > 12) throw new Error('Too many tiles')
  const polygons = []
  for (const tile of grid.tiles) {
    const path = join(cache, snapshot + '_' + tile.x + '_' + tile.y + '.pbf')
    if (!existsSync(path)) {
      const response = await fetch(tile.url, { headers: { 'User-Agent': agent }, signal: AbortSignal.timeout(30000) })
      if (!response.ok) throw new Error(tile.url + ' failed ' + response.status)
      const buf = new Uint8Array(await response.arrayBuffer())
      total += buf.length
      if (total > 45_000_000) throw new Error('Exceeded offline fetch budget')
      decodeTile(buf)
      writeFileSync(path, buf)
    }
    polygons.push(...cover(decodeTile(readFileSync(path)), grid, tile))
  }
  writeFileSync(join(cache, city.id + '-cover.json'), JSON.stringify(polygons))
  console.log(city.id, grid.tiles.length, 'z'+zoom+' tiles,', polygons.length, 'source polygons')
}
console.log('Downloaded', total, 'uncompressed PBF bytes')
