import { BufferGeometry, Color, DataTexture, Float32BufferAttribute, FloatType, RGBAFormat } from 'three'
import { rng } from '../../core/math'
import { complexion, outfits } from './actors'

const enum Dye { Skin, Hair, Shirt, Pants, Shoes, Sole, Brow, Lip, Collar, Eye, White, Cap, Bag, Bun, Zip, Glasses, Sleeve }
const pants = [0x262933, 0x39485b, 0x56617a, 0x494744, 0x303f51, 0x202428, 0x68634e, 0xa7977d]
const skin = [0xd9a286, 0xa4785a, 0xe4b298, 0x714333, 0xbf886d, 0xd19c84, 0x936347, 0xdeb198]
const hair = [0x241c17, 0x443225, 0x141215, 0x776047, 0x1f1716, 0x4a2a1e, 0xa78657, 0x8e8983]

export function wardrobe() {
  const data = new Float32Array(128 * 17 * 4)
  const rand = rng(78021), color = new Color()
  const choose = (colors: number[]) => colors[Math.floor(colors.length * rand())]
  for (let row = 0; row < 128; row++) {
    function dye(slot: Dye, hex: number, value = 1, present = true) {
      const k = (row * 17 + slot) * 4
      color.setHex(hex).multiplyScalar(value).toArray(data, k)
      data[k + 3] = present ? 1 : 0
    }
    // Keep the same top, sleeve length and complexion through the LOD swap.
    const model = row % 4, top = outfits[model][(row >> 2) & 7].getHex()
    const flesh = skin[complexion(row)], locks = choose(hair)
    const cap = model === 0 && rand() < .12, sneakers = model < 2
    dye(Dye.Skin, flesh)
    dye(Dye.Hair, locks)
    const fade = .88 + .28 * rand()
    const short = model === 0
    dye(Dye.Shirt, top, fade)
    dye(Dye.Sleeve, short ? flesh : top, short ? 1 : fade)
    if (short) data[(row * 17 + Dye.Sleeve) * 4 + 3] = 2
    dye(Dye.Pants, choose(pants))
    dye(Dye.Shoes, sneakers && rand() < .35 ? 0xc5c1b7 : choose([0x24242b, 0x40352e, 0x3b4856, 0x1f2123]))
    dye(Dye.Sole, sneakers ? 0xbdbab1 : 0x161619)
    dye(Dye.Brow, locks, .72)
    dye(Dye.Lip, flesh, .45)
    dye(Dye.Collar, rand() < .5 ? top : 0xb2a99b, .61)
    dye(Dye.Eye, 0x241917)
    dye(Dye.White, flesh, 1.17)
    dye(Dye.Cap, choose(pants), 1, cap)
    dye(Dye.Bag, choose([0x423e38, 0x3d332f, 0x373a43, 0x7e5938, 0x283446]), 1, model === 3)
    dye(Dye.Bun, locks, 1, model === 1)
    dye(Dye.Zip, top, .48, rand() < .55 && !short)
    dye(Dye.Glasses, 0x262428, 1, rand() < .135)
  }
  const map = new DataTexture(data, 17, 128, RGBAFormat, FloatType)
  map.needsUpdate = true
  return map
}

