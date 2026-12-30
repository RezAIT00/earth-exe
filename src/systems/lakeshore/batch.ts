import * as T from 'three'
import type { Body } from './motion'
import { tau } from './sites'

export type P=[number,number,number]
export const raw=0,paint=1,metal=2,cloth=3,plastic=4
export const plus=(p:P,x:number,y:number,z:number):P=>[p[0]+x,p[1]+y,p[2]+z]
const along=(p:P,v:T.Vector3,t:number):P=>[p[0]+v.x*t,p[1]+v.y*t,p[2]+v.z*t]
interface Piece {b:Body; start:number; end:number; i0:number; i1:number; distance:number;visible:boolean}

// Local vertices stay immutable. Only pieces affected by a hit need their
// world positions uploaded again. Rebuild the visible index list after travel.
export class Builder {
  pos:number[]=[];rgb:number[]=[];uv:number[]=[];finish:number[]=[];index:number[]=[]
  parts:Piece[]=[]
  private paint=new T.Color()
  private accent=.5
  constructor(readonly low:boolean){}
  begin(b:Body,distance:number){
    this.close()
    this.parts.push({b,start:this.pos.length,end:this.pos.length,i0:this.index.length,i1:this.index.length,distance,visible:false})
    this.accent=((b.id*7)%10+.5)/10
  }
  close(){
    const p=this.parts[this.parts.length-1]
    if(p){p.end=this.pos.length;p.i1=this.index.length}
  }
  panel(a:P,b:P,c:P,d:P,col:number,kind=paint,u=1,v=1,sway=0,baseSway=0){
    const at=this.pos.length/3
    this.pos.push(...a,...b,...c)
    if(c!==d)this.pos.push(...d)
    const color=this.paint.setHex(col)
    for(let i=0;i<(c===d?3:4);i++){
      this.rgb.push(color.r,color.g,color.b)
      this.finish.push(kind,i>1?sway:baseSway)
    }
    const start=kind>=5?0:this.accent
    this.uv.push(start,0,start+u,0,start+u,v)
    if(c!==d)this.uv.push(start,v)
    this.index.push(at,at+1,at+2)
    if(c!==d)this.index.push(at,at+2,at+3)
  }
  private cap(points:P[],color:number,kind:number,flip:boolean){
    const at=this.pos.length/3
    const tint=this.paint.setHex(color)
    for(let i=0;i<points.length;i++){
      this.pos.push(...points[i])
      this.rgb.push(tint.r,tint.g,tint.b)
      this.finish.push(kind,0)
      this.uv.push(this.accent+.064*Math.cos(i*tau/points.length),.052*Math.sin(i*tau/points.length))
      if(i<2)continue
      if(flip)this.index.push(at,at+i,at+i-1)
      else this.index.push(at,at+i-1,at+i)
    }
  }
  box(x:number,y:number,z:number,w:number,h:number,l:number,col:number,kind=paint){
    this.beam([x,y,z-l*.5],[x,y,z+l*.5],w,h,col,kind)
  }
  beam(a:P,b:P,w:number,h:number,col:number,kind=paint,bevel=false){
    const t=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2])
    const len=t.length()
    if(len<.00001)return
    t.normalize()
    const u=Math.abs(t.y)>.98?new T.Vector3(1,0,0):new T.Vector3(0,1,0).cross(t).normalize()
    const v=new T.Vector3().crossVectors(t,u).normalize()
    const hw=w*.5,hh=h*.5,r=bevel&&!this.low?Math.min(.013,w*.121,h*.121):0
    const corners=r?[[-hw+r,-hh],[hw-r,-hh],[hw,-hh+r],[hw,hh-r],[hw-r,hh],[-hw+r,hh],[-hw,hh-r],[-hw,-hh+r]]:
      [[-hw,-hh],[hw,-hh],[hw,hh],[-hw,hh]]
    const cap=(p:P)=>corners.map(([x,y])=>along(along(p,u,x),v,y))
    const c=cap(a),d=cap(b)
    for(let i=0,j=c.length-1;i<c.length;j=i++){
      this.panel(c[j],c[i],d[i],d[j],col,kind,.47*Math.hypot(corners[i][0]-corners[j][0],corners[i][1]-corners[j][1]),len*.48)
    }
    this.cap(c,col,kind,true)
    this.cap(d,col,kind,false)
  }
  tube(a:P,b:P,r:number,col:number,kind=metal,n=this.low?5:8,top=r,caps=true){
    const t=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2])
    const len=t.length()
    if(len<1e-6)return
    t.normalize()
    const u=new T.Vector3(Math.abs(t.y)>.98?1:0,Math.abs(t.y)>.98?0:1,0).cross(t).normalize()
    const v=new T.Vector3().crossVectors(t,u)
    const ring=(p:P,k:number,s:number)=>along(along(p,u,Math.cos(k*tau/n)*s),v,Math.sin(k*tau/n)*s)
    let A=ring(a,0,r),B=ring(b,0,top)
    const start:P[]=[],end:P[]=[]
    for(let i=1;i<=n;i++){
      const C=ring(a,i,r),D=ring(b,i,top)
      this.panel(A,C,D,B,col,kind,r*Math.PI/n,len*.45)
      if(caps){start.push(A);end.push(B)}
      A=C;B=D
    }
    if(caps){this.cap(start,col,kind,true);this.cap(end,col,kind,false)}
  }
  bake(name:string,material:T.Material,shadow=true){
    this.close()
    const g=new T.BufferGeometry()
    const local=new T.Float32BufferAttribute(this.pos,3)
    g.setAttribute('position',local)
    const color=new Uint8Array(this.rgb.length)
    for(let i=0;i<color.length;i++)color[i]=Math.round(this.rgb[i]*255)
    g.setAttribute('color',new T.BufferAttribute(color,3,true))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    const finish=new Uint8Array(this.finish.length)
    for(let i=0;i<finish.length;i+=2){finish[i]=this.finish[i]*50;finish[i+1]=Math.round(this.finish[i+1]*255)}
    g.setAttribute('surfaceCode',new T.BufferAttribute(finish,2,true))
    g.setIndex(this.index)
    g.computeVertexNormals()
    const normals=g.getAttribute('normal') as T.BufferAttribute
    const loc=local.clone().setUsage(T.DynamicDrawUsage)
    const norm=normals.clone().setUsage(T.DynamicDrawUsage)
    g.setAttribute('position',loc)
    g.setAttribute('normal',norm)
    const ids=g.index!.array.slice()
    g.index!.setUsage(T.DynamicDrawUsage)
    const parts=this.parts
    const mesh=new T.Mesh(g,material)
    mesh.name='Lakeshore | '+name
    mesh.castShadow=shadow;mesh.receiveShadow=true
    mesh.visible=false
    g.setDrawRange(0,0)
    mesh.frustumCulled=false
    mesh.raycast=()=>{}
    function transform(item:Piece){
      const a=local.array,b=loc.array,c=normals.array,d=norm.array
      const m=item.b.pose.elements
      for(let i=item.start;i<item.end;i+=3){
        const x=a[i],y=a[i+1],z=a[i+2],nx=c[i],ny=c[i+1],nz=c[i+2]
        b[i]=m[0]*x+m[4]*y+m[8]*z+m[12]
        b[i+1]=m[1]*x+m[5]*y+m[9]*z+m[13]
        b[i+2]=m[2]*x+m[6]*y+m[10]*z+m[14]
        d[i]=m[0]*nx+m[4]*ny+m[8]*nz
        d[i+1]=m[1]*nx+m[5]*ny+m[9]*nz
        d[i+2]=m[2]*nx+m[6]*ny+m[10]*nz
      }
    }
    for(const item of parts)transform(item)
    const prior=new T.Vector3(Infinity,0,0)
    const position=new T.Vector3()
    function update(camera:T.Vector3){
      const moved=prior.distanceToSquared(camera)>1.96
      let changed=false
      let start=Infinity,end=0
      if(moved)prior.copy(camera)
      for(const item of parts){
        if(!moved&&!item.b.dirty)continue
        const active=!item.b.removed&&(shadow||item.b.standing)&&position.setFromMatrixPosition(item.b.pose).distanceToSquared(camera)<item.distance**2
        if(item.visible!==active){item.visible=active;changed=true}
        if(item.b.dirty&&!item.b.removed){
          transform(item)
          start=Math.min(start,item.start)
          end=item.end
        }
      }
      if(end>start)for(const buffer of [loc,norm]){
        buffer.addUpdateRange(start,end-start)
        buffer.needsUpdate=true
      }
      if(!changed)return
      let n=0
      for(const item of parts)if(item.visible){
        g.index!.array.set(ids.subarray(item.i0,item.i1),n)
        n+=item.i1-item.i0
      }
      mesh.visible=n>0
      g.setDrawRange(0,n)
      g.index!.clearUpdateRanges()
      if(n>0){g.index!.addUpdateRange(0,n);g.index!.needsUpdate=true}
    }
    this.pos.length=this.rgb.length=this.finish.length=this.uv.length=this.index.length=0
    return {mesh,update,dispose(){g.dispose()}}
  }
}
