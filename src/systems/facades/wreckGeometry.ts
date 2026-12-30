import earcut from 'earcut'
import { signedArea } from '../../core/city'
import { clamp, rng } from '../../core/math'
import type { Building, Section, XZ } from '../../core/types'
import { moduleSize, ring } from './geometry'

// A vertex is four floats. The final float is exact through section 65535
// and carries the owner, finish and a small face-to-face value variation.
export const Finish = { slab:0, edge:1, cavity:2, steel:3, skin:4, glass:5, rust:6, plaster:7 } as const
export const coreTriangles = 448
export const distantTriangles = 120
export type Layer='core'|'detail'|'distant'
type P = [number, number, number]
type Plate = { upper:P[], lower:P[], cells:number[] }
const offset = (a:P, x:number, y:number, z:number):P => [a[0]+x,a[1]+y,a[2]+z]
const mix = (a:P,b:P,t:number):P => [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
const span = (a:XZ,b:XZ) => Math.hypot(a[0]-b[0],a[1]-b[1])

class Writer {
  cursor:number
  constructor(readonly data:Float32Array,start:number,readonly end:number,readonly section:number){
    this.cursor=start
  }
  room(triangles:number){return this.cursor+12*triangles<=this.end}
  tri(a:P,b:P,c:P,finish:number,tone:number){
    const tag=this.section*256+finish*16+clamp(Math.floor(tone*16),0,15)
    this.point(a,tag)
    this.point(b,tag)
    this.point(c,tag)
  }
  private point(p:P,tag:number){
    this.data[this.cursor++]=p[0]
    this.data[this.cursor++]=p[1]
    this.data[this.cursor++]=p[2]
    this.data[this.cursor++]=tag
  }
  quad(a:P,b:P,c:P,d:P,finish:number,tone:number){
    this.tri(a,b,c,finish,tone)
    this.tri(c,d,a,finish,tone)
  }
  // Two perpendicular webs retain their silhouette from below and at grazing angles.
  bar(a:P,b:P,r:number,finish:number,tone:number){
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2]
    const length=Math.hypot(dx,dy,dz)
    if(length<.001)return
    const horizontal=Math.hypot(dx,dz)
    const x=horizontal>.0001?r*dz/horizontal:r,z=horizontal>.0001?-r*dx/horizontal:0
    this.web(a,b,x,0,z,finish,tone)
    this.web(a,b,dy*z/length,(dz*x-dx*z)/length,-dy*x/length,finish,tone*.7)
  }
  private web(a:P,b:P,x:number,y:number,z:number,finish:number,tone:number){
    this.quad(offset(a,x,y,z),offset(b,x,y,z),offset(b,-x,-y,-z),offset(a,-x,-y,-z),finish,tone)
  }
}

// Preserve concave returns. On survey outlines with many redundant points
// simplify only shallow corners. Very intricate plans keep the original shell.
function perimeter(source:XZ[],distant:boolean){
  const plan=ring(source)
  if(plan.length<3||plan.length>128)return
  const area=signedArea(plan)
  if(area<6)return
  let removed=0
  while(plan.length>(distant?8:14)){
    let best=Infinity,index=-1
    for(let i=0;i<plan.length;i++){
      const a=plan[(i+plan.length-1)%plan.length],b=plan[i],c=plan[(i+1)%plan.length]
      const value=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))
      if(value<best){best=value;index=i}
    }
    removed+=best*.5
    if(removed>area*.19)return
    plan.splice(index,1)
  }
  const center:XZ=[0,0]
  let length=0
  for(let i=0;i<plan.length;i++){
    center[0]+=plan[i][0]/plan.length
    center[1]+=plan[i][1]/plan.length
    length+=span(plan[i],plan[(i+1)%plan.length])
  }
  // Radial cuts are safe only when every edge can see the common centre.
  const radial=plan.every(([x,z],i)=>{
    const [u,v]=plan[(i+1)%plan.length]
    return (u-x)*(center[1]-z)-(v-z)*(center[0]-x)>.01
  })
  const corners=new Set(plan)
  const samples=distant?8:clamp(Math.ceil(length/4),9,16)
  while(plan.length<samples){
    let longest=0,index=0
    for(let i=0;i<plan.length;i++){
      const d=span(plan[i],plan[(i+1)%plan.length])
      if(d>longest){longest=d;index=i}
    }
    const a=plan[index],b=plan[(index+1)%plan.length]
    plan.splice(index+1,0,[(a[0]+b[0])*.5,(a[1]+b[1])*.5])
  }
  return {plan,center,corners,radial}
}

