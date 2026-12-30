import { Group, MathUtils, type InstancedMesh, type Mesh } from 'three'
import type { Context, Frame, System } from '../../core/types'
import { clamp, saturate } from '../../core/math'
import { Surface } from '../shops/material'
import { Circuit, lampY, sources, type Fitting } from './circuit'
import { Batch, lens, mist, pool, sheen, uniforms } from './optics'
import { Receivers } from './receivers'

const smooth = MathUtils.smoothstep

// Blocked sources can otherwise project a bright streak into an adjacent
// alley, even though depth testing hides their physical lamp.
function pathClear(ctx:Context,x:number,z:number,d:number) {
  const eye=ctx.camera.position, dx=(x-eye.x)/d, dz=(z-eye.z)/d
  for (let step=3.8;step<d-1.7;step+=5.4)
    if (ctx.city.at(eye.x+dx*step,eye.z+dz*step,1.54)) return false
  return true
}

/** Read the traffic renderer's own world-space contact matrices, already
 * filtered for visible, unflooded vehicles and annotated with brake and wear.
 * Only add the view-dependent reflection. Traffic owns the direct beams. */
export function vehicleReflections(pads: InstancedMesh, target: Batch, ctx: Context, level: number, range: number) {
  if (!pads.visible || !pads.count) return
  const a=pads.instanceMatrix.array, spill=pads.geometry.getAttribute('spill')
  if (!spill) return
  const eye=ctx.camera.position
  // Traffic submits the near cohort back to front. Preserve the nearest
  // headlights even when the phone's reflection budget fills up.
  for (let i=pads.count-1; i>=0 && target.count<target.capacity; --i) {
    const j=i*16
    const x=a[j+12], z=a[j+14]
    const dx=eye.x-x, dz=eye.z-z, d2=dx*dx+dz*dz
    if (d2>range*range || d2<3.6) continue
    const d=Math.sqrt(d2), length=Math.hypot(a[j+8],a[j+10])
    const facing=(a[j+8]*dx+a[j+10]*dz)/Math.max(.0001,d*length)
    const towards=facing>0
    let power=spill.getX(i)*saturate(spill.getY(i))*(1-smooth(d,range*.38,range))
    power*=smooth(Math.abs(facing),.115,.87)*level
    if (power<.005 || !pathClear(ctx,x,z,d)) continue
    const front=towards?.484:-.48
    const px=x+front*a[j+8], pz=z+front*a[j+10]
    const lamps=towards ? .69 : .17+.48*spill.getZ(i)
    const height=length>6?.94:.678
    for (let j2=0; j2<2; j2++) {
      const offset=j2===0?-.316:.316
      target.push(px+a[j]*offset,pz+a[j+2]*offset,height,.235,
        1,towards?.871:.029,towards?.669:.011,power*lamps)
    }
    const siren=spill.getW(i)
    if (Math.abs(siren)>.05) target.push(x,z,1.72,.54,siren>0?1:.015,siren>0?.037:.11,siren>0?.018:1,
      power*Math.abs(siren)*.42)
  }
}

/** Draw on the pavement in front of the real display and doorway quads.
 * Shop geometry has stable slots and a compact live index. No separate shop
 * inventory survives a collapse, front closure or LOD change. */
export function shopFronts(mesh: Mesh, target: Batch) {
  target.count=0
  const g=mesh.geometry, ids=g.index
  const tag=g.getAttribute('shopFace'), p=g.getAttribute('position'), normal=g.getAttribute('normal')
  if (mesh.visible && ids && tag && p && normal) {
    for (let j=0,n=Math.min(ids.count,g.drawRange.count); j<n && target.count<target.capacity; j+=6) {
      const i=ids.getX(j)
      const face=tag.getX(i)
      if (face!==Surface.Display && face!==Surface.Door) continue
      const k=ids.getX(j+2)
      const x=.5*(p.getX(i)+p.getX(k)), z=.5*(p.getZ(i)+p.getZ(k))
      const w=tag.getZ(i), hue=tag.getY(i)
      target.push(x,z,normal.getX(i),normal.getZ(i),face===Surface.Door?.59:.86,(hue%5)/5,2,w)
    }
  }
  target.flush()
}

/** Low, broad shop-window reflections on the wet sidewalk. Stay within
 * the shop's own frontage so that the raised surface never spans a road. */
