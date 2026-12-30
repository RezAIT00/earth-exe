import {
  BackSide, BoxGeometry, CustomBlending, Group, MathUtils, Mesh, OneMinusSrcAlphaFactor,
  ShaderMaterial, SrcAlphaFactor, UniformsLib, UniformsUtils, Vector2, Vector3, ZeroFactor,
  type Data3DTexture,
} from 'three'
import type { Context, Disaster, Frame, System } from '../../../core/types'
import { MAX_EFFECTS } from '../../../core/disasters'
import { saturate } from '../../../core/math'
import { billows } from './field'
import { stormDensity } from '../../storms/atlas'
import { vertex } from './volume'
import { plume, plumeSurface } from './plume'
import { surge } from './surge'
import { frontFraction, lastTick } from './pulse'

const {smoothstep} = MathUtils
const waveEnd = lastTick / 60

function makeSlot(box: BoxGeometry, noise: Data3DTexture, small: boolean, layer:Context['stormLayer']) {
  const group = new Group()
  group.name = 'Atomic'
  group.visible = false
  const u = {
    origin: {value: group.position}, flow: {value: noise},
    sun: {value: new Vector3()}, storm: {value: 0}, day: {value: 1},
    seed: {value: 0}, age: {value: 0}, clockFlow: {value: 0}, heatGain: {value: 1},
    lift: {value: 1}, spread: {value: 0}, capRadius: {value: 1}, roll: {value: new Vector2()},
    drift: {value: new Vector2()}, opacity: {value: 0}, dispersal: {value: 0},
    samples: {value: 0}, quality: {value: 1},
    reach: {value: 1}, front: {value: 0}, shell: {value: 0}, dust: {value: 0},
    breeze: {value: new Vector2()}, height: {value: 1}, water: {value: 0},
  }
  function body(name: string, fragmentShader: string, order: number, farSide = 0) {
    const material = new ShaderMaterial({
      name, vertexShader: vertex, fragmentShader,
      defines: {MAX_SAMPLES: small ? 39 : 75, ...(small && {SMALL: 1})},
      uniforms: {...UniformsUtils.clone(UniformsLib.fog), ...u, farSide: {value: farSide}},
      transparent: true, depthWrite: false, side: BackSide, fog: true,
      // Like the fire pass, leave transmission for the city post-process.
      blending: CustomBlending,
      blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: ZeroFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
    })
    const mesh = new Mesh(box,material)
    mesh.name = name
    mesh.renderOrder = order
    group.add(mesh)
    return mesh
  }
  const far = body('Atomic surge behind column',surge,12.3,1)
  const cloud = body('Atomic convection',plume,12.4)
  const near = body('Atomic pressure front',surge,12.5)
  // Integrate all three volumes on the storm surface, then composite each
  // at its own view depth. The full-size path stays available without HDR.
  const detach=layer?[
    layer.attach(far,group,.61),
    layer.attach(cloud,group,1,plumeSurface),
    layer.attach(near,group,.68),
  ]:[]
  let last: Disaster | undefined
  return {
    group,
    clear() {
      group.visible = false
      last = undefined
    },
    draw(ctx: Context, frame: Frame, d: Disaster, count: number) {
      const {x,y,z,age:t,radius:r} = d
      group.visible = true
      group.position.set(x,y,z)
      if (d!==last) {
        u.water.value = ctx.city.waterAt(x,z) ? 1 : 0
        last = d
      }
      const calm = frame.reducedMotion
      const time = t * (calm ? .24 : 1)
      const front = frontFraction(t*60)
      const dist = ctx.camera.position.distanceTo(group.position)
      const close = 1-smoothstep(dist/r,2.6,6.2)
      const quality = (small ? .41 : 1) * (.68+.32*close) / Math.sqrt(count) * stormDensity(frame.disasters)
      u.quality.value = quality
      u.samples.value = 9+33*quality
      u.sun.value.copy(frame.sun)
      u.storm.value = saturate(frame.storm ?? 0)
      u.day.value = saturate(frame.daylight)
      u.seed.value = (d.seed>>>0)%65521 / 5461
      u.age.value = t
      u.clockFlow.value = time
      u.heatGain.value = (calm ? .31 : 1)*(.78+.22*Math.sqrt(d.strength))

      // Initial expansion slows into buoyant rise. Advect the cap and dust
      // separately, retaining the same ignition point in a crosswind.
      const cap = r*(.178*(1-Math.exp(-3.15*t))+.47*(1-Math.exp(-.123*t)))
      const lift = r*(.128*(1-Math.exp(-4*t))+.97*(1-Math.exp(-.135*t))*smoothstep(t,0,1.8)+.011*t)
      const spread = smoothstep(t,.37,3.03)
      const turn = .765*Math.log1p(.85*time)
      u.roll.value.set(Math.cos(turn),Math.sin(turn))
      const drift = u.drift.value.copy(frame.wind).multiplyScalar(time*.86/cap)
      drift.clampLength(0,.52)
      u.capRadius.value = cap
      u.lift.value = lift/cap
      u.spread.value = spread
      u.dispersal.value = smoothstep(t,9.2,d.duration)
      u.opacity.value = smoothstep(t,0,calm ? .54 : .115)*smoothstep(d.duration-t,0,3.73)
      const h = (lift + 1.36*cap)*.5
      cloud.position.y = h
      cloud.scale.set(cap*(1.46+Math.abs(drift.x)),h,cap*(1.46+Math.abs(drift.y)))

      const dust = smoothstep(t,0,calm ? .48 : .155)*(1-smoothstep(t,2.66,8.44))
      far.visible = near.visible = dust>.002
      if (!near.visible) return
      u.reach.value = r
      u.front.value = front
      u.dust.value = dust
      u.shell.value = (calm ? .26 : 1)*(1-smoothstep(t,waveEnd-.18,waveEnd+.34))
      const breeze = u.breeze.value.copy(frame.wind).multiplyScalar(.91*time/r)
      breeze.clampLength(0,.16)
      u.height.value = .176*(1-Math.exp(-t*1.94)) + .073*smoothstep(t,1.9,7)
      const span = r*(front+.024+breeze.length()), mid = u.height.value*r*.5
      near.scale.set(span,mid,span)
      near.position.y = mid
      far.scale.copy(near.scale)
      far.position.y = mid
    },
    dispose() {
      for(const remove of detach)remove()
      far.material.dispose()
      cloud.material.dispose()
      near.material.dispose()
      group.removeFromParent()
    },
  }
}

