import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three'
import { bounds, containsArea } from '../../../core/city'
import { rng, saturate } from '../../../core/math'
import type { Context, Disaster } from '../../../core/types'
import { bed } from './pulse'

const tau=2*Math.PI
const soil=0, aggregate=1, asphalt=2, iron=3, split=4

// Positions are local metres, UVs follow the run of a face in metres.
class Batch {
  p:number[]=[]
  uv:number[]=[]
  tint:number[]=[]
  kind:number[]=[]
  idx:number[]=[]
  color=new Color()
  point(x:number,y:number,z:number,u:number,v:number,hex:number,value:number,kind:number){
    const c=this.color.setHex(hex)
    this.p.push(x,y,z)
    this.uv.push(u,v)
    this.tint.push(c.r*value,c.g*value,c.b*value)
    this.kind.push(kind)
    return this.kind.length-1
  }
  quad(a:number,b:number,c:number,d:number){this.idx.push(a,b,c,a,c,d)}
  finish(){
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(this.p,3))
    g.setAttribute('uv',new Float32BufferAttribute(this.uv,2))
    g.setAttribute('color',new Float32BufferAttribute(this.tint,3))
    g.setAttribute('substrate',new Float32BufferAttribute(this.kind,1))
    g.setIndex(this.idx)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}

// Radial setback, depth, lithology and occlusion. Paired close rows form
// undercuts and ledges. Adjacent rock beds share the same warped boundary.
const beds=[
  [1.004, -.001, 0x5f5b56, .84],
  [ .988,  .002, 0x797674, .88],
  [ .989,  .008, 0x9c9385, .96],
  [1.013,  .014, 0x463426, .48],
  [1.018,  .039, 0x654329, .63],
  [1.005,  .075, 0xa27350, .93],
  [ .987,  .095, 0x896347, .88],
  [ .991,  .106, 0x785036, .93],
  [1.022,  .115, 0x49342a, .50],
  [1.018,  .168, 0x78563f, .82],
  [ .998,  .197, 0x98775b, .84],
  [ .981,  .217, 0x907662, .83],
  [1.007,  .229, 0x644733, .52],
  [1.015,  .286, 0x75594b, .81],
  [1.002,  .319, 0x8c7865, 1.04],
  [ .989,  .336, 0x797269, .90],
  [1.013,  .350, 0x443731, .61],
  [1.025,  .401, 0x614b40, .84],
  [1.011,  .458, 0x796255, .72],
  [1,      .470, 0x493c33, .52],
]

export function excavation(seed:number,radius:number,low:boolean){
  const b=new Batch(),rand=rng(seed^0x71d6)
  const n=low?80:168, phase=rand()*tau, ring=beds.length
  // A sheared face per column, with a few deeply recessed joints running
  // across several strata. Repeat column zero exactly at the U seam.
  for(let i=0;i<=n;i++){
    const a=tau*(i+(i===0||i===n?0:.53*(rand()-.5)))/n
    const c=Math.cos(a),s=Math.sin(a)
    const fold=.019*Math.sin(4*a+phase)+.013*Math.sin(9*a-phase)+.009*Math.sin(19*a)+.01*(rand()-.5)
    const joint=rand()**8, ridge=.016*Math.cos(11*a-phase)+.02*(rand()-.5)+.037*joint
    // Let successive beds pinch out and fracture at different angles.
    // Keep the mouth and contact with the supporting floor fixed.
    const diagonal=.061*Math.sin(2*a+phase)+.029*Math.cos(6*a-phase)
    const scarp=.064*Math.sin(3*a+1.71*phase)+.032*Math.cos(8*a+.26)
    const tone=(.74+.49*rand())*(1-.62*joint)
    for(let k=0;k<ring;k++){
      const [base,depth,color,ao]=beds[k]
      const w=Math.max(0,Math.min(1,depth*15,(.47-depth)*10))
      const jag=k===1||k===2 ? -.016*rand() : 0
      const d=Math.max(0,Math.min(1,depth/.47))
      const wrinkle=Math.sin(Math.PI*d)
      const seam=.025*Math.sin(23*a+k*.52)+.017*Math.cos(8*a+k*.83-phase)
      const r=radius*(base+jag+w*(ridge+.025*(rand()-.5)+seam)+wrinkle*scarp)
      const y=-radius*(depth+fold*w*.78+wrinkle*(diagonal+.021*Math.sin(7*a+3.1*d)))
      const j=b.point(i===n?b.p[k*3]:r*c,i===n?b.p[k*3+1]:y,i===n?b.p[k*3+2]:r*s,
        radius*a,y,color,ao*tone*(.88+.22*rand()),k<=2?aggregate:soil)
      if(i&&k)b.quad(j-ring-1,j-ring,j,j-1)
    }
  }
  // The bed joins the exact bottom vertices of the wall, with a separate
  // planar UV chart. Extra rings add variation without moving the support.
  let inner=b.point(0,bed(radius,0),0,0,0,0x746156,.84,soil)
  for(const q of [.25,.55,.8,.94,1]){
    const start=b.kind.length
    for(let i=0;i<n;i++){
      const j=3*(i*ring+ring-1),x=b.p[j]*q,z=b.p[j+2]*q
      const ao=q===1?.36:q===.94?.68:1
      b.point(x,bed(radius,radius*q),z,x,z,q<.8?0x756354:0x8d715c,ao*(.65+.49*rand()),soil)
      const k=(i+1)%n
      if(inner===start-1)b.idx.push(inner,start+k,start+i)
      else b.quad(inner+i,inner+k,start+k,start+i)
    }
    inner=start
  }
  return b.finish()
}

