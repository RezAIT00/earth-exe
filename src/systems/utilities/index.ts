import * as T from 'three'
import { saturate } from '../../core/math'
import type { Context, Hit, System } from '../../core/types'
import { localAt } from '../homes/contract'
import { layout as streetSites, type Site } from '../streets/layout'
import { conductors, sparks } from './conductors'
import { finish } from './finish'
import { hardware } from './hardware'
import { routes, type Pole, type Wire } from './layout'

interface Mast {
  site:Pole; matrix:T.Matrix4; distance:number
  damage:number; start:number; tilt:number; duration:number; axis:T.Vector3
}
interface Span {
  wire:Wire; a:Mast; b?:Mast; disconnected:number
  receiver?:T.Matrix4
}

function batch(detail:boolean,low:boolean,coat:ReturnType<typeof finish>) {
  const max=detail?(low?14:30):(low?105:220)
  const geo=hardware(detail,low)
  const variation=new T.InstancedBufferAttribute(new Float32Array(max*4),4).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('variation',variation)
  const mesh=new T.InstancedMesh(geo,coat.material,max)
  mesh.name=detail?'Pins, jumpers and porcelain':'Distribution poles'
  mesh.frustumCulled=false
  mesh.count=0
  mesh.receiveShadow=true
  mesh.castShadow=!detail
  mesh.customDepthMaterial=coat.depth
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  function refresh(list:Mast[],range:number,lines?:Span[]) {
    let i=0
    for(const m of list) {
      if(i===max || m.distance>range*range)break
      const p=m.site
      const fitting=p.fitting==='line'?0:p.fitting==='transformer'?1:2
      variation.setXYZW(i,(p.seed%7771)/7771,fitting,p.alley?0:1,m.damage>=1?-1:p.bird?1:0)
      mesh.setMatrixAt(i++,m.matrix)
    }
    if(lines)for(const l of lines) {
      if(i===max)break
      if(!l.receiver || l.a.distance>range*range || Number.isFinite(l.disconnected))continue
      variation.setXYZW(i,.2,-1,0,0)
      mesh.setMatrixAt(i++,l.receiver)
    }
    mesh.count=i
    mesh.visible=i>0
    for(const a of [variation,mesh.instanceMatrix]) {
      a.clearUpdateRanges()
      if(!i)continue
      a.addUpdateRange(0,i*a.itemSize)
      a.needsUpdate=true
    }
  }
  return {mesh,refresh,max,dispose(){mesh.dispose();geo.dispose()}}
}

