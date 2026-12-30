import * as T from 'three'
import type { Context, Frame, Hit, System } from '../../core/types'
import { layout, type Site, type Kind } from './layout'
import { foliage, tree, transitions } from './trees'
import { enamel } from './print'
import { art, fixture, glazing } from './fixtures'
import {inWood,ground as terrain} from '../meadow/trail'
import { burned, fall, impact, pose, ground, type Fall } from './fall'

const cellSize=64
const key=(i:number,j:number)=>i*65536+j
type BatchId=Kind|'snag'|'near'|'mid'|'far'|'lampFar'|'signalFar'|'glass'|'feet'
type Cell={x:number; z:number; items:Item[]}
class Item {
  damage=0
  vaporised=false
  burned=false
  timber=false
  motion?:Fall
  batch?:Batch
  slot=0
  stamp=0
  constructor(public readonly site:Site) {}
}

class Batch {
  readonly mesh:T.InstancedMesh
  readonly detail:T.InstancedBufferAttribute
  from=Infinity; to=0
  constructor(name:string,geo:T.BufferGeometry,mat:T.Material,public capacity:number,caster:boolean) {
    const mesh=this.mesh=new T.InstancedMesh(geo,mat,capacity)
    mesh.name='streets/'+name
    mesh.frustumCulled=false
    mesh.castShadow=caster;mesh.receiveShadow=true;mesh.count=0
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage)
    this.detail=new T.InstancedBufferAttribute(new Float32Array(capacity*2),2).setUsage(T.DynamicDrawUsage)
    geo.setAttribute('junction',this.detail)
  }
  write(i:number,matrix:T.Matrix4) {
    this.mesh.setMatrixAt(i,matrix)
    this.from=Math.min(this.from,i);this.to=Math.max(this.to,i+1)
  }
  flush(rebuild:boolean) {
    if(rebuild) {
      this.mesh.visible=this.mesh.count>0
      if(this.mesh.count) {
        this.mesh.instanceColor!.clearUpdateRanges()
        this.mesh.instanceColor!.addUpdateRange(0,this.mesh.count*3)
        this.mesh.instanceColor!.needsUpdate=true
        this.detail.clearUpdateRanges()
        this.detail.addUpdateRange(0,this.mesh.count*2)
        this.detail.needsUpdate=true
      }
    }
    if(this.from<this.to) {
      const a=this.mesh.instanceMatrix
      a.clearUpdateRanges()
      a.addUpdateRange(this.from*16,(this.to-this.from)*16)
      a.needsUpdate=true
      this.from=Infinity;this.to=0
    }
  }
}

