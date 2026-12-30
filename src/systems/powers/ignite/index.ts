import * as T from 'three'
import { containsArea } from '../../../core/city'
import { clamp, saturate } from '../../../core/math'
import type { Context, Disaster, Frame, System } from '../../../core/types'
import { createThermalVolume } from '../../fire/thermalVolume'
import { elevation, supported, trail, type Contact, type Trail } from './pulse'
import { bedFragment, bedVertex, flameFragment, flameVertex, sparkFragment, sparkVertex } from './shaders'

const lifetime=38, retained=16, capacity=retained*8
const ease=(n:number)=>{ const t=saturate(n); return t*t*(3-2*t) }

// The picker returns Y=0 on both roads and kerbs. Resolve the small height
// difference once per ignition, without raycasting city meshes or consulting
// their camera-dependent draw ranges.
function paving(ctx:Context,d:Disaster,path:Trail) {
  const {sites}=path
  const grade=sites.map(p=>p.y)
  if (path.kind==='car') return grade.fill(.025)
  if (path.kind!=='ground' || d.y>.17) return grade
  const map=ctx.city.map
  for (const area of map.areas) {
    if (area.kind!=='park' && area.kind!=='plaza') continue
    if (containsArea(d.ox,d.oz,area)) { grade.fill(.16); break }
  }
  for (const road of map.roads) {
    const half=road.width*.5, r=half+8
    for (let i=1;i<road.path.length;i++) {
      const a=road.path[i-1], b=road.path[i]
      if (d.ox<Math.min(a[0],b[0])-r || d.ox>Math.max(a[0],b[0])+r ||
          d.oz<Math.min(a[1],b[1])-r || d.oz>Math.max(a[1],b[1])+r) continue
      const dx=b[0]-a[0], dz=b[1]-a[1], length2=dx*dx+dz*dz
      if (length2<.0001) continue
      const walk=/^(pedestrian|footway|path|cycleway|sidewalk|walkway|steps|trail)$/.test(road.kind)
      const margin=walk ? 0 : road.parkway ? 3.34 : clamp(.8+.18*road.width,1.8,3.6)
      for (let j=0;j<sites.length;j++) {
        const x=sites[j].x-a[0], z=sites[j].z-a[1], t=saturate((x*dx+z*dz)/length2)
        const dist=(x-dx*t)**2+(z-dz*t)**2
        if (!walk && dist<=half*half) grade[j]=.025
        else if (grade[j]!==.025 && dist<=(half+margin)**2) grade[j]=.16
      }
    }
  }
  return grade
}

class Patch {
  readonly seed:number
  readonly wall:number
  readonly scale:number
  readonly limit:number
  y=0; depth=0; age=0; heat=0; width=0; height=0; stain=0; alpha=0; fade=0
  constructor(readonly path:Trail,readonly p:Contact,readonly grade:number,ctx:Context,strength:number) {
    this.seed=p.seed/4294967296
    this.scale=(.67+.31*strength)*(.81+.37*this.seed)*(path.kind==='car' ? .76 : 1)
    this.wall=Number(path.kind==='wall')
    let limit=2
    // A soot patch must not extend off a setback over empty air.
    if (path.kind==='roof' && path.section) {
      const s=path.section, polygon=s.plan??ctx.city.buildings[s.buildingId].outline
      for (let i=0,k=polygon.length-1;i<polygon.length;k=i++) {
        const a=polygon[k], dx=polygon[i][0]-a[0], dz=polygon[i][1]-a[1]
        const u=p.x-a[0],v=p.z-a[1],t=saturate((dx*u+dz*v)/Math.max(.00001,dx*dx+dz*dz))
        limit=Math.min(limit,Math.hypot(u-dx*t,v-dz*t))
      }
    }
    this.limit=limit
  }
}

interface Event {
  disaster:Disaster; path:Trail; start:number; patches:Patch[]
}
const depthOrder=(a:Patch,b:Patch)=>b.depth-a.depth

