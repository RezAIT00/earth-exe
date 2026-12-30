import { BufferGeometry, Float32BufferAttribute } from 'three'
import { LENGTH } from './swing'

const TAU = 2 * Math.PI
type Profile = [radius: number, height: number, wear: number, paint?: number][]
type Point = [x: number, y: number, z: number]

// Build two indexed batches in units of the ball radius. Separate the upper
// block at its transverse pin so the sling stays vertical throughout the arc.
class Forgings {
  positions: number[] = []
  uv: number[] = []
  finish: number[] = []
  indices: number[] = []
  seams: number[] = []

  vertex(x: number, y: number, z: number, u: number, v: number, wear: number, paint = 0) {
    this.positions.push(x, y, z)
    this.uv.push(u, v)
    this.finish.push(wear, paint)
  }

  grid(n: number, rows: number, point: (u: number, j: number) => void) {
    for (let j = 0; j < rows; j++) {
      const start = this.positions.length / 3
      this.seams.push(start, start + n)
      for (let i = 0; i <= n; i++) {
        point(i / n, j)
        const k = start + i
        if (j && i < n) this.indices.push(k - n - 1, k - n, k, k, k - n, k + 1)
      }
    }
  }

  lathe(n: number, profile: Profile, orient?: (x: number, y: number, z: number) => Point) {
    let v = 0
    this.grid(n, profile.length, (u, j) => {
      const [r, y, wear, paint] = profile[j]
      if (!u && j) v += Math.hypot(y - profile[j - 1][1], r - profile[j - 1][0])
      const x = r * Math.sin(u * TAU), z = r * Math.cos(u * TAU)
      const p: Point = orient ? orient(x, y, z) : [x, y, z]
      this.vertex(...p, u * (r > .5 ? 4 : 1), v, wear, paint)
    })
  }

  link(y: number, yaw: number, radius: number, straight: number, bar: number, low: boolean) {
    const n = low ? 12 : 24, m = low ? 6 : 10
    const c = Math.cos(yaw), s = Math.sin(yaw)
    this.grid(n, m + 1, (u, j) => {
      const a = TAU * u, b = TAU * j / m
      const r = radius + bar * Math.cos(b)
      const x = Math.cos(a) * r, z = Math.sin(b) * bar
      const dy = Math.sin(a) * r + (u === 0 || u === 1 || u <= .5 ? straight : -straight)
      // Bright bearing faces on the inside of each tensioned link.
      const burnish = Math.max(0, -Math.cos(b)) * Math.sin(a) ** 4
      this.vertex(c * x + s * z, y + dy, c * z - s * x, u, j / m * .27, .24 + .63 * burnish)
    })
  }

  geometry() {
    const g = new BufferGeometry()
    g.setIndex(this.indices)
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    g.setAttribute('millFinish', new Float32BufferAttribute(this.finish, 2))
    g.computeVertexNormals()
    const n = g.attributes.normal
    for (let i = 0; i < this.seams.length; i += 2) {
      const a = this.seams[i], b = this.seams[i + 1]
      const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b)
      const length = Math.hypot(x, y, z) || 1
      n.setXYZ(a, x / length, y / length, z / length)
      n.setXYZ(b, x / length, y / length, z / length)
    }
    return g
  }
}