function plates(b:Building,s:Section,distant:boolean){
  const boundary=perimeter(s.plan??b.outline,distant)
  if(!boundary)return
  const {plan,center,corners,radial}=boundary,n=plan.length
  const random=rng(b.seed^Math.imul(15485863,s.id))
  const height=s.y1-s.y0
  if(height<.6)return
  const levels=clamp(Math.round(height/moduleSize(b).level),1,distant?2:3)
  const pitch=height/levels
  const depth=Math.min(pitch*.19,Math.max(.38,pitch*.14))
  const breakAt=random()*n
  const layers:Plate[]=[]
  for(let k=0;k<=levels;k++){
    const upper:P[]=[],lower:P[]=[],flat:number[]=[]
    const top=k===levels,base=k===0
    for(let i=0;i<n;i++){
      const p=plan[i],prev=plan[(i+n-1)%n],next=plan[(i+1)%n]
      const dx=next[0]-prev[0],dz=next[1]-prev[1]
      const width=Math.max(.01,Math.hypot(dx,dz))
      // One side of the upper diaphragm peels back, leaving the next
      // landing visible. Preserve the bottom contact corners for the solver.
      const lobe=Math.max(0,Math.cos((i-breakAt+k*.47)*2*Math.PI/n))
      let x=p[0],z=p[1]
      if(radial){
        const bite=base&&corners.has(p)?0:(.016+random()**2*.2+lobe*(top ? .51 : .17))
        x+=(center[0]-x)*bite
        z+=(center[1]-z)*bite
      }else if(!corners.has(p)){
        const bite=Math.min(1.25,width*.14)*(.1+random()*.84)
        x-=dz*bite/width
        z+=dx*bite/width
      }
      const thickness=depth*(.67+random()*.74)
      const drop=(.09*random()+lobe*lobe*(top ? .32 : .17))*pitch
      const y=base?s.y0+thickness:top?s.y1-drop:s.y0+k*pitch+depth*.62-drop
      upper.push([x,y,z])
      lower.push([x,base?s.y0:y-thickness,z])
      flat.push(x,z)
    }
    const cells=earcut(flat)
    if(cells.length!==3*(n-2))return
    layers.push({upper,lower,cells})
  }
  return layers
}

// Project a partition foot back onto the triangulated, sagging floor.
// A short return can be shallower than the recess. Use the lip in that case.
function seat(layer:Plate,ceiling:boolean,i:number,j:number,t:number,recess:number){
  const {cells}=layer,skin=ceiling?layer.lower:layer.upper
  const l=skin[i],r=skin[j],p=mix(l,r,t)
  const length=Math.max(.01,Math.hypot(l[0]-r[0],l[2]-r[2]))
  const x=p[0]+(l[2]-r[2])*recess/length,z=p[2]+(r[0]-l[0])*recess/length
  for(let k=0;k<cells.length;k+=3){
    const a=skin[cells[k]],b=skin[cells[k+1]],c=skin[cells[k+2]]
    const u=b[0]-a[0],v=b[2]-a[2],h=c[0]-a[0],w=c[2]-a[2]
    const det=u*w-h*v
    if(Math.abs(det)<1e-6)continue
    const s=((x-a[0])*w-(z-a[2])*h)/det
    const q=((z-a[2])*u-(x-a[0])*v)/det
    if(s>=0&&q>=0&&s+q<=1){
      return [x,a[1]+s*(b[1]-a[1])+q*(c[1]-a[1]),z] as P
    }
  }
  return p
}