function renderer(root:T.Group,low:boolean) {
  const field=createThermalVolume()
  const wind={value:new T.Vector2()}, motion={value:1}, daylight={value:1}
  const sparks=low ? 13 : 31
  function batch(name:string,order:number,vertexShader:string,fragmentShader:string,
                 base:T.BufferGeometry,repeat=1,bed=false) {
    const geometry=new T.InstancedBufferGeometry()
    geometry.setAttribute('position',base.getAttribute('position'))
    geometry.setIndex(base.index)
    const stride=bed ? 16 : 12
    const data=new T.InstancedInterleavedBuffer(new Float32Array(stride*capacity),stride,repeat)
    data.setUsage(T.DynamicDrawUsage)
    const keys=bed ? ['hearth','axis','state','limits'] : ['hearth','axis','state']
    keys.forEach((key,i)=>geometry.setAttribute(key,new T.InterleavedBufferAttribute(data,4,i*4)))
    const additive=repeat>1
    const material=new T.ShaderMaterial({
      name,vertexShader,fragmentShader,defines:{STEPS:low ? 5 : 9,SPARKS:sparks},
      uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),eddies:{value:field},wind,motion,daylight},
      transparent:true,depthWrite:false,fog:true,
      side:bed || additive ? T.FrontSide : T.BackSide,
      polygonOffset:bed,polygonOffsetFactor:-.35,polygonOffsetUnits:-1,
      blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:additive ? T.OneFactor : T.OneMinusSrcAlphaFactor,
      blendSrcAlpha:T.ZeroFactor,blendDstAlpha:additive ? T.OneFactor : T.OneMinusSrcAlphaFactor,
    })
    const mesh=new T.Mesh(geometry,material)
    mesh.name=name
    mesh.renderOrder=order
    mesh.frustumCulled=mesh.visible=false
    mesh.raycast=()=>{}
    geometry.instanceCount=0
    root.add(mesh)
    let count=0
    return {
      write(item:Patch,alpha:number) {
        const {p,path,wall}=item
        const a=data.array, bias=wall*(bed ? .021 : .08+.155*item.width)
        let i=count
        a[i++]=p.x+path.nx*bias
        a[i++]=bed && path.vehicle ? item.grade+.009 : item.y+(bed ? .008 : .022)
        a[i++]=p.z+path.nz*bias
        a[i++]=bed ? item.stain : item.width
        a[i++]=path.nx; a[i++]=path.nz; a[i++]=wall; a[i++]=item.seed
        a[i++]=item.age; a[i++]=item.heat; a[i++]=item.height; a[i++]=alpha
        if (bed) {
          a[i++]=p.left; a[i++]=p.right
          a[i++]=wall ? p.y-path.section!.y0 : 8
          a[i++]=wall ? path.section!.y1-p.y : 8
        }
        count=i
      },
      upload() {
        mesh.visible=count>0
        geometry.instanceCount=count/stride*repeat
        if (!count) return
        data.clearUpdateRanges()
        data.addUpdateRange(0,count)
        data.needsUpdate=true
        count=0
      },
      dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose() },
    }
  }
  const bed=batch('Ignite · carbon and coals',10.9,bedVertex,bedFragment,new T.PlaneGeometry(),1,true)
  const flame=batch('Ignite · attached flames',11.42,flameVertex,flameFragment,new T.BoxGeometry())
  const spark=batch('Ignite · firebrands',12.1,sparkVertex,sparkFragment,new T.PlaneGeometry(),sparks)
  function upload() { bed.upload(); flame.upload(); spark.upload() }
  return {
    draw(patches:Patch[],frame:Frame,projection:number) {
      motion.value=frame.reducedMotion ? .45 : 1
      daylight.value=frame.daylight
      wind.value.copy(frame.wind).clampLength(0,14)
      // Limit screen coverage of overlapping volumes at street level.
      // Keep the nearest patch even if the eye is inside it.
      let cost=0
      const budget=low ? 1.07 : 1.88
      for (let i=patches.length-1;i>=0;i--) {
        const p=patches[i]
        if (p.alpha<=.002) continue
        const area=projection*p.width*p.height/Math.max(1,p.depth*p.depth)
        const keep=cost ? saturate((budget-cost)/Math.max(.001,area)) : 1
        p.alpha*=keep
        cost+=area
      }
      for (const p of patches) {
        if (p.stain>.024) bed.write(p,p.fade)
        if (p.alpha>.002) flame.write(p,p.alpha)
        if (p.depth<(low ? 82 : 154) && (p.age<.54 || p.heat>.06)) spark.write(p,p.fade)
      }
      upload()
    },
    hide:upload,
    dispose() { bed.dispose(); flame.dispose(); spark.dispose(); field.dispose() },
  }
}

