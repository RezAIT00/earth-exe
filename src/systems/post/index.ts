import {
  BufferGeometry, DepthTexture, Float32BufferAttribute, HalfFloatType, LinearSRGBColorSpace,
  DirectionalLight, Matrix4, MathUtils, Mesh, NearestFilter, NoBlending, OrthographicCamera, RGFormat, ShaderMaterial,
  Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three'
import type { IUniform } from 'three'
import type { Context, System, Tier } from '../../core/types'
import { focusMeter } from './focus'
import { contactFragment } from './contact'
import { createHistory } from './history'
import { brightFragment, finishFragment, finishVertex, spreadFragment, triangleVertex } from './optics'
import { temporalFragment } from './resolve'
import { edge as parkEdge } from '../meadow/trail'
import { volumeFragment } from './volume'

/**
 * High quality uses six screen draws after the single city draw. The two
 * RGBA16F history surfaces cost 16 bytes per output pixel together. Only
 * the camera's geometry draw is jittered. Mobile has no history allocation
 * or projection changes. Close to the trees a reduced-res pass integrates
 * the sunlight scattered between the lens and the visible surface.
 */
export interface CityPost extends System {
  /** Set false for a single direct city draw on the lead renderer. */
  enabled: boolean
  readonly temporal: boolean
  /** Warm the selected city and post programs without drawing to the canvas. */
  compileAsync(): Promise<void>
  render(): void
  resize(cssWidth: number, cssHeight: number, effectivePixelRatio: number, displayRatio?: number): void
}

function pass(name: string, fragmentShader: string, uniforms: Record<string, IUniform>, output?: Tier) {
  return new ShaderMaterial({
    name, uniforms, vertexShader: output ? finishVertex : triangleVertex, fragmentShader,
    defines: output === 'high' ? { CITY_HIGH: 1 } : {},
    depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: !!output,
  })
}

function buffer(name: string, contact = false) {
  const target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, depthBuffer: false,
    ...(contact ? { format: RGFormat, minFilter: NearestFilter, magFilter: NearestFilter }
      : { colorSpace: LinearSRGBColorSpace }),
  })
  target.texture.name = name
  return target
}

