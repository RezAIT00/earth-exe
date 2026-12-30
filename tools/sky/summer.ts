// Offline sky conversion. See docs/sky.md for source HDRs and credits.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { FloatType } from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import sharp from 'sharp'

const width = 4096, rows = width / 4
const rad = 2 * Math.PI / width

function panorama(slug: string, digest: string) {
  const file = readFileSync(`artifacts/sky/${slug}_puresky_4k.hdr`)
  if (createHash('sha256').update(file).digest('hex') !== digest) throw Error('Wrong HDR for ' + slug)
  const source = new HDRLoader().setDataType(FloatType).parse(
    file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
  if (!source.data || source.width !== width || source.height !== rows * 2) throw Error('Expected a 4K latlong HDR')
  const data = source.data
  let x = 0, y = 0, flux = 0
  for (let i = 0; i < width * rows; ++i) {
    const green = data[4 * i + 1]
    if (green < 1000) continue
    x += (i % width + .5) * green
    y += (Math.floor(i / width) + .5) * green
    flux += green
  }
  if (!flux) throw Error('No direct sunlight in ' + slug)
  const delta = Math.round(x / flux) + width / 2
  const tangent = Math.tan((rows - y / flux) * rad)
  const rgb = [0, 0, 0]
  function sample(column: number, row: number) {
    const v = Math.min(rows - 1, Math.max(0, row))
    const t = v - Math.floor(v)
    const i = (Math.floor(v) * width + ((column + delta) % width)) * 4
    for (let c = 0; c < 3; ++c) rgb[c] = data[i + c] * (1 - t) + data[i + width * 4 + c] * t
    return rgb
  }
  return { sample, tangent }
}
function ramp(low: number, high: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - low) / (high - low)))
  return t * t * (3 - 2 * t)
}
function encode(radiance: number) {
  return Math.min(255, Math.round(Math.log2(1 + radiance * 8) * 42.5))
}
const clear = panorama('rustig_koppie', '0a7431d4831e71d8690ab1be0a9baaec181962918166395cf14cbe1add6a84a9')
const cloud = panorama('sunflowers', 'd5bd90316896c6f9619f19752590f1ccac7b7190032aea28b808ccdbbc3b590e')
const buffer = Buffer.alloc(width * rows * 3)
for (let j = 0; j < rows; ++j) {
  const angle = (rows - j - .5) * rad
  // Match the afternoon's tangent while preserving both poles. The
  // second source supplies only the scattered, sunlit cumulus banks.
  const v = rows - Math.atan(Math.tan(angle) * clear.tangent / .44) / rad - .5
  const altitude = ramp(.042, .19, angle) * (1 - ramp(.92, 1.26, angle))
  for (let i = 0; i < width; ++i) {
    const [r, g, b] = clear.sample(i, v)
    const [cr, cg, cb] = cloud.sample(i, j)
    const az = Math.cos((i - width * .5 + .5) * rad)
    const towardSun = ramp(.1, .95, az)
    const mask = altitude * (1 - ramp(.42, .92, az)) *
      ramp(.617 + .21 * towardSun, 1.067 + .17 * towardSun, cr / cb)
    // Local white balance and exposure on the sky, before the renderer's
    // ACES transform. Compress the broad solar aureole but keep HDR glints.
    const white = ramp(.47, 2.8, g)
    const light = 2.52 * Math.pow(Math.min(g, 2.8), -.24) / (1 + .72 * Math.min(g, 2.8))
    const base = light * (1 - mask)
    const edge = mask * 3.46 / (1 + .17 * cg)
    const k = 3 * (j * width + i)
    buffer[k] = encode(r * base * (.788 + .283 * white) + (.86 * cr + .18 * cg) * edge)
    buffer[k+1] = encode(g * base + cg * edge)
    buffer[k+2] = encode(b * base * (1.48 - .58 * white) + (.72 * cb + .39 * cg) * edge)
  }
}
for (const size of [4096, 2048]) {
  const result = await sharp(buffer, { raw: { width, height: rows, channels: 3 } })
    .resize(size).webp({ quality: 97, smartSubsample: true, effort: 6 })
    .toFile(`public/sky/summer-${size}.webp`)
  console.log(result)
}
