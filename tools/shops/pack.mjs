import sharp from 'sharp'
import { FloatType } from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { readFileSync } from 'node:fs'

// Offline texture packer. Input filenames and credits are in docs/credits-shops.txt.
const source = 'artifacts/shops/source/'
const out = 'public/shops/'
const materials = ['brick_wall_001', 'grey_plaster_03']
const hdr = readFileSync(source + 'modern_evening_street.hdr')
const { data, width, height } = new HDRLoader().setDataType(FloatType).parse(hdr.buffer.slice(hdr.byteOffset, hdr.byteOffset + hdr.byteLength))
if (width !== 2048 || height !== 1024) throw new Error('Expected a 2K equirectangular HDR image')

// Upper half contains the horizon +/-45 degrees. Compress its radiance for
// storage in sRGB so highlights in the sky keep their shape after sampling.
const horizon = Buffer.alloc(2048 * 512 * 3)
for (let px = 0; px < 2048 * 512; ++px) {
  for (let i = 0; i < 3; ++i) {
    const x = data[4 * (256 * 2048 + px) + i] * 1.82
    horizon[3 * px + i] = Math.round(255 * (x / (1 + x)) ** (1 / 2.2))
  }
}
const plates = [{ input: horizon, raw: { width: 2048, height: 512, channels: 3 }, left: 0, top: 0 }]
for (const id of materials) for (const kind of ['', '-normal']) {
  const input = await sharp(source + id + kind + '.jpg').resize(512).png().toBuffer()
  plates.push({ input, top: 512, left: (plates.length - 1) * 512 })
}
await sharp({ create: { width: 2048, height: 1024, channels: 3, background: 'black' } })
  .composite(plates).webp({ quality: 92, effort: 6 }).toFile(out + 'finish.webp')

const [a, b, stock] = process.argv.slice(2)
if (!stock) throw new Error('Pass two interior sheets and a display cutout sheet')
const sheets = []
for (const file of [a, b]) {
  const input = await sharp(file).resize(1248, 1248, {fit: 'fill'}).png().toBuffer()
  sheets.push({ input, left: sheets.length * 1248, top: 0 })
}
await sharp({create: { width: 2496, height: 1248, channels: 3, background: 'black' }})
  .composite(sheets).webp({quality: 89, effort: 6}).toFile(out + 'rooms.webp')

// Cut through the transparent gutters of the original 1254-square sheet.
// Retain a four-pixel clear border around each display on the GPU atlas.
const cuts = [0, 312, 625, 920, 1254]
const goods = []
for (let i = 0; i < 8; i++) {
  const row = i >> 1
  const input = await sharp(stock)
    .extract({left: i % 2 * 627, top: cuts[row], width: 627, height: cuts[row + 1] - cuts[row]})
    .resize(504, 248, {fit: 'fill'}).png().toBuffer()
  goods.push({input, left: i % 4 * 512 + 4, top: (i >> 2) * 256 + 4})
}
await sharp({create: { width: 2048, height: 512, channels: 4, background: '#00000000' }})
  .composite(goods).webp({quality: 87, alphaQuality: 82, effort: 6}).toFile(out + 'goods.webp')
