import { Data3DTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three'
import { rng, saturate } from '../../core/math'

// One shared, periodic 128 KiB volume. RGB displaces the gas along the three
// world axes. A starts one octave higher, so thin reaction fronts can separate
// from the eddies carrying them. Only the desktop material requests this data.
const size = 32
let voxels: Uint8Array<ArrayBuffer> | undefined

function bake() {
  const random = rng(0x3fd04c)
  const data = new Uint8Array(size ** 3 * 4)
  const layer = new Float32Array(size ** 3)
  const grid = new Float32Array(size ** 3)
  const weight = new Float32Array(size)
  for (let channel = 0; channel < 4; channel++) {
    layer.fill(0)
    let gain = .78
    for (let n = channel === 3 ? 8 : 4; n <= size; n *= 2) {
      const mask = n - 1
      for (let i = 0; i < n ** 3; i++) grid[i] = random() - .5
      for (let i = 0; i < size; i++) {
        const f = (i * n / size) % 1
        weight[i] = f*f*(3 - 2*f)
      }
      let offset = 0
      for (let z = 0; z < size; z++) {
        const k = Math.floor(z*n/size)
        const front = k*n*n, back = ((k+1)&mask)*n*n, wz = weight[z]
        for (let y = 0; y < size; y++) {
          const j = Math.floor(y*n/size)
          const a = j*n, b = ((j+1)&mask)*n, wy = weight[y]
          for (let x = 0; x < size; x++) {
            const i = Math.floor(x*n/size), h = (i+1)&mask, wx = weight[x]
            const near = (grid[front+a+i]*(1-wx) + grid[front+a+h]*wx)*(1-wy)
                       + (grid[front+b+i]*(1-wx) + grid[front+b+h]*wx)*wy
            const far = (grid[back+a+i]*(1-wx) + grid[back+a+h]*wx)*(1-wy)
                      + (grid[back+b+i]*(1-wx) + grid[back+b+h]*wx)*wy
            layer[offset++] += gain * (near*(1-wz) + far*wz)
          }
        }
      }
      gain *= .53
    }
    for (let i = 0; i < layer.length; i++) data[4*i+channel] = Math.round(255*saturate(.5 + layer[i]))
  }
  return data
}

export function createThermalVolume() {
  const texture = new Data3DTexture(voxels ??= bake(), size, size, size)
  texture.name = 'Fire turbulence'
  texture.wrapR = texture.wrapS = texture.wrapT = RepeatWrapping
  texture.generateMipmaps = true
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.needsUpdate = true
  return texture
}