// Rings are authored in metres, feet on y=0, facing local +Z. The last
// component is the blend into the adjacent joint at a sleeve or trouser seam.
type Ring = [y: number, rx: number, rz: number, z?: number, shade?: number, blend?: number]
export function figure(level: number) {
  const positions: number[] = [], joints: number[] = [], colors: number[] = [], faces: number[] = []
  const close = level === 0, far = level === 2
  const n = close ? 14 : far ? 4 : 8
  function shell(bone: number, dye: Dye, x: number, rings: Ring[], sides = n, other = bone) {
    const start = positions.length / 3
    for (let i = 0; i < rings.length; i++) {
      const [y, rx, rz, z = 0, value = 1, blend = 0] = rings[i]
      for (let j = 0; j < sides; j++) {
        const t = j / sides * Math.PI * 2, c = Math.cos(t), s = Math.sin(t)
        positions.push(x + rx * s, y, z + rz * c)
        joints.push(bone, other, blend, dye)
        // Slightly darken seams, the insides of sleeves and the underside of hems.
        const occlusion = value * (1 - .082 * Math.max(0, -Math.sign(x) * s))
        colors.push(occlusion, occlusion, occlusion)
        if (i === 0) continue
        const a = start + (i - 1) * sides + j
        const b = j === sides - 1 ? a - sides + 1 : a + 1
        faces.push(a, b, a + sides, b, b + sides, a + sides)
      }
    }
    const last = start + sides * (rings.length - 1)
    for (let j = 1; j < sides - 1; j++) {
      faces.push(start, start + j + 1, start + j, last, last + j, last + j + 1)
    }
  }
  function oval(bone: number, dye: Dye, x: number, y: number, z: number, rx: number, ry: number, rz: number, sides = 8) {
    shell(bone, dye, x, [[y - ry, rx * .26, rz * .26, z, .65],
      [y - ry * .45, rx * .87, rz * .87, z, .85], [y + ry * .2, rx, rz, z],
      [y + ry * .8, rx * .67, rz * .65, z], [y + ry, rx * .21, rz * .2, z]], sides)
  }

  shell(1, Dye.Shirt, 0, far ? [[.91, .18, .12], [1.415, .23, .139], [1.51, .092, .09]] : [
    [.912, .187, .132, -.005, .62, 1], [.944, .189, .133, -.003, .92, .9],
    [.978, .181, .126, 0, .86, .55], [1.011, .178, .123, .004, .74, .24],
    [1.042, .183, .129, .004, 1], [1.118, .165, .122, .004, .96],
    [1.203, .174, .122, -.003], [1.345, .209, .14, -.004],
    [1.423, .222, .123, -.011], [1.463, .206, .103, -.008],
    [1.495, .132, .09, 0, .89], [1.505, .074, .076, 0, .69],
  ], n, 0)
  if (!far) {
    shell(0, Dye.Pants, 0, [[.842, .108, .074, -.019, .58], [.867, .156, .101, -.017, .82],
      [.9, .174, .119, -.008, .83], [.951, .171, .114, -.003, .72]])
    shell(1, Dye.Skin, 0, [[1.465, .069, .072, .006, .54], [1.573, .056, .065, .011, .79]])
    shell(1, Dye.Collar, 0, [[1.478, .105, .09, 0, .78], [1.49, .108, .097], [1.527, .077, .083]])
    shell(1, Dye.Bag, 0, [[1.027, .117, .047, -.148, .53], [1.09, .16, .084, -.164],
      [1.351, .148, .087, -.17], [1.43, .093, .047, -.136]], 8)
    if (close) {
      shell(1, Dye.Zip, 0, [[.96, .006, .006, .122], [1.06, .006, .006, .129],
        [1.18, .006, .006, .119], [1.35, .006, .006, .137], [1.48, .006, .006, .09]], 5)
      oval(1, Dye.Bag, 0, 1.15, -.244, .125, .084, .034)
    }
  }
  shell(2, Dye.Skin, 0, far ? [[1.478, .071, .079, .01], [1.685, .092, .098, .012]] : [
    [1.521, .032, .033, .062, .61], [1.54, .051, .059, .045, .88],
    [1.572, .073, .079, .025], [1.607, .079, .092, .011],
    [1.631, .082, .096, .009, .94], [1.65, .083, .097, .005, .79],
    [1.672, .084, .101, .006], [1.711, .078, .095, .006],
    [1.737, .058, .072, .006], [1.751, .024, .038, .006],
  ], close ? 20 : n)
  shell(2, Dye.Hair, 0, far ? [[1.667, .094, .102], [1.757, .071, .079]] : [
    [1.555, .058, .043, -.052, .57], [1.615, .081, .064, -.04, .77],
    [1.681, .09, .098, -.012], [1.703, .089, .107, .002, .91],
    [1.743, .068, .089, -.003], [1.762, .031, .05, .002],
  ])
  if (!far) {
    oval(2, Dye.Bun, 0, 1.678, -.112, .065, .061, .066)
    shell(2, Dye.Cap, 0, [[1.669, .096, .116, 0, .76], [1.706, .095, .117], [1.753, .075, .097], [1.776, .028, .046]])
    oval(2, Dye.Cap, 0, 1.68, .113, .087, .008, .069)
  }
  if (close) {
    shell(2, Dye.Skin, 0, [[1.598, .012, .008, .102, .58], [1.607, .017, .014, .111, .82],
      [1.619, .011, .012, .11], [1.655, .008, .01, .097]], 8)
    oval(2, Dye.Lip, 0, 1.576, .104, .022, .0037, .0038)
    oval(2, Dye.Glasses, 0, 1.642, .111, .017, .0024, .0022)
  }
  for (let k = 0; k < 2; k++) {
    const sign = k ? 1 : -1, x = .091 * sign, shoulder = .219 * sign
    const leg = k * 5 + 3, calf = leg + 1, foot = leg + 2, arm = leg + 3, wrist = leg + 4
    if (close) {
      oval(2, Dye.Skin, sign * .081, 1.618, -.004, .012, .033, .019)
      oval(2, Dye.White, sign * .032, 1.64, .099, .015, .005, .004)
      oval(2, Dye.Eye, sign * .032, 1.64, .102, .0054, .0053, .003)
      oval(2, Dye.Brow, sign * .033, 1.657, .099, .022, .0043, .005)
      oval(2, Dye.Glasses, sign * .037, 1.64, .107, .029, .021, .006)
      oval(2, Dye.Glasses, sign * .078, 1.646, .045, .005, .004, .06)
      shell(1, Dye.Bag, .121 * sign, [[1.16, .019, .012, .08], [1.29, .022, .013, .111],
        [1.405, .024, .014, .108], [1.477, .022, .028, .046], [1.497, .021, .088, -.022]], 7)
    }
    shell(leg, Dye.Pants, x, far ? [[.477, .069, .072], [.967, .089, .101]] : [
      [.476, .067, .073, .003, .74, .79], [.507, .073, .082, .005, 1, .48],
      [.545, .071, .075, 0, .91, .18], [.598, .072, .078, -.004],
      [.764, .087, .099, -.008], [.864, .091, .106, -.011, .89], [.944, .079, .089, -.006, .63],
    ], n, calf)
    shell(calf, Dye.Pants, x, far ? [[.05, .054, .065, .01], [.527, .067, .071]] : [
      [.087, .062, .074, -.003, .68], [.13, .061, .07, -.005, .98], [.149, .056, .064, -.005, .79],
      [.166, .06, .064], [.342, .065, .076, -.012], [.427, .067, .074, -.008],
      [.478, .067, .073, .003, .74, .21], [.506, .072, .079, .006, .98, .48], [.534, .066, .069, .004, .86, .75],
    ], n, leg)
    shell(foot, Dye.Shoes, x, far ? [[0, .066, .129, .05], [.107, .06, .096, .018]] : [
      [.023, .057, .133, .048, .78], [.044, .059, .136, .049], [.063, .055, .124, .044],
      [.082, .053, .095, .015], [.114, .053, .064, -.012, .62],
    ], far ? 4 : n)
    if (!far) shell(foot, Dye.Sole, x, [[.001, .055, .131, .051, .61], [.027, .059, .136, .049]], n)
    const m = far ? 4 : close ? 10 : 6
    shell(arm, Dye.Shirt, shoulder, far ? [[1.096, .055, .062], [1.451, .07, .069]] : [
      [1.241, .062, .071, 0, .74], [1.255, .064, .072], [1.276, .062, .071], [1.411, .068, .085],
      [1.455, .059, .068], [1.48, .026, .044],
    ], m)
    if (!far) shell(arm, Dye.Sleeve, shoulder, [
      [1.09, .048, .054, 0, .66, .84], [1.128, .055, .06, -.005, .91, .5],
      [1.172, .057, .061, -.003, .86, .08], [1.25, .06, .066, 0, .84],
    ], m, wrist)
    shell(wrist, Dye.Sleeve, shoulder, far ? [[.778, .039, .044], [1.15, .049, .055]] : [
      [.861, .04, .043, 0, .74], [.899, .045, .05], [.926, .044, .048, 0, .85],
      [1.04, .053, .061], [1.09, .048, .054, 0, .66, .16],
      [1.128, .054, .06, -.005, .92, .5], [1.155, .05, .051, 0, .77, .75],
    ], m, arm)
    if (!far) {
      shell(wrist, Dye.Skin, shoulder, [[.709, .018, .021, .006, .85], [.742, .027, .038, .008],
        [.787, .026, .041, .005], [.831, .024, .032], [.883, .029, .031, 0, .72]], m)
      if (close) oval(wrist, Dye.Skin, shoulder - sign * .015, .782, .04, .016, .031, .015)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new Float32BufferAttribute(colors, 3))
  g.setAttribute('jointDye', new Float32BufferAttribute(joints, 4))
  g.setIndex(faces)
  g.computeVertexNormals()
  return g
}
