import { Mesh, Vector2, Vector3 } from 'three'
import type { Building, Context, Hit, System } from '../../core/types'
import { loadPhotos, makeAtlas } from './atlas'
import { Frontages, standing, type Bay } from './frontage'
import { distance, highRange, lowRange, select } from './lod'
import { shopMaterial } from './material'
import { Pool } from './pool'

function reachesWall(b: Building, h: Hit, radiusSq: number) {
  const outline = b.outline
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const ax = outline[j][0], az = outline[j][1]
    const dx = outline[i][0] - ax, dz = outline[i][1] - az
    const px = h.x - ax, pz = h.z - az
    const t = Math.min(1, Math.max(0, (px * dx + pz * dz) / (dx * dx + dz * dz || 1)))
    if ((px - t * dx) ** 2 + (pz - t * dz) ** 2 <= radiusSq) return true
  }
  return false
}

export default function create(ctx: Context): System {
  const { city } = ctx
  const low = ctx.tier === 'low' || ctx.mobile
  const range = low ? lowRange : highRange
  const { far } = range
  const frontages = new Frontages(city)
  const pool = new Pool(low)
  const atlas = makeAtlas(low)
  const photos = loadPhotos(low, atlas, ctx.detail?.ready, low||!ctx.renderer?.initTexture?undefined:
    texture=>ctx.renderer.initTexture(texture))
  const day = { value: ctx.frame.daylight }
  const weather = new Vector2(ctx.frame.storm ?? 0, ctx.frame.time)
  const pixels = { value: 1 }
  const material = shopMaterial(atlas, day, photos, weather, pool.visibility, pixels)
  const mesh = new Mesh(pool.geometry, material)
  mesh.name = 'Street shops'
  mesh.receiveShadow = true
  mesh.frustumCulled = false // View-dependent mesh with sparse, changing slots.
  mesh.visible = false
  ctx.root.add(mesh)

  const eye = new Vector3()
  const query = new Vector3()
  const previous = new Vector3()
  const damaged = new Uint8Array(city.buildings.length)
  const nearby: Bay[] = []
  const candidates: Bay[] = []
  let epoch = 0, dirty = true

  function remove(b: Building) {
    if (damaged[b.id]) return
    damaged[b.id] = 1
    if (Math.abs(b.x - eye.x) + Math.abs(b.z - eye.z) < 2 * far + b.w + b.d + 24) dirty = true
  }
  function strike(h: Hit) {
    if (!(h.energy > .13 && h.radius > 0)) return
    // Physics models a wide wave as a moving front. A radial blast here
    // would erase whole blocks before the water had reached them.
    if (h.type === 'wave' && h.radius >= 250 && (h.dx || h.dz)) return
    const dy = Math.max(0, h.y - 4.08, -h.y)
    const radiusSq = (h.radius * (1 - .13 / h.energy)) ** 2 - dy * dy
    if (!(radiusSq > 0) || !Number.isFinite(radiusSq)) return
    for (const b of city.nearby(h.x, h.z, Math.sqrt(radiusSq))) {
      if (!damaged[b.id] && !b.landmark && reachesWall(b, h, radiusSq)) remove(b)
    }
  }
  function refresh() {
    query.copy(eye)
    dirty = false
    nearby.length = 0
    // Leave a guard for the next 1.5 m of travel, including corners.
    for (const b of city.nearby(eye.x, eye.z, far + 9)) {
      if (damaged[b.id] || !standing(b)) continue
      for (const bay of frontages.get(b)) {
        const dx = eye.x - bay.x, dz = eye.z - bay.z
        if (dx * bay.nx + dz * bay.nz > -10) nearby.push(bay)
      }
    }
  }
  function move() {
    previous.copy(eye)
    candidates.length = 0
    const ySq = Math.max(0, eye.y - 4.08, -eye.y) ** 2
    for (const bay of nearby) {
      bay.distance = distance(bay, eye.x, eye.z, ySq, far)
      if (bay.distance < far && standing(bay.building)) candidates.push(bay)
    }
    select(candidates, ++epoch, pool.near, pool.capacity, range)
    pool.update(candidates, epoch)
    mesh.visible = candidates.length > 0
    // Only preempt the detail queue when the nearest bay needs its trim.
    // An aerial view can see simple signs long before interiors resolve.
    if(candidates[0]?.close)photos.open()
  }

  return {
    resize(width, _height, pixelRatio) {
      pixels.value = Math.max(1, Math.floor(width * pixelRatio))
    },
    update(frame) {
      day.value = frame.daylight
      weather.set(frame.storm ?? 0, frame.reducedMotion ? 0 : frame.time)
      ctx.camera.getWorldPosition(eye)
      if (frame.mode === 'globe' || eye.y > far + 4.08 || eye.y < -8) {
        mesh.visible = false
        dirty = true
        return
      }
      if (!dirty && previous.equals(eye)) {
        // Break events are budgeted by physics. Check resident bays even at rest.
        for (let i = 0; i < candidates.length; ++i) {
          if (!standing(candidates[i].building)) {
            dirty = true
            break
          }
        }
        if (!dirty) return
      }
      if (dirty || query.distanceToSquared(eye) >= 2.25) refresh()
      move()
    },
    onEvent(event) {
      if (event.kind === 'hit') strike(event.hit)
      else if ((event.kind === 'break' || event.kind === 'glass' || event.kind === 'settle') && event.s.index === 0) {
        remove(event.b)
      } else if (event.kind === 'ui' && event.action === 'reset') {
        damaged.fill(0)
        dirty = true
      }
    },
    dispose() {
      mesh.removeFromParent()
      pool.geometry.dispose()
      material.dispose()
      atlas.dispose()
      photos.dispose()
    },
  }
}