// Flush, ribbed iron tree pits and soft grounding under small objects. No
// light sources. The sidewalk grates stay behind when trunks are uprooted.
function groundContact(texture:T.Texture) {
  const [l,b,r,t]=art.grate
  const material=new T.MeshLambertMaterial({transparent:true,depthWrite:false,polygonOffset:true,
    polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  material.onBeforeCompile=shader=>{
    shader.uniforms.pitAtlas={value:texture}
    shader.vertexShader='attribute vec2 junction; varying vec3 pit;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n pit=vec3(uv*2.-1.,junction.x);')
    shader.fragmentShader='varying vec3 pit; uniform sampler2D pitAtlas;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      float d=length(pit.xy);
      float a=1.-smoothstep(0.,1.,d);
      diffuseColor=vec4(.018,.014,.009,.59*a*a);
      if (pit.z>.5) {
        vec2 uv=pit.xy*.625+.5;
        float e=max(abs(pit.x),abs(pit.y));
        vec3 metal=texture2D(pitAtlas,mix(vec2(${l},${b}),vec2(${r},${t}),uv)).rgb;
        float blend=smoothstep(.794,.8,e);
        float ao=mix(.23,1.,smoothstep(.13,.62,d));
        diffuseColor=vec4(mix(metal*ao,vec3(.01),blend),1.-.54*blend-.46*smoothstep(.8,.97,e));
      }
    `)
  }
  return material
}

const ranges:Record<Kind,number>={tree:3000,signal:458,lamp:486,shelter:259,bench:143,
  sign:154,hydrant:102,bin:107,mail:133,rack:94}
// Summer foliage, in linear light. Variation stays subtle across a block.
const palette=[
  [.81,.87,.93],[.92,.92,.79],[.67,.76,.69],[.87,.87,.75],
  [1.08,.93,.71],[.76,.88,.82],[.87,.81,.78],[.98,.94,.81],
  [.82,.76,.65],[.76,.82,.98],[.96,.97,.89],[.69,.79,.77]
]
const copper=[1.04,.64,.63]
const footprints:Record<Kind,[number,number]>={tree:[1.84,1.84],lamp:[1.18,1.18],signal:[1.12,1.12],
  sign:[.65,.65],shelter:[5.15,1.98],bench:[2.76,1.32],bin:[1.42,1.42],
  mail:[1.63,1.44],rack:[2.58,1.41],hydrant:[1.13,1.13]}

export default function create(ctx:Context):System {
  const low=ctx.tier==='low'||ctx.mobile, view=low ? .68 : 1
  const sites=layout(ctx.city)
  const cells=new Map<number,Cell>(), all:Cell[]=[]
  // Actual contact widths, independent of the larger baked shadow areas.
  const dimensions:Record<Kind,[number,number,number]>={
    tree:[.39,.39,4],lamp:[.142,.142,4],signal:[.16,.16,4],shelter:[4.32,.092,2.55],
    rack:[1.86,.28,.88],bench:[1.82,.57,1.02],hydrant:[.26,.26,.95],
    sign:[.071,.071,2.1],bin:[.578,.578,.981],mail:[.61,.59,1.35]
  }
  for(const site of sites) {
    const i=Math.floor(site.x/cellSize),j=Math.floor(site.z/cellSize)
    const id=key(i,j)
    let cell=cells.get(id)
    if(!cell) {
      cell={x:(i+.5)*cellSize,z:(j+.5)*cellSize,items:[]}
      cells.set(id,cell);all.push(cell)
    }
    const obj=new Item(site)
    cell.items.push(obj)
    const [w,d,h]=dimensions[site.kind],move=site.kind==='shelter'?-.63:0
    ctx.props?.put(site.x+move*Math.sin(site.yaw),site.z+move*Math.cos(site.yaw),site.yaw,w*site.width,d*site.width,.15+h*site.height,()=>!obj.vaporised&&!obj.motion)
  }
  const group=new T.Group()
  group.name='streets'
  group.userData.sites=sites
  ctx.root.add(group)
  function load(name:string) {
    const map=!ctx.scannedTrees&&typeof document!=='undefined'?
      new T.TextureLoader().load(import.meta.env.BASE_URL+'streets/'+name+'.webp'):new T.Texture()
    if(name!=='relief'&&name!=='veins')map.colorSpace=T.SRGBColorSpace
    if(name!=='plane'&&name!=='veins')map.wrapT=T.RepeatWrapping
    map.anisotropy=low?2:4
    return map
  }
  const map=load('plane'),bark=load('bark'),relief=load('relief'),veins=load('veins')
  const leaves=foliage(map,bark,relief,veins), paint=enamel(sites,low), contact=groundContact(paint.texture)
  const glass=new T.MeshStandardMaterial({color:0x799799,transparent:true,depthWrite:false,
    roughness:.2,metalness:.23,opacity:.31,side:T.DoubleSide})
  glass.forceSinglePass=true
  const lists:Batch[]=[], batches={} as Record<BatchId,Batch>
  function add(id:BatchId,g:T.BufferGeometry,mat:T.Material,high:number,mobile:number,caster=false) {
    const b=new Batch(id,g,mat,low?mobile:high,caster)
    if(mat===leaves.material)b.mesh.customDepthMaterial=leaves.depth
    group.add(b.mesh);lists.push(b);batches[id]=b
    return b
  }
  const treeSteps=ctx.scannedTrees?[]:[
    add('tree',tree(-1),leaves.material,7,3,true),
    add('near',tree(0),leaves.material,29,10,true),
    add('mid',tree(1),leaves.material,146,52,true),
    add('far',tree(2),leaves.material,3680,1420,!low)
  ]
  add('lamp',fixture('lamp'),paint.material,42,18,!low)
  add('lampFar',fixture('lamp',true),paint.material,320,103)
  add('signal',fixture('signal'),paint.material,14,6,!low)
  add('signalFar',fixture('signal',true),paint.material,116,38)
  add('shelter',fixture('shelter'),paint.material,16,6,true)
  add('bench',fixture('bench'),paint.material,32,10)
  add('bin',fixture('bin'),paint.material,22,10)
  add('mail',fixture('mail'),paint.material,18,6)
  add('sign',fixture('sign'),paint.material,30,15)
  add('rack',fixture('rack'),paint.material,13,5)
  add('hydrant',fixture('hydrant'),paint.material,22,7)
  add('glass',glazing(),glass,16,6)
  add('feet',new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),contact,560,192)
  const buckets=Array.from({length:128},()=>[] as Item[])
  const last=new T.Vector3(Infinity,0,0), look=new T.Quaternion()
  const frustum=new T.Frustum(),vp=new T.Matrix4(), sphere=new T.Sphere()
  const matrix=new T.Matrix4(),scale=new T.Vector3(),tint=new T.Color()
  const moving=new Set<Item>()
  const support=(x:number,z:number)=>ctx.groundDamage?.(x,z)??(ctx.localWood&&inWood(x,z)?terrain(x,z):undefined)
  let stamp=0,dirty=true,projection=0,aspect=0
  let field=ctx.treeField
  function show(item:Item,now:number,d:number) {
    const s=item.site,k=s.kind
    if(k==='tree'&&(item.timber||!item.motion&&ctx.treeField?.use(s,d,item.burned?1:0)||ctx.scannedTrees)){
      if(!s.native)baseContact(item,d)
      return
    }
    let b=batches[k]
    let incoming:Batch|undefined,band=0
    if(k==='tree') {
      // Also reserve the adjoining mesh through a short transition.
      // Pad by the camera movement allowed between visibility rebuilds.
      // No extra slots for fallen trees or when a batch is already full.
      const pad=Math.max(3.6,Math.abs(last.y)*.021)
      for(let j=0;j<transitions.length;j++) {
        const [start,end]=transitions[j],next=treeSteps[j+1]
        if(d>end*view+pad||b.mesh.count===b.capacity) { b=next;continue }
        if(!item.motion&&d>start*view-pad&&next.mesh.count<next.capacity) {
          band=j+1
          incoming=next
        }
        break
      }
      if(item.burned&&b===batches.far){
        const snag=batches.snag??add('snag',tree(2,true),leaves.material,1820,610,true)
        if(snag.mesh.count<snag.capacity)b=snag
      }
    } else if(k==='lamp'||k==='signal') {
      if(d>121*view||b.mesh.count===b.capacity)b=k==='lamp'?batches.lampFar:batches.signalFar
    }
    if(b.mesh.count>=b.capacity)return
    const n=b.mesh.count++
    item.stamp=stamp;item.slot=n;item.batch=b
    const f=((s.seed>>>0)%997)/997
    if(k==='tree') {
      // Seeds on one road differ largely in their low bits.
      const mix=Math.imul(s.seed^(s.seed>>>16),0x45d9f3b)>>>0
      const color=(mix%100)<(s.park?5:2)?copper:palette[(mix>>>11)%palette.length]
      tint.setRGB(color[0],color[1],color[2])
      const variant=(mix%997)/997-.5+(item.burned?3:0),growth=(mix%857)/857-.5
      b.detail.setXY(n,variant,growth+band)
      if(incoming)incoming.detail.setXY(incoming.mesh.count,variant,growth-band)
    } else tint.setScalar(.8+.23*f)
    if(item.burned)tint.setRGB(.538,.319,.237)
    else if(item.motion)tint.multiplyScalar(.59)
    b.mesh.setColorAt(n,tint)
    if(b.mesh.material===paint.material)b.detail.setXY(n,paint.labels.get(s.street)??0,item.motion?-1:s.phase)
    b.write(n,pose(matrix,s,item.motion,now,support))
    if(incoming) {
      const slot=incoming.mesh.count++
      incoming.mesh.setColorAt(slot,tint)
      incoming.write(slot,matrix)
    }
    if(k==='shelter') {
      const gl=batches.glass
      gl.write(gl.mesh.count++,matrix)
      gl.mesh.setColorAt(n,tint.setScalar(1))
    }
    baseContact(item,d)
  }
  function baseContact(item:Item,d:number){
    const s=item.site,k=s.kind
    const feet=batches.feet
    if(d<176*view&&feet.mesh.count<feet.capacity&&(!item.motion||k==='tree')) {
      const [w,h]=footprints[k],mul=(s.park||s.lawn)&&k==='tree'?3.4:1
      const j=feet.mesh.count++
      matrix.makeRotationY(s.curbYaw).scale(scale.set(w*mul,1,h*mul))
      feet.write(j,matrix.setPosition(s.x,ground+.009,s.z))
      feet.detail.setXY(j,k==='tree'&&!s.park&&!s.lawn?1:0,0)
      feet.mesh.setColorAt(j,tint.setScalar(1))
    }
  }

  function rebuild(now:number) {
    const camera=ctx.camera
    ctx.treeField?.restart('street')
    stamp++;dirty=false
    last.copy(camera.position);look.copy(camera.quaternion)
    projection=camera.fov;aspect=camera.aspect
    camera.updateWorldMatrix(true,false)
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(vp)
    for(const b of lists)b.mesh.count=0
    for(const a of buckets)a.length=0
    const altitude=(last.y-4)**2
    const trees=Math.min(ranges.tree,(low?425:680)+Math.max(0,last.y)*4.6)
    for(const cell of all) {
      const d=Math.sqrt((cell.x-last.x)**2+(cell.z-last.z)**2+altitude)
      if(d>trees+110)continue
      sphere.center.set(cell.x,4,cell.z)
      sphere.radius=64+.08*d
      if(d>103&&!frustum.intersectsSphere(sphere))continue
      for(const item of cell.items) {
        if(item.vaporised)continue
        const s=item.site,d2=(s.x-last.x)**2+(s.z-last.z)**2+altitude
        const range=s.kind==='tree'?trees:ranges[s.kind]*view
        if(d2>range*range)continue
        const dist=Math.sqrt(d2)
        if(dist>56) {
          sphere.center.set(s.x,4,s.z)
          sphere.radius=(item.motion?60:13)+.076*dist
          if(!frustum.intersectsSphere(sphere))continue
        }
        // Randomized ranking at altitude distributes the far LOD budget
        // over the view instead of cutting a circle through a park.
        const priority=dist<=183?dist:183+(dist-183)*(.32+.88*((s.seed>>>0)%983)/983)
        buckets[Math.min(127,Math.floor(Math.sqrt(priority)*2.65))].push(item)
      }
    }
    for(const a of buckets)for(const item of a) {
      const s=item.site
      show(item,now,Math.sqrt((s.x-last.x)**2+(s.z-last.z)**2+altitude))
    }
  }

  function damage(hit:Hit) {
    const r=hit.radius
    if(!(r>0)||!Number.isFinite(r+hit.x+hit.z))return
    const limit=Math.ceil(ctx.city.map.radius/cellSize)+1
    const x0=Math.max(-limit,Math.floor((hit.x-r)/cellSize)),x1=Math.min(limit,Math.floor((hit.x+r)/cellSize))
    const z0=Math.max(-limit,Math.floor((hit.z-r)/cellSize)),z1=Math.min(limit,Math.floor((hit.z+r)/cellSize))
    for(let i=x0;i<=x1;i++)for(let j=z0;j<=z1;j++) {
      const cell=cells.get(key(i,j))
      if(!cell)continue
      for(const item of cell.items) {
        if(item.vaporised)continue
        if(ctx.treeField&&item.site.kind==='tree')dirty=true
        if(hit.type==='sinkhole'){
          const {x,z}=item.site
          if((x-hit.x)**2+(z-hit.z)**2<r*r){
            moving.delete(item)
            item.vaporised=true
            if(item.site.kind==='tree')ctx.treeField?.remove?.(item.site)
            if(item.stamp===stamp)dirty=true
            continue
          }
        }
        if(burned(item.site,hit)) {
          const {x,z}=item.site
          item.burned=true
          if(item.site.kind==='tree')ctx.treeField?.scorch?.(item.site,1)
          if(item.stamp===stamp)dirty=true
          if(ctx.groundDamage?.(x,z)!==undefined) {
            moving.delete(item)
            item.vaporised=true
            if(item.site.kind==='tree')ctx.treeField?.remove?.(item.site)
            continue
          }
        }
        if(item.motion)continue
        item.damage=impact(item.site,hit,item.damage)
        if(item.damage<1)continue
        item.motion=fall(item.site,hit,ctx.frame.time,ctx.frame.reducedMotion)
        const motion=item.motion
        item.timber=item.site.kind==='tree'&&!!ctx.treeField?.move?.(
          item.site,item.burned?1:0,motion.start+motion.duration*1.34,
          (matrix,time)=>pose(matrix,item.site,motion,time,support))
        if(!item.timber)moving.add(item)
        if(item.stamp===stamp)dirty=true
      }
    }
  }
  function update(frame:Frame) {
    group.visible=frame.mode!=='globe'
    if(!group.visible)return
    const camera=ctx.camera,wind=frame.reducedMotion ? .14 : 1
    const wet=frame.storm??0
    leaves.viewer.value.set(camera.position.x,camera.position.y,camera.position.z,1/view)
    leaves.skyWet.value.set(frame.daylight,wet)
    leaves.breeze.value.set(frame.wind.x*wind*(1+.47*wet),frame.wind.y*wind*(1+.47*wet),frame.time)
    const swirl=leaves.vortex.value
    swirl.w=0
    for(const event of frame.disasters) {
      if(event.type!=='tornado')continue
      const weight=Math.min(1,event.age,event.duration-event.age)
      swirl.set(event.x,event.z,event.radius*1.35,Math.max(0,weight)*wind*event.strength)
      break
    }
    paint.clock.value.set(frame.time,Math.max(0,1-1.8*frame.daylight))
    if(field!==ctx.treeField){field=ctx.treeField;dirty=true}
    const change=dirty||last.distanceToSquared(camera.position)>Math.max(3.6,Math.abs(camera.position.y)*.021)**2||
      1-Math.abs(camera.quaternion.dot(look))>.00023||Math.abs(camera.fov-projection)>.75||camera.aspect!==aspect
    if(change)rebuild(frame.time)
    for(const item of moving) {
      const m=item.motion!
      if(!change&&item.stamp===stamp) {
        item.batch!.write(item.slot,pose(matrix,item.site,m,frame.time,support))
        if(item.site.kind==='shelter')batches.glass.write(item.slot,matrix)
      }
      if(frame.time-m.start>=m.duration*1.34)moving.delete(item)
    }
    for(const b of lists)b.flush(change)
  }
  update(ctx.frame)
  return {
    update,
    onEvent(e) {
      if(e.kind==='hit')damage(e.hit)
      if(e.kind==='ui'&&e.action==='reset') {
        moving.clear()
        for(const c of all)for(const i of c.items) { i.damage=0;i.motion=undefined;i.vaporised=i.burned=i.timber=false }
        dirty=true
      }
    },
    dispose(){
      group.removeFromParent()
      for(const b of lists) { b.mesh.dispose();b.mesh.geometry.dispose() }
      group.clear()
      for(const m of [paint.material,leaves.material,leaves.depth,contact,glass])m.dispose()
      map.dispose();bark.dispose();relief.dispose();veins.dispose();paint.texture.dispose()
      cells.clear();moving.clear()
    }
  }
}