export default function create(ctx:Context):System {
  if(ctx.city.map.id!=='evanston')return {dispose(){}}
  const low=ctx.mobile||ctx.tier==='low'
  const sites:Site[]=ctx.root.getObjectByName('streets')?.userData.sites??streetSites(ctx.city)
  const trees=ctx.root.getObjectByName('canopy')?.userData.sites
  const {poles,wires}=routes(ctx.city,sites,ctx.props,trees)
  const group=new T.Group()
  group.name='utilities'
  group.userData.poles=poles
  ctx.root.add(group)
  const coat=finish(low),posts=batch(false,low,coat),close=batch(true,low,coat)
  const cables=conductors(low),flash=sparks(low)
  group.add(posts.mesh,close.mesh,cables.mesh,flash.mesh)

  const masts=new Map<Pole,Mast>()
  const chosen:Mast[]=[],lines:Span[]=[]
  const lastEye=new T.Vector3(1e6,1e6,1e6)
  const a=new T.Vector3(),b=new T.Vector3(),rotation=new T.Matrix4()
  const radius=low?261:390
  let dirty=true,rebuild=true,disposed=false,movingUntil=-Infinity,previous=-Infinity

  for(const site of poles) {
    const m:Mast={site,matrix:new T.Matrix4(),axis:new T.Vector3(),distance:Infinity,
      damage:0,start:Infinity,tilt:0,duration:1}
    masts.set(site,m)
    ctx.props?.put(site.x,site.z,site.yaw,.32,.32,9.92*site.height,()=>!disposed && m.damage<1)
  }
  const drops=new Map<number,Span>()
  const all=wires.map<Span>(wire=>{
    const l:Span={wire,a:masts.get(wire.from)!,b:wire.to?masts.get(wire.to):undefined,disconnected:Infinity}
    const home=wire.house
    if(home) {
      const [x,y,z]=wire.end,[,v]=localAt(home,x,z)
      const yaw=home.yaw+(v<0?Math.PI:0)
      l.receiver=new T.Matrix4().makeRotationY(yaw).setPosition(x,y,z)
      drops.set(home.b.id,l)
    }
    return l
  })

  function strike(h:Hit) {
    if(!(h.radius>0 && h.energy>0) || !Number.isFinite(h.x+h.y+h.z+h.radius+h.energy))return
    const dy=Math.max(0,h.y-10)*(h.type==='singularity'?.18:.58)
    const radiusSq=h.radius*h.radius-dy*dy
    if(radiusSq<=0)return
    const gain=h.energy*(h.type==='quake'?.39:h.type==='burn'?.07:1)
    const now=ctx.frame.time
    for(const m of masts.values()) {
      const p=m.site,dx=p.x-h.x,dz=p.z-h.z
      const sq=dx*dx+dz*dz
      if(m.damage>=1 || sq>=radiusSq)continue
      m.damage+=gain*(1-Math.sqrt(sq+dy*dy)/h.radius)/(.299+.132*(p.seed%251)/251)
      if(m.damage<1)continue
      const dir=Math.atan2(dz,dx)+(h.type==='tornado'?1.99:h.type==='singularity'?Math.PI:0)
      m.axis.set(Math.sin(dir),0,-Math.cos(dir))
      m.start=now
      m.duration=1.16+(p.seed%113)*.004
      // Stop on the crossarm or the extended light, whichever touches first.
      const projection=Math.sin(p.yaw)*Math.cos(dir)+Math.cos(p.yaw)*Math.sin(dir)
      m.tilt=Math.min(Math.atan2(9.31,1.08*Math.abs(projection)+.06),
        Math.atan2(7.35,p.fitting==='pendant'?Math.max(.08,2.6*projection):.11))
      if(!ctx.frame.reducedMotion && (p.x-ctx.camera.position.x)**2+(p.z-ctx.camera.position.z)**2<160**2)
        flash.arc(p.x,8.92*p.height,p.z,now)
      dirty=true
      movingUntil=Math.max(movingUntil,now+2.75)
    }
  }
  function pose(m:Mast,time:number,reduced:boolean) {
    const p=m.site
    m.matrix.makeRotationY(p.yaw).scale(a.set(1,p.height,1))
    let y=.16
    if(m.damage>=1) {
      const t=(time-m.start)/m.duration
      const u=saturate(t),land=saturate((t-1)*3)
      const bounce=reduced?0:.128*land*(1-land)
      const angle=m.tilt*(.15*u+.85*u*u-bounce)
      m.matrix.premultiply(rotation.makeRotationAxis(m.axis,angle))
      y=(ctx.groundDamage?.(p.x,p.z)??.16)+.17*u
    }
    m.matrix.setPosition(p.x,y,p.z)
  }

  function drawLine(line:Span,time:number,reduced:boolean) {
    const w=line.wire
    a.fromArray(w.pin).applyMatrix4(line.a.matrix)
    b.fromArray(w.end)
    if(line.b)b.applyMatrix4(line.b.matrix)
    if(line.receiver) b.set(0,0,.074).applyMatrix4(line.receiver)
    const start=Math.min(line.a.start,line.b?.start??Infinity,line.disconnected)
    const t=time-start
    if(t<0) {
      cables.write(w,a,b,0,0)
      return
    }
    if(!w.tension)return
    // A failed clamp releases a primary or service conductor. Its far end
    // remains attached and oscillates as the free end drops under gravity.
    const released=Number.isFinite(line.disconnected) || (w.pin[2]>.5 || w.pin[1]>10) && w.to
    if(released) {
      const end=line.disconnected===start || line.b?.start===start?b:a
      const anchor=end===b?a:b
      const u=saturate(t/1.47)
      end.lerp(anchor,.48*u*u)
      end.y=Math.max(.21,end.y-4.905*t*t)
    }
    const swing=reduced||t>2.65?0:1.17*Math.sin(8.3*t+w.pin[1])*Math.sin(t*3.6)*Math.exp(-2.2*t)
    cables.write(w,a,b,4.4*saturate(t/1.45),swing)
  }

  return {
    onEvent(e) {
      if(e.kind==='hit')strike(e.hit)
      else if(e.kind==='break' && e.b.landmark==='residence') {
        const line=drops.get(e.b.id)
        if(line && !Number.isFinite(line.disconnected) && line.wire.end[1]>=e.s.y0) {
          line.disconnected=ctx.frame.time
          movingUntil=Math.max(movingUntil,line.disconnected+2.75)
          dirty=true
        }
      } else if(e.kind==='ui' && e.action==='reset') {
        for(const m of masts.values()) {
          m.start=Infinity
          m.damage=0
        }
        for(const line of all)line.disconnected=Infinity
        movingUntil=-Infinity
        flash.reset()
        dirty=rebuild=true
      }
    },
    update(f) {
      const eye=ctx.camera.position
      const height=Math.max(1,ctx.canvas.height)
      coat.night.value=saturate((.49-f.daylight)*3.2+.27*(f.storm??0))
      cables.uniforms.sky.value=(.13+.87*f.daylight)*(1-.54*(f.storm??0))
      cables.uniforms.pitch.value=2/height
      flash.update(f.time,height,f.reducedMotion)
      if(eye.distanceToSquared(lastEye)>6**2 || rebuild) {
        chosen.length=0
        lines.length=0
        lastEye.copy(eye)
        for(const m of masts.values()) {
          const p=m.site
          m.distance=(p.x-eye.x)**2+(p.z-eye.z)**2+(5-eye.y)**2
          if(m.distance<radius*radius)chosen.push(m)
        }
        chosen.sort((a,b)=>a.distance-b.distance)
        const range=(cables.uniforms.limit.value+30)**2
        const bound=chosen.length>posts.max?chosen[posts.max-1].distance:radius*radius
        for(const l of all) {
          if(l.a.distance>bound || l.b && l.b.distance>bound)continue
          if(l.a.distance<range || l.b && l.b.distance<range)lines.push(l)
        }
        rebuild=false
        dirty=true
      }
      if(!dirty && (previous>=movingUntil || f.time===previous))return
      for(const m of chosen)pose(m,f.time,f.reducedMotion)
      posts.refresh(chosen,radius)
      close.refresh(chosen,low?65:108,lines)
      for(const line of lines)drawLine(line,f.time,f.reducedMotion)
      cables.flush()
      dirty=false
      previous=f.time
    },
    dispose() {
      disposed=true
      group.removeFromParent()
      posts.dispose();close.dispose();coat.dispose();cables.dispose();flash.dispose()
      masts.clear();drops.clear()
      all.length=chosen.length=lines.length=0
    }
  }
}