function structure(out:Writer,layers:Plate[],random:()=>number,glazed:boolean,distant:boolean){
  const n=layers[0].upper.length,last=layers.length-1
  for(const {upper,lower,cells} of layers){
    for(let i=0;i<cells.length;i+=3){
      const a=cells[i],b=cells[i+1],c=cells[i+2]
      out.tri(upper[c],upper[b],upper[a],Finish.slab,.41+.18*random())
      out.tri(lower[a],lower[b],lower[c],Finish.slab,.08)
    }
    for(let i=0;i<n;i++){
      const j=(i+1)%n
      out.quad(lower[i],upper[i],upper[j],lower[j],Finish.edge,random())
    }
  }
  if(distant){
    // Three octagonal plates and two strips per edge, at most 116 faces.
    for(let i=0;i<n;i++){
      const j=(i+1)%n
      const a=layers[0].upper[i],b=layers[0].upper[j]
      const c=layers[last].lower[j],d=layers[last].lower[i]
      out.quad(a,mix(a,b,.09),mix(d,c,.065),d,Finish.edge,random())
      const skin=glazed&&random()<.38?Finish.glass:Finish.cavity
      out.quad(mix(a,b,.18),mix(a,b,.93),mix(c,b,random()*.41),mix(d,c,.21+random()*.34),skin,random())
    }
    return
  }
  // Maximum 240 slab triangles + 16 * 12 structural triangles. Staggered
  // omissions open up real views through the wreck in all three passes.
  for(let i=0;i<n;i++){
    const j=(i+1)%n
    const a=layers[0].upper[i],b=layers[0].upper[j]
    const d=layers[last].lower[i]
    const width=Math.max(.01,Math.hypot(b[0]-a[0],b[2]-a[2]))
    for(let k=0;k<last;k++){
      if(random()<.22)continue
      const recess=Math.min(4.6,width*.56)*(.48+random()*.52)
      const left=.03+random()*.18,right=.8+random()*.17
      out.quad(seat(layers[k],false,i,j,left,recess),seat(layers[k],false,i,j,right,recess),
               seat(layers[k+1],true,i,j,right,recess),seat(layers[k+1],true,i,j,left,recess),
               Finish.cavity,random())
    }
    const metal=random()>.41?Finish.steel:Finish.edge
    out.bar(a,d,.16+random()*.24,metal,random())
    if(random()<.58){
      const k=Math.floor(random()*last)
      const l=layers[k].upper[i],r=layers[k].upper[j],u=layers[k+1].lower[i],v=layers[k+1].lower[j]
      const face=glazed&&random()<.67?Finish.glass:Finish.skin
      const tear=mix(r,v,.13+random()*.76)
      out.quad(l,r,tear,mix(l,u,.33+random()*.67),face,random())
    }
  }
  for(let i=0;i<n&&out.room(4);i++){
    if(random()<.65){
      const root=layers[last].upper[i]
      out.bar(root,offset(root,random()*3-1.5,.45+random()*2.8,random()*3-1.5),.05+random()*.16,Finish.rust,random())
    }
  }
}

