import { Frustum, Matrix4, Sphere, Vector3 } from 'three'
import type { Context, Frame, System } from '../../core/types'
import { RoofBatches } from './batches'
import { plansFor } from './layout'
import { levels, cameraRoofs } from './parts'

export const triangleBudget = { high: 250_000, low: 82_000 }
const buckets = 256

export default function create(ctx: Context): System {
  const { root, camera, city, tier } = ctx
  const plans = plansFor(city, tier)
  if (!plans.length) return { dispose() {} }
  const clearance=city.cameraRoofs=cameraRoofs(plans,city.sections.length)
  const high = tier === 'high'
  const limit = triangleBudget[tier]
  const batch = new RoofBatches(plans, limit, high)
  const ranges = high ? [2140, 1130, 448, 168, 74] : [1640, 745, 215]
  const sphere = new Sphere(), view = new Frustum(), projection = new Matrix4()
  const eye = new Vector3(), rootInverse = new Matrix4()
  const target = new Uint8Array(plans.length)
  const heads = new Int32Array(buckets), next = new Int32Array(plans.length * levels)
  const reach = plans.map(({ building: b, section, deck }) =>
    (.93 + ((b.seed >>> 8) & 255) * .00055) * (1 + Math.min(.27, b.height * .0016)) *
    (section.index < b.sections.length-1 ? (section.y1 > b.height*.64 ? .82 : .62)
      : deck.width < 11 || b.height < 19 ? .72 : 1))

  function update(frame: Frame) {
    batch.group.visible = frame.mode !== 'globe'
    if (!batch.group.visible) return
    camera.updateWorldMatrix(true, false)
    root.updateWorldMatrix(true, false)
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(rootInverse.copy(root.matrixWorld).invert())
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(root.matrixWorld)
    view.setFromProjectionMatrix(projection)
    const lens = Math.min(2.5, Math.max(.55, camera.projectionMatrix.elements[5] * .445))
    target.fill(0)
    heads.fill(-1)
    for (let i = 0; i < plans.length; i++) {
      const { building, section, deck, radius } = plans[i]
      if (building.collapsed || building.landmark || building.integrity < .16 ||
          section.phase === 'gone' || section.phase === 'settled') continue
      sphere.center.set(deck.x, section.y1, deck.z).applyMatrix4(section.matrix)
      sphere.radius = radius + 7
      if (!view.intersectsSphere(sphere)) continue
      const distance = Math.max(0, eye.distanceTo(sphere.center) - radius) / (lens * reach[i])
      // Protect the skyline when dense blocks compete with low roof trim.
      // The bonus falls away before small fittings enter the queue.
      const skyline = Math.max(0, Math.min(.53, (section.y1-35)*.0037))
      // Bucket by projected size, with hysteresis on the currently shown layers.
      // A roof's later layer always follows its own supporting geometry.
      for (let layer = 0; layer < ranges.length; layer++) {
        const bonus = layer===0 ? skyline : layer===1 ? skyline*.28 : 0
        const score = distance * (batch.active[i] > layer ? .89 : 1) / (ranges[layer]*(1+bonus))
        if (score > 1) break
        const bin = Math.floor(score * (buckets - levels)) + layer
        const id = i * levels + layer
        next[id] = heads[bin]
        heads[bin] = id
      }
    }
    let remaining = limit
    for (let bin = 0; bin < buckets; bin++) {
      for (let id = heads[bin]; id >= 0; id = next[id]) {
        const roof = Math.floor(id / levels), layer = id % levels
        if (target[roof] !== layer) continue
        const cost = plans[roof].costs[layer]
        if (cost > remaining) continue
        remaining -= cost
        target[roof]++
      }
    }
    batch.apply(target, frame.time, frame.reducedMotion, frame.storm, frame.daylight)
  }

  root.add(batch.group)
  update(ctx.frame)
  return { update, dispose() {
    if(city.cameraRoofs===clearance)city.cameraRoofs=undefined
    batch.dispose()
  } }
}
