/** Run with node --import tsx tools/facades/audit.ts [one or more map JSON paths]. */
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { prepareCity } from '../../src/core/city'
import type { MapData } from '../../src/core/types'
import { buildBatches } from '../../src/systems/facades/geometry'
import { sectionTable } from '../../src/systems/facades/sections'

const files = process.argv.slice(2)
if (!files.length) files.push(...['nyc', 'chicago', 'sf'].map(id => 'public/geo/' + id + '.json'))
for (const path of files) {
  const map: MapData = JSON.parse(readFileSync(path, 'utf8'))
  const city = prepareCity(map)
  for (const tier of ['high', 'low'] as const) {
    const batches = buildBatches(city.buildings, map.radius, tier,true)
    const table = sectionTable(batches, city.sections.length)
    const seen = new Set<number>()
    let bytes = 0, triangles = 0, intact = 0, vertices = 0, invalid = 0, compact = 0, distant = 0
    for (const { geometry,shell,coarseCount } of batches) {
      const idx = geometry.index!.array, p = geometry.attributes.position.array
      const n = geometry.attributes.normal.array, d = geometry.attributes.aPanel.array
      bytes += idx.byteLength + p.byteLength + n.byteLength + d.byteLength
      assert.ok(shell?.index && coarseCount)
      assert.equal(shell.attributes.position,geometry.attributes.position)
      bytes+=shell.index.array.byteLength
      compact+=shell.index.count/3
      distant+=coarseCount/3
      triangles += idx.length / 3
      intact += geometry.drawRange.count / 3
      vertices += p.length / 3
      for (const index of [idx,shell.index.array]) {
        for (let i = 0; i < index.length; i += 3) {
          const a = 3 * index[i], b = 3 * index[i + 1], c = 3 * index[i + 2]
          const ex = p[b] - p[a], ey = p[b + 1] - p[a + 1], ez = p[b + 2] - p[a + 2]
          const fx = p[c] - p[a], fy = p[c + 1] - p[a + 1], fz = p[c + 2] - p[a + 2]
          const dot = (ey*fz - ez*fy)*n[a] + (ez*fx - ex*fz)*n[a + 1] + (ex*fy - ey*fx)*n[a + 2]
          const id = d[4 * index[i]]
          const other = d[4*index[i+1]], third = d[4*index[i+2]]
          const same = index===idx ? id===other && id===third :
            city.sections[id].buildingId===city.sections[other].buildingId &&
            city.sections[id].buildingId===city.sections[third].buildingId &&
            city.sections[id].plan===city.sections[other].plan && city.sections[id].plan===city.sections[third].plan
          if (!(dot > 0) || !same) invalid++
          if(index===idx)seen.add(id)
        }
      }
      geometry.dispose()
      shell.dispose()
    }
    table.texture.dispose()
    console.log({ path, tier, sections: seen.size, draws: batches.length, triangles, intact, compact, distant, vertices, bytes, invalid })
    assert.equal(invalid, 0)
    assert.equal(seen.size, city.sections.filter(s => !city.buildings[s.buildingId].landmark).length)
  }
}
