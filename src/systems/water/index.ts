import * as THREE from 'three'
import { MAX_EFFECTS } from '../../core/disasters'
import { clamp } from '../../core/math'
import type { Context, Frame, SimEvent, System } from '../../core/types'
import { surfaceFragment, sprayFragment } from './fragments'
import { seaGeometry, waveGeometry, impactGeometry, ringDetail, sprayGeometry, instances } from './geometry'
import { fountain } from './fountain'
import { harbor } from './harbor'
import { waterLights } from './light'
import { reflectionSource } from './reflections'
import { shoreline } from './shore'
import { beachSurvey } from './shoal'
import { impactDuration, phase, rippleLevel, seaLevel, waveLevel } from './surface'
import type { Impact } from './surface'
import { coastTexture, waveTexture } from './textures'
import { apertures } from '../scars/landforms'
import { seaVertex, waveVertex, impactVertex, sprayVertex } from './vertices'

export interface WaterSystem extends System {
  height(x:number,z:number):number
  reflect():void
}

export default function create(ctx:Context):WaterSystem {
  const low = ctx.tier==='low' || ctx.mobile
  const maxImpacts = low ? 6 : 12
  const coast = coastTexture(ctx.city,low)
  const waves = waveTexture()
  const surf=beachSurvey(ctx.city,low)
  if(surf)ctx.beachSurvey=surf.texture
  const group = new THREE.Group()
  group.name = 'Harbor water'
  const rotation = new THREE.Matrix4()
  const reflections=reflectionSource(ctx,low,coast.navigable)
  const lights=waterLights(ctx,low)
  const show=fountain(ctx,low,surge)
  const shared = {
    ...show?.uniforms,
    ...lights.uniforms,
    ...reflections.uniforms,
    ...ctx.landforms?.uniforms,
    ...(surf?{beachSurvey:{value:surf.texture}}:{}),
    waves:{value:waves}, district:{value:coast.texture}, mapScale:{value:.5/coast.extent},
    seconds:{value:0}, wind:{value:new THREE.Vector2()}, sun:{value:new THREE.Vector3()},
    daylight:{value:1}, motion:{value:1}, hasSky:{value:false},
    storm:{value:0}, dusk:{value:0}, flash:{value:0}, launch:{value:new THREE.Vector4()},
    sky:{value:null as THREE.Texture|null}, skyRotation:{value:new THREE.Matrix3()}
  }
  const meshes:THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>[] = []
  function layer(name:string,g:THREE.BufferGeometry,vertexShader:string,mode?:string) {
    const spray = mode==='SPRAY'
    const material = new THREE.ShaderMaterial({
      name, vertexShader, fragmentShader:spray ? sprayFragment : surfaceFragment,
      defines:{
        ...(low ? {WATER_LOW:1} : {}), ...(mode ? {[mode]:1} : {}),
        ...(!mode && surf ? {LAKE_FETCH:1} : {}),
        ...(!mode && show ? {BURJ_LAKE:1} : {})
      },
      uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),...shared},
      side:spray ? THREE.FrontSide : THREE.DoubleSide, fog:true,
      transparent:spray, depthWrite:!spray
    })
    if(!mode&&ctx.landforms){
      material.fragmentShader=apertures+material.fragmentShader.replace('vec3 eye=cameraPosition-vPoint;',
        'if(vPoint.y<.05&&pitOpen(vPoint.xz,true))discard; vec3 eye=cameraPosition-vPoint;')
    }
    const mesh = new THREE.Mesh(g,material)
    mesh.name = name
    // Positions are produced in world space by the shaders. Keep even empty
    // batches in the initial render list to warm their programs without draws.
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.raycast = () => {}
    mesh.renderOrder = spray ? 3 : 10
    if(!mode && !low)mesh.onBeforeRender=reflections.capture
    group.add(mesh)
    meshes.push(mesh)
  }
  const front = waveGeometry(low), splash = impactGeometry(low), spray = sprayGeometry(low)
  const breakers = instances(front,MAX_EFFECTS)
  const rings = instances(splash,maxImpacts)
  const setDetail=ringDetail(splash,low)
  const mist = instances(spray,MAX_EFFECTS+maxImpacts)
  layer('Water | harbor',seaGeometry(low),seaVertex)
  layer('Water | breaking surge',front,waveVertex,'TSUNAMI')
  layer('Water | impact crown and ripples',splash,impactVertex,'SPLASH')
  layer('Water | sea spray',spray,sprayVertex,'SPRAY')
  if(show){
    const jets=show.mesh(shared)
    group.add(jets)
    meshes.push(jets)
  }
  ctx.root.add(group)
  const shore=shoreline(ctx.city,low,shared)
  if(shore)ctx.root.add(shore)

  let frame=ctx.frame, dirty=false, refreshAfter=0
  const impacts:Impact[] = []
  const traffic=harbor(ctx,low,waves,coast.navigable,height,shared.launch.value)
  let struck=-Infinity

  function surge(x:number,z:number) {
    let rise = 0
    for (let i=0; i<frame.disasters.length; i++) {
      const w=frame.disasters[i]
      if (w.type==='wave') rise=Math.max(rise,waveLevel(w,x,z))
    }
    return rise
  }

  function height(x:number,z:number) {
    const t=frame.time
    let rise=surge(x,z)
    for (let i=0; i<impacts.length; i++) {
      const r=impacts[i]
      rise=Math.max(rise,rippleLevel(r,x,z,t))
    }
    const shoreRise=surf?.height(x,z,t,clamp(frame.storm??0,0,1))??0
    const surface=seaLevel(x,z,t)+shoreRise+rise
    if(surface<.05&&ctx.landforms?.sink(x,z,true)!==undefined)return -1024
    return surface
  }

  function impact(x:number,y:number,z:number,size:number,seed:number) {
    const level=height(x,z)
    if (y>level+Math.max(4,size*.11) || (level<.2 && !ctx.city.waterAt(x,z))) return
    let slot=impacts.length
    if (slot>=maxImpacts) {
      let weakest=size
      for (let i=0; i<impacts.length; i++) {
        const r=impacts[i]
        const importance=r.size*(1-(frame.time-r.start)/r.duration)
        if (importance<weakest) { weakest=importance; slot=i }
      }
      if (slot>=maxImpacts) return
    }
    impacts[slot]={x,z,size,start:frame.time,duration:impactDuration(size),seed:phase(seed)}
  }

  function onEvent(e:SimEvent) {
    show?.onEvent(e)
    if (e.kind==='hit') {
      const h=e.hit
      if (h.type==='lightning') struck=frame.time
      // The boats receive the advancing front. Displace the water once,
      // on the same tick and at the same scale as the inland flood grid.
      if (h.type==='meteor'||h.type==='atomic') {
        traffic?.onEvent?.(e)
        if (!h.innerRadius)impact(h.x,h.y,h.z,clamp((h.reach??h.radius)*.63,25,208),h.seed)
      }
      if (h.type==='lightning' || h.type==='collapse') {
        impact(h.x,h.y,h.z,clamp(h.radius*.17*h.energy,3,30),h.seed)
      }
    } else if(e.kind==='plunge'){
      impact(e.x,e.y,e.z,e.size,e.seed)
    } else if (e.kind==='vehicle' || e.kind==='settle') {
      if (e.kind==='settle') dirty=true
      if (e.force>.25) impact(e.x,e.y,e.z,clamp(e.force*(e.kind==='vehicle' ? 4 : 11),2,26),e.seed)
    } else if (e.kind==='break') dirty=true
    else if (e.kind==='ui' && e.action==='reset') {
      traffic?.onEvent?.(e)
      struck=-Infinity
      dirty=true
      refreshAfter=0
      impacts.length=0
      breakers.commit(0)
      rings.commit(0)
      mist.commit(0)
    }
  }

  function update(f:Frame) {
    frame=f
    group.visible=f.mode!=='globe'
    if(shore)shore.visible=group.visible && ctx.camera.position.y<(low ? 430 : 840)
    traffic?.update?.(f)
    if (!group.visible) return
    if (dirty && f.time>=refreshAfter) {
      coast.refresh()
      dirty=false
      refreshAfter=f.time+(low ? 1.2 : .75)
    }
    shared.wind.value.copy(f.wind)
    shared.sun.value.copy(f.sun)
    shared.daylight.value=f.daylight
    shared.storm.value=clamp(f.storm??0,0,1)
    shared.dusk.value=THREE.MathUtils.smoothstep(f.daylight,.1,.52)*(1-THREE.MathUtils.smoothstep(f.daylight,.56,.95))
    shared.flash.value=f.reducedMotion?0:Math.exp(-13.3*Math.max(0,f.time-struck))
    reflections.update()
    shared.motion.value=f.reducedMotion ? .52 : 1
    shared.seconds.value=f.time
    show?.update(f)
    const env=ctx.scene.environment as THREE.CubeTexture|null
    shared.sky.value=env?.isCubeTexture ? env : null
    shared.hasSky.value=!!shared.sky.value
    shared.skyRotation.value.setFromMatrix4(rotation.makeRotationFromEuler(ctx.scene.environmentRotation)).transpose()
    let count=0
    for (const d of f.disasters) if (d.type==='wave') {
      breakers.set(count,d.x,d.z,d.dx,d.dz,d.radius,d.strength,d.age,d.duration,phase(d.seed),0)
      mist.set(count,d.x,d.z,d.dx,d.dz,d.radius,d.strength,d.age,d.duration,phase(d.seed),0)
      count++
    }
    breakers.commit(count)
    let active=0,diameter=0
    const eye=ctx.camera.position
    const focal=(ctx.canvas.height||900)*ctx.camera.projectionMatrix.elements[5]
    for (let i=0; i<impacts.length; i++) {
      const r=impacts[i], age=f.time-r.start
      if (age<0 || age>=r.duration) continue
      impacts[active]=r
      // Ripples spread beyond the initial crown. Close or large impacts
      // keep the finest topology, even with the simulation paused.
      const span=r.size*(1+2.4*age/r.duration)
      const range=Math.sqrt((eye.x-r.x)**2+eye.y**2+(eye.z-r.z)**2)
      diameter=Math.max(diameter,span*focal/Math.max(1,range))
      const lift=Math.min(10,surge(r.x,r.z))
      rings.set(active,r.x,r.z,0,0,r.size,0,age,r.duration,r.seed,lift)
      if (age<.75*r.duration) {
        mist.set(count++,r.x,r.z,0,0,r.size,0,age,r.duration,r.seed,lift)
      }
      active++
    }
    impacts.length=active
    if(active)setDetail(diameter)
    rings.commit(active)
    mist.commit(count)
  }
  update(ctx.frame)
  return {
    height,onEvent,update,step:show?(dt=>{traffic?.step?.(dt);show.step()}):traffic?.step,
    restoreGraphics:reflections.restoreGraphics,
    reflect(){
      lights.update()
      reflections.reflect()
    },
    dispose() {
      group.removeFromParent()
      shore?.removeFromParent()
      shore?.geometry.dispose()
      shore?.material.dispose()
      traffic?.dispose()
      reflections.dispose()
      impacts.length=0
      for (const m of meshes) {
        m.geometry.dispose()
        m.material.dispose()
      }
      if(surf) {
        if(ctx.beachSurvey===surf.texture)delete ctx.beachSurvey
        surf.texture.dispose()
      }
      waves.dispose()
      coast.texture.dispose()
      shared.sky.value=null
    }
  }
}