export default function create(ctx:Context):System {
  const low=ctx.mobile || ctx.tier==='low'
  const events:Event[]=[], visible:Patch[]=[]
  const sphere=new T.Sphere(new T.Vector3(),4.8), frustum=new T.Frustum(), view=new T.Matrix4()
  const current={x:0,z:0}
  let gpu:ReturnType<typeof renderer>|undefined
  function remember(d:Disaster) {
    for (const e of events) if (e.disaster===d) return
    const path=trail(ctx,d), grade=paving(ctx,d,path)
    const patches=path.sites.map((p,i)=>new Patch(path,p,grade[i],ctx,d.strength))
    if (events.length===retained) events.shift()
    events.push({disaster:d,path,start:ctx.frame.time-d.age,patches})
  }
  function clear() {
    events.length=visible.length=0
    gpu?.hide()
  }
  return {
    onEvent(e) {
      if (e.kind==='ui' && e.action==='reset') clear()
      if (e.kind==='start' && e.disaster.type==='ignite') remember(e.disaster)
    },
    update(frame) {
      for (const d of frame.disasters) if (d.type==='ignite') remember(d)
      if (!events.length) return
      visible.length=0
      const {camera}=ctx, m=camera.matrixWorldInverse.elements
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      for (let i=events.length-1;i>=0;i--) {
        const e=events[i],d=e.disaster
        const age=frame.disasters.includes(d) ? d.age : Math.max(d.age,frame.time-e.start)
        if (age>=lifetime) { events.splice(i,1); continue }
        if (frame.mode==='globe' || !supported(e.path)) continue
        for (const item of e.patches) {
          const {p,path}=item, elapsed=age-p.tick/60
          if (elapsed<-.079) break
          const ground=path.kind==='ground'
          const y=elevation(ctx,path,p,item.grade)
          sphere.center.set(p.x,y+1,p.z)
          if (!frustum.intersectsSphere(sphere)) continue
          const depth=-(p.x*m[2]+y*m[6]+p.z*m[10]+m[14])
          const range=age<d.duration ? 1050 : 310
          if (depth>range || depth< -4.8) continue
          if (item.wall && (camera.position.x-p.x)*path.nx+(camera.position.z-p.z)*path.nz<-.2) continue
          if ((ground && ctx.city.waterAt(p.x,p.z)) ||
              (y<5 && (ctx.floodFlow?.(p.x,p.z,current)??0)>Math.max(.095,y))) continue
          const growth=ease(elapsed/(.84+.55*item.seed)), mature=ease(age/2.55)
          const cooling=ease((d.duration-age)/(1.15+item.seed*.84))
          const fade=ease((range-depth)/(range*.24))*ease((lifetime-age)/6)
          const intensity=ease(elapsed*6)*(.42+.34*growth+.24*mature)*cooling
          const size=item.scale*(.19+.47*growth+.295*mature)
          item.age=elapsed
          item.y=y
          item.depth=depth
          item.heat=intensity
          item.width=size*(.56+.44*cooling)
          item.height=item.width*(2.12+1.42*intensity)*(.84+.39*((item.seed*23.51)%1))
          item.alpha=fade*ease(elapsed*9)*cooling
          item.stain=Math.min(item.limit,item.scale*(.19+.77*growth+.36*mature)*ease(elapsed*4))
          item.fade=fade
          visible.push(item)
        }
      }
      if (!visible.length) { gpu?.hide(); return }
      visible.sort(depthOrder)
      gpu??=renderer(ctx.root,low)
      const proj=camera.projectionMatrix.elements
      gpu.draw(visible,frame,proj[0]*proj[5])
    },
    dispose() { clear(); gpu?.dispose(); gpu=undefined },
  }
}
