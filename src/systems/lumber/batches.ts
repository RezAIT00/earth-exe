import {
  DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4,
  PlaneGeometry, Quaternion, Sphere, Vector3,
  type BufferGeometry, type Group, type Material,
} from 'three'
import type { Context } from '../../core/types'
import { supportPoints } from '../debris/physics'
import { makePart, type Part } from './parts'
import { Piece, type Dynamics } from './dynamics'
import { contacts, perSection } from './contact'

export const limits:Record<Part,[number,number]>={
  stud:[112,36],sheet:[84,28],door:[9,4],sash:[18,6],porch:[10,4],truss:[11,5],
}
const mat=new Matrix4(),q=new Quaternion(),p=new Vector3(),scale=new Vector3()
const horizontal=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-Math.PI*.5)
const axis=new Vector3(0,0,1)

function stream(g:BufferGeometry,name:string,count:number,n:number) {
  const a=new InstancedBufferAttribute(new Float32Array(count*n),n).setUsage(DynamicDrawUsage)
  g.setAttribute(name,a)
  return a
}

function instance(root:Group,g:BufferGeometry,m:Material,count:number){
  const mesh=new InstancedMesh(g,m,count)
  mesh.name=g.name
  mesh.count=0
  mesh.boundingSphere=new Sphere()
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.raycast=()=>{}
  root.add(mesh)
  return mesh
}

function flush(mesh:InstancedMesh) {
  if(mesh.count===0)return
  mesh.instanceMatrix.needsUpdate=true
  mesh.computeBoundingSphere()
}

class Puff {
  p=new Vector3()
  v=new Vector3()
  char=0;age=0;life=0;size=0;turn=0
}

// One translucent batch contains horizontal contact shadows followed by
// wind-blown plaster dust. No separate shadow-map pass for tiny fragments.
export class Effects {
  mesh:InstancedMesh
  attrs:InstancedBufferAttribute
  private clouds:Puff[]
  private index=0
  private contacts=0
  private force=false
  private revision=-1
  private pending=false
  private capacity:number
  constructor(root:Group,material:Material,low:boolean){
    const g=new PlaneGeometry()
    g.name='lumber/contact'
    const count=low?16:48
    this.clouds=Array.from({length:count},()=>new Puff())
    const total=count+Object.values(limits).reduce((n,a)=>n+a[low?1:0],0)+(low?4:12)*perSection
    this.capacity=total-count
    this.mesh=instance(root,g,material,total)
    this.mesh.renderOrder=-1
    this.attrs=stream(g,'plume',total,3)
  }
  puff(at:Vector3,heat:number,force:number,r:()=>number) {
    const b=this.clouds[this.index]
    this.index=(this.index+1)%this.clouds.length
    b.p.copy(at)
    b.v.set((r()-.5)*2.4,.52+r(),(r()-.5)*2.4)
    b.char=heat
    b.age=0
    b.life=.62+r()*.89
    b.turn=r()*Math.PI*2
    b.size=(1.1+r()*1.38)*(.57+.38*force)
    this.force=true
  }
  step(dt:number,ctx:Context) {
    const wind=ctx.frame.wind
    for(const b of this.clouds)if(b.age<b.life){
      b.age+=dt
      b.v.x+=(wind.x*.42-b.v.x)*dt*1.42
      b.v.z+=(wind.y*.42-b.v.z)*dt*1.42
      b.p.addScaledVector(b.v,dt)
      this.force=true
    }
  }
  begin(){ this.contacts=0; this.force=true }
  contact(b:Piece) {
    if((b.state!=='rest'&&b.state!=='heap')||b.deck>b.ground+.045)return
    const i=this.contacts++
    const large=b.heavy
    const [x,z]=shadow[b.type]
    scale.set(b.size.x*x,b.size.z*z,1)
    p.set(b.p.x,b.ground+.006,b.p.z)
    q.copy(b.rotation).multiply(horizontal)
    this.mesh.setMatrixAt(i,mat.compose(p,q,scale))
    this.attrs.setXYZ(i,0,large?.84:.72,large?0:1)
  }
  draw(ctx:Context) {
    const shadows=contacts(ctx)
    if(!this.force&&!this.pending&&this.revision===shadows.revision)return
    this.revision=shadows.revision
    this.force=false
    this.pending=false
    let i=this.contacts
    for(const {data} of shadows.sections.values()){
      for(let j=0;j<data.length&&i<this.capacity;j+=7){
        p.fromArray(data,j)
        scale.set(data[j+3],data[j+4],1)
        q.setFromAxisAngle(axisY,data[j+5]).multiply(horizontal)
        this.mesh.setMatrixAt(i,mat.compose(p,q,scale))
        this.attrs.setXYZ(i++,0,data[j+6],0)
      }
    }
    for(const b of this.clouds)if(b.age<b.life){
      this.pending=true
      const t=b.age/b.life
      const w=b.size*(.24+Math.sqrt(t)*1.29)
      q.setFromAxisAngle(axis,b.turn+t*.45).premultiply(ctx.camera.quaternion)
      this.mesh.setMatrixAt(i,mat.compose(b.p,q,scale.set(w,w*.93,1)))
      this.attrs.setXYZ(i,1,.41*Math.min(1,.7+t*16)*(1-t)**1.72,b.char)
      i++
    }
    this.mesh.count=i
    this.attrs.needsUpdate=true
    flush(this.mesh)
  }
  reset(){
    this.index=this.contacts=this.mesh.count=0
    for(const p of this.clouds)p.life=0
    this.pending=this.force=false
    this.revision=-1
  }
  dispose(){this.mesh.geometry.dispose();this.mesh.dispose()}
}

