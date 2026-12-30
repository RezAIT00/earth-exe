import {
  DataTexture, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, MathUtils, RepeatWrapping, Vector4,
} from 'three'
import { rng } from '../../core/math'
import type { Context, Frame, SimEvent, XZ } from '../../core/types'

// One unlit texture, two scales. RGB is the local ground plan (solid walls,
// crowns and point contacts). Alpha is a seamless cloud transmission field.
// Different mip levels integrate visibility over progressively wider cones.
const span = 160

function cloudField(texels: Uint8Array, size: number) {
  const random = rng(0x4cab7f)
  const values = new Float32Array(size * size)
  const grid = new Float32Array(128 * 128)
  for (let n = 4, amplitude = .76; n <= 128; n *= 2, amplitude *= .60) {
    for (let i = 0; i < n * n; ++i) grid[i] = (random() - .5) * amplitude
    for (let j = 0; j < size; ++j) {
      const z = j * n / size, row = Math.floor(z)
      const a = row * n, b = ((row + 1) % n) * n
      const t = MathUtils.smoothstep(z - row, 0, 1)
      for (let i = 0; i < size; ++i) {
        const x = i * n / size, col = Math.floor(x), k = (col + 1) % n
        const s = MathUtils.smoothstep(x - col, 0, 1)
        const lo = grid[a + col] + s * (grid[a + k] - grid[a + col])
        const hi = grid[b + col] + s * (grid[b + k] - grid[b + col])
        values[j * size + i] += lo + (hi - lo) * t
      }
    }
  }
  for (let i = 0; i < values.length; ++i) {
    texels[i * 4 + 3] = MathUtils.clamp(128 + values[i] * 244, 0, 255)
  }
}