function windowReflections(ctx:Context, displays:Batch, target:Batch, level:number) {
  const eye=ctx.camera.position, windows=displays.source
  let remaining=ctx.mobile || ctx.tier==='low' ? 5 : 12
  for (let i=0; i<displays.count && remaining>0; i++) {
    const x=windows.getX(i), z=windows.getY(i)
    const dx=eye.x-x, dz=eye.z-z, d2=dx*dx+dz*dz
    if (d2>18**2 || d2<.25) continue
    const facing=dx*windows.getZ(i)+dz*windows.getW(i)
    if (facing<.15 || facing>6.5) continue
    const weight=smooth(facing,.15,1.83)*(1-smooth(facing,4.5,6.5))*(1-smooth(d2,54,18**2))
    if (weight<.01 || !pathClear(ctx,x,z,Math.sqrt(d2))) continue
    const tint=displays.lamp.getY(i)
    const spread=clamp(.245*displays.lamp.getW(i),.24,.84)
    // Negative source height selects the raised pavement in the sheen pass.
    target.push(x,z,-1.65,spread,1,.54+.27*tint,.24+.46*tint,level*weight*.117*displays.lamp.getX(i))
    --remaining
  }
}

export default function create(ctx: Context): System {
  const low=ctx.tier==='low'||ctx.mobile
  const circuit=new Circuit(sources(ctx))
  const group=new Group()
  group.name='Streetlight'
  ctx.root.add(group)
  const shared=uniforms()
  const capacity=circuit.lamps.length+circuit.signals.length
  const street=new Batch(group,'photometric pools',capacity,pool,shared,-8)
  const glow=new Batch(group,'lamp and signal halos',capacity,lens,shared,1)
  const haze=new Batch(group,'air scattering',low?18:58,mist,shared,0)
  const glass=new Batch(group,'shop windows',low?96:212,pool,shared,-7)
  const wet=new Batch(group,'road reflections',low?46:128,sheen,shared,-5)
  const receivers=low?undefined:new Receivers(ctx.root,group)
  const city=[street,glow,haze,glass,wet]

  function install(l: Fitting) {
    const signal=l.site.kind==='signal'
    for (const batch of [street,glow])
      batch.push(l.x,l.z,l.dx,l.dz,l.output,l.warmth,signal?1:0,l.site.phase)
  }
  circuit.lamps.forEach(install)
  circuit.signals.forEach(install)
  street.flush(); glow.flush()

  let dirty=false, disposed=false
  function power(l:Fitting,value:number) {
    const i=l.index+(l.site.kind==='signal'?circuit.lamps.length:0)
    street.lamp.setX(i,value)
    glow.lamp.setX(i,value)
    dirty=true
  }
  function off(l:Fitting) {power(l,0)}
  function on(l:Fitting) {power(l,l.output)}

  const range=low?61:103
  let shops=ctx.root.getObjectByName('Street shops') as Mesh | undefined
  let cars=ctx.root.getObjectByName('Traffic contact') as InstancedMesh | undefined
  let generation=-1, night=0
  const camera=ctx.camera
  const eye=camera.position

  // Specular paths are local. Test the cheaper crossing of the building
  // footprint only on close sources and when the camera changes cells.
  const blockers=new Map<Fitting,boolean>()
  let lastX=Infinity,lastZ=Infinity
  function clearView(l:Fitting,d:number) {
    let clear=blockers.get(l)
    if (clear!==undefined) return clear
    clear=pathClear(ctx,l.x,l.z,d)
    blockers.set(l,clear)
    return clear
  }

  const candidates:Fitting[]=[]
  const distance2=(l:Fitting)=>(eye.x-l.x)**2+(eye.z-l.z)**2
  const closest=(a:Fitting,b:Fitting)=>distance2(a)-distance2(b)
  function collect(l:Fitting) {
    if (l.damage<1 && distance2(l)<range*range) candidates.push(l)
  }
  function nearby(l:Fitting) {
    const dx=eye.x-l.x, dz=eye.z-l.z, d2=dx*dx+dz*dz
    const signal=l.site.kind==='signal'
    const d=Math.sqrt(d2)
    if (!signal) {
      if (d<58) receivers?.lamps.push(l)
      haze.push(l.x,l.z,l.dx,l.dz,l.output*(1-smooth(d,range*.64,range)),l.warmth,0,0)
    }
    if (eye.y>18 || d2<.1 || !clearView(l,d)) return
    const attenuation=(1-smooth(d,range*.24,range)) * (1-smooth(eye.y,4,18))
    if (signal) {
      const facing=(dx*l.dz-dz*l.dx)/d
      if (facing<.21) return
      const t=(shared.cityTime.value+l.site.phase)%24
      const red=t>10.25, green=t<=8.65
      wet.push(l.x,l.z,red?5.96:green?5.34:5.65,.196,
        green?.012:1,red?.03:green?1:.38,green?.47:.007,
        .36*attenuation*facing*(.2+.8*night))
    } else {
      wet.push(l.x,l.z,lampY,.31,1,.9-.49*l.warmth,1-.863*l.warmth,
        .61*attenuation*l.output*night)
    }
  }

  function update(frame:Frame) {
    if (disposed) return
    const storm=saturate(frame.storm??0)
    const daylight=saturate(frame.daylight)
    // Follow the actual cut-off in streets/print and the car headlight relay
    // in traffic. A storm increases scattering without inventing lit bulbs.
    night=Math.min(1-smooth(daylight,.075,.596),saturate(1-1.8*daylight)*1.46)
    const headlights=clamp((.74-daylight)*1.58+storm*.39,0,1)*(1-smooth(eye.y,5,18))
    const visible=frame.mode!=='globe' && (night>.002 || headlights>.01)
    group.visible=visible
    if (!visible) return
    if (dirty) {
      street.lamp.needsUpdate=glow.lamp.needsUpdate=true
      dirty=false
      blockers.clear()
    }
    shared.cityTime.value=frame.time
    shared.lighting.value.set(night,.28+.69*storm,daylight,storm)
    street.mesh.visible=glow.mesh.visible=night>.002 && capacity>0
    const groundLevel=eye.y<range && eye.y>0
    glass.mesh.visible=haze.mesh.visible=wet.mesh.visible=false
    if (receivers) {
      receivers.group.visible=false
      receivers.lamps.length=0
    }
    if (!groundLevel) return
    shops??=ctx.root.getObjectByName('Street shops') as Mesh | undefined
    if (night>.002 && shops && shops.visible && shops.geometry.index) {
      if (generation!==shops.geometry.index.version) {
        generation=shops.geometry.index.version
        shopFronts(shops,glass)
      }
      glass.mesh.visible=glass.count>0
    }
    if ((eye.x-lastX)**2+(eye.z-lastZ)**2>2.25) {
      lastX=eye.x;lastZ=eye.z
      blockers.clear()
    }
    wet.count=haze.count=0
    if (night>.002) {
      candidates.length=0
      circuit.nearby(eye.x,eye.z,range,collect)
      // Dense junctions can fill the phone buffers. Give close sources
      // priority independent of cell order when the eye crosses a boundary.
      if (candidates.length>haze.capacity) candidates.sort(closest)
      candidates.forEach(nearby)
    }
    if (eye.y<35) receivers?.update(night*(1-smooth(daylight,.04,.57)))
    if (eye.y<18) {
      cars??=ctx.root.getObjectByName('Traffic contact') as InstancedMesh | undefined
      if (cars) vehicleReflections(cars,wet,ctx,headlights,range)
      if (glass.mesh.visible && eye.y<4) windowReflections(ctx,glass,wet,night)
    }
    wet.flush()
    haze.flush()
  }

  update(ctx.frame)
  return {
    update,
    onEvent(e) {
      if (disposed) return
      if (e.kind==='hit') circuit.strike(ctx,e.hit,off)
      if (e.kind==='ui' && e.action==='reset') {
        circuit.reset(on)
        generation=-1
        blockers.clear()
      } else if (e.kind==='break') blockers.clear()
    },
    dispose() {
      if (disposed) return
      disposed=true
      group.removeFromParent()
      receivers?.dispose()
      for (const batch of city) batch.dispose()
      shared.grit.value.dispose()
      blockers.clear()
      candidates.length=0
      circuit.cells.clear()
      circuit.lamps.length=circuit.signals.length=0
      cars=shops=undefined
    },
  }
}