export default function create(ctx: Context): CityPost {
  let renderer = ctx.renderer
  const floatTargets = renderer.extensions.has('EXT_color_buffer_float')
  const supported = (floatTargets || renderer.extensions.has('EXT_color_buffer_half_float'))
    && !renderer.capabilities.logarithmicDepthBuffer && !renderer.capabilities.reversedDepthBuffer
  const high = supported && floatTargets && !ctx.mobile && ctx.tier === 'high'
  const city = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, colorSpace: LinearSRGBColorSpace, depthTexture: new DepthTexture(1, 1),
  })
  city.texture.name = 'City radiance'
  const uCity = { value: city.texture }
  const uResolved = { value: city.texture }
  const uDepth = { value: city.depthTexture }
  const uTexel = { value: new Vector2() }
  const uReconstruct = { value: false }
  const uPitch = { value: new Vector2() }
  const uClip = { value: new Vector2() }
  const uThreshold = { value: 1.65 }
  const uIris={value:new Vector2()}
  let focusA=buffer('Street lens / focus A'),focusB=buffer('Street lens / focus B')
  const uFocus={value:focusA.texture},uAdapt={value:1}
  const autofocus=pass('LensFocus',focusMeter,{uDepth,uPitch,uClip,uLastFocus:uFocus,uAdapt})
  let focused=false
  const uSun = { value: new Vector3() }
  const uGrade = { value:new Vector4() }
  const uDisc = { value: new Vector2() }
  const uLens = { value: new Vector4() }
  const uShock = { value: new Vector4() }
  const uStroke = { value: new Vector4() }
  const uIgnition = { value: new Vector4() },uExtent={ value:1 }
  const uEventZ = { value: new Vector2() }

  function makeDetails() {
    const history = createHistory(city)
    const contact = buffer('City contact and view depth', true)
    const bright = buffer('City highlights')
    const inner = buffer('City inner glow')
    const outer = buffer('City outer glow')
    return {
      contact, bright, inner, outer, history,
      shade: pass('CityContact', contactFragment, { uDepth, uPitch, uClip }),
      resolve: pass('CityResolve', temporalFragment, {
        ...history.uniforms, uReconstruct, uCity, uDepth, uPitch, uClip, uTexel, uContact: { value: contact.texture },
      }),
      isolate: pass('CityHighlights', brightFragment, { uCity: uResolved, uThreshold }),
      narrow: pass('CitySpread', spreadFragment, { uSource: { value: bright.texture } }),
      wide: pass('CitySpread', spreadFragment, { uSource: { value: inner.texture } }),
    }
  }
  const details = high ? makeDetails() : null
  const sun = ctx.city?.map?.id==='evanston'
    ? ctx.root?.children.find((light):light is DirectionalLight=>light instanceof DirectionalLight&&light.castShadow)
    : undefined
  const volume=sun ? buffer('Sun shafts through canopy') : null
  const uBeamWeight = { value:0 }
  const uViewToSolar = { value:new Matrix4() }
  const uViewSun = { value:new Vector3() }
  const uSolarDepth:IUniform = { value:null }
  const beams = sun ? pass('CanopyScattering',volumeFragment,{
    uClip, uPitch, uDepth, uSolarDepth, uViewToSolar, uViewSun,
  }) : null
  if(beams)beams.defines.SOLAR_STEPS=high?36:17
  const finish = pass('CityFinish', finishFragment, {
    uCity: uResolved, uMedium: uCity, uDepth, uTexel, uPitch, uClip, uIris,uFocus,uSun, uDisc, uGrade, uLens, uShock, uEventZ, uStroke,uIgnition,uExtent,
    uBeams: { value: volume?.texture ?? city.texture }, uBeamWeight,
    uInner: { value: details?.inner.texture },
    uOuter: { value: details?.outer.texture },
  }, high ? 'high' : 'low')

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const screen = new Mesh(geometry, finish)
  screen.frustumCulled = false
  const screenCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const view = new Vector3()
  const impact = new Vector3()
  let impactTime = -Infinity, impactRadius = 0, impactEnergy = 0
  let disposed = false

  function resize(width: number, height: number, pixelRatio: number, displayRatio = pixelRatio) {
    if (disposed) return
    const w = Math.max(1, Math.floor(width * pixelRatio))
    const h = Math.max(1, Math.floor(height * pixelRatio))
    const outW = details ? Math.max(w, Math.floor(width * displayRatio)) : w
    const outH = details ? Math.max(h, Math.floor(height * displayRatio)) : h
    uReconstruct.value = outW !== w || outH !== h
    uTexel.value.set(1 / outW, 1 / outH)
    if (w !== city.width || h !== city.height) details?.history.invalidate()
    city.setSize(w, h)
    const downsample=high?3:5
    volume?.setSize(Math.ceil(w/downsample),Math.ceil(h/downsample))
    if (details) {
      details.history.resize(outW, outH)
      details.contact.setSize(Math.ceil(w / 2), Math.ceil(h / 2))
      details.bright.setSize(Math.ceil(outW / 2), Math.ceil(outH / 2))
      details.inner.setSize(Math.ceil(outW / 4), Math.ceil(outH / 4))
      details.outer.setSize(Math.ceil(outW / 8), Math.ceil(outH / 8))
    }
  }
  const size = renderer.getDrawingBufferSize(new Vector2())
  resize(size.x, size.y, 1)

  // Read matrices only after the city draw. Three has then updated the camera
  // for this exact frame, including any rig motion, shake and zoom.
  function optics() {
    const { frame, camera } = ctx
    const p = camera.projectionMatrix.elements
    const scale = 0.5 * p[5]
    const aspect = city.width / city.height
    uPitch.value.set(2 / (p[0] * city.width), 2 / (p[5] * city.height))
    uClip.value.set(camera.near, camera.near / camera.far)
    const d=frame.daylight, storm=frame.storm??0
    const dusk=MathUtils.smoothstep(d,.12,.495)*(1-MathUtils.smoothstep(d,.56,.93))
    uThreshold.value = 0.51 + .81*d
    uGrade.value.set(d,dusk,storm,0)
    const here=ctx.localWood?parkEdge(camera.position.x,camera.position.z)*(1-MathUtils.smoothstep(camera.position.y,5,17)):0
    const zoom=frame.mode==='street'?MathUtils.smoothstep(p[5],1.78,3.16):0
    uIris.value.set(here*d*(1-storm),zoom*.00176*p[5]*p[5])
    uDisc.value.set(0.002325 * p[0], 0.002325 * p[5])
    uSun.value.set(0, 0, 0)
    view.copy(frame.sun).transformDirection(camera.matrixWorldInverse)
    uViewSun.value.copy(view)
    if (view.z < -0.001 && frame.daylight > 0.12) {
      view.applyMatrix4(camera.projectionMatrix)
      const edge = 1 - Math.max(Math.abs(view.x), Math.abs(view.y))
      uGrade.value.w=MathUtils.smoothstep(edge,-1.48,.23)*(1-storm)*MathUtils.smoothstep(d,.13,.48)
      uSun.value.set(view.x * 0.5 + 0.5, view.y * 0.5 + 0.5, (1-storm)*MathUtils.smoothstep(d,.13,.56) * MathUtils.smoothstep(edge, 0, 0.14))
    }

    uLens.value.set(0, 0, 1, 0)
    uShock.value.set(0, 0, 1, 0)
    uEventZ.value.set(camera.far, camera.far)
    uStroke.value.set(0,0,0,0)
    uIgnition.value.set(0,0,0,0)
    if (frame.reducedMotion) return
    let best = 0
    for (let i = 0; i < frame.disasters.length; ++i) {
      const d = frame.disasters[i]
      if(d.type==='atomic'&&d.age>0&&d.age<1.95){
        // Resolve one expanding glow in view space. Tilt, clipping and
        // passing behind the camera cannot turn it into a full-screen flash.
        const t=d.age
        const radius=d.radius
        view.set(d.x,d.y+radius*(.059+.078*Math.min(t,1.16)),d.z).applyMatrix4(camera.matrixWorldInverse)
        if(view.z>=radius*.07)continue
        const distance=view.length()/radius
        const intensity=(1-Math.exp(-t*18))*Math.exp(-t*2.91)*Math.sqrt(d.strength)
          *(1-MathUtils.smoothstep(distance,2.7,8.1))*MathUtils.smoothstep(distance,.018,.43)
        if(intensity>uIgnition.value.w){
          uIgnition.value.set(view.x,view.y,view.z,intensity)
          uExtent.value=radius*(.147+.235*MathUtils.smoothstep(t,0,.91))
        }
        continue
      }
      if (d.type==='lightning' && d.age>=.15 && d.age<1.91) {
        // Use the same three return pulses as the channel. The glow lives in
        // the surrounding air and falls off even if its centre is off screen.
        const tick=Math.round(60*d.age),phase=tick<25?9:tick<52?25:52
        const t=(tick-phase)/60
        view.set(d.x,d.y,d.z).applyMatrix4(camera.matrixWorldInverse)
        const gain=(.88+.18*d.strength)*(phase===25?.8:1)*(.91*Math.exp(-t*13)+.21*Math.exp(-t*5.3))
        const power=gain*(1-MathUtils.smoothstep(-view.z,1570,4100))
        if(view.z<28 && power>uStroke.value.w)uStroke.value.set(view.x,view.y,view.z,power)
        continue
      }
      if (d.type !== 'singularity' || d.age <= 0 || d.age >= 8) continue
      view.set(d.x, d.y, d.z).applyMatrix4(camera.matrixWorldInverse)
      const z = -view.z
      if (z <= camera.near || z >= camera.far) continue
      // Follow the expanding and contracting horizon in systems/anomaly.
      const horizon = d.radius * (0.094 + 0.062 * d.age / 8) * (1 - Math.exp(-5 * d.age))
        * (1 - 0.78 * MathUtils.smoothstep(d.age, 7.74, 8))
      const radius = 5 * horizon * scale / z
      view.applyMatrix4(camera.projectionMatrix)
      if (Math.abs(view.x) > 1 + 2 * radius / aspect || Math.abs(view.y) > 1 + 2 * radius) continue
      const response = 0.19 * MathUtils.smoothstep(d.age, 0, 0.72)
        * (1 - MathUtils.smoothstep(d.age, 7.74, 8)) * (1 - MathUtils.smoothstep(radius, 0.46, 0.85))
      if (radius * response <= best) continue
      best = radius * response
      uLens.value.set(view.x * 0.5 + 0.5, view.y * 0.5 + 0.5, radius, response)
      uEventZ.value.x = Math.max(camera.near, z - 1.85 * horizon)
    }

    const t = (frame.time - impactTime) / 0.68
    if (t < 0 || t >= 1) return
    view.copy(impact).applyMatrix4(camera.matrixWorldInverse)
    const z = -view.z
    if (z <= camera.near || z >= camera.far) return
    const front = impactRadius * (0.08 + 1.06 * t)
    const radius = front * scale / z
    view.applyMatrix4(camera.projectionMatrix)
    if (Math.abs(view.x) > 1 + 3 * radius / aspect || Math.abs(view.y) > 1 + 3 * radius) return
    const response = Math.min(0.011, radius * 0.14) * impactEnergy * (1 - t) ** 2
      * (1 - MathUtils.smoothstep(radius, 0.52, 0.98))
    uShock.value.set(view.x * 0.5 + 0.5, view.y * 0.5 + 0.5, radius, response)
    uEventZ.value.y = Math.max(camera.near, z - front * 0.65)
  }

  function draw(material: ShaderMaterial, target: WebGLRenderTarget | null) {
    renderer.setRenderTarget(target)
    screen.material = material
    renderer.render(screen, screenCamera)
  }

  const system: CityPost = {
    enabled: supported,
    temporal: high,
    resize,
    restoreGraphics(){
      renderer=ctx.renderer
      details?.history.invalidate()
      focused=false
    },
    async compileAsync() {
      if (disposed) return
      const previous = renderer.getRenderTarget()
      const face = previous ? renderer.getActiveCubeFace() : 0
      const level = previous ? renderer.getActiveMipmapLevel() : 0
      const jobs = []
      // r188 selects the program variant synchronously inside compileAsync.
      // Restore the target before yielding to the loader or a globe frame.
      try {
        const process = supported && system.enabled
        renderer.setRenderTarget(process ? city : null)
        jobs.push(renderer.compileAsync(ctx.scene, ctx.camera))
        if(ctx.stormLayer)jobs.push(ctx.stormLayer.compile())
        if (process) {
          if (details) {
            for (const material of [details.shade, details.resolve, details.isolate, details.narrow, details.wide]) {
              screen.material = material
              jobs.push(renderer.compileAsync(screen, screenCamera))
            }
          }
          renderer.setRenderTarget(focusB)
          screen.material=autofocus
          jobs.push(renderer.compileAsync(screen,screenCamera))
          if(beams && volume){
            renderer.setRenderTarget(volume)
            screen.material=beams
            jobs.push(renderer.compileAsync(screen, screenCamera))
          }
          renderer.setRenderTarget(null)
          screen.material = finish
          jobs.push(renderer.compileAsync(screen, screenCamera))
        }
      } finally {
        screen.material = finish
        if (renderer.getRenderTarget() !== previous) renderer.setRenderTarget(previous, face, level)
      }
      await Promise.all(jobs)
    },
    onEvent(event) {
      if (event.kind === 'ui' && (event.action === 'reset' || event.action === 'mode')) {
        details?.history.invalidate()
        focused=false
      }
      if (event.kind === 'ui' && event.action === 'reset') impactTime = -Infinity
      if (event.kind !== 'hit' || ctx.frame.reducedMotion) return
      const h = event.hit
      if (h.type !== 'meteor' || h.energy < 0.48) return
      impact.set(h.x, h.y, h.z)
      impactTime = ctx.frame.time
      impactRadius = h.radius
      impactEnergy = Math.min(1.2, h.energy)
    },
    render() {
      if (disposed) return
      const previous = renderer.getRenderTarget()
      const face = previous ? renderer.getActiveCubeFace() : 0
      const level = previous ? renderer.getActiveMipmapLevel() : 0
      const clear = renderer.autoClear, color = renderer.autoClearColor, depth = renderer.autoClearDepth
      const reset = renderer.info.autoReset
      try {
        renderer.autoClear = renderer.autoClearColor = renderer.autoClearDepth = true
        const process = supported && system.enabled
        renderer.setRenderTarget(process ? city : null)
        if (!process) details?.history.invalidate()
        const resolved = process && details ? details.history.drawCity(ctx) : null
        if (!resolved) {
          ctx.stormLayer?.draw()
          renderer.render(ctx.scene, ctx.camera)
        }
        if (!process) { focused=false; return }
        optics()
        // Each pass overwrites its entire target. Retain city draw counts
        // through the screen draws even with Three's default autoReset.
        renderer.autoClear = false
        renderer.info.autoReset = false
        if (details && resolved) {
          draw(details.shade, details.contact)
          draw(details.resolve, resolved)
          uResolved.value = resolved.texture
          draw(details.isolate, details.bright)
          draw(details.narrow, details.inner)
          draw(details.wide, details.outer)
        }
        if(uIris.value.y>.0002){
          uAdapt.value=focused&&!ctx.frame.reducedMotion?1.-Math.exp(-Math.min(.25,ctx.frame.realDt)*10.62):1
          draw(autofocus,focusB)
          const old=focusA;focusA=focusB;focusB=old
          uFocus.value=focusA.texture
          focused=true
        }else focused=false
        uBeamWeight.value=0
        if(sun && beams && volume && sun.shadow.map?.depthTexture?.compareFunction!=null){
          const depth=sun.shadow.map.depthTexture
          const height=ctx.camera.position.y
          const intensity=(1-MathUtils.smoothstep(height,12,84))*(1-uGrade.value.z)*
            MathUtils.smoothstep(ctx.frame.daylight,.13,.72)
          if(intensity>.002){
            uViewToSolar.value.multiplyMatrices(sun.shadow.matrix,ctx.camera.matrixWorld)
            uSolarDepth.value=depth
            uBeamWeight.value=intensity*(1+uIris.value.x*3.17)
            draw(beams,volume)
          }
        }
        draw(finish, null)
      } catch (error) {
        details?.history.invalidate()
        throw error
      } finally {
        renderer.autoClear = clear
        renderer.autoClearColor = color
        renderer.autoClearDepth = depth
        renderer.info.autoReset = reset
        if (renderer.getRenderTarget() !== previous) renderer.setRenderTarget(previous, face, level)
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      city.dispose()
      if (details) {
        details.history.dispose()
        details.contact.dispose()
        details.bright.dispose()
        details.inner.dispose()
        details.outer.dispose()
        details.shade.dispose()
        details.resolve.dispose()
        details.isolate.dispose()
        details.narrow.dispose()
        details.wide.dispose()
      }
      focusA.dispose();focusB.dispose();autofocus.dispose()
      beams?.dispose()
      volume?.dispose()
      geometry.dispose()
      finish.dispose()
    },
  }
  return system
}
