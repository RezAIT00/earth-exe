import {
  DynamicDrawUsage, Euler, Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Sphere,
  Vector3, type BufferGeometry, type MeshStandardMaterial
} from 'three'
import { MAX_EFFECTS } from '../../../core/disasters'
import { lerp, rng, saturate } from '../../../core/math'
import type { Context, Disaster, Frame, System } from '../../../core/types'
import { DUST, smooth } from '../../fire/particles'
import { createBatches } from '../../fire/render'
import { finish, granite, support } from './granite'
import { trajectory, submergence, course, DROP, REBOUND, ROLL, STOP } from './pulse'
import { tracks } from './track'

function batch(geo: BufferGeometry, material: MeshStandardMaterial, capacity: number, name: string) {
  const cover = new InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(DynamicDrawUsage)
  geo.setAttribute('rockCover',cover)
  const mesh = new InstancedMesh(geo,material,capacity)
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.receiveShadow = true
  mesh.name = name
  return {mesh, add(m: Matrix4, weight: number) {
    if (weight < .003 || mesh.count >= capacity) return
    mesh.setMatrixAt(mesh.count,m)
    cover.setX(mesh.count++,weight)
  }, end() {
    if (!mesh.count) return
    cover.clearUpdateRanges()
    cover.addUpdateRange(0,mesh.count)
    cover.needsUpdate = true
    mesh.computeBoundingSphere()
  }, dispose() { mesh.dispose(); geo.dispose() }}
}

// Heights are sampled from the district's exposed ground only. Roofs,
// falling floors and decorative props must never lift the rolling mass.
function floor(ctx: Context, x: number, z: number) {
  return ctx.walkSurface?.(x,z) ?? ctx.groundDamage?.(x,z) ?? ctx.soilHeight?.(x,z) ?? (ctx.city.waterAt(x,z) ? -1.8 : .12)
}

const starts = [DROP, REBOUND, ROLL]
for (let t=ROLL+8; t<STOP; t+=8) starts.push(t)
const contacts = starts.map(tick => ({tick,...course(tick)}))

function landingSites(ctx: Context, d: Disaster, points: ArrayLike<number>, phase: number) {
  return contacts.map(({tick,advance,speed,spin},i) => {
    const x = d.ox + d.dx*d.radius*advance, z = d.oz + d.dz*d.radius*advance
    const overWater = ctx.city.waterAt(x,z),wet=overWater&&ctx.walkSurface?.(x,z)===undefined
    const power = i===0 ? 1 : i===1 ? .79 : i===2 ? .62 : .28+.28*speed
    const seat = i<3 ? support(points,phase+spin) : 0
    return {x,z,y:floor(ctx,x,z),overWater,wet,tick,advance,power,seat,seed:d.seed^Math.imul(tick,35713)}
  })
}