export function createIrradianceField(ctx: Context, low: boolean) {
  const size = low ? 256 : 512
  const scale = size / span
  const data = new Uint8Array(size * size * 4)
  const texture = new DataTexture(data, size, size)
  texture.name = 'Sky · street visibility and cloud cover'
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.wrapS = texture.wrapT = RepeatWrapping
  cloudField(data, size)
  texture.needsUpdate = true
  const window = new Vector4(0, 0, 0, Math.log2(scale))
  const crossings: number[] = []
  const batches = new Map<InstancedMesh, {version: number; count: number}>()
  let next = 0, dirty = true, motionUntil = -1

  // Scan convert the actual concave outline through texel centres, independent
  // of winding. Large slabs retain their shape right up to the pavement.
  function footprint(plan: XZ[]) {
    let first = size, last = -1
    for (const [, z] of plan) {
      const j = Math.ceil((z - window.y) * scale - .5)
      first = Math.min(first, j)
      last = Math.max(last, j)
    }
    for (let j = Math.max(0, first); j < Math.min(last, size); j++) {
      const z = window.y + (j + .5) / scale
      crossings.length = 0
      for (let k = 0, m = plan.length - 1; k < plan.length; m = k++) {
        const [x0, z0] = plan[m], [x1, z1] = plan[k]
        if ((z0 > z) === (z1 > z)) continue
        const x = x0 + (x1 - x0) * (z - z0) / (z1 - z0)
        crossings.push(Math.ceil((x - window.x) * scale - .5))
      }
      if (crossings.length > 1) crossings.sort((a, b) => a - b)
      for (let k = 1; k < crossings.length; k += 2) {
        const end = Math.min(size, crossings[k])
        for (let i = Math.max(0, crossings[k - 1]); i < end; i++) data[4 * (j * size + i)] = 255
      }
    }
  }

  function softContact(x: number, z: number, radius: number, channel: number, gain=1) {
    const r = Math.max(1.5, radius * scale)
    const inv = 1 / (r * r)
    const u = (x - window.x) * scale - .5, v = (z - window.y) * scale - .5
    for (let j = Math.max(0, Math.ceil(v - r)); j <= Math.min(size - 1, v + r); j++) {
      const dy = (j - v) * (j - v)
      for (let i = Math.max(0, Math.ceil(u - r)); i <= Math.min(size - 1, u + r); i++) {
        const d = 1 - ((i - u) * (i - u) + dy) * inv
        if (d <= 0) continue
        const p = 4 * (j * size + i) + channel
        data[p] = Math.max(data[p], 255 * d * d * gain)
      }
    }
  }

  function rebuild() {
    for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = 0
    for (const b of ctx.city.nearby(window.x + span / 2, window.y + span / 2, span / 2)) {
      if ((b.minHeight ?? 0) > 2.5 || b.sections[0]?.phase !== 'intact') continue
      footprint(b.sections[0].plan ?? b.outline)
    }
    ctx.treeField?.groundShade?.(window.x,window.y,span,softContact)
    for (const [mesh, state] of batches) {
      state.count = mesh.visible ? mesh.count : 0
      state.version = mesh.instanceMatrix.version
      if (!state.count) continue
      const a = mesh.instanceMatrix.array
      const mature = mesh.name.startsWith('canopy/')
      const growth = mature ? mesh.geometry.getAttribute('growth') : null
      const tree = mature || mesh.name === 'streets/tree' || mesh.name === 'streets/near' || mesh.name === 'streets/mid'
      for (let j = 0; j < mesh.count * 16; j += 16) {
        const x = a[j + 12], z = a[j + 14]
        if (Math.abs(x - window.x - 80) > 85 || Math.abs(z - window.y - 80) > 85 ||
            Math.abs(a[j + 13]) > .8 || a[j + 5] < .2 || (growth && growth.getW(j / 16) > .5)) continue
        // The residential crown is authored at 5.83 m radius. Its live
        // matrix encodes actual spread and growth.w tracks a falling tree.
        if (tree) softContact(x, z, (mature ? 5.83 : 4.7) * Math.hypot(a[j], a[j + 2]), 1)
        softContact(x, z, tree ? 1.2 : .72, 2)
      }
    }
    texture.needsUpdate = true
  }

  return {
    texture, window,
    collect(mesh: InstancedMesh) {
      // Read-only transforms of the live street batches, including LOD and
      // damage. Ignore transparent contact decals and distant impostors.
      if (batches.has(mesh)) return
      if (/^streets\/(tree|near|mid|lamp|signal|bench|bin|mail|sign|hydrant|shelter|rack)$/.test(mesh.name)
          || /^canopy\/(mature|oak|blossom|near|spreading|flowering|middle|broad)$/.test(mesh.name)
          || /^Garden \/ (mail|standard|marker|collect|newel|pier)$/.test(mesh.name)
          || mesh.name === 'Distribution poles') {
        batches.set(mesh, {version: -1, count: -1})
      }
    },
    onEvent(event: SimEvent) {
      if (event.kind === 'ui' && event.action === 'reset') { dirty = true; next = 0; motionUntil = -1 }
      if(event.kind==='hit'&&event.hit.type!=='burn')motionUntil=ctx.frame.time+1.82
      if (event.kind === 'break' || event.kind === 'settle' || event.kind === 'hit') dirty = true
    },
    update(frame: Frame) {
      const p = ctx.camera.position
      window.z = ctx.city ? 1 - MathUtils.smoothstep(p.y, 32, 96) : 0
      if (window.z === 0) { dirty = true; return }
      // A 20 m stride is exactly 64 (or 32) texels, locking the mip grid
      // through the widest cone. No camera-relative sub-pixel swimming.
      const x = Math.round(p.x / 20) * 20 - span / 2
      const z = Math.round(p.z / 20) * 20 - span / 2
      const moved = x !== window.x || z !== window.y
      if (!moved && frame.realTime < next) return
      if (!moved && !dirty && !(frame.dt>0 && frame.time<motionUntil)) {
        for (const [mesh, state] of batches) {
          if (state.count !== (mesh.visible ? mesh.count : 0) ||
              state.version !== mesh.instanceMatrix.version) { dirty = true; break }
        }
        if (!dirty) return
      }
      window.x = x
      window.y = z
      rebuild()
      next = frame.realTime + (low ? .32 : .17)
      dirty = false
    },
    dispose() {
      batches.clear()
      texture.dispose()
    },
  }
}