export default function create(ctx: Context): System {
  const small = ctx.mobile || ctx.tier==='low'
  const box = new BoxGeometry(2,2,2)
  const noise = billows()
  const slots: ReturnType<typeof makeSlot>[] = []
  function allocate() {
    const slot = makeSlot(box, noise, small, ctx.stormLayer)
    slots.push(slot)
    ctx.root.add(slot.group)
    return slot
  }
  allocate() // Include both shaders in the district's compile pass.
  let used = 0
  function reset() {
    while (used) slots[--used].clear()
  }
  return {
    update(frame) {
      let n = 0
      for (const d of frame.disasters) {
        if (d.type==='atomic' && d.age>0 && d.age<d.duration) n++
      }
      if (!n) return reset()
      let i = 0
      for (const d of frame.disasters) {
        if (d.type!=='atomic' || d.age<=0 || d.age>=d.duration) continue
        const slot = slots[i] ?? allocate()
        slot.draw(ctx,frame,d,n)
        if (++i===MAX_EFFECTS) break
      }
      while (used>i) slots[--used].clear()
      used = i
    },
    onEvent(event) {
      if (event.kind==='ui' && event.action==='reset') reset()
    },
    dispose() {
      for (const slot of slots) slot.dispose()
      slots.length = used = 0
      box.dispose()
      noise.dispose()
    },
  }
}
