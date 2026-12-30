import {
  BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, LinearFilter,
  LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, Vector3,
} from 'three'
import { clamp, rng } from '../../core/math'

// Grain runs along each board, including the inclined members. The right
// strip of this small linear mask is porous masonry / torn paper instead.
function* grain(size: number) {
  const pixels = new Uint8Array(size * size * 4)
  const random = rng(0x6f7573)
  const annual = Float32Array.from({length: 160}, () => random() * 42)
  for (let y = 0; y < size; y++) {
    const angle = 2 * Math.PI * y / size
    for (let x = 0; x < size; x++) {
      let shade = 216 + random() * 38
      if (x < 160) {
        const dx = x - (y < 128 ? 41 : 114), dy = (y % 128 - 62) * .54
        const d = Math.sqrt(dx * dx + dy * dy)
        const warp = dx * clamp(1 - d / 24, 0, 1) ** 2
        const u = x + .84 * Math.sin(angle + x * .054) + .35 * Math.sin(3 * angle) - 3 * warp
        const ring = Math.sin(u * 1.23 + Math.sin(u * .34))
        const late = Math.max(0, ring)
        shade -= annual[clamp(Math.floor(u), 0, 159)] + 41 * late * late * late * late * late
        if (d < 9) shade *= .38 + .052 * d + .14 * Math.sin(d * 3)
      } else if (random() < .037) shade *= .45 + random() * .45
      const i = (y * size + x) * 4
      pixels[i] = pixels[i + 1] = pixels[i + 2] = clamp(shade, 0, 255)
      pixels[i + 3] = 255
    }
    if (y % 16 === 15 && y + 1 < size) yield
  }
  return pixels
}

export function finish() {
  // Keep the average albedo while the mipmapped detail is made in strips.
  // Publish all the rows together to avoid seams and partial GPU uploads.
  const size = 256, pixels = new Uint8Array(size * size * 4).fill(214)
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255
  const rows = grain(size)
  let ready = false
  const map = new DataTexture(pixels, size, size)
  map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  const material = new MeshStandardMaterial({
    name: 'Exposed pine and plaster', vertexColors: true, map, roughness: .89, side: DoubleSide,
  })
  return {
    material,
    update(wet: number) {
      if (!ready) {
        const strip = rows.next()
        if (strip.done) {
          pixels.set(strip.value)
          map.needsUpdate = true
          ready = true
        }
      }
      material.roughness = .89 - .29 * wet
      material.color.setScalar(1 - .2 * wet)
    },
    dispose() { map.dispose(); material.dispose() },
  }
}

export const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1)
export const point = (x: number, y: number, z: number) => new Vector3(x, y, z)

// One indexed mesh per visible site. Flat normals keep the milled edges
// distinct. Narrow chamfers pick up the sun at street distances.
export class Stock {
  private position: number[] = []
  private normal: number[] = []
  private color: number[] = []
  private uv: number[] = []
  private index: number[] = []
  private n = new Vector3()
  private edge = new Vector3()
  private tint = new Color()
  private random: () => number

  constructor(seed: number, readonly close: boolean, private readonly soot: number) {
    this.random = rng(seed ^ 0x73417)
  }

  private vertex(p: Vector3, u: number, v: number, light: number) {
    // Contact dirt fades out over the bottom course. Leave shaded texture
    // visible even at dusk and through the post pass.
    if (p.y < .46) light *= .43 + 1.24 * Math.max(0, p.y)
    this.position.push(p.x, p.y, p.z)
    this.normal.push(this.n.x, this.n.y, this.n.z)
    this.uv.push(u, v)
    this.color.push(this.tint.r * light, this.tint.g * light, this.tint.b * light)
  }

  face(a: Vector3, b: Vector3, c: Vector3, d: Vector3, color: number,
    light = 1, endLight = light, u = .66, span = .29, v = 0, length = 1) {
    this.n.subVectors(b, a).cross(this.edge.subVectors(d, a)).normalize()
    this.tint.setHex(color)
    const first = this.position.length / 3
    const burn = 1 - this.soot * .42
    this.vertex(a, u, v, light * burn)
    this.vertex(b, u, v + length, endLight * burn)
    this.vertex(c, u + span, v + length, endLight * burn)
    this.vertex(d, u + span, v, light * burn)
    this.index.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }

  // The direction and the depth axis describe a piece of dimensional stock.
  // The far end can be ripped across the grain, leaving long sharp fibres.
  member(a: Vector3, b: Vector3, width: number, depth: number, axis: Vector3,
    color: number, split = false, pine = true) {
    const length = a.distanceTo(b)
    if (length < .001) return
    const dir = b.clone().sub(a).divideScalar(length)
    const across = new Vector3().crossVectors(dir, axis).normalize()
    const back = new Vector3().crossVectors(across, dir)
    const x = width * .5, z = depth * .5
    const lip = this.close && pine ? Math.min(.0035, x * .23, z * .23) : 0
    const profile = lip ? [
      [-x+lip,-z], [x-lip,-z], [x,-z+lip], [x,z-lip],
      [x-lip,z], [-x+lip,z], [-x,z-lip], [-x,-z+lip],
    ] : [[-x,-z], [x,-z], [x,z], [-x,z]]
    const start: Vector3[] = [], end: Vector3[] = []
    const tear = split ? Math.min(.145, length * .27) : 0
    for (const [u, v] of profile) {
      start.push(a.clone().addScaledVector(across, u).addScaledVector(back, v))
      end.push(b.clone().addScaledVector(across, u).addScaledVector(back, v)
        .addScaledVector(dir, -tear * this.random()))
    }
    const tone = (.78 + this.random() * .34) * (1 - this.soot * (.27 + this.random() * .63))
    const v = this.random()
    for (let i = 0, j = profile.length - 1; i < profile.length; j = i++) {
      const span = pine ? Math.min(.48, start[i].distanceTo(start[j]) * 1.7) : .29
      const u = pine ? .012 + this.random() * (.58 - span) : .66
      this.face(start[j], end[j], end[i], start[i], color,
        tone * (dir.y > .8 ? .75 : .91), tone, u, span, v, length * .62)
    }
    // Fan caps avoid across-grain seams even at an unevenly snapped end.
    for (const top of [false, true]) {
      const vertices = top ? end : start
      this.n.copy(dir).multiplyScalar(top ? 1 : -1)
      this.tint.setHex(split && top ? 0xf0cf99 : color)
      const base = this.position.length / 3
      for (let i = 0; i < vertices.length; i++) {
        const [u, v] = profile[i]
        this.vertex(vertices[i], .81 + u / width * .27, v / depth, tone * (pine ? .86 : 1))
        if (i >= 2) this.index.push(base, base + i - Number(!top), base + i - Number(top))
      }
    }
    if (split && this.close && width > .02) {
      for (const side of [-1, 1]) {
        const foot = b.clone().addScaledVector(dir, -tear * 1.15)
          .addScaledVector(across, side * x * .53).addScaledVector(back, z * (this.random() - .5))
        const tip = foot.clone().addScaledVector(dir, tear * (1.1 + this.random() * .47))
          .addScaledVector(across, side * .028)
        this.member(foot, tip, .007, .015, axis, 0xd5ad79, false, false)
      }
    }
  }

  geometry() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.position, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.normal, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.color, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.index)
    return g
  }
}
