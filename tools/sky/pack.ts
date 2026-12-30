// Offline conversion of the two CC0 radiance files listed in docs/sky.md.
// No material, routing or renderer dependencies in the game.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { FloatType } from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import sharp from 'sharp'

const width = 4096
const height = width / 4
const halfPi = Math.PI / 2
const sun = Math.atan2(.52, Math.hypot(.56, .65))

function read(degrees: number, hash: string) {
  const bytes = readFileSync(`artifacts/sky/${degrees}-4k.hdr`)
  if (createHash('sha256').update(bytes).digest('hex') !== hash) throw new Error('Unexpected source HDR')
  const image = new HDRLoader().setDataType(FloatType).parse(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  )
  const data = image.data
  if (!data || image.width !== width || image.height !== 2 * height) throw new Error('Invalid 4K panorama')
  // Estimate the centre of the solar disc with a flux-weighted centroid.
  let u = 0, y = 0, total = 0
  for (let i = 0; i < width * height; i++) {
    const flux = data[i * 4 + 1]
    if (flux < 1000) continue
    u += flux * ((i % width) + .5)
    y += flux * (Math.floor(i / width) + .5)
    total += flux
  }
  const offset = Math.round(u / total - width / 2)
  const delta = (halfPi * (1 - y / total / height) - sun) / Math.sin(2 * sun) ** 1.45
  const sample = [0, 0, 0]
  return (x: number, row: number, warp: number) => {
    // A smooth elevation change on the sun-facing side leaves the horizon
    // and zenith fixed, and retains the clouds' shape on the opposite side.
    const v = Math.max(0, row - delta * warp)
    const y0 = Math.floor(v)
    const i = (y0 * width + ((x + offset + width) % width)) * 4
    const j = y0 < height - 1 ? i + 4 * width : i
    for (let c = 0; c < 3; c++) sample[c] = data[i + c] + (data[j + c] - data[i + c]) * (v - y0)
    return sample
  }
}

function ramp(min: number, max: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - min) / (max - min)))
  return t * t * (3 - 2 * t)
}

// Preserve radiance above one. The shader adds the solar core separately.
function encode(radiance: number) {
  return Math.round(Math.min(255, Math.log2(1 + 8 * radiance) * (255 / 6)))
}

const cumulus = read(48, '3061c00a16ecae748e84fd6c44c04804f539c118bb66325db858bad87b11bf88')
const cirrus = read(38, '257fa01e23f33197156c4d69234a89111b143f747c8f1a356846256b747d150e')
const buffer = Buffer.alloc(width * height * 3)
for (let y = 0; y < height; y++) {
  const elevation = (1 - (y + .5) / height) * halfPi
  const shift = Math.sin(2 * elevation) ** 1.45 * height / halfPi
  for (let x = 0; x < width; x++) {
    const cosine = Math.cos(2 * Math.PI * ((x + .5) / width - .5))
    const warp = shift * ramp(-.8, .98, cosine)
    const [r, g, b] = cumulus(x, y, warp)
    const [rh, gh, bh] = cirrus(x, y, warp)
    // Use the blueness of clear air as a transmission mask. Wisps stay
    // behind the denser, lower clouds instead of ghosting through them.
    const clear = ramp(.18, .6, 1 - r / b)
    const wisps = 1 - ramp(.2, .6, 1 - rh / bh)
    const blend = clear * (.08 + .46 * wisps)
    const i = 3 * (y * width + x)
    buffer[i] = encode((.81 * r + .27 * g + .08 * b) * (1 - blend) + 1.04 * rh * blend)
    buffer[i + 1] = encode((.92 * g + .1 * b) * (1 - blend) + gh * blend)
    buffer[i + 2] = encode((.72 * b + .16 * g) * (1 - blend) + bh * blend)
  }
}

for (const size of [4096, 2048]) {
  const result = await sharp(buffer, { raw: { width, height, channels: 3 } })
    .resize(size).webp({ quality: 98, smartSubsample: true, effort: 6 })
    .toFile(`public/sky/clouds-${size}.webp`)
  console.log(result)
}
