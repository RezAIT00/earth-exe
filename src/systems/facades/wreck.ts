import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Frustum, InterleavedBuffer, InterleavedBufferAttribute,
  Matrix4, Mesh, Sphere } from 'three'
import type { Context } from '../../core/types'
import type { facadeMaterials } from './material'
import { buildWreck, coreTriangles, distantTriangles, type Layer } from './wreckGeometry'
import { wreckMaterials } from './wreckMaterial'

type Materials=ReturnType<typeof wreckMaterials>

function markRange(buffer:InterleavedBuffer|BufferAttribute,index:number,stride:number){
  // Several simulation updates can precede a draw in replay/fast-forward.
  if(buffer.updateRanges.length===24){
    buffer.clearUpdateRanges()
    buffer.addUpdateRange(0,buffer.array.length)
  }else if(buffer.updateRanges[0]?.count!==buffer.array.length){
    buffer.addUpdateRange(index*stride,stride)
  }
}

// Three uses these normals for shadow bias even with flat shading. Pack
// them only on assignment. A collapsed frame can shear in all three axes.
function normals(data:Float32Array,start:number,count:number,target:Int8Array){
  for(let i=start;i<start+count;i+=12){
    const x=data[i+4]-data[i],y=data[i+5]-data[i+1],z=data[i+6]-data[i+2]
    const a=data[i+8]-data[i],b=data[i+9]-data[i+1],c=data[i+10]-data[i+2]
    const nx=y*c-z*b,ny=z*a-x*c,nz=x*b-y*a
    const scale=127/Math.max(1e-12,Math.hypot(nx,ny,nz))
    const j=i*3/4
    target[j]=target[j+3]=target[j+6]=Math.round(nx*scale)
    target[j+1]=target[j+4]=target[j+7]=Math.round(ny*scale)
    target[j+2]=target[j+5]=target[j+8]=Math.round(nz*scale)
  }
}

// The resident prefix is dense. Removing a piece copies at most one slot.
// Static rest coordinates stay on the GPU during both flight and settlement.
class Pool {
  readonly owners:number[]=[]
  readonly residents:Uint8Array
  readonly wanted:Uint8Array
  readonly stride:number
  readonly buffer:InterleavedBuffer
  readonly normal:BufferAttribute
  readonly mesh:Mesh
  constructor(readonly ctx:Context,materials:Materials,readonly capacity:number,
              readonly triangles:number,readonly layer:Layer){
    this.stride=triangles*12
    this.residents=new Uint8Array(ctx.city.sections.length)
    this.wanted=new Uint8Array(ctx.city.sections.length)
    this.buffer=new InterleavedBuffer(new Float32Array(this.stride*capacity),4).setUsage(DynamicDrawUsage)
    this.buffer.onUpload(()=>this.buffer.clearUpdateRanges())
    this.normal=new BufferAttribute(new Int8Array(this.stride*capacity*3/4),3,true).setUsage(DynamicDrawUsage)
    this.normal.onUpload(()=>this.normal.clearUpdateRanges())
    const geometry=new BufferGeometry()
    geometry.setAttribute('normal',this.normal)
    geometry.setAttribute('position',new InterleavedBufferAttribute(this.buffer,3,0))
    geometry.setAttribute('rTag',new InterleavedBufferAttribute(this.buffer,1,3))
    geometry.setDrawRange(0,0)
    this.mesh=new Mesh(geometry,materials.standard)
    this.mesh.name=layer==='detail'?'Torn cladding and rebar':layer==='core'?'Fractured floor plates':'Distant fractures'
    this.mesh.customDepthMaterial=materials.depth
    this.mesh.customDistanceMaterial=materials.distance
    this.mesh.frustumCulled=this.mesh.visible=this.mesh.matrixAutoUpdate=false
    this.mesh.castShadow=this.mesh.receiveShadow=true
    this.mesh.raycast=()=>{}
    ctx.root.add(this.mesh)
  }
  update(order:number[],limit:number,skip:Uint8Array,required?:Uint8Array){
    const {owners,residents,wanted,stride,buffer,normal,ctx}=this
    const data=buffer.array as Float32Array
    const normalStride=stride*3/4
    let selected=0
    for(const id of order){
      if(required&&!required[id])continue
      wanted[id]=1
      if(++selected===this.capacity)break
    }
    let changed=false
    const dirty=(index:number)=>{
      markRange(buffer,index,stride)
      markRange(normal,index,normalStride)
      changed=true
    }
    for(let i=owners.length-1;i>=0;i--){
      const id=owners[i]
      if(wanted[id])continue
      residents[id]=0
      const last=owners.pop()!
      if(i!==owners.length){
        owners[i]=last
        data.copyWithin(i*stride,owners.length*stride,(owners.length+1)*stride)
        normal.array.copyWithin(i*normalStride,owners.length*normalStride,(owners.length+1)*normalStride)
        dirty(i)
      }
    }
    for(const id of order){
      if(!wanted[id])continue
      wanted[id]=0
      if(residents[id]||limit<=0)continue
      const s=ctx.city.sections[id],b=ctx.city.buildings[s.buildingId]
      const index=owners.length,start=index*stride
      const written=buildWreck(data,start,this.triangles,b,s,this.layer)
      if(!written){
        if(this.layer!=='detail')skip[id]=1
        continue
      }
      data.fill(0,start+written,start+stride)
      normals(data,start,written,normal.array as Int8Array)
      owners.push(id)
      residents[id]=1
      dirty(index)
      limit--
    }
    if(changed)normal.needsUpdate=buffer.needsUpdate=true
    this.mesh.geometry.setDrawRange(0,owners.length*stride/4)
    this.mesh.visible=owners.length>0
  }
  clear(){
    this.mesh.visible=false
    this.owners.length=0
    this.residents.fill(0)
    this.mesh.geometry.setDrawRange(0,0)
    this.buffer.clearUpdateRanges()
    this.normal.clearUpdateRanges()
  }
  dispose(){
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
  }
}