const axisY=new Vector3(0,1,0)

const shadow:Record<Part,[number,number]>={
  door:[1.57,3.24],sash:[1.53,2.22],stud:[3.46,.36],sheet:[1.77,.89],
  truss:[5.87,4.67],porch:[5.07,4.19],
}

export class Batch {
  private mesh:InstancedMesh
  private palette:InstancedBufferAttribute
  private distress:InstancedBufferAttribute
  private source:InstancedBufferAttribute
  private points:Float32Array
  private pool:Piece[]
  private order:Piece[]=[]
  private cursor=0
  private count=0
  private radius:number
  private range:number
  private nearest=(a:Piece,b:Piece)=>a.p.distanceToSquared(this.eye)-b.p.distanceToSquared(this.eye)
  dirty=false

  constructor(root:Group,readonly part:Part,material:Material,low:boolean,private eye:Vector3){
    const max=limits[part][low?1:0],g=makePart(part,low)
    this.mesh=instance(root,g,material,max)
    this.mesh.receiveShadow=true
    this.palette=stream(g,'palette',max,4)
    this.distress=stream(g,'distress',max,4)
    this.source=stream(g,'ember',max,4)
    const pile=part==='porch'||part==='truss'
    this.radius=g.boundingSphere!.radius+g.boundingSphere!.center.length()
    this.range=(pile?(low?118:245):low?82:164)**2
    this.points=pile?new Float32Array(0):supportPoints(g)
    const size=pile?max*10:part==='door'||part==='sash'?max*3:max
    this.pool=Array.from({length:size},()=>new Piece(part,g.boundingBox!.min.y))
  }
  reserve(){
    const b=this.pool[this.cursor]
    this.cursor=(this.cursor+1)%this.pool.length
    if(this.count<this.pool.length)this.count++
    b.radius=this.radius
    this.dirty=true
    return b
  }
  release(id:number) {
    for(let i=0;i<this.count;i++) {
      const b=this.pool[i]
      if(b.slab?.id===id){b.state='empty';b.slab=undefined;this.dirty=true}
    }
  }
  step(dt:number,dynamics:Dynamics,tick:number) {
    for(let i=0;i<this.count;i++){
      const b=this.pool[i]
      if(b.state==='empty')continue
      const probe=(i+tick)%(b.state==='air'?4:14)===0
      if(dynamics.step(b,this.points,dt,probe))this.dirty=true
    }
  }
  draw(moved:boolean,fx:Effects) {
    const list=this.order
    if(moved||this.dirty){
      this.dirty=false
      list.length=0
      for(let i=0;i<this.count;i++) {
        const b=this.pool[i]
        if(b.state!=='empty'&&b.p.distanceToSquared(this.eye)<this.range)list.push(b)
      }
      const max=this.mesh.instanceMatrix.count
      if(list.length>max){list.sort(this.nearest);list.length=max}
      for(let i=0;i<list.length;i++){
        const b=list[i],h=b.house
        this.mesh.setMatrixAt(i,mat.compose(b.p,b.rotation,b.size))
        const door=b.type==='door'&&b.finish<0?h.trim:h.accent
        this.palette.setXYZW(i,h.paint,h.trim,door,h.shingles)
        this.distress.setXYZW(i,b.heat,b.finish,b.stain,b.wet)
        this.source.setXYZW(i,b.source.x,b.source.y,b.source.z,b.source.w)
      }
      this.mesh.count=list.length
      this.palette.needsUpdate=this.distress.needsUpdate=this.source.needsUpdate=true
      flush(this.mesh)
    }
    for(const b of list)fx.contact(b)
  }
  reset(){
    this.count=this.cursor=this.order.length=this.mesh.count=0
    this.dirty=false
  }
  dispose(){this.mesh.geometry.dispose();this.mesh.dispose()}
}