// Extra close-up fragments are generated from exactly the same slab joints.
// Every free end has an anchor on a surviving floor, including overhead glass.
function fragments(out:Writer,layers:Plate[],random:()=>number,glazed:boolean){
  const n=layers[0].upper.length,last=layers.length-1
  for(let i=0;i<n&&out.room(25);i++){
    const j=(i+1)%n
    const {upper}=layers[last]
    const a=upper[i],b=upper[j],bend=offset(mix(a,b,.36),random()-.5,random()*2.4+.18,random()-.5)
    out.bar(a,bend,.12,Finish.steel,random())
    out.bar(bend,mix(b,upper[(j+1)%n],random()*.55),.11,Finish.rust,random())
    // Small overhanging clusters of bent reinforcement.
    const k=Math.floor(random()*last)+1
    const l=layers[k].lower[i],r=layers[k].lower[j]
    const dx=r[0]-l[0],dz=r[2]-l[2],len=Math.max(.01,Math.hypot(dx,dz))
    const x=dz/len,z=-dx/len
    for(let h=0;h<2;h++){
      const root=mix(l,r,.34+.22*h),tip=offset(root,x*.64,-random()*.42,z*.64)
      out.bar(root,tip,.034,Finish.rust,random())
      out.bar(tip,offset(tip,x*.38+random()-.5,-.29-random()*1.63,z*.38),.031,Finish.rust,random())
    }
    out.tri(l,r,offset(mix(l,r,random()),x*.3,-random()*.75-.16,z*.3),Finish.edge,random())
  }
  // Rotate the starting edge between floors so short budgets still cover
  // multiple street frontages. Break the flat lips into overhanging wedges.
  const start=Math.floor(random()*n)
  for(let step=0;step<last*n;step++){
    const k=step%last
    const i=(start+Math.floor(step/last)+k*Math.floor(n/last))%n
    const j=(i+1)%n
    if(!out.room(28))return
    const a=layers[k].upper[i],b=layers[k].upper[j]
    const d=layers[k+1].lower[i],c=layers[k+1].lower[j]
    const dx=c[0]-d[0],dz=c[2]-d[2],len=Math.max(.01,Math.hypot(dx,dz))
    const r=Math.min(.83,len*.21)*(.49+random())
    const upper=layers[k+1].upper
    const frac=.06+.18*random(),tip=offset(mix(d,c,.3+random()*.41),dz*r/len,-random()*.68,-dx*r/len)
    const l=mix(d,c,frac),u=mix(upper[i],upper[j],frac)
    const v=mix(upper[i],upper[j],.78),w=mix(d,c,.78)
    out.tri(l,u,tip,Finish.edge,.39)
    out.tri(u,v,tip,Finish.slab,.62)
    out.tri(v,w,tip,Finish.edge,.46)
    out.tri(w,l,tip,Finish.edge,.19)
    const left=random()*.55,right=left+Math.min(.39,(1.2+random()*2.4)/len)
    const p=mix(d,c,left),q=mix(d,c,right)
    const end=offset(mix(p,mix(a,b,left),.48+random()*.49),random()-.5,0,random()-.5)
    out.bar(p,end,.068,Finish.steel,random())
    out.bar(p,q,.096,Finish.plaster,random())
    const material=glazed&&random()<.72?Finish.glass:Finish.plaster
    const tooth=mix(mix(p,q,.18+.5*random()),end,.09+random()*.61)
    out.tri(p,q,tooth,material,random())
    out.tri(p,tooth,end,material,random())
    out.tri(q,mix(q,c,.38),mix(q,b,.17+random()*.37),Finish.glass,random())
    if(random()>.4)out.bar(mix(a,b,right),mix(d,c,right),.19,Finish.steel,random())
    if(random()>.46){
      const t=offset(mix(a,d,.61),random()*2-1,0,random()*2-1)
      out.bar(a,t,.11,Finish.rust,random())
      out.bar(t,q,.11,Finish.steel,random())
    }
  }
}

/** Returns the live float count, or zero to leave the existing shell in use. */
export function buildWreck(data:Float32Array,start:number,triangles:number,b:Building,s:Section,layer:Layer='core'){
  const distant=layer==='distant'
  if(s.id>65535||(layer==='core'&&triangles<coreTriangles)||(distant&&triangles<distantTriangles))return 0
  const layers=plates(b,s,distant)
  if(!layers)return 0
  const out=new Writer(data,start,start+triangles*12,s.id)
  const random=rng(b.seed^Math.imul(s.id,73856093)^0xfa57c)
  const glazed=b.style===0||b.style===4||b.style===6
  if(layer==='detail')fragments(out,layers,random,glazed)
  else structure(out,layers,random,glazed,distant)
  return out.cursor-start
}
