import * as THREE from 'three'
import { MAX_EFFECTS } from '../../../core/disasters'
import { rng, saturate } from '../../../core/math'
import type { Context, Disaster, Frame, Section, System } from '../../../core/types'
import { distance, FIRST, INTERVAL, LAST, roof } from './pulse'
import {
  beamFragment, beamVertex, seamFragment, seamVertex,
  smokeFragment, smokeVertex, sparkFragment, sparkVertex,
} from './shaders'

const SAMPLES = LAST - FIRST + 1
const SPARK_TICKS = 103, SMOKE_TICKS = 208
const ramp = (n: number) => { const t = saturate(n); return t*t*(3-2*t) }

// A fixed-step history, independent of display cadence. Store heights before
// the next strike can shear away the very surface that received the cut.
class Cut {
  d?: Disaster
  age = -1
  last = -1
  y = new Float64Array(SAMPLES)
  surface = new Array<Section | undefined>(SAMPLES)
  wet = new Uint8Array(SAMPLES)

  reset(d?: Disaster) {
    this.d = d
    this.age = -1
    this.last = -1
    this.y.fill(NaN)
    this.surface.fill(undefined)
  }

  record(ctx: Context, d: Disaster) {
    this.age = d.age
    const i = Math.round(d.age*60)-FIRST
    if (i < 0 || i >= SAMPLES || i === this.last) return
    this.y[i] = d.y
    const s = d.y > 1 ? roof(ctx,d.x,d.z,d.y) : undefined
    this.surface[i] = s
    this.wet[i] = !s && ctx.city.waterAt(d.x,d.z) ? 1 : 0
    this.last = i
  }
}

function grain() {
  const random = rng(0x410e12), data = new Uint8Array(128*128*4)
  for (let i=0; i<data.length; i++) data[i] = random()*256
  const field = new THREE.DataTexture(data,128,128)
  field.wrapS = field.wrapT = THREE.RepeatWrapping
  field.generateMipmaps = true
  field.minFilter = THREE.LinearMipmapLinearFilter
  field.magFilter = THREE.LinearFilter
  field.needsUpdate = true
  return field
}

function batch(ctx: Context, uniforms: Record<string,THREE.IUniform>, bounds: THREE.Sphere, name: string, order: number,
               capacity: number, vertexShader: string, fragmentShader: string, additive: boolean, strip = false) {
  const geo = new THREE.InstancedBufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,0,0, 1,0,0, -1,1,0, 1,1,0],3))
  geo.setIndex([0,1,2,2,1,3])
  geo.instanceCount = 0
  geo.boundingSphere = bounds
  const stride = strip ? 16 : 12
  const data = new Float32Array(MAX_EFFECTS*capacity*stride)
  const buffer = new THREE.InstancedInterleavedBuffer(data,stride).setUsage(THREE.DynamicDrawUsage)
  const keys = ['origin','motion','detail','edge']
  for (let i=0; i<stride/4; i++) geo.setAttribute(keys[i],new THREE.InterleavedBufferAttribute(buffer,4,i*4))
  const material = new THREE.ShaderMaterial({
    name, uniforms: {...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms},
    vertexShader, fragmentShader, fog:true, transparent:true, depthWrite:false,
    side:THREE.DoubleSide, forceSinglePass:true,
    polygonOffset:strip, polygonOffsetFactor:-1, polygonOffsetUnits:-1,
    blending:THREE.CustomBlending,
    blendSrc:additive ? THREE.OneFactor : THREE.SrcAlphaFactor,
    blendDst:additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
    // Preserve the post stack's city transmission mask under emitters.
    blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:additive || strip ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
  })
  const mesh = new THREE.Mesh(geo,material)
  mesh.name = name
  mesh.matrixAutoUpdate = false
  mesh.renderOrder = order
  mesh.raycast = () => {}
  ctx.root.add(mesh)
  return {
    count:0,
    add(x:number,y:number,z:number,t:number, a:number,b:number,c:number,d:number,
        e:number,f:number,g:number,h:number, u=0,v=0,w=0,k=0) {
      const i = this.count++*stride
      data[i]=x; data[i+1]=y; data[i+2]=z; data[i+3]=t
      data[i+4]=a; data[i+5]=b; data[i+6]=c; data[i+7]=d
      data[i+8]=e; data[i+9]=f; data[i+10]=g; data[i+11]=h
      if (strip) { data[i+12]=u; data[i+13]=v; data[i+14]=w; data[i+15]=k }
    },
    commit() {
      geo.instanceCount = this.count
      if (!this.count) return
      buffer.clearUpdateRanges()
      buffer.addUpdateRange(0,this.count*stride)
      buffer.needsUpdate = true
      this.count = 0
    },
    dispose() { mesh.removeFromParent(); geo.dispose(); material.dispose() },
  }
}

