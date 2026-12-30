import { DirectionalLight, InstancedMesh, MathUtils, PCFShadowMap, Vector3 } from 'three'
import type { Context, Frame, SimEvent } from '../../core/types'

// One shadow pass for the district. Discrete footprints keep a zoom or a
// camera shake from constantly rescaling the shadow texels under buildings.
const widths = [128, 192, 272, 384, 576, 864, 1296, 1944, 2916, 4374]

export function createSun(ctx: Context, low: boolean) {
  const { root, camera, renderer } = ctx
  const residential = ctx.city?.map?.id === 'evanston'
  let maps = renderer.shadowMap
  const previous = { enabled: maps.enabled, type: maps.type, needsUpdate: maps.needsUpdate }
  maps.enabled = true
  maps.type = PCFShadowMap

  const light = new DirectionalLight()
  light.name = 'Sun · city key'
  light.castShadow = true
  root.add(light, light.target)
  const shadow = light.shadow
  const size = Math.min(renderer.capabilities.maxTextureSize, low ? 1536 : 3072)
  shadow.mapSize.set(size, size)
  shadow.autoUpdate = false
  const ortho = shadow.camera
  ortho.near = 1
  ortho.far = 6400

  const focus = new Vector3()
  const forward = new Vector3()
  const right = new Vector3()
  const up = new Vector3()
  const lastSun = new Vector3()
  const actors: InstancedMesh[] = []
  const crowns = new Map<InstancedMesh, () => void>()
  let version = 0
  let nextSway = 0
  let lod = 0, lastChildren = -1, nextRefresh = -1, dynamicUntil = -1
  let dirty = true
  let housing: ReturnType<typeof root.getObjectByName>
  function invalidate() { dirty = true }
  function watchHousing(group: typeof housing) {
    if (housing === group) return
    housing?.removeEventListener('childadded', invalidate)
    housing?.removeEventListener('childremoved', invalidate)
    housing = group
    housing?.addEventListener('childadded', invalidate)
    housing?.addEventListener('childremoved', invalidate)
  }

  // r188 copies the colour material's alphaTest onto a custom depth material
  // immediately before every draw. A threshold suited to grazing leaf edges
  // closes nearly all the gaps in the coarser shadow mip. Resolve coverage
  // in the sun pass only, after that copy, using the actual deformed leaves.
  function leafCoverage(mesh: InstancedMesh) {
    if (crowns.has(mesh) || !mesh.customDepthMaterial) return
    const before = mesh.onBeforeShadow, after = mesh.onAfterShadow
    const threshold = mesh.name.startsWith('canopy/') ? (low ? .43 : .51) : (low ? .48 : .59)
    let previousCutoff: number | undefined
    const apply: typeof before = (...args) => {
      before.apply(mesh, args)
      const depth = args[5]
      if (args[3] !== ortho || ctx.frame.mode !== 'street' || !depth.alphaTest) return
      previousCutoff = depth.alphaTest
      depth.alphaTest = Math.max(depth.alphaTest, threshold)
    }
    const reset: typeof after = (...args) => {
      if (previousCutoff !== undefined) {
        args[5].alphaTest = previousCutoff
        previousCutoff = undefined
      }
      after.apply(mesh, args)
    }
    mesh.onBeforeShadow = apply
    mesh.onAfterShadow = reset
    crowns.set(mesh, () => {
      if (mesh.onBeforeShadow === apply) mesh.onBeforeShadow = before
      if (mesh.onAfterShadow === reset) mesh.onAfterShadow = after
    })
  }

  function update(frame: Frame, sun: Vector3) {
    camera.getWorldPosition(focus)
    camera.getWorldDirection(forward)
    const street = frame.mode === 'street'
    const garden = residential && street
    const height = MathUtils.clamp(focus.y * .14, 12, 108)
    const groundRange = MathUtils.clamp((focus.y - height) / Math.max(.19, -forward.y), 60, 2600)
    // The orbit rig scales near by .002 of the boom length up to 2 m.
    // This keeps a tight shot of a high roof centred on that roof. At the
    // clamp we transition to a city-height intersection for wide views.
    const boom = camera.near / .002
    const range = street ? (garden ? 17 : 22) : MathUtils.lerp(boom, Math.max(1000, groundRange),
      MathUtils.smoothstep(camera.near, 1.8, 2))
    focus.addScaledVector(forward, range)
    focus.y = street ? (garden ? 5 : 12) : MathUtils.clamp(focus.y, 12, 660)

    // Approximate the visible footprint at the point of interest. Hysteresis
    // avoids bouncing between resolutions at a threshold.
    const footprint = street ? 0 : range * 2.45 * Math.tan(camera.fov * Math.PI / 360) * Math.max(1.42, camera.aspect)
    const oldLod = lod
    while (lod < widths.length - 1 && footprint > widths[lod]) lod++
    while (lod > 0 && footprint < widths[lod - 1] * .83) lod--
    // Concentrate the map on fences, porch railings and low eaves at eye
    // level. A 96 m footprint still covers both sides of the street.
    const width = garden ? 96 : widths[lod]
    const resized = oldLod !== lod || ortho.right !== width / 2
    const texel = width / size
    if (resized) {
      ortho.right = ortho.top = width / 2
      ortho.left = ortho.bottom = -ortho.right
      ortho.updateProjectionMatrix()
      shadow.normalBias = Math.min(.38, texel * .37)
      shadow.bias = -.065 * texel / (ortho.far - ortho.near)
      // A ~10 cm penumbra at a 10 m separation preserves the openings in
      // the alpha-tested canopy and fine railings. Wider views need more
      // filtering as the same pieces drop under a texel.
      shadow.radius = lod === 0 ? 1.01 : MathUtils.lerp(1.34, 1.05, MathUtils.smoothstep(texel,.08,.45))
    }

    // Snap in the *light's* tangent plane. Moving by whole tiles allows
    // panning across several city blocks without updating every frame.
    if (Math.abs(sun.y) > .999) ortho.up.set(0, 0, 1)
    else ortho.up.set(0, 1, 0)
    right.crossVectors(ortho.up, sun).normalize()
    up.crossVectors(sun, right)
    const target = light.target.position
    const moved = Math.abs(focus.dot(right) - target.dot(right)) > width * .055 ||
      Math.abs(focus.dot(up) - target.dot(up)) > width * .055 ||
      Math.abs(focus.dot(sun) - target.dot(sun)) > 700
    const reposition = resized || moved || lastSun.distanceToSquared(sun) > 1e-12
    if (reposition) {
      const x = Math.round(focus.dot(right) / texel) * texel
      const y = Math.round(focus.dot(up) / texel) * texel
      target.copy(sun).multiplyScalar(focus.dot(sun)).addScaledVector(right, x).addScaledVector(up, y)
      light.position.copy(target).addScaledVector(sun, 3200)
      lastSun.copy(sun)
    }

    // Coalesce fracture events. The final settle always invalidates the
    // cache, even when the simulation is paused seconds after an impact.
    if (lastChildren !== root.children.length) {
      // Residential batches stream after the camera stops. Coalesce their
      // shadows into the same capped refresh as moving objects and damage.
      if (residential) {
        watchHousing(root.children.find(child => child.name === 'Residential neighbourhood'))
      }
      actors.length = 0
      root.traverse(item => {
        if (!(item instanceof InstancedMesh) || !item.castShadow) return
        actors.push(item)
        if (/^streets\/(tree|near|mid)$/.test(item.name) ||
            /^canopy\/(mature|oak|blossom|near|spreading|flowering|middle|broad)$/.test(item.name)) leafCoverage(item)
      })
    }
    // Animated instancing can change without a camera movement or hit.
    // Keep pedestrians' shadows attached while idle geometry stays cached.
    let current = 0, movingLeaves = false
    if (street) for (const actor of actors) {
      if (!actor.visible || !actor.count) continue
      current += actor.instanceMatrix.version
      if (actor.name === 'streets/tree' || actor.name === 'canopy/mature' ||
          actor.name === 'canopy/blossom' || actor.name === 'canopy/oak') movingLeaves = true
    }
    // The wind deforms vertices in the shader without touching instance
    // matrices. Refresh the nearest crowns even when no pedestrians move.
    const sway = movingLeaves && !frame.reducedMotion && frame.time >= nextSway &&
      frame.daylight > .2 && frame.wind.lengthSq() > 1 && (frame.storm ?? 0) < .95
    const dynamic = frame.dt > 0 && (frame.time < dynamicUntil || sway || (street && current !== version))
    if (reposition || lastChildren !== root.children.length ||
        ((dynamic || dirty) && frame.realTime >= nextRefresh)) {
      shadow.needsUpdate = true
      maps.needsUpdate = true
      version = current
      lastChildren = root.children.length
      nextSway = frame.time + 1 / (low ? 4 : 9)
      const active = frame.time < dynamicUntil || !street
      nextRefresh = frame.realTime + 1 / (active ? (low ? 8 : 18) : (low ? 5 : 12))
      dirty = false
    }
  }

  function onEvent(event: SimEvent) {
    if (event.kind === 'break') {
      dynamicUntil = ctx.frame.time + 5
      dirty = true
    } else if (event.kind === 'hit' && event.hit.type !== 'burn') {
      // Falling trunks animate without a building fracture, including in
      // empty parks. Refresh through the last 1.65 s swing and landing.
      dynamicUntil = Math.max(dynamicUntil, ctx.frame.time + 2)
      dirty = true
    } else if (event.kind === 'settle') {
      dirty = true
    } else if (event.kind === 'ui' && event.action === 'reset') {
      dirty = true
      nextSway = 0
      nextRefresh = dynamicUntil = -1
    }
  }

  return {
    light, update, onEvent,
    restoreGraphics(){
      maps=ctx.renderer.shadowMap
      maps.enabled=true
      maps.type=PCFShadowMap
      shadow.needsUpdate=maps.needsUpdate=true
      dirty=true
      nextRefresh=-1
    },
    dispose() {
      watchHousing(undefined)
      actors.length = 0
      for (const restore of crowns.values()) restore()
      crowns.clear()
      light.target.removeFromParent()
      light.removeFromParent()
      light.dispose()
      Object.assign(maps, previous)
    },
  }
}
