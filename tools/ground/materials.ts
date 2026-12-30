/**
 * Rebuild with node --import tsx tools/ground/materials.ts.
 * All source fields, stones, grass blades, fissures and road repairs are generated here.
 * The maps are numeric data (linear, no colour conversion). Every field wraps on both axes.
 */
import sharp from 'sharp'
import { mkdir, writeFile } from 'node:fs/promises'
import { rng, clamp, lerp } from '../../src/core/math'

const out = new URL('../../public/ground/', import.meta.url)
await mkdir(out, { recursive: true })
const random = rng(0x91af41e)
const wrap = (n: number, k: number) => ((n % k) + k) % k
const smooth = (a: number) => a * a * (3 - 2 * a)
const byte = (n: number) => Math.max(0, Math.min(255, Math.round(255 * n)))

function noise(nx: number, ny = nx) {
  const grid = Float32Array.from({ length: nx * ny }, () => random() * 2 - 1)
  return (u: number, v: number) => {
    const fx = u * nx, fy = v * ny, i = Math.floor(fx), j = Math.floor(fy)
    const a = wrap(i, nx), b = (a + 1) % nx, c = wrap(j, ny) * nx, d = (c + nx) % grid.length
    const x = smooth(fx - i), y = smooth(fy - j)
    return lerp(lerp(grid[a + c], grid[b + c], x), lerp(grid[a + d], grid[b + d], x), y)
  }
}

function cloud(n: number, falloff: number, levels = 6) {
  const fn = Array.from({ length: levels }, (_, i) => noise(n * (1 << i)))
  return (u: number, v: number) => {
    let amp = 1, sum = 0
    for (const f of fn) {
      sum += amp * f(u, v)
      amp *= falloff
    }
    return sum
  }
}

class Tile {
  bytes: Uint8Array
  constructor(public w: number, public h = w) {
    this.bytes = new Uint8Array(w * h * 3)
  }
  pixel(i: number, r: number, g: number, b: number) {
    this.bytes[i * 3] = byte(r)
    this.bytes[i * 3 + 1] = byte(g)
    this.bytes[i * 3 + 2] = byte(b)
  }
  at(x: number, y: number) { return wrap(x, this.w) + this.w * wrap(y, this.h) }
  each(callback: (i: number, x: number, y: number, u: number, v: number) => void) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      callback(x + y * this.w, x, y, x / this.w, y / this.h)
    }
  }
  async save(name: string, quality: number) {
    const file = new URL(name + '.jpg', out)
    const data = await sharp(this.bytes, { raw: { width: this.w, height: this.h, channels: 3 } })
      .jpeg({ quality, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer()
    await writeFile(file, data)
    console.log(name, this.w, this.h, data.length)
  }
}

// A 2.6 m patch of rolled aggregate. The channels hold reflectance and two normal components.
async function aggregate() {
  const t = new Tile(768)
  const value = new Float32Array(t.w * t.h), height = new Float32Array(value.length)
  const sand = noise(258), bed = cloud(11, .63, 5)
  t.each((i, x, y, u, v) => {
    const n = bed(u, v) * .07 + sand(u, v) * .045 + (random() - .5) * .15
    value[i] = .374 + n
    height[i] = .12 + n * .67
  })
  for (let k = 0; k < 134000; k++) {
    const x = random() * t.w, y = random() * t.h
    const r = .7 + random() ** 3 * 2.4, theta = 6.283 * random(), aspect = 1 + random() * 1.1
    const c = Math.cos(theta) / r, s = Math.sin(theta) / r, color = .276 + random() ** 1.1 * .58
    const elev = .15 + random() * .44
    for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) {
      const a = (i - x) * c - (j - y) * s, b = ((i - x) * s + (j - y) * c) * aspect
      const q = a * a + b * b + random() * .19
      if (q > 1) continue
      const h = t.at(i, j)
      const alpha = clamp(3 * (1 - q), 0, 1)
      height[h] = lerp(height[h], elev - q * .15, alpha)
      value[h] = lerp(value[h], color - q * .112 + random() * .07, alpha)
    }
  }
  t.each((i, x, y) => {
    const a = height[t.at(x - 1, y)] - height[t.at(x + 1, y)]
    const b = height[t.at(x, y + 1)] - height[t.at(x, y - 1)]
    t.pixel(i, value[i] + .048 + (random() - .5) * .127, .5 + .68 * a, .5 + .68 * b)
  })
  return t.save('aggregate', 89)
}