type Rand=()=>number
type Point=[number,number,number]

// Sawn asphalt skin, exposed pale binder, darker broken soffit. Each slab
// has a chipped polygon on top and a different fracture line beneath.
function slab(b:Batch,outline:Point[],t:number,rand:Rand,pavement:number){
  const n=outline.length
  let x0=0,z0=0
  for(const [x,,z] of outline){x0+=x/n;z0+=z/n}
  const under=outline.map(([x,y,z]):Point=>{
    const k=.81+rand()*.22
    return [x0+k*(x-x0),y-t*(.72+.47*rand()),z0+k*(z-z0)]
  })
  for(const points of [outline,under]){
    const base=b.kind.length,top=points===outline
    for(const [x,y,z] of points)b.point(x,y,z,x,z,top?pavement:0x5a4435,.84+.19*rand(),top?asphalt:soil)
    for(let j=2;j<n;j++)b.idx.push(base,base+(top?j-1:j),base+(top?j:j-1))
  }
  for(let i=0;i<n;i++){
    const j=(i+1)%n, a=b.kind.length
    for(const k of [i,j]){
      const [x,y,z]=outline[k],[u,v,w]=under[k]
      const dist=k===i?0:Math.hypot(x-outline[i][0],z-outline[i][2])
      b.point(x,y,z,dist,0,0x45413c,1,aggregate)
      b.point(x,y-.21*t,z,dist,-.21*t,0x76706a,1,aggregate)
      b.point(x,y-.24*t,z,dist,-.24*t,0xc8bca6,1,aggregate)
      b.point(u,v,w,dist,-t,0x85715e,.57+.34*rand(),aggregate)
    }
    for(let row=0;row<3;row++)b.quad(a+row,a+row+1,a+row+5,a+row+4)
  }
}

export function shard(){
  const b=new Batch()
  slab(b,[[-.65,.5,-.96],[-1,.5,-.48],[-.81,.5,.96],[.17,.5,.74],
    [.61,.5,.93],[1,.5,-.35],[.46,.5,-.87]],1,rng(57039),0xaba79f)
  return b.finish()
}

