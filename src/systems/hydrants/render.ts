import * as T from 'three'
import type { Context, Frame } from '../../core/types'
import { discharge, dryTime, smooth, type Main } from './flow'
import { Film, stump, turbulence } from './geometry'
import { Spray, lowPackets, maxPackets } from './spray'
import { jetFragment, jetVertex, poolFragment, poolVertex, sprayFragment, sprayVertex } from './shaders'

function instances(shape:T.BufferGeometry, capacity:number, attrs:string[]) {
  const g=new T.InstancedBufferGeometry()
  g.setAttribute('position',shape.getAttribute('position'))
  g.setAttribute('uv',shape.getAttribute('uv'))
  g.setIndex(shape.index)
  g.instanceCount=0
  const data=new Float32Array(capacity*12)
  const buffer=new T.InstancedInterleavedBuffer(data,12).setUsage(T.DynamicDrawUsage)
  for(let i=0;i<attrs.length;i++) g.setAttribute(attrs[i],new T.InterleavedBufferAttribute(buffer,4,4*i))
  return { geometry:g, data, upload(count:number) {
    g.instanceCount=count
    if (!count) return
    buffer.clearUpdateRanges()
    buffer.addUpdateRange(0,12*count)
    buffer.needsUpdate=true
  }}
}

export function rendering(ctx: Context) {
  const low=ctx.mobile || ctx.tier==='low'
  const limit=low ? 3 : 7, distance=low ? 105 : 165
  const group=new T.Group()
  group.name='hydrants'
  group.visible=false
  ctx.root.add(group)
  const field=turbulence()
  const lamps=Array.from({length:3},()=>new T.Vector4())
  let pools:T.Mesh<T.InstancedBufferGeometry>|undefined
  // Read active luminaires only. The lighting system owns the circuit state
  // and cuts individual lamps as soon as their poles are knocked down.
  function reflectedLight(frame:Frame) {
    for (const slot of lamps) slot.z=0
    if (frame.daylight>=.555 || ctx.camera.position.y>27) return
    pools??=ctx.root.getObjectByName('Streetlight / photometric pools') as typeof pools
    if (!pools) return
    const sources=pools.geometry.getAttribute('source'), status=pools.geometry.getAttribute('lamp')
    if (!sources || !status) return
    const eye=ctx.camera.position, amount=1-smooth((frame.daylight-.075)/.48)
    const rank=(slot:T.Vector4)=>slot.z ? (slot.x-eye.x)**2+(slot.y-eye.z)**2 : 36*36
    for(let i=0;i<pools.geometry.instanceCount;i++) {
      if (status.getX(i)<=0 || status.getZ(i)>.5)continue
      const x=sources.getX(i),z=sources.getY(i), r=(x-eye.x)**2+(z-eye.z)**2
      if (r>=rank(lamps[2]))continue
      let j=2
      while (j>0 && r<rank(lamps[j-1])) {
        lamps[j].copy(lamps[j-1])
        j--
      }
      lamps[j].set(x,z,status.getX(i)*amount,status.getY(i))
    }
  }
  const uniforms={
    foam:{value:field}, weather:{value:new T.Vector2()}, seconds:{value:0},
    sun:{value:new T.Vector3()}, wind:{value:new T.Vector2()}, fittings:{value:lamps},
  }
  function layer(name:string, order:number, g:T.BufferGeometry, vs:string, fs:string) {
    const m=new T.ShaderMaterial({
      name:'Hydrants / '+name,
      uniforms:{...T.UniformsUtils.clone(T.UniformsLib.lights),
        ...T.UniformsUtils.clone(T.UniformsLib.fog), ...uniforms},
      lights:true, fog:true, transparent:true, depthTest:true, depthWrite:false,
      vertexShader:vs,fragmentShader:fs,
    })
    const mesh=new T.Mesh(g,m)
    mesh.name=m.name
    mesh.receiveShadow=true
    mesh.frustumCulled=false
    mesh.renderOrder=order
    group.add(mesh)
    return m
  }
  const film=new Film(limit,low)
  const poolMat=layer('Runoff',4,film.geometry,poolVertex,poolFragment)
  poolMat.polygonOffset=true
  poolMat.polygonOffsetUnits=-2
  poolMat.polygonOffsetFactor=-.42
  const tube=new T.CylinderGeometry(1,1,1,low?8:13,low?17:29,true).translate(0,.5,0)
  const jets=instances(tube,3*limit,['socket','velocity','column'])
  const jetMat=layer('Core',5,jets.geometry,jetVertex,jetFragment)
  const billboards=instances(new T.PlaneGeometry(2,2),limit*(low?lowPackets:maxPackets),
    ['parcel','motion','state'])
  const mistMat=layer('Spray',6,billboards.geometry,sprayVertex,sprayFragment)
  const spray=new Spray(billboards.data,low)
  const flange=new T.InstancedMesh(stump(low),
    new T.MeshStandardMaterial({vertexColors:true,metalness:.49,roughness:.34}),low?9:23)
  flange.name='Hydrants / Broken standpipe'
  flange.receiveShadow=true
  flange.frustumCulled=false
  flange.count=0
  flange.instanceMatrix.setUsage(T.DynamicDrawUsage)
  group.add(flange)
  const transform=new T.Matrix4(), frustum=new T.Frustum(), sphere=new T.Sphere()
  const visible:Main[]=[]
  let count=0

  function clear() {
    group.visible=false
    visible.length=count=film.count=flange.count=spray.count=0
    film.upload()
    jets.upload(0)
    billboards.upload(0)
  }

  function stream(m:Main, age:number, y:number, head:number, fade:number, branch:number) {
    const i=count++*12, data=jets.data
    const cross=branch===0 ? 0 : branch===1 ? .192 : -.261
    const push=m.pitch+Math.abs(cross)*(.33+m.seed)
    const side=m.skew+cross
    const up=head*(branch ? .51+.21*m.seed : 1)
    data[i]=m.site.x; data[i+1]=y+.096; data[i+2]=m.site.z
    data[i+3]=(m.seed+.37*branch)%1
    data[i+4]=(push*m.sin+side*m.cos)*head; data[i+5]=up
    data[i+6]=(push*m.cos-side*m.sin)*head; data[i+7]=up*(branch ? .044 : .063)
    data[i+8]=(branch ? .041 : .097)*Math.min(1,head/3.1)
    data[i+9]=age; data[i+10]=fade*(branch ? .74 : 1)
  }

  function update(frame: Frame, active: Main[]) {
    const camera=ctx.camera
    group.visible=frame.mode!=='globe'
    if (!group.visible) return
    uniforms.seconds.value=frame.time
    uniforms.wind.value.copy(frame.wind)
    uniforms.sun.value.copy(frame.sun)
    uniforms.weather.value.set(frame.daylight,frame.storm??0)
    transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(transform)
    visible.length=count=flange.count=film.count=0
    spray.begin(camera)
    const eye=camera.position
    for (const m of active) {
      const age=frame.time-m.start
      if (age<0) continue
      const {x,z}=m.site
      const d2=(x-eye.x)**2+(z-eye.z)**2+(eye.y-3.4)**2
      if(d2>distance*distance || (age>m.lifetime+dryTime && d2>45*45)) continue
      sphere.center.set(x,3.4,z)
      sphere.radius=12
      if(!frustum.intersectsSphere(sphere)) continue
      m.distance=Math.sqrt(d2)
      visible.push(m)
    }
    visible.sort((a,b)=>a.distance-b.distance)
    if (visible.length) reflectedLight(frame)
    let live=0
    for (const m of visible) {
      const age=frame.time-m.start, d=m.distance
      const {x,z}=m.site
      const broken=d<(low ? 28 : 45) && flange.count<flange.instanceMatrix.count
      if(!broken && (live>=limit || age>m.lifetime+dryTime))continue
      const {bed,speed,wet,air}=discharge(m,ctx,age)
      if (broken && air>.1) {
        flange.setMatrixAt(flange.count++,transform.makeRotationY(m.seed*6.28).setPosition(x,bed,z))
      }
      if (air<=.001 || live>=limit || age>m.lifetime+dryTime) continue
      const fade=air*(1-smooth((d/distance-.65)/.35))
      const gloss=wet*fade*(1-smooth((d-35)/56))
      if(gloss<.006 && age>=m.lifetime+3.8)continue
      m.locate(ctx.city.map.roads)
      live++
      if (gloss>.006) film.add(ctx,m,age,gloss)
      if (age>=m.lifetime+3.8) continue
      if (speed>.68) {
        const power=fade*smooth((speed-.68)/1.05)
        stream(m,age,bed,speed,power,0)
        if (d<60 && !frame.reducedMotion) {
          stream(m,age,bed,speed,power,1)
          if (!low)stream(m,age,bed,speed,power,2)
        }
      }
      spray.emit(ctx,frame,m,age,bed,fade)
    }
    if (flange.count) flange.instanceMatrix.needsUpdate=true
    group.visible=!!(flange.count || count || spray.count || film.count)
    film.upload()
    jets.upload(count)
    billboards.upload(spray.count)
  }
  return {update,clear,dispose() {
    clear()
    group.removeFromParent()
    group.clear()
    field.dispose()
    film.geometry.dispose()
    jets.geometry.dispose()
    billboards.geometry.dispose()
    flange.dispose()
    flange.geometry.dispose()
    flange.material.dispose()
    jetMat.dispose()
    poolMat.dispose()
    mistMat.dispose()
  }}
}
