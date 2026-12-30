import { HalfFloatType, LinearSRGBColorSpace, Matrix4, Vector4, WebGLRenderTarget } from 'three'
import type { Context, Frame } from '../../core/types'

// Opposite pairs cover eight different horizontal and vertical subpixel strips.
// The first frame after a cut always uses the original projection.
const phases = [1, -3, -1, 3, -5, -1, 5, 1, 7, -5, -7, 5, 3, 7, -3, -7]

function surface(name: string) {
  const target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, colorSpace: LinearSRGBColorSpace, depthBuffer: false,
  })
  target.texture.name = name
  return target
}

// The two history surfaces contain scene-linear RGB plus positive view distance
// in metres. They are sampled on the unjittered grid, even as the camera moves.
export function createHistory(city: WebGLRenderTarget) {
  const a = surface('City history A'), b = surface('City history B')
  let output = b
  const uniforms = {
    uHistory: { value: city.texture },
    uPreviousClip: { value: new Matrix4() },
    uRay: { value: new Vector4() },
    uHeight: { value: new Vector4() },
    uJitter: { value: new Vector4(0, 0, 0, 0) },
    uKernel: { value: new Vector4() },
    uTemporal: { value: new Vector4() },
  }
  const projectionInverse = new Matrix4()
  const lastViewProjection = new Matrix4()
  const lastWorld = new Matrix4()
  const lastProjection = new Matrix4()
  const offset = uniforms.uJitter.value
  let samples = 0, phase = 0, still = 0
  let time = 0, day = 0, storm = 0, mode: Frame['mode'] = 'orbit'
  let generation: Context['renderer']['info'] | undefined

  function invalidate() {
    samples = phase = still = 0
    uniforms.uHistory.value = city.texture
  }

  function prepare({ frame, camera, renderer }: Context) {
    // The rig normally does this during update. A direct render after a
    // reposition must also see that new transform before selecting history.
    camera.updateWorldMatrix(true, false)
    const projection = camera.projectionMatrix
    const p = projection.elements, last = lastProjection.elements
    const world = camera.matrixWorld.elements, old = lastWorld.elements
    const cover = frame.storm ?? 0
    const dt = frame.time - time
    const travel = Math.hypot(world[12] - old[12], world[13] - old[13], world[14] - old[14])
    const facing = world[8] * old[8] + world[9] * old[9] + world[10] * old[10]
    const cut = samples === 0 || generation !== renderer.info || frame.mode !== mode
      || dt < 0 || dt > 0.27 || facing < 0.975 || travel > (frame.mode === 'street' ? 5 : 110)
      || Math.abs(p[5] - last[5]) > 0.08 * p[5] || Math.abs(p[0] - last[0]) > 0.08 * p[0]
      || Math.abs(frame.daylight - day) > 0.06 || Math.abs(cover - storm) > 0.12
    if (cut) invalidate()
    // Hold the first repeated frame exactly. A longer pause at rest can
    // then refine thin cables and glazing using one full, repeatable cycle.
    // This matters after context restoration, when the previous GPU samples
    // no longer exist. Stop after the last pair to leave a stable still.
    const fixed = !cut && dt === 0 && frame.daylight === day && cover === storm &&
      lastWorld.equals(camera.matrixWorld) && lastProjection.equals(projection)
    if (!fixed || !frame.paused) still = 0
    if (fixed) {
      if (!frame.paused || still >= 1 + phases.length / 2) return
      if (++still === 1) return
      if (still === 2) {
        phase = 0
        samples = 1
      }
    }

    uniforms.uHistory.value = samples ? output.texture : city.texture
    output = output === b ? a : b
    // Multiply in JS double precision before sending the camera-relative
    // transform to the GPU. This avoids near-plane cancellation on foot.
    uniforms.uPreviousClip.value.multiplyMatrices(lastViewProjection, camera.matrixWorld)
    uniforms.uRay.value.set(2 / p[0], 2 / p[5], (p[8] - 1) / p[0], (p[9] - 1) / p[5])
    uniforms.uHeight.value.set(world[1], world[5], world[9], world[13])
    const weight = Math.min(0.9, samples / (samples + 1))
    uniforms.uTemporal.value.set(weight, travel, dt > 0 ? 1 : 0,
      Math.min(1, Math.abs(frame.daylight - day) * 16 + Math.abs(cover - storm) * 6))

    if (samples) {
      offset.set(phases[phase] / 16, phases[phase + 1] / 16, offset.x, offset.y)
      phase = (phase + 2) % phases.length
    } else offset.set(0, 0, 0, 0)
    // Bilinear footprint about the original centre. Precompute the centre,
    // horizontal, vertical and corner weights once per frame.
    const x = Math.abs(offset.x), y = Math.abs(offset.y)
    uniforms.uKernel.value.set((1 - x) * (1 - y), x * (1 - y), (1 - x) * y, x * y)

    lastWorld.copy(camera.matrixWorld)
    lastProjection.copy(projection)
    lastViewProjection.multiplyMatrices(projection, camera.matrixWorldInverse)
    generation = renderer.info
    mode = frame.mode
    time = frame.time
    day = frame.daylight
    storm = cover
    samples = Math.min(10, samples + 1)
  }

  return {
    uniforms, invalidate,
    resize(w: number, h: number) {
      if (w !== a.width || h !== a.height) invalidate()
      a.setSize(w, h)
      b.setSize(w, h)
    },
    drawCity(ctx: Context) {
      prepare(ctx)
      const { camera, renderer, scene } = ctx
      const p = camera.projectionMatrix.elements
      projectionInverse.copy(camera.projectionMatrixInverse)
      try {
        p[8] += 2 * offset.x / city.width
        p[9] += 2 * offset.y / city.height
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
        ctx.stormLayer?.draw()
        renderer.render(scene, camera)
      } finally {
        // Input picking, the HUD and the atmospheric pass all use the true lens.
        camera.projectionMatrix.copy(lastProjection)
        camera.projectionMatrixInverse.copy(projectionInverse)
      }
      return output
    },
    dispose() {
      invalidate()
      a.dispose()
      b.dispose()
    },
  }
}