function pool(ctx: Context) {
  const low = ctx.mobile || ctx.tier === 'low'
  const group = new Group()
  group.name = 'Boulder / granite and pulverized pavement'
  const rock = finish(low)
  const body = batch(granite(low ? 24 : 48),rock.material,MAX_EFFECTS,'Boulder / rolling mass')
  const chips = batch(granite(low ? 2 : 3),rock.material,MAX_EFFECTS*(low ? 88 : 186),'Boulder / spalls')
  const points = body.mesh.geometry.getAttribute('position').array
  body.mesh.castShadow = true
  body.mesh.customDepthMaterial = rock.depth
  const trail = tracks(rock.stone,MAX_EFFECTS*(low ? 144 : 240))
  // Reuse the city's lit, ground-clipped dust flipbook and its wind shader.
  // No combustion, pressure fronts or additional lights are needed here.
  const dust = createBatches(group,true,MAX_EFFECTS*(low ? 48 : 100),0)
  const puff = dust.puffs.array
  group.add(body.mesh, chips.mesh, trail.mesh)
  ctx.root.add(group)
  const m = new Matrix4(), euler = new Euler(), size = new Vector3()
  const frustum = new Frustum(), probe = new Sphere()
  const sites = new Map<Disaster,ReturnType<typeof landingSites>>()
  let count = 0

  function draw(d: Disaster, frame: Frame) {
    const tick = Math.round(d.age*60), {advance,lift,spin} = trajectory(tick,d.plunge)
    const sink=submergence(tick,d.plunge)
    const {dx,dz,radius:r} = d
    const x = d.ox+dx*r*advance, z = d.oz+dz*r*advance
    const phase = (d.seed%4096)*(2*Math.PI/4096), angle = spin+phase
    let paths = sites.get(d)
    if (!paths) sites.set(d,paths=landingSites(ctx,d,points,phase))
    let y = floor(ctx,x,z)
    if(d.reboundGrade!==undefined&&d.plunge===undefined&&tick>=DROP&&tick<ROLL){
      const i=tick<REBOUND?0:1
      const next=paths[i+1]
      const u=(tick-starts[i])/(next.tick-starts[i])
      y=lerp(d.reboundGrade,floor(ctx,next.x,next.z),u)
    }
    // The centre of mass follows a parabola in flight, independent of
    // the spinning silhouette. Resolve support continuously after landing.
    const baseline = tick <= DROP ? paths[0].seat : tick <= REBOUND
      ? lerp(paths[0].seat,paths[1].seat,(tick-DROP)/(REBOUND-DROP)) : tick < ROLL
      ? lerp(paths[1].seat,paths[2].seat,(tick-REBOUND)/(ROLL-REBOUND)) : support(points,angle)
    const mass = r * (baseline+lift-sink)
    const opacity = smooth((d.duration-d.age)*2)
    m.makeRotationFromEuler(euler.set(angle,Math.atan2(dx,dz),0,'YXZ'))
    m.scale(size.setScalar(r)).setPosition(x,y+mass,z)
    if(sink<2.4)body.add(m,opacity)
    // Before touchdown the city shadow cache can be static. A soft sun
    // projection closes in on the much darker contact patch during descent.
    if (tick >= DROP) body.mesh.castShadow = true
    const sun = frame.sun, spread = r*(1.18+.37*lift)
    if (tick < DROP && sun.y>.1) {
      const offset = mass / Math.max(.23,sun.y)
      const sx = x-sun.x*offset, sz = z-sun.z*offset
      trail.mark(0,.54*frame.daylight/(1+.41*lift),sx,floor(ctx,sx,sz)+.085,sz,dx,dz,spread,spread)
    }
    for (let i=0; i<paths.length; i++) {
      const site = paths[i], age = (tick-site.tick)/60
      if (age < -1e-7 || (d.plunge!==undefined&&site.tick>=d.plunge)) break
      const {power,seed} = site
      const impact = i < 3
      probe.center.set(site.x,site.y,site.z)
      probe.radius = r * (impact ? 4.6 : 2.3)
      if (!frustum.intersectsSphere(probe)) continue
      if (!site.wet&&(!site.overWater||ctx.walkSurface?.(site.x,site.z)!==undefined)) {
        if (impact) {
          const width = r*(.71+.49*power)*(.39+.61*smooth(age*5.2))
          trail.mark(1,.86*opacity,site.x,site.y+.068,site.z,dx,dz,width,width,seed%31)
        }
        if (i>=2) {
          const end = Math.min(advance, paths[i+1]?.advance ?? advance)
          const half = .5*(end-site.advance)
          if (half > .0001) trail.mark(2,.86*opacity,site.x+dx*half*r,site.y+.073,site.z+dz*half*r,
            dx,dz,.63*r,half*r,site.advance+half,half)
        }
      }
      if (age > 6.6) continue
      // Sample flights directly from the impact clock. A hitch, camera
      // change, pause or a replay seek cannot drop or duplicate an emission.
      const random = rng(seed)
      const quantity = impact ? Math.floor(power*(low ? 19 : 42)) : low ? 1 : 2
      for (let k=0; k<quantity; k++) {
        const a = impact ? 2.39996*k+seed*.017+random()*.42 : (k%2 === 1 || (low && i%2) ? -1 : 1)*(1.2+.98*random())
        const side = Math.sin(a), along = Math.cos(a)
        const vx = dz*side+dx*along, vz = -dx*side+dz*along
        const weight = random(), scatter = random(), hue = random()
        const thrust = Math.sqrt(r/37)*power
        const start = r*(.16+.36*scatter)
        const speed = (14+random()*34)*thrust
        const vy = (5+21*random())*thrust
        const life = 3.75+2.8*random()
        const scale = r*(.008+.082*weight**3)*(.62+.64*power)
        if (!site.wet && age < life) {
          // Ballistic arc, one low restitution bounce, then sliding arrest.
          const flight = vy/12
          const t = Math.min(age,flight), rebound = Math.min(.28*flight,age-t)
          const slide = Math.min(.48,age-t-rebound)
          const distance = start+speed*(t+.54*rebound+.34*slide*(1-slide/.96))
          const px = site.x+vx*distance, pz = site.z+vz*distance
          const h = t*(vy-12*t)+rebound*(.28*vy-12*rebound)
          const twist = (10+9*hue)*(t+.53*rebound+.14*slide)
          const depth = .35+.41*scatter
          m.makeRotationFromEuler(euler.set(twist+a,6.28*hue+twist*.74,twist*.31+scatter))
          m.scale(size.set(scale,scale*depth,scale*(1.19-.56*hue)))
          // Use the rotated fragment's own lower extent when it comes to rest.
          const e = m.elements
          const foot = Math.sqrt(e[1]*e[1]+e[5]*e[5]+e[9]*e[9])
          const cover = opacity*smooth((life-age)*1.85)
          chips.add(m.setPosition(px,site.y+h+.78*foot,pz),cover)
          if (h<scale*3) trail.mark(0,cover*.71/(1+h/scale),px,site.y+.078,pz,dx,dz,scale*1.7,scale*1.63)
        }
        if (age <= 0 || age > 3.9 || (impact && k%3===2) || (low && !impact && i%2)) continue
        const lifeDust = (2.27+1.59*hue)*(impact ? 1 : .76)
        const f = age/lifeDust
        if (f >= 1 || count*16 >= puff.length) continue
        const slow = 1-Math.exp(-1.78*age)
        const distance = start+speed*.83*slow
        const swirl = Math.sin(age*3.2+6.28*hue)*r*.103*slow
        const px = site.x+vx*distance+vz*swirl+frame.wind.x*age*.76
        const pz = site.z+vz*distance-vx*swirl+frame.wind.y*age*.76
        const width = r*(.07+(.44+.49*scatter)*slow)*(.44+.66*power)
        const py = site.y+width*(.13+.35*weight+.41*power*hue**3)+age*(1.21+2.2*hue)
        const range = probe.center.set(px,py,pz).distanceTo(ctx.camera.position)
        const alpha = (.39+.5*power)*smooth(age*11)*smooth((1-f)*1.52)*opacity
          *saturate((range-width*.43)/width)*(site.wet ? .37 : 1)
        if (alpha < .01) continue
        let j = count++*16
        puff[j++] = px; puff[j++] = py; puff[j++] = pz; puff[j++] = width
        puff[j++] = width*(.36+.52*slow); puff[j++] = (hue-.5)*(.53+.93*f)
        puff[j++] = alpha; puff[j++] = DUST; puff[j++] = 0
        puff[j++] = Math.floor(hue*3)*8+(1.85*f-.85*f*f)*6.85
        puff[j++] = age*(.72+.57*scatter); puff[j++] = hue
        puff[j++] = .71+.27*weight; puff[j++] = 0; puff[j++] = side*.26; puff[j] = site.y
      }
    }
    if(!sink)trail.mark(0,opacity*.87/(1+4*lift),x,y+.075,z,dx,dz,spread,spread)
  }

  function clear() {
    group.visible = false
    body.mesh.count = chips.mesh.count = trail.mesh.count = 0
    dust.puffs.upload(0)
    sites.clear()
  }
  return {
    clear,
    update(frame: Frame) {
      for (const d of sites.keys()) if (!frame.disasters.includes(d)) sites.delete(d)
      const c = ctx.camera
      m.compose(c.position,c.quaternion,size.setScalar(1)).invert().premultiply(c.projectionMatrix)
      frustum.setFromProjectionMatrix(m)
      group.visible = true
      body.mesh.count = chips.mesh.count = count = 0
      body.mesh.castShadow = false
      trail.begin(frame.daylight)
      for (const d of frame.disasters) if (d.type === 'boulder') draw(d,frame)
      body.end()
      chips.end()
      trail.end()
      for (const mesh of [body.mesh,chips.mesh,trail.mesh]) {
        mesh.visible = mesh.count > 0
        if (!mesh.visible) continue
        mesh.instanceMatrix.clearUpdateRanges()
        mesh.instanceMatrix.addUpdateRange(0,mesh.count*16)
        mesh.instanceMatrix.needsUpdate = true
      }
      dust.light(frame)
      dust.puffs.upload(count)
    },
    dispose() {
      clear()
      group.removeFromParent()
      body.dispose()
      chips.dispose()
      trail.dispose()
      dust.dispose()
      rock.dispose()
    }
  }
}

export default function create(ctx: Context): System {
  let renderer: ReturnType<typeof pool> | undefined
  let active = false
  function clear() {
    if (active) renderer?.clear()
    active = false
  }
  return {
    onEvent(event) {
      if (event.kind === 'ui' && event.action === 'reset') clear()
    },
    update(frame) {
      if (frame.mode === 'globe' || !frame.disasters.some(d => d.type === 'boulder')) {
        clear()
        return
      }
      active = true
      renderer ??= pool(ctx)
      renderer.update(frame)
    },
    dispose() { renderer?.dispose(); renderer = undefined; active = false }
  }
}
