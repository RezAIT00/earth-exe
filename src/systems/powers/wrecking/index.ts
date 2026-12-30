import * as T from 'three'
import type { Context, Disaster, Frame, System } from '../../../core/types'
import { saturate } from '../../../core/math'
import { contacts } from './contact'
import { hammer, overhead } from './rig'
import { millScale, steel } from './steel'
import { BLOWS, LENGTH, swingAngle, target, type Target } from './swing'

const CAPACITY = 8

export default function create(ctx: Context): System {
  const low = ctx.mobile || ctx.tier === 'low'
  const root = new T.Group()
  root.name = 'Wrecking / demolition hoist'
  root.visible = false
  ctx.root.add(root)

  const map = new T.DataTexture()
  const material = steel(map)
  // Keep both material variants in the district's initial shader warmup.
  // Build the heavy forgings and their shared texture only on first use.
  function batch(name: string) {
    const mesh = new T.InstancedMesh<T.BufferGeometry, T.MeshStandardMaterial>(new T.PlaneGeometry(), material, CAPACITY)
    mesh.name = name
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.count = 0
    root.add(mesh)
    return mesh
  }
  const ball = batch('Wrecking / striking weight and pendant')
  const pin = batch('Wrecking / overhead block')
  const impact = contacts(root, map, low, CAPACITY)
  const matrix = new T.Matrix4(), scale = new T.Vector3(), pitch = new T.Matrix4()
  const frustum = new T.Frustum(), bounds = new T.Sphere()
  const targets = new WeakMap<Disaster, Target>()
  let ready = false

  function clear() {
    root.visible = false
    pin.count = ball.count = 0
    impact.reset()
  }

  function update(frame: Frame) {
    if (!root.visible && !frame.disasters.length) return
    clear()
    let checked = false
    for (const d of frame.disasters) {
      if (d.type !== 'wrecking' || d.age >= d.duration || ball.count >= CAPACITY) continue
      if (!checked) {
        const camera = ctx.camera
        frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
        checked = true
      }
      let aim = targets.get(d)
      if (!aim) {
        aim = target(d, ctx.city)
        targets.set(d, aim)
      }
      const { r, heading, px, py, pz, dx, dz } = aim
      const tick = d.age * 60
      const angle = swingAngle(tick)
      // Take the assembly up on the last rebound. Keep both trunnions
      // coincident, including while the block accelerates out of the frame.
      const lift = 620 * saturate((tick - BLOWS[2] - 12) / 74) ** 3
      const x = px + r * LENGTH * dx * Math.sin(angle)
      const y = py + lift - r * LENGTH * Math.cos(angle)
      const z = pz + r * LENGTH * dz * Math.sin(angle)
      bounds.center.set(x, y, z)
      bounds.radius = r * (LENGTH + .5)
      const visible = frustum.intersectsSphere(bounds)
      if (!visible) {
        // The weight can leave the picture before the final dust clears.
        bounds.center.set(d.ox, d.y, d.oz)
        bounds.radius = 4 * r
        if (!frustum.intersectsSphere(bounds)) continue
      }
      if (!ready) {
        millScale(map, low)
        ball.geometry.dispose()
        pin.geometry.dispose()
        ball.geometry = hammer(low)
        pin.geometry = overhead(low)
        ready = true
      }
      impact.emit(d, aim, frame)
      root.visible = true
      if (!visible) continue
      scale.setScalar(r)
      matrix.makeRotationY(heading).scale(scale).setPosition(px, py + lift, pz)
      pin.setMatrixAt(pin.count++, matrix)
      matrix.multiply(pitch.makeRotationX(-angle)).setPosition(x, y, z)
      ball.setMatrixAt(ball.count++, matrix)

      if (y < r * 3.5 && !ctx.city.waterAt(x, z)) {
        const floor = ctx.groundDamage?.(x, z) ?? ctx.soilHeight?.(x, z) ?? .16
        const gap = saturate((y - floor - r) / (2.5 * r))
        impact.shade.push(x, floor + .025, z, r * (1.83 + gap), 0, 0, 0, .68 * (1 - gap) ** 2)
      }
    }
    if (!root.visible) return
    pin.visible = ball.visible = ball.count > 0
    // The sun cache refreshes on hits. The moving grounded penumbra above
    // also tracks the first downswing before that cache starts ticking.
    ball.castShadow = frame.disasters.some(d => d.type === 'wrecking' && d.age >= BLOWS[0] / 60)
    if (ball.visible) ball.instanceMatrix.needsUpdate = pin.instanceMatrix.needsUpdate = true
    impact.flush(frame)
  }

  return {
    update,
    onEvent(event) {
      if (event.kind === 'ui' && event.action === 'reset') clear()
    },
    dispose() {
      root.removeFromParent()
      for (const mesh of [ball, pin]) {
        mesh.geometry.dispose()
        mesh.dispose()
      }
      material.dispose()
      map.dispose()
      impact.dispose()
      root.clear()
    }
  }
}
