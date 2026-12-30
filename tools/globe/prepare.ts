// Offline only. Run with "npx tsx tools/globe/prepare.ts" from the project root.
import { access, mkdir, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { regions, regionWidth, regionHeight } from '../../src/systems/globe/regions.ts'

const origin = 'https://assets.science.nasa.gov/content/dam/science/esd/eo/'
const blue = 'images/bmng/bmng-base/august/world.200408.3x'
const files = {
  'world.200408.3x21600x10800.jpg': blue + '21600x10800.jpg',
  'A1.jpg': blue + '21600x21600.A1.jpg',
  'B1.jpg': blue + '21600x21600.B1.jpg',
  'gebco_08_rev_elev_21600x10800.jpg': 'images/bmng/topography/gebco_08_rev_elev_21600x10800.jpg',
  'bath.jpg': 'images/bmng/bathymetry/gebco_08_rev_bath_21600x10800.jpg',
  'BlackMarble_2016_3km_gray.jpg': 'images/imagerecords/144000/144897/BlackMarble_2016_3km_gray.jpg',
  'cloud_combined_2048.jpg': 'content-feature/bluemarble/images/cloud_combined_2048.jpg',
}
const source = 'artifacts/globe/'
const output = 'public/globe/'
await Promise.all([source, output].map(p => mkdir(p, { recursive: true })))
sharp.cache(false)
sharp.concurrency(2)
for (const [name, path] of Object.entries(files)) {
  const local = source + name
  if (await access(local).then(() => true, () => false)) continue
  const result = await fetch(origin + path)
  if (!result.ok || !result.headers.get('content-type')?.startsWith('image/jpeg')) throw Error(path)
  await writeFile(local, Buffer.from(await result.arrayBuffer()))
}
const open = (name: string) => sharp(source + name, { limitInputPixels: 21600 ** 2, sequentialRead: true })
const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)))

// Derivatives point along geographic east and north. Encode as two signed
// slopes plus radiance, with a zero slope at 128. Lossless coding matters
// here because YUV subsampling smears lights into the normal vectors.
async function fields(width: number, suffix: string) {
  const height = width / 2
  const z = await open('gebco_08_rev_elev_21600x10800.jpg').resize(width).greyscale().raw().toBuffer()
  const lights = await open('BlackMarble_2016_3km_gray.jpg').resize(width).greyscale().raw().toBuffer()
  const pixels = Buffer.alloc(width * height * 3)
  // NASA scaled the height field over 0..6400 m. Enhance the gentle slopes
  // that survive resampling, compensating for converging meridians.
  const gain = 128 * 6.4 / 255 * 7 / (2 * 40075 / width)
  for (let y = 0; y < height; y++) {
    const dx = gain / Math.max(.3, Math.sin(Math.PI * (y + .5) / height))
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const east = x < width - 1 ? i + 1 : i + 1 - width
      const west = x ? i - 1 : i - 1 + width
      pixels[i * 3] = clamp(128 + (z[west] - z[east]) * dx)
      pixels[i * 3 + 1] = clamp(128 + (z[y < height - 1 ? i + width : i] - z[y ? i - width : i]) * gain)
      pixels[i * 3 + 2] = lights[i] > 2 ? lights[i] : 0
    }
  }
  await sharp(pixels, { raw: { width, height, channels: 3 } }).webp({ lossless: true, effort: 5 })
    .toFile(output + 'terrain-' + suffix + '.webp')
}

async function cutRegion({ id, lat, lon }: typeof regions[number]) {
  const width = regionWidth * 240, height = regionHeight * 240
  const west = Math.round((180 + lon) * 240 - width / 2)
  const top = Math.round((90 - lat) * 240 - height / 2)
  const parts: { input: Buffer; left: number; top: number }[] = []
  // Chicago spans the A1/B1 seam at 90 W.
  for (const [offset, name] of [[0, 'A1.jpg'], [21600, 'B1.jpg']] as const) {
    const start = Math.max(offset, west)
    const size = Math.min(offset + 21600, west + width) - start
    if (size <= 0) continue
    const input = await open(name).extract({ left: start - offset, top, width: size, height }).png().toBuffer()
    parts.push({ input, left: start - west, top: 0 })
  }
  const patch = await sharp({ create: { width, height, channels: 3, background: '#000' } })
    .composite(parts).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  // Blue Marble's offshore pixels are nearly black. Derive a gentle
  // turquoise shelf tint from depth and the local land fraction. The
  // bathymetric raster has one quarter the angular resolution of the tiles.
  const depths = await open('bath.jpg')
    .extract({ left: west / 4, top: top / 4, width: width / 4, height: height / 4 })
    .resize(width, height).greyscale().blur(7).raw().toBuffer()
  const land = Buffer.alloc(width * height)
  const pixels = patch.data
  const channels = patch.info.channels
  for (let i = 0; i < land.length; i++) {
    const [r, g, b] = [pixels[i * channels], pixels[i * channels + 1], pixels[i * channels + 2]]
    land[i] = Math.max(r, g) < 13 || (r < 16 && b > r + 8 && b > g + 3) ? 0 : 255
  }
  const shore = await sharp(land, { raw: { width, height, channels: 1 } })
    .greyscale().blur(36).raw().toBuffer()
  for (let i = 0; i < land.length; i++) {
    if (land[i]) continue
    const shelf = Math.exp((depths[i] - 255) * .43)
    pixels[i * channels] = 2
    pixels[i * channels + 1] = clamp(8 + 19 * shelf + 20 * shore[i] / 255)
    pixels[i * channels + 2] = clamp(24 + 12 * shelf + 7 * shore[i] / 255)
  }
  for (const tier of ['high', 'low']) {
    await sharp(pixels, { raw: { width, height, channels } }).resize(tier === 'high' ? width : width/2).sharpen({ sigma: .75 })
      .webp({ quality: 88, smartSubsample: true }).toFile(output + id + '-' + tier + '.webp')
  }
}
for (const tier of ['high', 'low']) {
  const width = tier === 'high' ? 4096 : 2048
  await open('world.200408.3x21600x10800.jpg').resize(width).sharpen({ sigma: .7 })
    .webp({ quality: 93, smartSubsample: true }).toFile(output + 'surface-' + tier + '.webp')
  await open('cloud_combined_2048.jpg').resize(width / 2).greyscale()
    .webp({ quality: 91 }).toFile(output + 'clouds-' + tier + '.webp')
  await fields(width, tier)
}
for (const region of regions) await cutRegion(region)
