import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { prepareCity } from '../../src/core/city'
import { Frontages } from '../../src/systems/shops/frontage'
import { Writer, stride } from '../../src/systems/shops/geometry'
import { detailQuads, simpleQuads } from '../../src/systems/shops/pool'

const writer = new Writer(new Float32Array(4 * stride * detailQuads))
const data = writer.array
const ids = process.argv.slice(2)
for (const id of ids.length ? ids : ['nyc','chicago','sf']) {
  const city = prepareCity(JSON.parse(readFileSync(new URL('../../public/geo/' + id + '.json', import.meta.url), 'utf8')))
  const index = new Frontages(city)
  let bays = 0, detailed = 0, simple = 0
  for (const building of city.buildings) {
    for (const bay of index.get(building)) {
      ++bays
      assert(!building.landmark)
      for (const near of [true, false]) {
        const count = writer.write(bay, near, 0, near ? detailQuads : simpleQuads)
        if (near) detailed = Math.max(detailed, count)
        else simple = Math.max(simple, count)
        for (let i = 0; i < count * 4 * stride; i += stride) {
          const x = data[i], y = data[i + 1], z = data[i + 2]
          const depth = (x - bay.x) * bay.nx + (z - bay.z) * bay.nz
          if (!(depth >= .01 && depth < bay.depth && y > 0 && y < building.sections[0].y1 &&
            Number.isFinite(data[i + 3] + data[i + 4] + data[i + 5]))) {
            throw new Error('Invalid storefront vertex on ' + id + ' building ' + building.id)
          }
        }
      }
    }
  }
  console.log({ id, buildings: city.buildings.length, bays, maxDetailQuads: detailed, maxSimpleQuads: simple })
}
