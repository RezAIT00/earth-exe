import * as THREE from 'three'
import type { Context, Disaster, Frame, System } from '../../core/types'
import { MAX_EFFECTS } from '../../core/disasters'
import { saturate } from '../../core/math'
import { arc } from './arc'
import { litter, scraps } from './litter'
import { createStormAtlas } from './atlas'
import { cloudNoise, volume } from './volume'

type Body = ReturnType<typeof volume>
type Weather = {
  camera: THREE.PerspectiveCamera
  strike: THREE.Vector4
}
type Slot = {
  group: THREE.Group
  id: number | undefined
  draw: (frame: Frame, d: Disaster, samples: number, detailed: boolean) => void
}

function ramp(seconds: number, duration: number) {
  const x = saturate(seconds/duration)
  return x*x*(3-2*x)
}

function wind(mesh: Body | ReturnType<typeof litter>, frame: Frame, d: Disaster, opacity: number) {
  mesh.visible = opacity > .002
  const u = mesh.material.uniforms
  u.uTime.value = d.age*(frame.reducedMotion ? .19 : 1)
  u.uSeed.value = ((d.seed>>>0)%65521)*6.283185/65521
  u.uScale.value = d.radius
  u.uSun.value.copy(frame.sun)
  u.uDay.value = frame.daylight
  u.uStorm.value = saturate(frame.storm ?? 0)
  u.uOpacity.value = opacity
  u.uLean.value.set(-d.dx*.6,-d.dz*.6)
}

function place(mesh: Body, weather: Weather, frame: Frame, d: Disaster, samples: number, opacity: number,
               rx: number, ry: number, rz: number, x: number, y: number, z: number) {
  wind(mesh,frame,d,opacity)
  mesh.position.set(x,y,z)
  mesh.scale.set(rx,ry,rz)
  const u = mesh.material.uniforms
  u.uSize.value.copy(mesh.scale)
  const eye = weather.camera.position, origin = mesh.parent!.position
  const distance = Math.hypot(eye.x-origin.x-x,eye.y-origin.y-y,eye.z-origin.z-z)
  const relative = distance / Math.max(rx,ry)
  u.uDetail.value = ramp(7.2-relative,4.8)
  u.uSamples.value = Math.max(8,Math.round(samples*(1-.37*ramp(relative-5,5))))
}

function tornado(crown: Body, funnel: Body, dust: Body, paper: ReturnType<typeof litter>, weather: Weather): Slot {
  const group = new THREE.Group()
  group.name = 'Tornado'
  group.add(crown,funnel,dust,paper)
  group.visible = false
  // The lower column envelops collapse dust and embers. Opaque buildings
  // still occlude its estimated front depth.
  funnel.renderOrder=13
  dust.renderOrder=14
  paper.renderOrder=15
  return {
    group, id: undefined,
    draw(frame,d,samples,detailed) {
      const r=d.radius, height=480+1.76*r
      const remaining=d.duration-d.age
      const live=ramp(d.age,.37)*ramp(remaining,1.32)
      const grounded=live*ramp(d.age,.88)*ramp(remaining,1.48)
      // d.x/z already include this step's motion. Only lightning attaches
      // to a picked facade or roof. An updraft starts at the street.
      group.position.set(d.x,0,d.z)
      // A broad, asymmetric lowering beneath the photographic sky. The
      // bottom of this volume is reserved for the falling rain curtains.
      place(crown,weather,frame,d,samples,.96*live,5.86*r,.44*height,5.18*r,
        -.61*r*d.dx,.739*height,-.61*r*d.dz)
      place(funnel,weather,frame,d,samples,live,2.72*r,.5*height,2.72*r,0,.5*height,0)
      funnel.material.uniforms.uBase.value = -.06+.68*(1-ramp(d.age,.92))+.92*(1-ramp(remaining,1.62))
      // When all slots are busy, fold the dirty lower skirt into the funnel
      // volume. The core and its cloud remain visible for every event.
      funnel.material.uniforms.uSkirt.value = detailed ? 0 : .48
      place(dust,weather,frame,d,samples,detailed ? .99*grounded : 0,1.46*r,.69*r,1.46*r,0,.69*r,0)
      wind(paper,frame,d,frame.reducedMotion || !detailed ? 0 : grounded)
      paper.material.uniforms.uHeight.value = height
    }
  }
}

