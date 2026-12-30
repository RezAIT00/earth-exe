import * as T from 'three'
import type { Building, Section, XZ } from '../../core/types'
import { lerp } from '../../core/math'
import { circuit } from './illumination'
import { separation,type Joint } from './framing'
import { oval, rect, tau } from './sites'

export type Point=[number,number,number]
type Vertex=[number,number,number,number,number]
export type Finish={kind:number; rgb:T.Color; pane:number; floor:number; origin?:number}

// Material, panel spacing and storey pitch are independent of triangle size.
export const finish=(color:number,kind=0,pane=1,floor=1):Finish=>({rgb:new T.Color(color),kind,pane,floor})
export const steel=finish(0xb9c4c9,1), white=finish(0xe0dfd5,1), iron=finish(0x434951,1)
export const concrete=finish(0xaca592), slab=finish(0x736d62), soot=finish(0x3b3733)
export const gold=finish(0xb18e5b,1), copper=finish(0x5d796c,14), verdigris=finish(0x749182,14)
export const roofDeck=finish(0x807d74,15), lobby=finish(0x405664,16,1.6,3.7)
export const windowGlass=finish(0x446073,2,1.6,3.4), louver=finish(0x53636b,5,1.3,.31)
export const lamp=finish(0xff4d29,6), warm=finish(0xffdfa4,7)
const cut=finish(0x5e5953,8)

type Hinge={start:number;end:number;x:number;z:number;turn:number;openness:number}
function part() {
  return { hinges:[] as Hinge[], xyz:[] as number[], normals:[] as number[], palette:[] as number[], panels:[] as number[], indices:[] as number[], close:[] as number[] }
}
type Part=ReturnType<typeof part>
type Range={hinges:Hinge[];start:number;end:number; section:Section; matrix:T.Matrix4; sphere:T.Sphere; heat:number; loss:number; outage:boolean; hidden:boolean; lower:number; upper:number}

// Keep one pending range even if several simulation updates happen before
// the next draw (including the case where the tower is off camera).
function upload(attr:T.BufferAttribute, from:number, to:number) {
  const start=from*attr.itemSize,end=to*attr.itemSize
  const pending=attr.updateRanges[0]
  if(pending) {
    const last=Math.max(pending.start+pending.count,end)
    pending.start=Math.min(pending.start,start)
    pending.count=last-pending.start
  }else attr.addUpdateRange(start,end-start)
  attr.needsUpdate=true
}

function slice(poly:Vertex[], y:number, above:boolean) {
  const out:Vertex[]=[]
  for(let i=0,j=poly.length-1;i<poly.length;j=i++) {
    const a=poly[j], b=poly[i]
    if((a[1]-y)*(b[1]-y)<0){
      const t=(y-a[1])/(b[1]-a[1])
      out.push([lerp(a[0],b[0],t), y, lerp(a[2],b[2],t), lerp(a[3],b[3],t), lerp(a[4],b[4],t)])
    }
    if(above?b[1]>=y:b[1]<=y) out.push(b)
  }
  return out
}

// Emit convex faces in metres. Clip in rest space before indexing so a
// diagonal strut, glazing panel or spire always breaks at the physical cut.
export class Model {
  private parts:Part[]
  private joints:Joint[]=[]
  private c:number
  private s:number
  private close=false
  constructor(readonly b:Building, readonly high:boolean, readonly x:number, readonly z:number, angle:number, private lighting=b.landmark) {
    this.parts=b.sections.map(part)
    this.c=Math.cos(angle*Math.PI/180)
    this.s=Math.sin(angle*Math.PI/180)
  }

  // Fine trim shares all section ranges, transforms and materials with the
  // main structure. A suffix of the same index buffer is dropped at distance.
  detail(fn:()=>void) {
    const was=this.close
    this.close=true
    fn()
    this.close=was
  }

  // Record each half of a moving shade on its owner floor. The same
  // hinge may span a fracture plane. Both pieces retain the last pose
  // when power fails and follow their individual structural transforms.
  hinge(p:Point,turn:number,emit:()=>void){
    const start=this.parts.map(q=>q.xyz.length/3)
    emit()
    const x=this.x+p[0]*this.c-p[2]*this.s,z=this.z+p[0]*this.s+p[2]*this.c
    this.parts.forEach((q,i)=>{
      const end=q.xyz.length/3
      if(end>start[i])q.hinges.push({start:start[i],end,x,z,turn,openness:0})
    })
  }

