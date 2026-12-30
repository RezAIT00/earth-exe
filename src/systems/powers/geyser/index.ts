import * as T from 'three'
import type { Context, Disaster, Frame, System } from '../../../core/types'
import { turbulence } from '../../hydrants/geometry'
import { Batch } from './batch'
import { Spray, streams } from './flow'
import { pavement, pavementDetail, substrate } from './pavement'
import { rupture } from './pulse'
import { streamVertex, streamFragment, sprayVertex, sprayFragment, filmVertex, filmFragment } from './shaders'

const capacity=12
type Site={
  d: Disaster
  start: number
  ground: ReturnType<typeof substrate>
  land: boolean
  scale: number
  t: number
  range: number
}

function display(ctx:Context, low:boolean) {
  const root=new T.Group()
  root.name='Geyser'
  root.matrixAutoUpdate=false
  const hydrant=ctx.root.getObjectByName('Hydrants / Core') as T.Mesh<T.BufferGeometry,T.ShaderMaterial> | undefined
  const own=hydrant?.material.uniforms.foam ? undefined : turbulence()
  const shared={
    foam:own ? {value:own} : hydrant!.material.uniforms.foam,
    wind:{value:new T.Vector2()}, sun:{value:new T.Vector3()}, weather:{value:new T.Vector2()},
    seconds:{value:0},
  }
  const base=pavement(ctx,root,capacity,low,shared.foam.value)
  const film=new Batch(root,'Wet pavement',4,new T.PlaneGeometry(2,2),capacity*78,filmVertex,filmFragment,shared)
  film.mesh.material.polygonOffset=true
  film.mesh.material.polygonOffsetFactor=-.33
  film.mesh.material.polygonOffsetUnits=-2
  const column=new T.CylinderGeometry(1,1,1,low ? 8 : 13,low ? 23 : 41,true).translate(0,.5,0)
  const jets=new Batch(root,'Upwelling',5,column,capacity*11,streamVertex,streamFragment,shared)
  const drops=new Batch(root,'Spray',6,new T.PlaneGeometry(2,2),low ? 2200 : 5700,sprayVertex,sprayFragment,shared)
  const spray=new Spray(ctx,drops,low)
  const layers=[film,jets,drops]
  const parked:Site[]=[], detail:number[]=[]
  let calm=false
  const clear=()=>{
    parked.length=0
    root.visible=false
    base.clear()
    for (const layer of layers) {layer.count=0;layer.upload()}
  }
  clear()
  ctx.root.add(root)
  return {
    clear,
    draw(frame:Frame,visible:Site[],height:number,active:number) {
      shared.wind.value.copy(frame.wind)
      shared.sun.value.copy(frame.sun)
      shared.weather.value.set(frame.daylight,frame.storm??0)
      shared.seconds.value=frame.time
      // Once all trajectories have ended, the stain dries in the shader.
      // Reuse the submitted matrices until visibility, LOD or terrain changes.
      const resting=!active && !frame.disasters.length
      if (resting && calm===frame.reducedMotion && parked.length===visible.length &&
          visible.every((site,i)=>parked[i]===site && detail[i]===pavementDetail(site.range))) return
      clear()
      calm=frame.reducedMotion
      if (resting) for (const site of visible) {
        detail[parked.length]=pavementDetail(site.range)
        parked.push(site)
      }
      spray.begin(height)
      const cap=Math.floor(drops.capacity/(1.28*Math.max(1,active)))
      for (const site of visible) {
        const {d,scale,range,ground,land,t}=site
        if (land) base.add(d,ground,t,scale,pavementDetail(range),film,frame.reducedMotion)
        if (t<=0 || t>=11.9) continue
        const bed=ground(d.x,d.z), water=ctx.waterHeight(d.x,d.z)
        const source=Math.max(water,bed+(land ? .18*scale : 0))
        streams(jets,d,t,source,scale,low || frame.reducedMotion || range>440)
        const density=(low ? 655 : 1840)*(frame.reducedMotion ? .56 : 1)
        const n=Math.min(cap,Math.ceil(density*(.32+.68/(1+(range/280)**2))))
        spray.emit(frame,d,t,source,scale,ground,range,n,land)
      }
      base.upload()
      for (const layer of layers) layer.upload()
      root.visible=!!(film.count || jets.count || drops.count)
    },
    dispose() {
      root.removeFromParent()
      root.clear()
      base.dispose()
      for (const layer of layers) layer.dispose()
      own?.dispose()
    },
  }
}

export default function create(ctx:Context):System {
  const low=ctx.mobile || ctx.tier==='low'
  let view:ReturnType<typeof display>|undefined
  let height=ctx.canvas?.height || 800
  let disposed=false
  const sites:Site[]=[], visible:Site[]=[]
  const projection=new T.Matrix4(), frustum=new T.Frustum(), sphere=new T.Sphere()
  const lastProjection=new T.Matrix4()
  let lastTime=-1, lastCalm=false, lastDay=-1, lastStorm=-1
  const byRange=(a:Site,b:Site)=>a.range-b.range
  function record(d:Disaster,time:number) {
    for (const site of sites) if (site.d.id===d.id) {
      site.d=d
      return
    }
    // The director caps simultaneous actions at eight. Keep a few spent
    // sockets after the last droplets have landed, recycling the oldest.
    if (sites.length>=capacity) sites.shift()
    sites.push({d,start:time-d.age,scale:.66+.34*d.strength,land:!ctx.city.waterAt(d.x,d.z),
      ground:substrate(ctx,d),t:0,range:0})
    lastTime=-1
  }
  function reset() {
    sites.length=visible.length=0
    lastTime=-1
    view?.clear()
  }
  return {
    onEvent(e) {
      if (disposed) return
      if (e.kind==='ui' && e.action==='reset') reset()
      if (e.kind==='start' && e.disaster.type==='geyser') record(e.disaster,ctx.frame.time)
    },
    resize(_w,h,ratio) {height=h*ratio; lastTime=-1},
    update(frame) {
      if (disposed) return
      for (const d of frame.disasters) if (d.type==='geyser') record(d,frame.time)
      if (!sites.length) return
      if (frame.mode==='globe') {view?.clear();lastTime=-1;return}
      const camera=ctx.camera
      projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      const storm=frame.storm??0
      if (frame.time===lastTime && lastCalm===frame.reducedMotion && lastDay===frame.daylight &&
          lastStorm===storm && projection.equals(lastProjection)) return
      lastProjection.copy(projection)
      lastTime=frame.time
      lastCalm=frame.reducedMotion
      lastDay=frame.daylight
      lastStorm=storm
      frustum.setFromProjectionMatrix(projection)
      visible.length=0
      let active=0
      for (const site of sites) {
        const d=site.d
        const age=frame.disasters.includes(d) ? d.age : frame.time-site.start
        const t=site.t=age-rupture/60
        const live=t<11.9
        const range=site.range=Math.hypot(d.x-camera.position.x,d.z-camera.position.z,d.y-camera.position.y)
        if ((!live && (!site.land || range>460)) || range>4200) continue
        sphere.center.set(d.x,live ? 32 : d.y,d.z)
        sphere.radius=live ? 85 : 47
        if (!frustum.intersectsSphere(sphere)) continue
        if (live) active++
        visible.push(site)
      }
      if (!visible.length) {view?.clear();return}
      visible.sort(byRange)
      view??=display(ctx,low)
      view.draw(frame,visible,height,active)
    },
    dispose() {
      if (disposed) return
      disposed=true
      reset()
      view?.dispose()
      view=undefined
    },
  }
}