// Tubes follow short bent polylines with open bores, oxidised end faces
// and reinforcing bands. Continue their roots behind the soil face.
function tube(b:Batch,path:Vector3[],r:number,color:number,sides:number,hollow=false){
  const tangent=new Vector3(),right=new Vector3(),up=new Vector3(),p=new Vector3()
  let run=0,prev=-1
  function ring(center:Vector3,size:number,hex:number,value:number){
    const start=b.kind.length
    for(let i=0;i<=sides;i++){
      const a=i*tau/sides
      p.copy(center).addScaledVector(right,size*Math.cos(a)).addScaledVector(up,size*Math.sin(a))
      b.point(p.x,p.y,p.z,a*r,run,hex,value,iron)
      if(prev>=0&&i)b.quad(prev+i-1,start+i-1,start+i,prev+i)
    }
    prev=start
  }
  for(let i=0;i<path.length;i++){
    const a=path[Math.max(0,i-1)],z=path[Math.min(path.length-1,i+1)]
    tangent.subVectors(z,a).normalize()
    right.set(-tangent.z,0,tangent.x).normalize()
    up.crossVectors(right,tangent)
    if(i)run+=a.distanceTo(path[i])
    ring(path[i],r,color,1)
  }
  if(hollow){
    const tip=path[path.length-1]
    ring(tip,r*.81,0xcd9160,1)
    run+=r*2.3
    ring(tip.clone().addScaledVector(tangent,-2.3*r),r*.81,0x211a15,.25)
    for(let i=1;i<sides-1;i++)b.idx.push(prev,prev+i,prev+i+1)
  }
}

function utilities(b:Batch,R:number,rand:Rand,low:boolean){
  const n=low?7:12
  for(let i=0;i<n;i++){
    const a=tau*(i+.72*rand())/n,c=Math.cos(a),s=Math.sin(a)
    const point=(inset:number,y:number,side:number)=>new Vector3(c*(R-inset)-side*s,y,s*(R-inset)+side*c)
    const wide=i%3===0,r=wide?.36+.28*rand():.13+.14*rand()
    const y=-1.35-r*3.3-rand()*2.7, reach=R*(.075+.104*rand()), skew=(rand()-.5)*reach
    const color=[0x8e4c2d,0x626e6b,0x896048,0x4c5656][i%4]
    const root=point(-.11*R,y,0),elbow=point(reach*.51,y-.23,skew*.45)
    const end=point(reach,y-.3-reach*(.1+rand()*.65),skew)
    tube(b,[root,elbow,end],r,color,low?7:12,true)
    const d=end.clone().sub(elbow).normalize()
    for(const inset of [1.04,1.52]){
      const p=end.clone().addScaledVector(d,-r*inset)
      tube(b,[p,p.clone().addScaledVector(d,-.19*r)],r*1.19,0x97806c,low?7:12)
    }
    // A utility trench often contains several conduits plus torn cables.
    for(let k=0;k<(low?1:3);k++){
      const side=r*2+.21*k, drop=(2+rand()*8),len=reach*(.43+.57*rand())
      tube(b,[point(-.09*R,y+.21,side),point(len*.48,y,side+skew*.31),
        point(len*.75,y-drop*.31,side+skew*.66),point(len*.94,y-drop*.67,skew+side),
        point(len,y-drop,side+skew+.21)],k===0?.107:.049,k===0?0xb97432:0x35312c,5)
    }
  }
}

// Fixed splinters left hanging from the final rim. They become visible as
// the wall uncovers them. Joining the root above grade hides the cut edge.
export function crown(seed:number,R:number,low:boolean){
  const b=new Batch(),rand=rng(seed^0xd54cb)
  utilities(b,R,rand,low)
  const count=low?44:81
  let left=0
  for(let i=0;i<count;i++){
    const right=tau*(i+1+(i===count-1?0:.64*(rand()-.5)))/count
    const a=(left+right)*.5
    const width=R*(right-left)*.48,deep=R*(.014+.082*rand()**1.6)
    const tilt=.07+(i%6===0?1.04:.42)*rand(),t=.32+rand()*.6
    const c=Math.cos(a),s=Math.sin(a)
    const place=(reach:number,side:number,y:number):Point=>[(R-reach)*c-side*s,y,(R-reach)*s+side*c]
    const pt=(f:number,w:number)=>place(f*deep,w*width,.17-Math.max(0,f)*deep*tilt+.1*(rand()-.5))
    slab(b,[pt(-.2,-1),pt(.61,-.95),pt(.98,-.42),pt(.74,.13),pt(1.13,.62),pt(.42,.97),pt(-.17,1)],
      t,rand,rand()<.34?0x98948c:0x63605d)
    if(i%3===0)for(let k=0;k<(low?2:5);k++){
      const side=width*(.31+.084*k),y=-t*.36-tilt*deep
      const run=deep+1.1+1.8*rand()
      tube(b,[new Vector3(...place(deep*.53,side,y+tilt*deep*.46)),new Vector3(...place(deep,side,y)),
        new Vector3(...place(run,side+.15,y-rand()*1.6)),new Vector3(...place(run+.21,side-.05,y-1.9*rand()))],
        .037,0x844225,low?3:5)
    }
    left=right
  }
  return b.finish()
}