export default function create(ctx: Context): System {
  const low = ctx.mobile || ctx.tier === 'low'
  const field = grain()
  const shared = {
    pitch:{value:2/(ctx.canvas?.height || 900)}, field:{value:field},
    sun:{value:new THREE.Vector3()}, wind:{value:new THREE.Vector2()}, daylight:{value:1},
  }
  const cadence = low ? 7 : 4
  const spray = low ? 1 : 3, burst = low ? 4 : 10
  const trailBounds = new THREE.Sphere(), shaftBounds = new THREE.Sphere(), point = new THREE.Vector3()
  const seam = batch(ctx,shared,trailBounds,'Laser / fused cut',9,Math.ceil(SAMPLES/2),seamVertex,seamFragment,false,true)
  const smoke = batch(ctx,shared,trailBounds,'Laser / vapour',11,Math.ceil(SMOKE_TICKS/cadence),smokeVertex,smokeFragment,false)
  const sparks = batch(ctx,shared,trailBounds,'Laser / spatter',13,SPARK_TICKS*spray+Math.ceil(SPARK_TICKS/INTERVAL)*burst,
    sparkVertex,sparkFragment,true)
  const beam = batch(ctx,shared,shaftBounds,'Laser / cutter',14,2,beamVertex,beamFragment,true)
  const layers = [seam,smoke,sparks,beam]
  const cuts = Array.from({length:MAX_EFFECTS},()=>new Cut())
  const from = new THREE.Vector3(), to = new THREE.Vector3(), side = new THREE.Vector3()
  const random = rng(0x16735)
  const samples = Array.from({length:512},()=>({
    key:random(), eject:random()*2-1, climb:random(), size:random(), life:random(),
  }))
  let active = false, dirty = false, lastMotion = false

  function sync(frame: Frame) {
    if (active) {
      for (const cut of cuts) if (cut.d && !frame.disasters.includes(cut.d)) {
        cut.reset()
        dirty = true
      }
    }
    active = false
    for (const d of frame.disasters) {
      if (d.type !== 'laser') continue
      active = true
      let cut = cuts.find(p=>p.d===d)
      if (!cut) {
        cut = cuts.find(p=>!p.d)!
        cut.reset(d)
      }
      if (cut.age !== d.age) {
        cut.record(ctx,d)
        dirty = true
      }
    }
  }

  function draw(cut: Cut, d: Disaster, reduced: boolean) {
    const {dx,dz,ox,oz,age} = d
    const tick = Math.round(age*60), elapsed = tick-FIRST
    const scale = Math.sqrt(d.strength), key = (d.seed % 65521)/65521
    const fade = ramp((d.duration-age)/.69)
    const intensity = ramp(tick/FIRST)*ramp((LAST+8-tick)/8)*(reduced ? .67 : 1)
    if (intensity > .0001) {
      const clock = age*(reduced ? .14 : 1)
      shaftBounds.expandByPoint(point.set(d.x,d.y,d.z))
      shaftBounds.expandByPoint(point.set(d.x-5200*(.115*dz+.04*dx),d.y+5200,d.z+5200*(.115*dx-.04*dz)))
      beam.add(d.x,d.y,d.z,clock, dx,dz,scale,intensity, 0,key,0,0)
      if (tick>=FIRST) beam.add(d.x,d.y,d.z,clock, dx,dz,scale,intensity, 1,key,0,0)
    }
    // Never bridge air between buildings. Transform both edges with the
    // owning slab so a broken roof takes its glowing scar with it.
    for (let i=0; i<cut.last; i+=2) {
      const j = Math.min(i+2,cut.last), s = cut.surface[i]
      if (cut.wet[i] || cut.wet[j] || s !== cut.surface[j] || s?.phase === 'gone' ||
          !(Math.abs(cut.y[i]-cut.y[j])<1.3)) continue
      const x0 = distance(d,FIRST+i), x1 = distance(d,FIRST+j)
      const lift = s ? .09 : .21
      from.set(ox+dx*x0,cut.y[i]+lift,oz+dz*x0)
      to.set(ox+dx*x1,cut.y[j]+lift,oz+dz*x1)
      side.set(-dz,0,dx).multiplyScalar(5.6*scale)
      if (s && s.phase !== 'intact') {
        side.add(from).applyMatrix4(s.matrix)
        from.applyMatrix4(s.matrix)
        to.applyMatrix4(s.matrix)
        side.sub(from)
      }
      trailBounds.expandByPoint(from).expandByPoint(to)
      seam.add(from.x,from.y,from.z,(elapsed-i)/60, to.x,to.y,to.z,(elapsed-j)/60,
        x0,x1,scale,key, side.x,side.y,side.z,fade)
    }

    for (let i=Math.max(0,elapsed-SMOKE_TICKS+1); i<=cut.last; i++) {
      const t = (elapsed-i)/60, y = cut.y[i]
      if (!Number.isFinite(y)) continue
      const travel = distance(d,FIRST+i), x=ox+dx*travel, z=oz+dz*travel
      trailBounds.expandByPoint(point.set(x,y,z))
      const hash = d.seed ^ Math.imul(i+1,0x9e3779b1)
      const p = samples[(hash ^ (hash>>>16)) & 511]
      if (i%cadence === 0) {
        const life = 2.15+p.life*1.3, drift = p.eject*5*scale
        if (t<life) smoke.add(x,y+.51,z,t, -dz*drift,1.8+p.climb*3.2,dx*drift,p.key,
          life,(2.2+p.size*2.7)*scale,(low ? .55 : .43)*fade,cut.wet[i])
      }
      if (elapsed-i >= SPARK_TICKS || cut.wet[i]) continue
      // Intermittent fans of bright drops on the exact damage ticks, with
      // a much finer continuous shower in between. Avoid additive flashes.
      const impact = i%INTERVAL === 0
      const count = reduced ? 1 : spray+(impact ? burst : 0)
      for (let k=0; k<count; k++) {
        const q = samples[(hash+83*k+41) & 511]
        const life = .46+1.24*q.life
        if (t>=life) continue
        const lateral = scale*(q.eject*17+7*p.eject)*(impact ? 1.26 : 1)
        const along = scale*(q.key*18-12), loft = y>3 && q.climb<.38 ? -14*q.key : 2+q.climb*12
        const size = (.04+.135*q.size*q.size)*scale
        sparks.add(x,y+.26,z,t, dx*along-dz*lateral,loft*scale,dz*along+dx*lateral,life,
          size,.046+.067*q.key,Math.min(y,0),fade*(reduced ? .6 : 1))
      }
    }
  }

  function clear() {
    for (const cut of cuts) if (cut.d) cut.reset()
    for (const layer of layers) layer.commit()
    active = dirty = false
  }

  return {
    onEvent(event) { if (event.kind==='ui' && event.action==='reset') clear() },
    step(dt) {
      if (dt<=0) return
      sync(ctx.frame)
    },
    resize(_width,height,ratio) { shared.pitch.value = 2/Math.max(1,height*ratio) },
    update(frame) {
      if (!active && !dirty && !frame.disasters.some(d=>d.type==='laser')) return
      sync(frame)
      shared.sun.value.copy(frame.sun)
      shared.wind.value.copy(frame.wind)
      shared.daylight.value = frame.daylight*(1-.54*(frame.storm ?? 0))
      if (!dirty && frame.reducedMotion===lastMotion) return
      lastMotion = frame.reducedMotion
      trailBounds.makeEmpty()
      shaftBounds.makeEmpty()
      for (const cut of cuts) if (cut.d) draw(cut,cut.d,frame.reducedMotion)
      // Conservative allowance for camera-facing scatter, ballistic travel
      // and wind during the longest-lived parcel's flight.
      trailBounds.radius += 77+frame.wind.length()*3.5
      shaftBounds.radius += 95
      for (const layer of layers) layer.commit()
      dirty = false
    },
    dispose() {
      clear()
      for (const layer of layers) layer.dispose()
      field.dispose()
    },
  }
}