export function wreckage(ctx:Context,uniforms:ReturnType<typeof facadeMaterials>['uniforms']){
  const {city,camera}=ctx,high=ctx.tier==='high'
  const active=new Uint8Array(city.sections.length)
  const skip=new Uint8Array(city.sections.length),skipFar=new Uint8Array(city.sections.length)
  const order:number[]=[],close:number[]=[],far:number[]=[],rank=new Float32Array(city.sections.length)
  const frustum=new Frustum(),view=new Matrix4(),sphere=new Sphere()
  const sort=(a:number,b:number)=>rank[a]-rank[b]||a-b
  let core:Pool|undefined,extra:Pool|undefined,distant:Pool|undefined,materials:Materials|undefined
  function reset(){
    core?.clear()
    extra?.clear()
    distant?.clear()
    active.fill(0)
  }
  return {
    active,reset,
    update(visible:boolean){
      if(!visible){
        if(core)core.mesh.visible=false
        if(extra)extra.mesh.visible=false
        if(distant)distant.mesh.visible=false
        return
      }
      order.length=0
      close.length=0
      far.length=0
      let prepared=false
      for(let i=0;i<city.sections.length;i++){
        const s=city.sections[i]
        if((s.phase!=='settled'&&(s.phase!=='falling'||s.integrity>.23))||skip[i])continue
        const b=city.buildings[s.buildingId]
        if(b.landmark)continue
        if(!prepared){
          camera.updateMatrixWorld()
          frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
          prepared=true
        }
        // Survey bins no longer locate a rolled or wind-borne section.
        sphere.center.set(b.x,(s.y0+s.y1)*.5,b.z)
        sphere.radius=Math.hypot(b.w,b.d,s.y1-s.y0)*.62
        sphere.applyMatrix4(s.matrix)
        const radius=sphere.radius+3
        const distance=camera.position.distanceTo(sphere.center)
        if(distance-radius>(high?560:400))continue
        sphere.radius=radius+8
        if(!frustum.intersectsSphere(sphere))continue
        const retained=core?.residents[i] ? .78 : active[i] ? .89 : 1
        // Prefer the centre of the view over pieces just grazing the frustum.
        const ndc=sphere.center.applyMatrix4(view)
        const focus=1+.54*Math.min(2,ndc.x**2+ndc.y**2)
        rank[i]=Math.max(1,distance-radius*.66)*retained*focus/Math.pow(clampRadius(radius),.63)
        order.push(i)
        if(distance-radius<(high?174:112))close.push(i)
      }
      if(!core&&!order.length)return
      if(!core){
        materials=wreckMaterials(uniforms)
        core=new Pool(ctx,materials,high?108:36,coreTriangles,'core')
        extra=new Pool(ctx,materials,high?18:8,high?1260:900,'detail')
        distant=new Pool(ctx,materials,high?200:128,distantTriangles,'distant')
      }
      order.sort(sort)
      core.update(order,high?14:8,skip)
      close.sort(sort)
      extra!.update(close,high?4:2,skip,core.residents)
      for(let i=0;i<order.length;i++){
        const id=order[i]
        if(!core.residents[id]&&!skipFar[id]&&(i>=core.capacity||distant!.residents[id]))far.push(id)
      }
      distant!.update(far,high?24:16,skipFar)
      active.set(core.residents)
      for(const id of distant!.owners)active[id]=1
    },
    dispose(){
      core?.dispose()
      extra?.dispose()
      distant?.dispose()
      materials?.dispose()
    },
  }
}

function clampRadius(r:number){return Math.min(38,Math.max(9,r))}
