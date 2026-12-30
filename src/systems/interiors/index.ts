import { Mesh, Quaternion, Vector3 } from 'three'
import type { Building, Context, Section, System } from '../../core/types'
import { clamp } from '../../core/math'
import { localAt, worldAt, type Home } from '../homes/contract'
import { homeSites } from '../homes/layout'
import { framing, type Exposure } from './frame'
import { finish } from './stock'

interface Site extends Exposure {
  h: Home
  priority: number
  selected: boolean
  mesh?: Mesh
  key: number
}

// A sheared floor exposes the top of its last intact support. A partially
// damaged shell can also show framing through holes before it detaches.
function exposed(b: Building) {
  let first: Section | undefined
  for (const s of b.sections) {
    if (s.phase !== 'intact') return s
    if (!first && s.integrity < .75) first = s
  }
  return first
}

function supported(ctx: Context, site: Site) {
  if (!ctx.groundDamage || site.floor) return true
  const {h, sx, sz} = site
  // Reject a severed footing around a crater instead of bridging the void.
  const w = Math.min(7, h.w - .55), d = Math.min(7.5, h.d - .55)
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const x = sx * (h.w * .5 - .24 - w * i * .5)
      const z = sz * (h.d * .5 - .24 - d * j * .5)
      const y = ctx.groundDamage(...worldAt(h,x,z))
      if (y !== undefined && (y < -.1 || y > h.foundation + .45)) return false
    }
  }
  return true
}

export default function create(ctx: Context): System {
  if (ctx.city.map.id !== 'evanston') return { dispose() {} }
  const sites = new Map<Building, Site>()
  for (const h of homeSites(ctx.city)) {
    if (h.b.landmark !== 'residence') continue
    sites.set(h.b, {h, priority: 0, selected: false, key: -1, sx: 0, sz: 0,
      floor: 0, detached: false, char: 0, close: false})
  }
  if (!sites.size) return { dispose() {} }

  const low = ctx.mobile || ctx.tier === 'low'
  const limit = low ? 7 : 15
  const radius = low ? 86 : 152
  const near = low ? 20 : 43
  const active = new Set<Site>()
  const nearby: Site[] = []
  const view = new Quaternion(), local = new Vector3()
  let surface: ReturnType<typeof finish> | undefined

  function remove(site: Site) {
    if (!site.mesh) return
    site.mesh.removeFromParent()
    site.mesh.geometry.dispose()
    site.mesh = undefined
    site.key = -1
    active.delete(site)
  }

  function clear() {
    for (const site of active) remove(site)
    for (const site of sites.values()) {
      site.sx = site.sz = site.char = 0
      site.selected = site.close = false
    }
    nearby.length = 0
  }

  return {
    onEvent(event) {
      if (event.kind === 'ui' && event.action === 'reset') clear()
      if (event.kind !== 'glass' && event.kind !== 'break') return
      const site = sites.get(event.b)
      if (!site || site.sx) return
      // Use the first strike to keep the far corner and open the wall on
      // the impact side. FX can be capped, so update also works without it.
      const {h} = site
      const [x,z] = localAt(h,event.x,event.z)
      site.sx = Math.abs(x) > .2 ? -Math.sign(x) : h.seed & 8 ? 1 : -1
      site.sz = Math.abs(z) > .2 ? -Math.sign(z) : h.seed & 32 ? 1 : -1
    },
    update(frame) {
      const camera = ctx.camera
      view.copy(camera.quaternion).invert()
      const slope = Math.tan(camera.fov * Math.PI / 360)
      nearby.length = 0
      for (const site of active) site.selected = false
      for (const site of sites.values()) {
        const {h} = site
        const s = exposed(h.b)
        if (!s) continue
        site.char = Math.max(site.char, s.heat > .64 ? .93 : s.heat > .28 ? .51 : 0)
        local.set(h.x, h.eave * .5, h.z).sub(camera.position)
        const distance = local.lengthSq()
        if (distance > radius * radius) continue
        local.applyQuaternion(view)
        const margin = (h.w + h.d) * .56 + 2
        if (local.z > margin || Math.abs(local.x) > margin - local.z * slope * camera.aspect ||
            Math.abs(local.y) > margin - local.z * slope) continue
        site.sx ||= h.seed & 8 ? 1 : -1
        site.sz ||= h.seed & 32 ? 1 : -1
        site.floor = clamp(Math.round((s.y0 - h.foundation) / h.floorHeight), 0, h.floors - 1)
        site.detached = s.phase !== 'intact'
        if (!supported(ctx, site)) continue
        // A small hysteresis keeps neighbouring houses from trading slots
        // and reallocating geometry as the camera idles.
        const threshold = near + (site.close ? 5 : 0)
        site.close = distance < threshold * threshold
        site.priority = distance * (site.mesh ? .88 : 1) * (site.detached ? .8 : 1)
        nearby.push(site)
      }
      nearby.sort((a,b) => a.priority - b.priority)
      if (nearby.length > limit) nearby.length = limit
      for (const site of nearby) site.selected = true
      for (const site of active) if (!site.selected) remove(site)

      let budget = low ? 1 : 2
      for (const site of nearby) {
        const {h, floor, detached, close, char} = site
        const key = floor * 16 + Number(detached) * 8 + Number(close) * 4 + Math.round(char * 2)
        if (key === site.key) continue
        // Never leave the old floor hanging in the air while the new
        // contact is queued behind more urgent geometry.
        if ((site.key >> 3) !== (key >> 3)) remove(site)
        if (budget <= 0) continue
        budget -= close ? 2 : 1
        remove(site)
        surface ??= finish()
        const mesh = new Mesh(framing(h, site), surface.material)
        mesh.name = 'Evanston framing ' + h.b.id
        mesh.position.set(h.x,0,h.z)
        mesh.rotation.y = h.yaw
        mesh.scale.set(-site.sx,1,-site.sz)
        mesh.castShadow = !low && close
        mesh.receiveShadow = true
        mesh.matrixAutoUpdate = false
        mesh.updateMatrix()
        ctx.root.add(mesh)
        site.mesh = mesh
        site.key = key
        active.add(site)
      }
      if (active.size) surface?.update(clamp(frame.storm ?? 0, 0, 1))
    },
    dispose() {
      clear()
      sites.clear()
      surface?.dispose()
      surface = undefined
    },
  }
}
