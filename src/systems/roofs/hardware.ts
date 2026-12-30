import {
  BufferGeometry, Color, Float32BufferAttribute, IcosahedronGeometry, Vector3,
} from 'three'
import { rng } from '../../core/math'

// Revolution profiles are listed bottom to top. A repeated ring at a sharp
// shoulder gets independent normals, avoiding rounded highlights across a lip.
type Ring = [radius: number, y: number, tint: number]
export function spun(segments: number, rings: Ring[]) {
  const positions: number[] = [], normals: number[] = [], uv: number[] = []
  const colors: number[] = [], index: number[] = []
  for (let i = 1; i < rings.length; i++) {
    const [a, ya, ca] = rings[i - 1], [b, yb, cb] = rings[i]
    const offset = positions.length / 3, length = Math.hypot(yb-ya, a-b)
    for (let j = 0; j <= segments; j++) {
      const u = j / segments, x = Math.cos(u*Math.PI*2), z = Math.sin(u*Math.PI*2)
      positions.push(x*a, ya, z*a, x*b, yb, z*b)
      for (let k = 0; k < 2; k++) normals.push(x*(yb-ya)/length, (a-b)/length, z*(yb-ya)/length)
      uv.push(u, .5+ya, u, .5+yb)
      colors.push(ca,ca,ca, cb,cb,cb)
      if (!j) continue
      const m = offset + j*2
      if (a > 0) index.push(m-2, m-1, m)
      if (b > 0) index.push(m, m-1, m+1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new Float32BufferAttribute(colors, 3))
  g.setIndex(index)
  return g
}

// A rolled throat, shadowed well and return flange frame each axial impeller.
export function fanShroud() {
  return spun(24, [
    [.487,-.5,.54], [.46,.31,.88], [.468,.5,1], [.426,.5,1],
    [.418,.25,.52], [.418,-.5,.16],
  ])
}

// Centrifugal roof exhaust with a swollen cap, dark mesh and flashing skirt.
export function exhaust() {
  return spun(16, [
    [.42,-.5,.45], [.31,-.38,.91], [.31,-.13,.7], [.36,-.11,.69],
    [.37,-.08,.2], [.37,.13,.1], [.5,.12,.31], [.5,.19,.96],
    [.405,.39,1], [.27,.465,.94], [0,.5,.92],
  ])
}

export function hoop() {
  return spun(24, [[.48,-.5,.17], [.5,-.39,.32], [.5,.23,.83], [.48,.5,1]])
}

/** The raised guard stays fixed. Only vertices below the center plane rotate.
 * The bottom disc covers the printed blades used by the distant proxy. */
export function impeller() {
  const pos: number[] = [], colors: number[] = [], indices: number[] = [], uv: number[] = []
  function vertex(a: number, radius: number, y: number, tint: number) {
    const x = Math.cos(a)*radius, z = Math.sin(a)*radius
    pos.push(x,y,z)
    colors.push(tint, tint, tint)
    uv.push(x+.5,z+.5)
    return colors.length/3-1
  }
  for (let j=0;j<28;j++) {
    const a = j*Math.PI/14, b = (j+1)*Math.PI/14
    const base = vertex(0,0,-.49,.036)
    indices.push(base,vertex(b,.43,-.49,.017),vertex(a,.43,-.49,.017))
    for (const r of [.141,.225,.317,.391]) {
      const i = vertex(a,r,.41,.56)
      vertex(b,r,.41,.79)
      vertex(b,r+.009,.41,.86)
      vertex(a,r+.009,.41,.58)
      indices.push(i,i+1,i+2,i,i+2,i+3)
    }
  }
  for (let j=0; j<7; j++) {
    const angle = j*2*Math.PI/7
    for (let n=0; n<=3; n++) {
      const t = n/3, r = .053 + t*.339, a = angle + t*t*.38
      const i = vertex(a,r,-.389,.092)
      vertex(a+.34+.19*t,r,-.083,.38)
      if (n>0) indices.push(i-2,i-1,i,i,i-1,i+1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos,3))
  g.setAttribute('uv', new Float32BufferAttribute(uv,2))
  g.setAttribute('color', new Float32BufferAttribute(colors,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

/** Uneven clipped leaves. The lower branches sit inside the planter. */
export function foliage() {
  const g = new IcosahedronGeometry(.5, 1)
  const pos = g.getAttribute('position'), n = g.getAttribute('normal')
  const c = new Color(), rgb = [], random = rng(3807)
  const v = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const a = Math.sin(v.x*32 + v.z*11 - v.y*45) * .5 + .5
    v.multiplyScalar(.83 + .17*a)
    pos.setXYZ(i, v.x, v.y, v.z)
    const light = .45 + .52*v.y + .32*random() + .45*a
    c.setRGB(light*.94, light, light*.78)
    rgb.push(c.r, c.g, c.b)
    n.setXYZ(i, v.x*1.9, v.y*1.9 + .16, v.z*1.9)
  }
  g.setAttribute('color', new Float32BufferAttribute(rgb,3))
  return g
}