  face(p:Point[], f:Finish, us?:number[], vs?:number[]) {
    const n=p.length
    let min=Infinity,max=-Infinity, nx=0,ny=0,nz=0
    for(let i=0,j=n-1;i<n;j=i++) {
      const a=p[j], b=p[i]
      nx+=(a[1]-b[1])*(a[2]+b[2])
      ny+=(a[2]-b[2])*(a[0]+b[0])
      nz+=(a[0]-b[0])*(a[1]+b[1])
      min=Math.min(min,b[1]); max=Math.max(max,b[1])
    }
    const len=Math.hypot(nx,ny,nz)
    if(len<1e-7) return
    nx/=len;ny/=len;nz/=len
    const wx=this.c*nx-this.s*nz, wz=this.s*nx+this.c*nz
    const verts:Vertex[]=p.map(([x,y,z],i)=>[x,y,z,(us?us[i]:Math.abs(ny)>.98?x:nx*z-nz*x)/f.pane,((vs?vs[i]:Math.abs(ny)>.98?z:y)-(f.origin??0))/f.floor])
    for(let k=0;k<this.parts.length;k++){
      const {y0,y1}=this.b.sections[k]
      if(y0>max) break
      if(y1<min) continue
      if(min===max) {
        if((min===y0 && ny>0 && k>0) || (max===y1 && ny<=0 && k<this.parts.length-1)) continue
      } else if(y0>=max || y1<=min) continue
      const q=this.parts[k]
      let polygon=verts
      if(min<y0) polygon=slice(polygon,y0,true)
      if(max>y1) polygon=slice(polygon,y1,false)
      if(polygon.length<3) continue
      const start=q.xyz.length/3
      let prev=polygon[polygon.length-1]
      for(const pt of polygon){
        const [x,y,z,u,v]=pt
        // On an antiprism the length of every other edge goes to zero.
        if(x===prev[0] && y===prev[1] && z===prev[2]) continue
        prev=pt
        q.xyz.push(this.x+x*this.c-z*this.s,y,this.z+x*this.s+z*this.c)
        q.normals.push(wx,ny,wz)
        q.palette.push(f.rgb.r,f.rgb.g,f.rgb.b)
        q.panels.push(u,v,f.kind,this.b.id+1)
      }
      const indices=this.close?q.close:q.indices
      for(let i=start+2;i<q.xyz.length/3;i++){
        if(polygon!==verts){
          // Clipping a curved surface extremely close to a section break can
          // leave a sub-millimetre sliver. Test in the actual GPU precision.
          const a=3*start,b=3*(i-1),c=3*i,p=q.xyz
          const x=Math.fround(p[a]),y=Math.fround(p[a+1]),z=Math.fround(p[a+2])
          const dx=Math.fround(p[b])-x,dy=Math.fround(p[b+1])-y,dz=Math.fround(p[b+2])-z
          const ex=Math.fround(p[c])-x,ey=Math.fround(p[c+1])-y,ez=Math.fround(p[c+2])-z
          const twiceArea=wx*(dy*ez-dz*ey)+ny*(dz*ex-dx*ez)+wz*(dx*ey-dy*ex)
          const edge2=Math.max(dx*dx+dy*dy+dz*dz,ex*ex+ey*ey+ez*ez)
          if(twiceArea<1e-6||twiceArea*twiceArea<edge2*4e-8)continue
        }
        indices.push(start,i-1,i)
      }
    }
  }

  cap(p:XZ[], y:number, f:Finish, up=true) {
    const v:Point[]=p.map(([x,z])=>[x,y,z])
    this.face(up?v.reverse():v,f)
  }