// Resolve the street and raised sidewalk levels once at fracture vertices.
// The road selection is local, even in districts with many thousands of ways.
function streetGrade(ctx:Context,d:Disaster){
  const map=ctx.city.map,reach=1.27*d.radius
  const segments:{x:number;z:number;dx:number;dz:number;inv:number;half2:number;edge2:number}[]=[]
  for(const road of map.roads){
    const half=road.width*.5,limit=reach+half+4
    for(let i=1;i<road.path.length;i++){
      const [x,z]=road.path[i-1],[u,v]=road.path[i]
      if(Math.min(x,u)>d.x+limit||Math.max(x,u)<d.x-limit||
        Math.min(z,v)>d.z+limit||Math.max(z,v)<d.z-limit)continue
      const dx=u-x,dz=v-z
      const foot=/^(pedestrian|footway|path|cycleway|sidewalk|walkway|steps|trail)$/.test(road.kind)
      const margin=foot?0:road.parkway?3.34:Math.min(3.6,.8+road.width*.18)
      segments.push({x,z,dx,dz,inv:1/Math.max(.0001,dx*dx+dz*dz),half2:foot?0:half*half,edge2:(half+margin)**2})
    }
  }
  const lawns=map.id==='evanston'
  const raised=lawns?[]:map.areas.filter(a=>{
    if(a.kind!=='park'&&a.kind!=='plaza')return false
    const b=bounds(a.outline)
    return b.x1<=d.x+reach&&b.x2>=d.x-reach&&b.z1<=d.z+reach&&b.z2>=d.z-reach
  })
  return (px:number,pz:number)=>{
    const x=px+d.x,z=pz+d.z
    const natural=ctx.soilHeight?.(x,z)
    if(natural!==undefined)return natural
    let walk=false
    for(const s of segments){
      const u=x-s.x,v=z-s.z,t=saturate((u*s.dx+v*s.dz)*s.inv)
      const r=(u-s.dx*t)**2+(v-s.dz*t)**2
      if(r<s.half2)return .025
      if(r<s.edge2)walk=true
    }
    if(lawns)return .18
    if(walk)return .16
    for(const area of raised)if(containsArea(x,z,area))return .16
    return 0
  }
}

// Irregular branching tensile cracks ahead of the active face. The material
// clips the back of each ribbon at the exact current opening.
export function fissures(ctx:Context,d:Disaster,low:boolean){
  const {seed,radius:R}=d,grade=streetGrade(ctx,d)
  const b=new Batch(),rand=rng(seed^0xc4ab),count=low?13:27
  function line(x:number,z:number,a:number,length:number,width:number,branch:boolean){
    const n=Math.ceil(length/(low?2.45:1.53)),step=length/n
    let last=-1
    for(let i=0;i<=n;i++){
      const direction=a+(rand()-.5)*1.23
      if(i){x+=step*Math.cos(direction);z+=step*Math.sin(direction)}
      const w=width*(.41+rand()*.93)*(1-i/n)**.54
      const sx=w*Math.sin(direction),sz=-w*Math.cos(direction)
      const y=grade(x,z)+.014
      const j=b.point(x+sx,y,z+sz,x,z,0x31271f,1,split)
      b.point(x-sx,y,z-sz,x,z,0x161513,1,split)
      if(i)b.quad(last,last+1,j+1,j)
      last=j
      if(branch&&i>0&&i<n*.9&&rand()<.108)
        line(x,z,a+(rand()<.5?1:-1)*(.56+.55*rand()),R*(.065+.16*rand()),width*.47,false)
    }
  }
  for(let i=0;i<count;i++){
    const a=tau*(i+rand())/count,r=rand()**2*.89*R
    line(Math.cos(a)*r,Math.sin(a)*r,a+(rand()-.5)*.77,R*(1.19+.26*rand())-r,.066+.117*rand(),true)
  }
  return b.finish()
}
