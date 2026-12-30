import { Frustum, Matrix3, Matrix4, Quaternion, Sphere, Vector3 } from 'three'
import { saturate } from '../../core/math'
import type { Context, Frame, Section, System } from '../../core/types'
import { residentSlabs, tornVents, wallVents, type Slabs, type Vent } from './flashoverAnchors'
import { flameBatch } from './flashoverRender'

class Compartment {
  contact?: Vector3
  peak = 0
  time = 0
  score = 0
  topology = -1
  vents: Vent[] = []
  constructor(readonly section: Section, readonly start: number) {}

  // The visible fuel trapped between plates cools more slowly than the
  // solver's load-bearing element. Never reignite an initially cold wreck.
  heat(now: number) {
    const s = this.section
    if (s.phase==='intact') return s.heat
    const tail = saturate(1-(now-this.time)/(7+13*this.peak))
    return Math.max(s.heat,this.peak*tail*tail*(3-2*tail))
  }
}

export function flashover(ctx: Context): System {
  const low = ctx.tier==='low' || ctx.mobile
  const limit = low ? 52 : 112, range = low ? 246 : 435
  const hot = new Map<number,Compartment>(), slabs = new Map<number,Slabs>()
  const close: Compartment[] = [], visible: Vent[] = []
  const frustum = new Frustum(), view = new Matrix4(), sphere = new Sphere()
  const normal = new Matrix3()
  const lastEye = new Vector3(), lastRotation = new Quaternion()
  const current = {x:0,z:0}
  let awake = false, next = 0, nextHeat = 0
  let batch: ReturnType<typeof flameBatch> | undefined

  function clear() {
    awake = false
    next = nextHeat = close.length = visible.length = 0
    hot.clear()
    slabs.clear()
    batch?.hide()
  }

  function record(s: Section, time: number) {
    let item = hot.get(s.id)
    if (!item) {
      item = new Compartment(s,time)
      hot.set(s.id,item)
    }
    if (s.phase==='intact' || s.heat>=item.peak) {
      item.peak = s.heat
      item.time = time
    }
    return item
  }

  const byPriority = (a: Compartment,b: Compartment) => b.score-a.score
  const byDepth = (a: Vent,b: Vent) => b.depth-a.depth
  const byIgnition = (a: Vent,b: Vent) => a.onset-b.onset

  function select(frame: Frame) {
    const {city,camera} = ctx
    const now = frame.time
    // Glass and break events are rate limited. Also pick up heat conducted
    // into another floor, including structures that were off screen at impact.
    if (now>=nextHeat) {
      for (const s of city.sections) {
        if (s.heat>.11 && s.phase!=='gone') record(s,now)
      }
      nextHeat = now+.16
    }
    lastEye.copy(camera.position)
    lastRotation.copy(camera.quaternion)
    close.length = 0
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    let broken = false
    for (const [id,item] of hot) {
      const s = item.section, heat = item.heat(now)
      if (s.phase==='gone' || heat<=.11) { hot.delete(id); continue }
      const b = city.buildings[s.buildingId]
      if (b.landmark) continue
      sphere.center.set(b.x,(s.y1+s.y0)*.5,b.z).applyMatrix4(s.matrix)
      sphere.radius = Math.hypot(b.w,b.d,s.y1-s.y0)*.63+13
      const distance = sphere.center.distanceTo(camera.position)
      if (distance>range+sphere.radius || !frustum.intersectsSphere(sphere)) continue
      item.score = (.27+heat)/(1400+distance*distance)
      if (s.phase!=='intact') broken = true
      close.push(item)
    }
    awake = hot.size>0
    if (!close.length) { slabs.clear(); return }
    close.sort(byPriority)
    close.length = Math.min(close.length,low ? 22 : 51)
    if (broken) residentSlabs(ctx.root,slabs)
    else slabs.clear()
    for (const item of close) {
      const s = item.section, b = city.buildings[s.buildingId]
      const upper = b.sections[s.index+1]
      const exposed = !upper || upper.phase==='gone' || s.plan!==upper.plan || !s.matrix.equals(upper.matrix)
      const resident = slabs.get(s.id)
      const torn = s.phase!=='intact' && s.integrity<=.23
      const topology = resident?.triangles ?? (Number(exposed)+2*Number(torn))
      if (topology===item.topology) continue
      item.topology = topology
      item.vents = resident ? tornVents(b,s,resident,item.contact) : []
      if (!item.vents.length) item.vents = wallVents(b,s,item.contact,exposed)
      item.vents.sort(byIgnition)
    }
  }

  return {
    onEvent(e) {
      if (e.kind==='ui' && e.action==='reset') clear()
      if (e.kind==='hit' && (e.hit.type==='meteor' || e.hit.type==='burn' || e.hit.type==='lightning' ||
          e.hit.type==='atomic'||e.hit.type==='ignite'||e.hit.type==='volcano'||e.hit.type==='laser')) {
        awake = true
        next = nextHeat = 0
      }
      if ((e.kind==='glass' || e.kind==='break' || e.kind==='settle') && e.s.heat>.11) {
        const item = record(e.s,ctx.frame.time)
        if (e.kind!=='settle' && !item.contact) {
          item.contact = new Vector3(e.x,e.y,e.z).applyMatrix4(view.copy(e.s.matrix).invert())
          item.topology = -1
        }
        awake = true
        next = 0
      }
    },
    update(frame) {
      if (!awake) return
      if (frame.mode==='globe') { batch?.hide(); next=0; return }
      const {camera,city} = ctx, m = camera.matrixWorldInverse.elements
      // A cut into the street can move the camera hundreds of metres while
      // the clock is frozen. Re-select geometry without re-scanning heat.
      if (frame.time>=next || camera.position.distanceToSquared(lastEye)>144 ||
          Math.abs(camera.quaternion.dot(lastRotation))<.997) {
        select(frame)
        next = frame.time+.16
      }
      const proj = camera.projectionMatrix.elements
      let coverage = 0
      visible.length = 0
      for (const item of close) {
        const s = item.section
        if (s.phase==='gone') continue
        const q = saturate(item.heat(frame.time))
        const damage = 1-s.integrity+.23*q
        const outlets = s.phase==='intact' ? low ? 5 : 10 : low ? 3 : 6
        normal.getNormalMatrix(s.matrix)
        let count = 0
        for (const v of item.vents) {
          if (q<=v.onset) break
          if (damage<=v.threshold) continue
          const p = v.point.copy(v.origin).applyMatrix4(s.matrix)
          const d = v.direction.copy(v.normal).applyNormalMatrix(normal)
          const facing = (camera.position.x-p.x)*d.x+(camera.position.y-p.y)*d.y+(camera.position.z-p.z)*d.z
          if (s.phase==='intact' && facing< -2) continue
          const depth = -(m[2]*p.x+m[6]*p.y+m[10]*p.z+m[14])
          if (depth<.3 || depth>range) continue
          const x = m[0]*p.x+m[4]*p.y+m[8]*p.z+m[12]
          const y = m[1]*p.x+m[5]*p.y+m[9]*p.z+m[13]
          const margin = 4.2*v.width
          if (Math.abs(x)>depth/proj[0]+margin || Math.abs(y)>depth/proj[5]+margin) continue
          if (p.y<4) {
            const floor = ctx.groundDamage?.(p.x,p.z) ?? 0
            if (p.y<floor-.25 || (city.waterAt(p.x,p.z) && p.y<=ctx.waterHeight(p.x,p.z)+.18) ||
                (ctx.floodFlow?.(p.x,p.z,current) ?? 0)>Math.max(.1,p.y-floor)) continue
          }
          const age = frame.time-item.start
          const combustion = saturate((q-v.onset)*4.5)*saturate((damage-v.threshold)*9)
          const energy = Math.sqrt(q)*combustion*saturate((age+.053)*5)*saturate((range-depth)/(range*.23))
          if (energy<.025) continue
          v.span = v.width*(.53+.46*energy)
          const variation = v.seed*23.31%1
          v.height = v.span*(1.71+2.36*energy)*(.66+.71*variation)
          // Budget the projected volume before sorting for absorption.
          // Keep a single close plume at the lens.
          const cost = Math.min(1,proj[0]*proj[5]*v.span*v.height/(depth*depth))
          if (visible.length && coverage+cost>(low ? .37 : .66)) continue
          coverage+=cost
          v.age = age; v.depth = depth; v.energy = energy
          visible.push(v)
          ctx.fireTransfer?.vent(v)
          if (++count>=outlets || visible.length>=limit) break
        }
        if (visible.length>=limit) break
      }
      if (!visible.length) { batch?.hide(); return }
      visible.sort(byDepth)
      batch ??= flameBatch(ctx.root,low,limit)
      batch.upload(visible,frame)
    },
    dispose() {
      clear()
      batch?.dispose()
      batch = undefined
    },
  }
}
