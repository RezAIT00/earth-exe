import * as T from 'three'
import type { Context, System } from '../../core/types'
import { homeSites } from '../homes/layout'
import { Disturbance } from '../botany/weather'
import { Clearance, planting, type Plant, type Yard } from './layout'
import { model } from './plants'
import type { LOD, Model } from './form'
import { Stream } from './stream'
import { paint } from './paint'
import { mulch } from './mulch'

/** Private planting in the residential district. All layout is local to the
 * world. The house, its physics, the lawn and public park beds are untouched. */
export default function gardens(ctx:Context):System{
  if(ctx.city.map.id!=='evanston')return {dispose(){}}
  const homes=homeSites(ctx.city)
  if(!homes.length)return {dispose(){}}
  const low=ctx.tier==='low'||ctx.mobile,camera=ctx.camera
  const near=low?9.5:14,mid=low?31:49,far=low?181:227
  const damage=new Disturbance(ctx.city.map.radius)
  const clear=new Clearance(ctx.city,homes,ctx.props)
  const yards=new Map<number,Yard>()
  const surfaces=new Map<number,Model>()
  const plots=homes.filter(h=>!h.garage&&h.front>=5.25).map(home=>{
    const offset=(home.front-3.6-13.5)*.5
    return {home,x:home.x+Math.sin(home.yaw)*offset,z:home.z+Math.cos(home.yaw)*offset,
      radius:Math.hypot(.5*home.w+4.9,(home.d+home.front)*.5+5)}
  })
  const plants=new Map<string,Model>()
  function sample(p:Plant,level:LOD){
    const variant=level===2?0:!level&&!low?p.seed%3:p.seed%2
    const key=p.kind+level+variant
    let shape=plants.get(key)
    if(!shape)plants.set(key,shape=model(p.kind,level,variant))
    return shape
  }

  const group=new T.Group()
  group.name='Gardens'
  const material=paint(low)
  const detail=new Stream('specimens',low?32900:85400,material.leaves,low?undefined:material.depth)
  const beds=new Stream('borders',low?21300:51200,material.leaves,low?undefined:material.depth)
  const distance=new Stream('district',low?16500:40000,material.leaves)
  const soil=new Stream('mulch',low?6100:23400,material.leaves)
  const streams=[detail,beds,distance,soil]
  const foot=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),material.feet,low?1170:2420)
  foot.name='gardens/contact'
  foot.count=0;foot.visible=false;foot.frustumCulled=false
  foot.instanceMatrix.setUsage(T.DynamicDrawUsage)
  group.add(...streams.map(s=>s.mesh),foot)
  ctx.root.add(group)

  const position=new T.Vector3(),rotation=new T.Quaternion(),frustum=new T.Frustum(),sphere=new T.Sphere()
  const forward=new T.Vector3(),offset=new T.Vector3()
  const matrix=new T.Matrix4(),scale=new T.Vector3()
  const buckets:Plant[][]=Array.from({length:Math.ceil(far)+1},()=>[])
  const ground:Yard[]=[]
  let dirty=true,disposed=false,aspect=0,fov=0,time=-10,initialized=false
  function show(p:Plant,d:number){
    const earth=p.kind==='bark',stone=p.kind==='ring'
    const k=damage.id(p.x,p.z),soot=damage.soot[k]/255
    const force=damage.pressure[k]/255
    if(ctx.groundDamage?.(p.x,p.z)!==undefined || soot>.95 && !earth || force>.89&&!stone&&!earth)return
    const flat=1-force*(earth?.1:stone?.29:.84)
    const distanceBias=d*(.91+.18*(p.seed%119)/119)
    if(earth&&(distanceBias>near*.65||p.radius<=.56)||stone&&distanceBias>mid*1.36)return
    const close=distanceBias<near*(earth?.67:p.height<.38?.61:p.height<.74?.84:1)
    let drawn=close && detail.append(p,sample(p,0),flat,soot)
    const fine=p.kind==='fern'||p.kind==='sapling'
    if(!drawn&&!earth&&distanceBias<mid*(fine?.55:1))drawn=beds.append(p,sample(p,1),flat,soot)
    if(!drawn && !earth && !stone && p.kind!=='vine')drawn=distance.append(p,sample(p,2),flat,soot)
    if(!drawn || earth || foot.count>=foot.instanceMatrix.count)return
    const size=stone?2.34:p.height>.8?2.95:2.51
    matrix.makeRotationY(p.yaw).scale(scale.set(p.radius*size,1,p.depth*size))
    foot.setMatrixAt(foot.count++,matrix.setPosition(p.x,.179,p.z))
  }
  function rebuild(){
    dirty=false
    if(!initialized){
      clear.trees(ctx.root.getObjectByName('canopy')?.userData.sites??[])
      initialized=true
    }
    position.copy(camera.position);rotation.copy(camera.quaternion)
    forward.set(0,0,-1).applyQuaternion(rotation)
    aspect=camera.aspect;fov=camera.fov
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(const s of streams)s.clear()
    for(const a of buckets)a.length=0
    ground.length=0
    foot.count=0
    const altitude=(position.y-.74)**2
    if(altitude<far*far)for(const {home,x,z,radius} of plots){
      const range=Math.sqrt((x-position.x)**2+(z-position.z)**2+altitude)
      if(range>far+radius)continue
      sphere.center.set(x,1.2,z);sphere.radius=radius+5+.17*range
      if(!frustum.intersectsSphere(sphere))continue
      const id=home.b.id
      let yard=yards.get(id)
      if(!yard)yards.set(id,yard=planting(home,clear))
      if(altitude<mid*mid&&range<mid+radius&&yard.rows.length)ground.push(yard)
      for(const p of yard.rows){
        if(p.kind==='bark'&&range>radius+near)continue
        const d=Math.sqrt((p.x-position.x)**2+(p.z-position.z)**2+altitude)
        if(d>far*(.82+.18*(p.seed%73)/73))continue
        if(d>mid*.91&&(p.kind==='fern'||p.kind==='sapling'))continue
        if(d>mid*1.12&&(p.height<.66||p.kind==='vine'||p.kind==='ring'))continue
        if(d>mid*1.48&&p.kind!=='box'&&p.kind!=='yew'&&p.kind!=='mophead'&&p.kind!=='thicket')continue
        if(d>far*.73&&p.height<1.06)continue
        // Keep a movement and turning margin until the next rebuild.
        // Cull even nearby beds behind the observer, so they cannot spend
        // the geometry reserved for the plants actually facing the lens.
        sphere.center.set(p.x,p.y+.5*p.height,p.z)
        sphere.radius=1.88+.125*d+Math.hypot(p.radius,p.height*.5)
        if(!frustum.intersectsSphere(sphere))continue
        let order=d
        if(d<near){
          const axial=forward.dot(offset.copy(sphere.center).sub(position))
          // Nearby plants inside the movement margin, especially behind
          // the eye, can wait until the central, in-frame specimens fit.
          order+=Math.max(0,d-axial)*.94
        }
        buckets[Math.floor(order)].push(p)
      }
    }
    const range=(a:Yard)=>(a.home.x-position.x)**2+(a.home.z-position.z)**2
    ground.sort((a,b)=>range(a)-range(b))
    for(const yard of ground){
      const id=yard.home.b.id
      let shape=surfaces.get(id)
      if(!shape){
        shape=mulch(yard,clear,low)
        if(surfaces.size>=64)surfaces.delete(surfaces.keys().next().value!)
        surfaces.set(id,shape)
      }
      soil.ground(shape,ctx,damage)
    }
    for(let i=0;i<buckets.length;i++)for(const p of buckets[i])show(p,i+.5)
    for(const s of streams)s.flush()
    foot.visible=foot.count>0
    if(foot.count){
      foot.instanceMatrix.clearUpdateRanges()
      foot.instanceMatrix.addUpdateRange(0,foot.count*16)
      foot.instanceMatrix.needsUpdate=true
    }
  }
  return {
    update(f){
      if(disposed)return
      group.visible=f.mode!=='globe'
      if(!group.visible)return
      camera.updateWorldMatrix(true,false)
      material.update(f,camera.matrixWorldInverse)
      if(dirty && (f.time-time>.069||f.paused||f.time<=time)||
        camera.position.distanceToSquared(position)>Math.max(1.67,camera.position.y*.08)**2||
        1-Math.abs(rotation.dot(camera.quaternion))>.00141||aspect!==camera.aspect||fov!==camera.fov){
        rebuild()
        time=f.time
      }
    },
    onEvent(e){
      if(e.kind==='ui'&&e.action==='reset'){
        damage.reset();material.reset();dirty=true;time=-10
      }
      if(e.kind==='hit'){
        const h=e.hit
        damage.hit(h)
        material.hit(h,ctx.frame.time)
        if(position.y<far&&Math.hypot(h.x-position.x,h.z-position.z)<far+h.radius)dirty=true
      }
    },
    dispose(){
      if(disposed)return
      disposed=true
      group.removeFromParent()
      for(const s of streams)s.mesh.geometry.dispose()
      foot.geometry.dispose();foot.dispose();material.dispose()
      group.clear();yards.clear();plants.clear();surfaces.clear()
    }
  }
}