function lightning(crown: Body, mobile: boolean, canvas: HTMLCanvasElement, weather: Weather): Slot {
  const group = new THREE.Group()
  const bolt = arc(mobile)
  group.name='Lightning'
  group.visible=false
  group.add(crown,bolt.mesh)
  bolt.mesh.renderOrder=16
  let lastSeed: number | undefined, lastHeight=0
  return {
    group, id: undefined,
    draw(frame,d,samples) {
      group.position.set(d.x,d.y,d.z)
      const age=d.age, r=d.radius, height=505+1.74*r
      const angle=((d.seed>>>0)%8191)*.0137
      const x=Math.cos(angle)*.182*height, z=Math.sin(angle)*.182*height
      if(d.seed!==lastSeed || height!==lastHeight) {
        bolt.rebuild(d.seed,x,height,z)
        lastSeed=d.seed
        lastHeight=height
      }
      const calm=frame.reducedMotion
      // Match the director's actual fixed ticks (nominally .15, .42, .86 s).
      const tick=Math.round(age*60)
      const stroke=tick<25 ? 1 : tick<52 ? 2 : 3
      const elapsed=(tick-(stroke===1 ? 9 : stroke===2 ? 25 : 52))/60
      const fade=ramp(d.duration-age,.55)
      const reach=1.02*ramp(age-.025,.125)
      const current=calm
        ? .45*ramp(age,.32)*ramp(1.68-age,.87)
        : elapsed<0 ? .15*reach : Math.exp(-elapsed/.081)*(stroke===2 ? .78 : 1)
      const tail=calm ? 0 : elapsed<0 ? 0 : .61*Math.exp(-elapsed/.235)
      // Sky lights the surrounding geometry. Share the strongest discharge
      // with all volumes and scraps without adding lights or damage events.
      if(!calm && elapsed>=0) {
        const energy=d.strength*Math.exp(-13.3*elapsed)
        if(energy>weather.strike.w) weather.strike.set(d.x,d.y,d.z,energy)
      }
      const u=bolt.mesh.material.uniforms
      u.uReach.value=reach
      u.uPixel.value=2/Math.max(1,canvas.height)
      u.uStrength.value=.66+.44*d.strength
      u.uStroke.value=calm ? 1 : stroke
      u.uPulse.value=current*fade
      u.uTail.value=tail*fade
      bolt.mesh.visible=(current+tail)*fade>.003
      const width=337+2.55*r
      place(crown,weather,frame,d,samples,.94*ramp(age,calm ? .31 : .12)*ramp(d.duration-age,.86),
        width,.36*height,.87*width,x,height*.91,z)
      crown.material.uniforms.uFlash.value=fade*(calm ? current*.4 : current*1.68+tail*.42)
    }
  }
}

// Prefer the most recent events even if the host reorders the frame. Reuse
// existing slots first so overlapping strikes keep their original geometry.
function pool(slots: Slot[], type: Disaster['type'], parent: THREE.Group) {
  const chosen = new Array<Disaster>(slots.length)
  for(const slot of slots) parent.add(slot.group)
  return (frame: Frame, samples: number, detailed: number) => {
    let n=0
    for (let i=0;i<frame.disasters.length;i++) {
      const d=frame.disasters[i]
      if(d.type!==type || d.age<0 || d.age>=d.duration) continue
      let j=n
      while(j>0 && (chosen[j-1].age>d.age || (chosen[j-1].age===d.age && chosen[j-1].id<d.id))) {
        if(j<slots.length) chosen[j]=chosen[j-1]
        j--
      }
      if(j<slots.length) chosen[j]=d
      if(n<slots.length) n++
    }
    for(const slot of slots) slot.group.visible=false
    for(let i=0;i<n;i++) {
      const d=chosen[i]
      for(const slot of slots) {
        if(slot.id!==d.id) continue
        slot.group.visible=true
        slot.draw(frame,d,samples,i<detailed)
        break
      }
    }
    for(let i=0;i<n;i++) {
      const d=chosen[i]
      let free: Slot|undefined, found=false
      for(const slot of slots) {
        if(slot.id===d.id) found=true
        if(!slot.group.visible) free=slot
      }
      if(!found && free) {
        free.id=d.id
        free.group.visible=true
        free.draw(frame,d,samples,i<detailed)
      }
    }
    chosen.length=n
  }
}

export default function create(ctx: Context): System {
  const mobile=ctx.mobile || ctx.tier==='low'
  const root=new THREE.Group()
  root.name='Storms'
  ctx.root.add(root)
  const box=new THREE.BoxGeometry(2,2,2)
  const noise=cloudNoise(mobile)
  const weather = { camera:ctx.camera, strike:new THREE.Vector4(0,0,0,0) }
  const paper=scraps(mobile ? 244 : 984)
  const bodies:Body[]=[]
  const cloud=(kind: Parameters<typeof volume>[0]) => {
    const body=volume(kind,box,noise,mobile,weather.strike)
    bodies.push(body)
    return body
  }
  const vortices=pool(Array.from({length:MAX_EFFECTS},()=>
    tornado(cloud('CROWN'),cloud('FUNNEL'),cloud('DUST'),litter(paper,weather.strike),weather)),'tornado',root)
  const strikes=pool(Array.from({length:MAX_EFFECTS},()=>
    lightning(cloud('CROWN'),mobile,ctx.canvas,weather)),'lightning',root)

  const layer=ctx.stormLayer=createStormAtlas(ctx,root,bodies,mobile)
  return {
    update(frame) {
      let load=0
      weather.strike.set(0,0,0,0)
      for(const d of frame.disasters) {
        if((d.type==='tornado'||d.type==='lightning') && d.age>=0 && d.age<d.duration) load++
      }
      root.visible=load>0
      const samples=mobile ? (load>3 ? 8 : load>1 ? 10 : 14)
        : (load>4 ? 12 : load>2 ? 16 : load>1 ? 22 : 28)
      // Two draws per event plus two for each detailed vortex, at most 16.
      vortices(frame,samples,Math.min(mobile ? 2 : 4,8-load))
      strikes(frame,samples,0)
    },
    dispose() {
      root.removeFromParent()
      if(ctx.stormLayer===layer)ctx.stormLayer=undefined
      layer?.dispose()
      root.traverse(obj=>{
        if(obj instanceof THREE.Mesh) {
          obj.material.dispose()
          if(obj.geometry!==box && obj.geometry!==paper) obj.geometry.dispose()
        }
      })
      paper.dispose()
      box.dispose()
      noise.dispose()
    }
  }
}