  // Clockwise plans when seen from overhead, north at the top.
  loft(lo:XZ[], hi:XZ[], y0:number, y1:number, f:Finish, top:Finish|null=slab, bottom:Finish|null=null, closed=true) {
    let u=0
    for(let i=0;i<lo.length;i++){
      const j=(i+1)%lo.length
      const [a,b]=lo[i], [c,d]=lo[j], [e,g]=hi[i], [h,k]=hi[j]
      const width=Math.hypot(c-a,d-b), width2=Math.hypot(h-e,k-g)
      const l=lo.length<=8?-width*.5:u, l2=lo.length<=8?-width2*.5:u
      const fit=f.kind===3||f.kind===4
      const bays=Math.max(1,Math.round(width/f.pane))
      const floors=Math.max(1,Math.round((y1-y0)/f.floor))
      const pitch=(y1-y0)/floors
      const panel=fit?{...f,pane:1,floor:pitch,origin:y0-pitch*Math.round(y0/f.floor)}:f
      this.face([[a,y0,b],[e,y1,g],[h,y1,k],[c,y0,d]],panel,fit?[0,0,bays,bays]:[l,l2,l2+width2,l+width])
      u+=width
    }
    if(top) this.cap(hi,y1,top)
    if(bottom) this.cap(lo,y0,bottom,false)
    if(!closed) return
    // Exposed aggregate end grain when separated. Inset these caps by 2 cm
    // so adjoining floors can rotate independently without z-fighting.
    for(const s of this.b.sections) {
      const y=s.y1
      if(y>y0+.025 && y<y1-.025){
        const t=(y-y0)/(y1-y0)
        const ring:XZ[]=lo.map(([a,b],i)=>[lerp(a,hi[i][0],t),lerp(b,hi[i][1],t)])
        this.cap(ring,y-.02,cut)
        this.cap(ring,y+.02,cut,false)
        // Record true, load-bearing floor contours. Small mullion and plant
        // boxes can cross this plane too, but have no internal structure.
        this.joint(s,ring)
      }
    }
  }

