import { rng } from '../../../core/math'
import { createThermalVolume } from '../../fire/thermalVolume'

// Share the fire system's velocity field. Put a periodic cellular distance
// field in the fourth channel of our private copy. One trilinear lookup now
// supplies both the displacement and the convex folds of a boiling surface.
export function billows() {
  const noise = createThermalVolume()
  noise.name = 'Atomic convection'
  const size = noise.image.width, mask = size - 1
  const data = (noise.image.data as Uint8Array).slice()
  const random = rng(0xbad740)
  const cells = 5, step = size / cells
  const offset = () => (.06 + random() * .88) * step
  for (let i = 3; i < data.length; i += 4) data[i] = 0
  for (let i = 0; i < cells ** 3; i++) {
    const x = (i % cells) * step + offset()
    const y = (Math.floor(i / cells) % cells) * step + offset()
    const z = Math.floor(i / cells ** 2) * step + offset()
    const r = step * (.89 + random() * .16)
    for (let k = Math.ceil(z-r); k < z+r; k++) {
      for (let j = Math.ceil(y-r); j < y+r; j++) {
        const row = size * ((k & mask) * size + (j & mask))
        const yz = (k-z)**2 + (j-y)**2
        for (let h = Math.ceil(x-r); h < x+r; h++) {
          const f = 255 * (1 - (yz + (h-x)**2) / (r*r))
          const a = 4 * (row + (h & mask)) + 3
          if (f > data[a]) data[a] = f
        }
      }
    }
  }
  noise.image.data = data
  return noise
}