export function hammer(low: boolean) {
  const g = new Forgings()
  const n = low ? 48 : 96, m = low ? 28 : 58, k = low ? 12 : 24
  g.grid(n, m + 1, (u, j) => {
    const a = TAU * u, b = (j / m - .5) * Math.PI
    const x = Math.cos(b) * Math.sin(a), y = Math.sin(b), z = Math.cos(b) * Math.cos(a)
    // Shallow forging irregularities, two flattened strike faces and a
    // battered shoulder. Preserve the pole and belt contact dimensions.
    const wave = Math.sin(12 * x + 9 * z) * Math.sin(16 * z - 7 * y) * Math.sin(11 * y + x)
    const dent = Math.max(0, x * .58 + y * .37 - z * .725 - .963)
      + Math.max(0, z * .74 - y * .514 - x * .435 - .955)
    const scale = .981 + .006 * wave - .66 * dent
    const wear = .096 + .044 * wave + 1.7 * dent - .2 * Math.max(0, 1 - Math.abs(y) * 5.5)
    g.vertex(x * scale, y * (scale + .019), z * scale, 2 * u, j / m, wear)
  })
  // Stepped, rolled striking hoop. The two raised edges are scoured bare.
  g.lathe(n, [
    [.946, -.152, -.18], [.979, -.136, -.18], [.997, -.116, .81],
    [1, -.098, .67], [.988, -.088, -.11], [.988, -.079, -.12],
    [1, -.068, .42], [1, .068, .23], [.988, .079, -.12],
    [.988, .088, -.11], [1, .098, .63], [.997, .116, .83],
    [.979, .136, -.15], [.946, .152, -.18]
  ])
  // Radial hex fasteners with a turned washer and recessed dark socket.
  for (let i = 0; i < 20; i++) {
    const a = (i + .5) * TAU / 20, c = Math.cos(a), s = Math.sin(a)
    g.lathe(6, [[.037, .991, -.18], [.037, 1.006, -.09], [.029, 1.008, .51],
      [.029, 1.018, .25], [.023, 1.024, .54], [.012, 1.024, .24], [.009, 1.013, -.28], [0, 1.013, -.3]],
      (x, y, z) => [s * y + c * x, -z, c * y - s * x])
  }
  g.lathe(2 * k, [[.405, .882, -.16], [.378, .939, .27], [.365, .947, .62],
    [.319, .947, -.16], [.307, .962, -.08], [.301, 1.007, .3], [.282, 1.022, .53],
    [.23, 1.022, -.07], [.211, 1.061, .11], [.162, 1.101, .41], [0, 1.101, .09]])
  // Each round end bears on the next, with a quarter-turn between links.
  g.link(1.18, .44, .128, 0, .048, low)
  for (let i = 0; i < 6; i++) g.link(1.409 + i * .296, .44 + (i + 1) * Math.PI / 2, .109, .076, .037, low)
  g.link(3.117, .44 + Math.PI / 2, .128, 0, .048, low)
  g.lathe(k, [[0, 3.17, -.14], [.127, 3.17, .09], [.14, 3.197, .54], [.14, 3.25, .16],
    [.124, 3.258, -.12], [.116, 3.286, .31, 1], [.078, 3.506, .34, 1], [.078, 3.526, -.09],
    [.087, 3.541, .43], [.087, 3.568, .47], [.052, 3.573, -.18]])
  // Helically laid wire rope. Keep the same outer diameter on the low tier.
  const cableSteps = low ? 12 : 64
  g.grid(low ? 10 : 30, cableSteps + 1, (u, j) => {
    const v = j / cableSteps, a = u * TAU
    const lay = Math.cos(6 * a - TAU * 16 * v), r = .055 + (low ? 0 : .004 * lay)
    g.vertex(Math.sin(a) * r, 3.55 + v * (LENGTH - 3.72), Math.cos(a) * r, u, v * 3, .26 + .25 * lay)
  })
  g.lathe(k, [[.049, LENGTH - .396, -.17], [.091, LENGTH - .38, .61], [.091, LENGTH - .326, .25],
    [.078, LENGTH - .314, -.06], [.132, LENGTH - .226, .18], [.132, LENGTH - .095, .3]])
  g.lathe(k, [[0, -.11, .24], [.126, -.11, .24], [.147, -.095, .51],
    [.147, .095, .21], [.126, .11, .45], [0, .11, .07]], (x, y, z) => [y, LENGTH - x, z])
  return g.geometry()
}

export function overhead(low: boolean) {
  const g = new Forgings(), k = low ? 12 : 24
  g.lathe(k, [[0, -.252, .35], [.072, -.252, .54], [.09, -.226, .13], [.09, .226, .14],
    [.072, .252, .58], [0, .252, .35]], (x, y, z) => [y, -x, z])
  for (const side of [-1, 1]) {
    const x0 = side * .159
    g.lathe(k, [[.076, -.047, -.14], [.175, -.047, .21, 1], [.192, -.033, .46],
      [.192, .033, .22, 1], [.175, .047, .31, 1], [.076, .047, -.14]],
      (x, y, z) => [x0 + y, -x, z])
    g.lathe(10, [[.084, .04, .15], [.084, .228, .29, 1], [.075, .284, .44], [.071, .319, .21],
      [.048, .333, -.14], [.048, 8, .22], [.048, 170, .2]], (x, y, z) => [x0 + x, y, z])
  }
  return g.geometry()
}