  // Open gridshells can meet at a load-bearing hoop without a solid slab.
  joint(s:Section,ring:XZ[],minimum=158) {
    const top=this.b.sections[s.index+1]
    if(!top||this.close)return
    let area=0
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      area+=ring[j][0]*ring[i][1]-ring[j][1]*ring[i][0]
    }
    if(Math.abs(area)<=minimum*2)return
    this.joints.push({bottom:s,top,open:0,seed:this.b.seed^Math.imul(this.joints.length+1,0x9ac7),
      ring:ring.map(([x,z]):XZ=>[this.x+x*this.c-z*this.s,this.z+x*this.s+z*this.c])})
  }

  box(x:number,z:number,w:number,d:number,y0:number,y1:number,f:Finish,top:Finish=f,bottom:Finish|null=null) {
    const p=rect(w,d,x,z)
    this.loft(p,p,y0,y1,f,top,bottom)
  }

  drum(x:number,z:number,r:number,y0:number,y1:number,f:Finish,n=12,r2=r,top:Finish|null=f,bottom:Finish|null=null) {
    const p=oval(r,r,n,x,z)
    this.loft(p,r===r2?p:oval(r2,r2,n,x,z),y0,y1,f,top,bottom)
  }

  // Rectangular structural sections with actual depth, including tilted ribs.
  beam(a:Point,b:Point,width:number,f:Finish,depth=width,endWidth=width,ends=true) {
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2], len=Math.hypot(x,y,z)
    if(len<.0001) return
    const d=Math.hypot(x,z), u=d?z/d:1, v=d?-x/d:0
    const make=(p:Point,w:number,sign:number,k:number):Point=>[
      p[0]+(u*w*sign+y*v/len*depth*k)*.5,
      p[1]+(z*u-x*v)/len*depth*k*.5,
      p[2]+(v*w*sign-y*u/len*depth*k)*.5
    ]
    const ring=(p:Point,w:number)=>[make(p,w,1,1),make(p,w,-1,1),make(p,w,-1,-1),make(p,w,1,-1)]
    const l=ring(a,width), h=ring(b,endWidth)
    for(let i=0;i<4;i++) {
      const j=(i+1)%4
      this.face([l[i],l[j],h[j],h[i]],f)
    }
    if(ends){this.face(l.reverse(),f);this.face(h,f)}
  }

  // End faces at welded joints would be buried in the adjoining members.
  strut(a:Point,b:Point,width:number,f:Finish,depth=width,endWidth=width) {
    this.beam(a,b,width,f,depth,endWidth,false)
  }

  rim(p:XZ[],y:number,h:number,f:Finish,thickness:number) {
    for(let i=0;i<p.length;i++){
      const a=p[i], b=p[(i+1)%p.length]
      this.strut([a[0],y,a[1]],[b[0],y,b[1]],thickness,f,h)
    }
  }

  // A flanged tubular ring with an open centre.
  ring(x:number,z:number,r:number,width:number,y:number,h:number,n:number,f:Finish) {
    const outer=oval(r,r,n,x,z),inner=oval(r-width,r-width,n,x,z)
    this.loft(outer,outer,y,y+h,f,null,null,false)
    if(this.high){
      const inside=inner.slice().reverse()
      this.loft(inside,inside,y,y+h,f,null,null,false)
    }
    for(let i=0;i<n;i++) {
      const j=(i+1)%n
      this.face([at(outer[j],y+h),at(outer[i],y+h),at(inner[i],y+h),at(inner[j],y+h)],f)
      if(this.high) this.face([at(outer[i],y),at(outer[j],y),at(inner[j],y),at(inner[i],y)],slab)
    }
  }

  build(material:T.MeshStandardMaterial) {
    const geom=new T.BufferGeometry()
    let count=0, indexCount=0
    let detailCount=0
    for(const p of this.parts){ count+=p.xyz.length/3;indexCount+=p.indices.length;detailCount+=p.close.length }
    const xyz=new Float32Array(count*3), normal=new Float32Array(count*3)
    const color=new Float32Array(count*3), panel=new Float32Array(count*4)
    const flags=new Uint8Array(count*3),split=new Uint8Array(count*3)
    // Pack the local lighting basis in signed 1/32 metre increments.
    const fixture=new Int16Array(count*4),style=circuit(this.lighting)
    const index=count>65535?new Uint32Array(indexCount+detailCount):new Uint16Array(indexCount+detailCount)
    const ranges:Range[]=[]
    let offset=0, k=0, fine=indexCount
    this.parts.forEach((p,i)=>{
      xyz.set(p.xyz,offset*3); normal.set(p.normals,offset*3)
      color.set(p.palette,offset*3);panel.set(p.panels,offset*4)
      for(const ind of p.indices) index[k++]=ind+offset
      for(const ind of p.close) index[fine++]=ind+offset
      const end=offset+p.xyz.length/3
      const sphere=new T.Box3().setFromArray(p.xyz).getBoundingSphere(new T.Sphere())
      const s=this.b.sections[i]
      for(let m=offset;m<end;m++){
        const x=xyz[m*3]-this.x,z=xyz[m*3+2]-this.z
        split[m*3]=Math.round(255*Math.max(0,Math.min(1,(xyz[m*3+1]-s.y0)/Math.max(.1,s.y1-s.y0))))
        fixture[m*4]=Math.round(32*(x*this.c+z*this.s))
        fixture[m*4+1]=Math.round(32*xyz[m*3+1])
        fixture[m*4+2]=Math.round(32*(z*this.c-x*this.s))
        fixture[m*4+3]=style
      }
      for(const h of p.hinges){h.start+=offset;h.end+=offset}
      if(p.hinges.length)sphere.radius+=4
      ranges.push({hinges:p.hinges,start:offset,end,section:s,matrix:new T.Matrix4(),sphere,heat:0,loss:0,outage:false,hidden:false,lower:0,upper:0})
      offset=end
    })
    this.parts=[]
    const position=new T.BufferAttribute(xyz.slice(),3).setUsage(T.DynamicDrawUsage)
    const normals=new T.BufferAttribute(normal.slice(),3).setUsage(T.DynamicDrawUsage)
    geom.setAttribute('fixture',new T.BufferAttribute(fixture,4))
    const state=new T.BufferAttribute(flags,3,true).setUsage(T.DynamicDrawUsage)
    geom.setAttribute('position',position)
    geom.setAttribute('normal',normals)
    geom.setAttribute('color',new T.BufferAttribute(color,3))
    geom.setAttribute('panels',new T.BufferAttribute(panel,4))
    geom.setAttribute('wear',state)
    const tears=new T.BufferAttribute(split,3,true).setUsage(T.DynamicDrawUsage)
    geom.setAttribute('cutaway',tears)
    geom.setIndex(new T.BufferAttribute(index,1))
    geom.computeBoundingSphere()
    const mesh=new T.Mesh(geom,material)
    mesh.name=this.b.name ?? this.b.landmark ?? 'Landmark'
    mesh.userData.buildingId=this.b.id
    mesh.userData.shellCount=indexCount
    mesh.receiveShadow=mesh.castShadow=true
    const normalMatrix=new T.Matrix3(), movedSphere=new T.Sphere()
    // CPU transforms only dirty slices. The pick buffer, shadow pass, and
    // raycaster see exactly the same vertices as the colour pass.
    const {b,high,joints}=this
    const reach=(high?310:148)+Math.max(b.w,b.d)*.5
    const pivot=new T.Matrix4()
    function transform(start:number,end:number,matrix:T.Matrix4,hidden:boolean){
      const e=matrix.elements, out=position.array, nrm=normals.array
      const nm=normalMatrix.getNormalMatrix(matrix).elements
      for(let k=start*3;k<end*3;k+=3) {
        const a=xyz[k], b=xyz[k+1], c=xyz[k+2]
        out[k]=hidden?0:a*e[0]+b*e[4]+c*e[8]+e[12]
        out[k+1]=hidden?0:a*e[1]+b*e[5]+c*e[9]+e[13]
        out[k+2]=hidden?0:a*e[2]+b*e[6]+c*e[10]+e[14]
        const u=normal[k], v=normal[k+1], w=normal[k+2]
        nrm[k]=u*nm[0]+v*nm[3]+w*nm[6]
        nrm[k+1]=u*nm[1]+v*nm[4]+w*nm[7]
        nrm[k+2]=u*nm[2]+v*nm[5]+w*nm[8]
      }
    }
    function update(camera?:T.Vector3,daylight=1) {
      if(detailCount){
        const near=!camera||((camera.x-b.x)**2+(camera.z-b.z)**2+Math.max(0,camera.y-b.height)**2)<reach**2
        geom.setDrawRange(0,near&&!b.collapsed?index.length:indexCount)
      }
      let moveStart=count, moveEnd=0, wearStart=count, wearEnd=0, visible=false
      let splitStart=count,splitEnd=0
      // Independent power risers follow the structure from the ground up.
      // Breaking a section cuts its own service and everything above it.
      let outage=false
      for(const r of ranges){
        const s=r.section, hidden=s.phase==='gone'
        outage=outage||s.phase!=='intact'
        if(!hidden) visible=true
        const moved=(!hidden && !r.matrix.equals(s.matrix)) || r.hidden!==hidden
        if(moved) {
          transform(r.start,r.end,s.matrix,hidden)
          r.hidden=hidden; r.matrix.copy(s.matrix)
          moveStart=Math.min(moveStart,r.start);moveEnd=r.end
        }
        if(!hidden&&r.hinges.length){
          const requested=Math.round(255*T.MathUtils.smoothstep(1-daylight,.14,.81))/255
          for(const h of r.hinges){
            if(!moved&&(outage||h.openness===requested))continue
            if(!outage)h.openness=requested
            pivot.makeRotationY(h.turn*h.openness)
            const e=pivot.elements
            pivot.setPosition(h.x-h.x*e[0]-h.z*e[8],0,h.z-h.x*e[2]-h.z*e[10])
            transform(h.start,h.end,pivot.premultiply(s.matrix),false)
            moveStart=Math.min(moveStart,h.start);moveEnd=Math.max(moveEnd,h.end)
          }
        }
        const lower=Math.round(255*separation(s,b.sections[s.index-1],b.x,s.y0,b.z))
        const upper=Math.round(255*separation(s,b.sections[s.index+1],b.x,s.y1,b.z))
        if(lower!==r.lower||upper!==r.upper){
          for(let i=r.start*3;i<r.end*3;i+=3){split[i+1]=lower;split[i+2]=upper}
          r.lower=lower;r.upper=upper
          splitStart=Math.min(splitStart,r.start);splitEnd=r.end
        }
        const heat=Math.round(255*s.heat), loss=Math.round(255*(1-s.integrity))
        if(heat!==r.heat || loss!==r.loss || outage!==r.outage) {
          for(let i=r.start*3;i<r.end*3;i+=3){flags[i]=loss;flags[i+1]=heat;flags[i+2]=outage?255:0}
          r.loss=loss;r.heat=heat;r.outage=outage
          wearStart=Math.min(wearStart,r.start);wearEnd=r.end
        }
      }
      if(splitEnd>splitStart){
        upload(tears,splitStart,splitEnd)
        for(const j of joints)j.open=Math.max(ranges[j.bottom.index].upper,ranges[j.top.index].lower)/255
      }
      mesh.visible=visible
      if(moveEnd>moveStart){
        upload(position,moveStart,moveEnd)
        upload(normals,moveStart,moveEnd)
        const bounds=geom.boundingSphere!.makeEmpty()
        for(const r of ranges) if(!r.hidden) bounds.union(movedSphere.copy(r.sphere).applyMatrix4(r.matrix))
        geom.boundingBox=null
      }
      if(wearEnd>wearStart) upload(state,wearStart,wearEnd)
    }
    return {mesh,update,joints}
  }
}

export function at(p:XZ,y:number):Point { return [p[0],y,p[1]] }
export function polar(r:number, i:number, n:number, y:number, x=0, z=0):Point {
  return [x+r*Math.cos(tau*i/n),y,z+r*Math.sin(tau*i/n)]
}