// Coarse moisture, chalk and branching cracks with discoloured margins.
async function weather() {
  const t = new Tile(512)
  const rain = cloud(5, .56), dust = cloud(8, .69), root = cloud(3, .6)
  const fractures = new Float32Array(t.w * t.h)
  function crack(x: number, y: number, angle: number, length: number, w: number, depth: number) {
    let theta = angle
    for (let i = 0; i < length; i++) {
      if (random() < .12) theta = angle + (random() - .5) * 1.56
      const a = theta + (random() - .5) * 1.44
      x += Math.cos(a) * .8
      y += Math.sin(a) * .8
      const size = .25 + w * (1 - i / length) * (1 + .28 * random())
      for (let j = Math.floor(y - 3); j <= y + 3; j++) for (let k = Math.floor(x - 3); k <= x + 3; k++) {
        const d = Math.hypot(k - x, j - y) / size, h = t.at(k, j)
        fractures[h] = Math.max(fractures[h], Math.exp(-d * d * 1.7) * .78 + Math.exp(-d * .6) * .22)
      }
      if (depth && random() < .022) crack(x, y, theta + (random() > .5 ? 1 : -1) * 1.3, length * .37, w * .65, depth - 1)
    }
  }
  for (let i = 0; i < 17; i++) crack(random() * t.w, random() * t.w, random() * 6.283, 62 + random() * 213, .6 + random() * .72, 2)
  t.each((i, x, y, u, v) => t.pixel(i, .51 + rain(u, v) * .317, .5 + dust(u, v) * .235 + (random() - .5) * .076,
    fractures[i] * clamp(.82 + root(u, v) * .37, .06, 1)))
  return t.save('weather', 90)
}

// The decoder varies the colour between warm dried grass, cool turf and exposed soil.
async function blades() {
  const t = new Tile(512)
  const roots = cloud(6, .64), patches = cloud(3, .58), tips = noise(178)
  const lawn = new Float32Array(t.w * t.h)
  for (let k = 0; k < 166000; k++) {
    const x = t.w * random(), y = t.h * random(), a = 6.283 * random()
    const length = 1.7 + random() * 7, dx = Math.cos(a), dy = Math.sin(a), gain = (random() - .42) * .49
    for (let i = 0; i < length; i++) {
      const h = t.at(Math.floor(x + dx * i), Math.floor(y + dy * i))
      lawn[h] = lawn[h] * .42 + gain * (.35 + i / length)
    }
  }
  t.each((i, x, y, u, v) => t.pixel(i, .46 + lawn[i] + tips(u, v) * .075 + roots(u, v) * .093,
    .42 + patches(u, v) * .321 + lawn[i] * .29, .5 + (random() - .5) * .19 + lawn[i] * .76))
  return t.save('turf', 85)
}

// 14 x 48 m street tile. Repairs are signed around .5 to mix fresh blacktop and pale patches.
async function repairs() {
  const t = new Tile(512, 1024), f = noise(90, 203), coarse = noise(11, 28)
  const n = t.w * t.h, seal = new Float32Array(n), stain = new Float32Array(n), tar = new Float32Array(n)
  for (let k = 0; k < 42; k++) {
    const cx = t.w * random(), cy = t.h * random(), w = 5 + random() ** 3 * 39, h = 4 + random() ** 2 * 53
    const c = random() < .71 ? -.12 - random() * .3 : .12 + random() * .23
    for (let y = Math.floor(cy - h - 7); y < cy + h + 7; y++) for (let x = Math.floor(cx - w - 7); x < cx + w + 7; x++) {
      const dist = Math.max(Math.abs(x - cx) - w, (Math.abs(y - cy) - h) * 1.7)
        + f(x / t.w, y / t.h) * 1.45 + (random() - .5) * 1.12
      const i = t.at(x, y)
      if (dist < 0) seal[i] = c
      if (Math.abs(dist) < 2.1) tar[i] = Math.max(tar[i], (1 - Math.abs(dist) * .45) * (.58 + .42 * random()))
    }
  }
  for (let k = 0; k < 180; k++) {
    const cx = random() * t.w, cy = random() * t.h, r = 2 + random() ** 3 * 15
    for (let y = Math.floor(cy - r); y < cy + r; y++) for (let x = Math.floor(cx - r); x < cx + r; x++) {
      const d = Math.hypot(x - cx, (y - cy) * 1.37) / r + f(x / t.w, y / t.h) * .26
      if (d < 1) stain[t.at(x, y)] += (1 - d * d) * (.46 + random() * .37)
    }
  }
  for (let k = 0; k < 8; k++) {
    const x = random() * t.w, y = random() * t.h, len = random() * 127 + 66, swing = random() * 140 - 70
    for (let j = 0; j < len; j++) for (const side of [-1, 1]) {
      const q = j / len, u = x + swing * q * q * q + side * 28
      for (let i = Math.ceil(u - 3.6); i < u + 3.6; i++) {
        const gain = Math.sin(q * Math.PI) * (.47 + .24 * random()) * (1 - Math.abs(i - u) * .144)
        stain[t.at(i, Math.floor(y + j))] += gain
      }
    }
  }
  t.each((i, x, y, u, v) => t.pixel(i, .5 + seal[i] + coarse(u, v) * .075, tar[i], stain[i]))
  return t.save('repairs', 88)
}

await aggregate()
await weather()
await blades()
await repairs()
