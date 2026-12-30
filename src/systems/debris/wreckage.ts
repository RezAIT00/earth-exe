import { Euler, Vector3 } from 'three'
import { clamp, rng } from '../../core/math'
import { Aggregate, Steel, Timber, Window } from './finish'
import { girder, type Point } from './models'
import { Structure } from './structure'

const tau = Math.PI*2
const dust = [0x908e86,0xc4bcac,0xa9a398,0x747673,0xac9c8b,0x816b5d]
const oxides = [0x755042,0x7c6659,0x83665d,0x635953]
const glazing = [0x638997,0x3b6572,0x7d999e,0x3f565f]

// Dimensions in metres. Each prototype is built once, including its internal
// contact shading. All its materials go through the same instanced draw.
class Salvage extends Structure {
  private tmp = new Vector3()
  private euler = new Euler(0,0,0,'YXZ')

  // Vertical intersection at construction time. Small fragments sit on
  // the broken concrete or fall into its gaps, never on a virtual cone.
  shelf(x:number,z:number,end:number) {
    const v=this.xyz
    let height=0
    for(let i=0;i<end;i+=9){
      const u=v[i+3]-v[i], w=v[i+5]-v[i+2]
      const a=v[i+6]-v[i], b=v[i+8]-v[i+2]
      const det=u*b-w*a
      if(det>-.00001)continue // projected top faces wind clockwise in XZ
      const dx=x-v[i], dz=z-v[i+2]
      const l=(dx*b-dz*a)/det,m=(dz*u-dx*w)/det
      if(l<0||m<0||l+m>1)continue
      height=Math.max(height,v[i+1]*(1-l-m)+v[i+4]*l+v[i+7]*m)
    }
    return height
  }

  pose(from:number, x:number,y:number,z:number, yaw:number, roll:number, pitch:number,
    sx=1,sy=1,sz=1) {
    const v = this.xyz
    this.euler.set(pitch,yaw,roll,'YXZ')
    for (let i=from; i<v.length; i+=3) {
      const p = this.tmp.set(v[i]*sx,v[i+1]*sy,v[i+2]*sz).applyEuler(this.euler)
      v[i]=x+p.x; v[i+1]=y+p.y; v[i+2]=z+p.z
    }
  }

  // Torn precast floor pieces. Preserve the cast upper plane, relieve the
  // underside, and cut a different profile through the exposed aggregate.
  slab(length:number, depth:number, height:number, tint:number, scale=1) {
    const r=this.r, a:Point[]=[], shoulder:Point[]=[], cap:Point[]=[]
    const profile = [[-1,-.68],[-.93,.6],[-.72,1],[.43,1],[.87,.77],[.68,.57],
      [1,.31],[.88,-.03],[.95,-.33],[.58,-1],[-.67,-1]]
    for (const [px,pz] of profile) {
      const x=length*.5*px*(.91+.13*r()), z=depth*.5*pz*(.85+.23*r())
      const cut=(.005+.095*r())*scale
      const y=height*(.38+.15*r())
      a.push([x*(.79+.23*r()),-height*(.38+.31*r()),z*(.75+.29*r())])
      shoulder.push([x,y-height*(.12+.34*r()),z])
      cap.push([x*(1-cut),height*.5,z*(1-cut)])
    }
    this.finishId=Aggregate
    this.join(a,shoulder,0xc6b9a6,.88,false,.35)
    this.join(shoulder,cap,0xfff7ea,1.11,false,.2)
    this.cap(a,[0,-height*.47,0],0x8a817e,.64,true)
    this.cap(cap,[0,height*.5,0],tint,1.07,false,true)
  }

  chip(x:number,y:number,z:number,width:number,height:number,depth:number, tint:number, glass=false, grounded=false) {
    const a=this.r()*tau, count=glass ? 3 : 4
    const ring:Point[]=[]
    for (let i=0;i<count;i++) {
      const theta=a+(i+.24*this.r())*tau/count
      ring.push([x+width*Math.cos(theta),y+height*(this.r()*.43-(grounded?.48:0)),z-depth*Math.sin(theta)])
    }
    this.finishId=glass ? Window : Aggregate
    if (!glass && (width>.33||grounded)) {
      const cap:Point[]=ring.map(([px,,pz],j)=>[x+(px-x)*(.48+.42*this.r())+width*.12,
        y+height*(.62+.21*(j%2)+this.r()*.23),z+(pz-z)*(.51+.39*this.r())])
      this.join(ring,cap,tint,.72,false,.24)
      this.face(cap[0],cap[1],cap[2],tint,1.03)
      this.face(cap[2],cap[3],cap[0],tint,1.09)
    } else this.cap(ring,[x+width*.26,y+height,z-depth*.23],tint,.85+.55*this.r())
    if(grounded&&!glass){
      this.face(ring[2],ring[1],ring[0],tint,.42)
      this.face(ring[0],ring[3],ring[2],tint,.47)
    }else this.cap(ring,[x,y-height*.79,z],tint,.49,true)
  }

  // A continuous pipe or bar. Parallel transport the plane of each ring
  // around the elbow. The broken service pipes have a lip and dark bore.
  tube(path: Point[], radius: number, tint: number, sides=5, open=false) {
    let last:Point[]=[]
    const across = new Vector3(0,1,0), rise = new Vector3(), dir=new Vector3()
    this.finishId=Steel
    for (let i=0;i<path.length;i++) {
      const a=path[Math.max(0,i-1)], b=path[Math.min(path.length-1,i+1)], p=path[i]
      dir.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize()
      if (Math.abs(across.dot(dir))>.979) across.set(0,0,1)
      rise.crossVectors(dir,across).normalize()
      across.crossVectors(rise,dir).normalize()
      const rim:Point[]=[]
      for(let j=0;j<sides;j++){
        const c=Math.cos(tau*j/sides)*radius, s=Math.sin(tau*j/sides)*radius
        rim.push([p[0]+across.x*c+rise.x*s,p[1]+across.y*c+rise.y*s,p[2]+across.z*c+rise.z*s])
      }
      if (i) this.join(last,rim,tint,.92,true,.26)
      else this.cap(rim,p,tint,.68,true)
      if(i===path.length-1){
        if(open) {
          const inner:Point[]=rim.map(([x,y,z])=>[.86*x+.14*p[0],.86*y+.14*p[1],.86*z+.14*p[2]])
          const tail:Point[]=inner.map(([x,y,z])=>[x-dir.x*radius*1.88,y-dir.y*radius*1.88,z-dir.z*radius*1.88])
          this.join(rim,inner,0xf3d3aa,1.38,true)
          this.join(inner,tail,0x514036,.67,true)
          this.cap(tail,[p[0]-dir.x*radius*2,p[1]-dir.y*radius*2,p[2]-dir.z*radius*2],0x201c19,.28)
        } else this.cap(rim,p,0xf4d3b8,1.17)
      }
      last=rim
    }
  }

  rail(x:number,y:number,length:number,height:number,tint:number,angle=0) {
    const from=this.xyz.length, u=length*.5, v=height*.5
    const ring:Point[]=[[-u,-v,-.05],[u,-v,-.05],[u,v,-.05],[-u,v,-.05]]
    const top:Point[]=ring.map(([a,b])=>[a,b,.05])
    this.finishId=Steel
    this.join(ring,top,tint,.89,true,.45)
    this.cap(ring,[0,0,-.05],tint,.53,true)
    this.cap(top,[0,0,.05],tint,1.3)
    this.pose(from,x,y,0,0,angle,0)
  }

  // A bay of buckled aluminium, retaining only islands of laminated glass.
  frame(low:boolean) {
    const r=this.r, frameTint=r()>.48 ? 0xa6a699 : 0x5b5c5a
    this.rail(0,0,3.24,.103,frameTint)
    this.rail(-1.55,.85,1.78,.085,frameTint,1.54)
    this.rail(.044,.94,1.95,.083,frameTint,1.48)
    this.rail(1.56,.65,1.35,.08,frameTint,1.63)
    this.rail(-.31,1.79,2.5,.08,frameTint,.082)
    if(!low) this.rail(.44,.77,2.25,.048,0x939393,-.16)
    for (const x of [-1.51,.02]) {
      const pane:Point[]=[[x,.04,.0],[x+1.48,.04,0],[x+1.46,.68+r()*.36,0],
        [x+1.15,.45,.009],[x+.94,.63,.004],[x+.67,.29,0],[x+.31,.94,0],[x+.23,.72,0],[x+.048,1.47,0]]
      this.finishId=Window
      const center:Point=[x+.72,.13,0]
      this.cap(pane,center,glazing[Math.floor(r()*glazing.length)],.96)
      const edge:Point[]=pane.map(([x,y,z])=>[x+.007,y+.019,z-.011])
      this.cap(edge,[center[0]+.007,center[1]+.019,-.011],0x4f7e8c,.82,true)
      this.join(edge,pane,0xb1e0e1,1.75)
    }
  }

  fracturedFloor(low:boolean) {
    this.slab(3.9,1.76,.36,0xede5d7)
    const r=this.r
    // Rebar courses torn off at varying lengths, one still tied across.
    for(let j=0;j<(low?4:7);j++) {
      const z=j*(low?.37:.218)-.68, y=r()*.08
      const bend=.25+r()*.93
      this.tube([[.94,y,z],[1.87,y,z],[2.22,y+.12,z+.08],[2.36+r()*.33,y+bend,z+.24-r()*.48]],
        .024+r()*.011,oxides[j%4],low?4:6)
    }
    this.tube([[2.07,.07,-.82],[2.15,.08,-.31],[2.13,.13,.42],[2.01,.17,.86]],.019,0x886658)
  }

  utilities(low:boolean) {
    const r=this.r
    for(let j=0;j<(low?2:3);j++) {
      const z=.38*j-.38
      this.tube([[-2.9,-.55,z],[-2,-.23,z],[-.4,.09,z],[.82,.17,z],
        [1.29,.42,z-.17],[2+r(),.57+r()*.51,z-.3+r()*.18]],
        j===0?.166:j===1?.108:.076,[0xa09381,0x98664b,0x79807d][j],low?7:10,true)
    }
    // Loose cable sag and an open mechanical clamp.
    this.tube([[-1.6,-.08,-.57],[-.63,.19,-.52],[.3,.52,-.39],[.91,.64,-.52],
      [1.38,.45,-.86],[1.7,.11,-1],[1.75,-.52,-1.22]],.037,0x302b27)
    this.tube([[-.95,-.26,-.67],[-.96,.11,-.67],[-.96,.23,-.48],[-.96,.19,.39],[-.96,-.36,.56]],.044,0xb6b6b1)
  }

  beam(low:boolean) {
    const from=this.xyz.length
    girder(this,low)
    this.pose(from,0,0,0,0,0,0,6.56,.62,.38)
    this.rail(-1.8,.13,.41,.57,0x86756c)
    if(!low)for(const x of [-1.96,-1.68])for(const y of [-.03,.23])
      this.tube([[x,y,0],[x,y,.128]],.049,0xb7a99b,6)
    this.tube([[-2.95,-.1,.24],[-1.27,-.35,.26],[.32,-.18,.32],[2.2,-.43,.4],[2.8,-1.58,.42]],.024,0x865d44)
  }
}

export function bank(low:boolean) {
  // One set of cuts has two poses, from a nearly flat stack to
  // a bay folded back on itself. Use Three's instanced morph support so
  // the depth and colour passes always get the same silhouette.
  const shape=bankShape(low,false), folded=bankShape(low,true)
  shape.morphAttributes.position=[folded.attributes.position]
  shape.morphAttributes.normal=[folded.attributes.normal]
  shape.computeBoundingSphere()
  folded.dispose()
  return shape
}

function bankShape(low:boolean,folded:boolean) {
  const r=rng(739), g=new Salvage(r)
  // Crushed fill above the last intact floor. Both wedges rest in it, one
  // sliding down the face and the other pried back against the column.
  g.crushed(10.3,7.15,1.32)
  let from=g.xyz.length
  g.deck(7.38,4.48,.47)
  if(folded)g.pose(from,.37,.61,.51,-.71,-.43,.38,.81,1,.96)
  else g.pose(from,.86,.68,0,.13,.26,.31)
  from=g.xyz.length
  g.deck(5.46,3.51,.37)
  if(folded)g.pose(from,1.29,1.44,-.64,-.16,.65,-1.08,.93,1,.98)
  else g.pose(from,-1.28,1.33,-.22,.69,-.41,-.28)
  const column:Point=folded?[-1.07,1.03,1.15]:[-2.17,2.81,-.19]
  g.member([-2.83,-.46,-.65],column,.49,.53,Aggregate,0xb5ab9a,.76)
  g.member(folded?[-3.61,1.59,1.39]:[-3.82,.06,2.39],folded?[2.94,.03,2.61]:[3.26,1.06,2.51],.166,.27,Steel,0x4b4c4a,.45)
  g.member(column,folded?[3.74,1.97,.82]:[2.79,.21,.36],.146,.23,Steel,0x947269,.39)
  if(!low){
    from=g.xyz.length
    g.sheet(4.89,2.54,0xa29787)
    if(folded)g.pose(from,-1.12,1.19,1.36,.32,.54,.72)
    else g.pose(from,.26,.58,1.55,-.47,-.26,.19)
    g.member([-.52,.37,-2.29],[.78,2.15,-2.73],.2,.26,Aggregate,0xa29488,.4)
    // Partition ribs splayed open across a missing wall.
    for(let i=0;i<3;i++){
      const x=-1.77+i*.62
      g.member([x,.13,-1.36],folded?[x+1.12,.92+i*.18,-2.61]:[x-.39,2.42-.56*i,-1.07],
        .081,.133,Steel,i?0x6b5c53:0xb5aca1,.33)
    }
  }else{
    g.member([-1.26,.07,2.51],[-.78,2.21,1.83],.146,.165,Steel,0x989a94)
  }
  const support=g.xyz.length
  for(let i=0;i<(low?0:4);i++){
    const angle=i*2.4, d=1.18+2.56*r(), w=.19+.51*r()**2
    const x=Math.cos(angle)*d, z=Math.sin(angle)*d*.7
    g.chip(x,g.shelf(x,z,support)-.05,z,w,.14+w*.69,w*(.46+r()*.55),dust[i%6])
  }
  // Longitudinal bars extend past the sheared column. Their roots
  // follow the jagged break in both shapes and the stirrup is bent open.
  const [x,y,z]=column
  if(low){
    g.tube([[x,y-.24,z],[x+.13,y+.68,z-.16]],.039,0x805338,3)
  }else{
    g.tube([[x-.12,y-.32,z-.14],[x-.15,y+.39,z-.18],[x-.42,y+.82,z-.14]],.033,0x805338,3)
    g.tube([[x+.11,y-.29,z+.13],[x+.15,y+.41,z+.14],[x+.41,y+.55,z+.31]],.029,0x925e45,3)
    g.tube([[x-.19,y+.28,z-.16],[x+.25,y+.39,z+.16]],.024,0x664738,3)
  }
  occlude(g)
  return g.finish()
}

// Local skyline from a top-down depth raster of the actual pieces. This
// bakes crevice occlusion on the undersides of pipes and fractured planks,
// including incisions where the pieces overlap. No per-frame AO pass.
function occlude(g:Salvage) {
  const n=88, depth=new Float32Array(n*n).fill(-Infinity)
  const v=g.xyz
  let radius=.1
  for(let i=0;i<v.length;i+=3)radius=Math.max(radius,Math.abs(v[i]),Math.abs(v[i+2]))
  const k=(n*.5-6)/radius
  for(let i=0;i<v.length;i+=9) {
    const x=v[i]*k+n*.5, z=v[i+2]*k+n*.5, u=(v[i+3]-v[i])*k, w=(v[i+5]-v[i+2])*k
    const a=(v[i+6]-v[i])*k, b=(v[i+8]-v[i+2])*k, det=u*b-w*a
    if(Math.abs(det)<1e-5) continue
    const x0=Math.max(0,Math.floor(x+Math.min(0,u,a))), x1=Math.min(n-1,Math.ceil(x+Math.max(0,u,a)))
    const z0=Math.max(0,Math.floor(z+Math.min(0,w,b))), z1=Math.min(n-1,Math.ceil(z+Math.max(0,w,b)))
    for(let k=z0;k<=z1;k++)for(let j=x0;j<=x1;j++) {
      const l=((j-x)*b-(k-z)*a)/det, m=((k-z)*u-(j-x)*w)/det
      if(l<0||m<0||l+m>1) continue
      depth[j+k*n]=Math.max(depth[j+k*n],v[i+1]*(1-l-m)+v[i+4]*l+v[i+7]*m)
    }
  }
  const rays=[1,n+1,n,n-1,-1,-n-1,-n,1-n]
  for(let i=0;i<v.length;i+=3) {
    const at=Math.round(v[i]*k+n*.5)+n*Math.round(v[i+2]*k+n*.5)
    let occlusion=0
    for(const dir of rays){
      const y=v[i+1]+.04
      occlusion+=clamp(Math.max(((depth[at+dir]??-2)-y)*4,((depth[at+dir*4]??-2)-y)*1.31),0,1)
    }
    const a=1-occlusion*.099
    g.rgb[i]*=a; g.rgb[i+1]*=a; g.rgb[i+2]*=a
  }
}

export function tangle(type:number, low:boolean) {
  const r=rng(967+type*7919), g=new Salvage(r)
  g.crushed(5.91,4.2,.52)
  const start=g.xyz.length
  g.deck(4.75,2.37,.31)
  g.pose(start,-.38,.42,.1,r()*1.1,.23,-.31)
  const support=g.xyz.length
  for(let i=0;i<(low?3:5);i++){
    const a=tau*r(), d=.86+r()*2.77, offset=g.xyz.length
    const x=d*Math.cos(a),z=.84*d*Math.sin(a)
    g.slab(1.32+1.54*r(),.51+.92*r(),.21+.48*r(),dust[Math.floor(r()*6)])
    g.pose(offset,x,.18+g.shelf(x,z,support),z,r()*tau,(r()-.5)*1.49,(r()-.5)*1.12)
  }
  const steel=g.xyz.length
  if(type===0 || type===3) g.beam(low)
  if(type===1) g.frame(low)
  if(type===2) g.utilities(low)
  g.pose(steel,-.35,.76,.27,.57,.28,-.53)
  const second=g.xyz.length
  if(type===0 || type===2) g.fracturedFloor(low)
  if(type===1) g.beam(low)
  if(type===3) g.frame(low)
  g.pose(second,.32,.79,-.88,-.99,-.53,.36)
  for(let i=0;i<(low?19:52);i++) {
    const d=.44+Math.sqrt(r())*3.15, t=i*2.4, w=.085+r()**2*.55
    const glass=i%7===1
    const x=d*Math.cos(t),z=d*Math.sin(t)
    g.chip(x,g.shelf(x,z,steel)+.017,z,w,glass?.034:w*(.52+r()),w*(.35+r()*.48),
      glass?glazing[i%4]:dust[i%6],glass)
  }
  occlude(g)
  return g.finish()
}

export function gravel(low:boolean) {
  const r=rng(38458), g=new Salvage(r)
  // Coarse spall breaks into progressively finer fragments downslope.
  // The low mound closes the silhouette where the larger pieces overlap.
  g.crushed(1.18,1.13,.138)
  const base=g.xyz.length
  for(let j=0;j<(low?12:24);j++) {
    const a=r()*tau, d=.061+.72*r()
    const w=(.036+.14*r()**2)*(1.1-d), glass=j%6===1
    const x=Math.cos(a)*d,z=Math.sin(a)*d
    g.chip(x,g.shelf(x,z,base)*.65,z,w,glass?.019:w*(.65+r()*.82),w*(.42+.55*r()),
      glass?glazing[j%4]:j%5===2?0x8f6052:dust[j%6],glass,true)
  }
  g.member([-.41,.014,.13],[.23,.077,.24],.044,.053,Steel,0x8a705e,.18)
  if(!low)g.member([-.19,.024,-.31],[.43,.081,-.07],.091,.029,Aggregate,0xd8cbbc,.16)
  occlude(g)
  return g.finish()
}

// Supplement the house system's surviving trusses at the foundation.
// Widths here represent inches of lumber, not a concrete tower's columns.
export function joists(type:number,low:boolean) {
  const r=rng(35881+type*7919), g=new Salvage(r)
  g.crushed(7.88,5.64,.94)
  const boards=[0x72503e,0xc09269,0xb79572,0x654b3a,0x826651,0x997456]
  const timber=(a:Point,b:Point,w:number,h:number,i:number)=>
    g.member(a,b,w,h,Timber,boards[i%boards.length],.49)
  const start=g.xyz.length
  if(type===0){
    // A shear wall still carries a few runs of clapboard.
    timber([-2.12,0,0],[2.38,0,0],.12,.16,3)
    for(let i=0;i<(low?4:6);i++){
      const x=-1.95+.72*i
      timber([x,0,0],[x-.35+r()*.45,1.06+r()*.92,.09*r()],.11,.148,i)
    }
    for(let j=0;j<(low?3:6);j++) {
      const y=.13+.158*j
      g.member([-2.08,y,.084],[1.34+r()*.83,y+.08*r(),.096],.049,.157,
        Timber,j===2?0x76685e:0xb4afa1,.74)
    }
    g.pose(start,-.25,.32,.5,-.11,-.09,-.61)
  }else{
    // A section of tin roofing bent over splintered rafters.
    g.sheet(3.82,2.46,0x5b5755)
    g.pose(start,.42,.88,-.11,.55,-.38,.41)
    timber([-2.43,0,-1.13],[1.03,1.54,-.82],.19,.16,0)
    timber([1.06,1.56,-.86],[2.6,.04,.01],.17,.146,1)
  }
  const contact=g.xyz.length
  for(let i=0;i<(low?9:23);i++){
    const a=r()*tau,d=r()*3.16
    const x=d*Math.cos(a),z=d*Math.sin(a)*.77
    const y=g.shelf(x,z,contact)
    const t=a+r()*2.31,dx=Math.cos(t)*(.7+r()*1.7),dz=Math.sin(t)*(.8+r()*1.03)
    // One end driven into the dirt, the other jammed under the rafters.
    timber([x-dx,.01,z-dz],[x+dx,y*(.81+r()*.83)+.14+r()*.59,z+dz],
      .057+r()*.067,.092+r()*.103,i)
  }
  const brick=[0xceaf88,0x914830,0x7a4a3b,0xb9ac99,0x714f40]
  for(let i=0;i<(low?18:42);i++){
    const a=i*2.4,d=.4+3.64*r(), x=d*Math.cos(a),z=d*Math.sin(a)*.7
    const w=.061+.25*r()**2
    g.chip(x,g.shelf(x,z,contact)*.88,z,w,w*.74,w*.68,brick[i%5])
  }
  occlude(g)
  return g.finish()
}

// A snapped part of the load-bearing core. The supports run from the
// actual ground to the underside of the leaning plates. The shallow band
// of fines at the foot leaves the openings and the original shell visible.
export function apron(low:boolean) {
  const g=new Salvage(rng(94234))
  g.crushed(9.84,7.65,1.78)
  const from=g.xyz.length
  g.deck(6.78,4.15,.4)
  g.pose(from,.28,1.37,-.37,-.14,.38,-.26)
  g.member([-1.29,-.14,-.86],[-.33,3.88,-.84],.53,.56,Aggregate,0xab9f8d,.39)
  g.member([2.43,-.15,-.63],[1.98,3.7,-1.27],.46,.49,Aggregate,0x8b8074,.32)
  g.member([-1.34,3.03,-.94],[2.74,3.43,-1.07],.51,.58,Aggregate,0xaba599,.45)
  g.member([1.54,.06,1.23],[-1.95,3.66,-.05],.22,.33,Steel,0x8a6955,.31)
  g.member([-2.91,.02,1.49],[2.79,2.38,1.12],.34,.48,Steel,0x413e3a,.47)
  if(!low){
    // A partial shop front hangs from the canted floor.
    const k=g.xyz.length
    g.curtain(true,5.32,2.62)
    g.pose(k,-.55,.47,1.67,-.16,-.15,-.45)
  }
  occlude(g)
  return g.finish()
}

// The positive Z edge is the end spilled out into the street. The high
// edge remains caught in the wreck at the heel. Different members project
// beyond the fractured concrete, including the twisted flange and rebar.
export function cascade(low:boolean) {
  const r=rng(18570), g=new Salvage(r)
  g.crushed(10.24,7.23,1.38)
  let start=g.xyz.length
  g.deck(6.42,3.77,.46)
  g.pose(start,-.14,1.1,-.38,.08,.36,.52)
  const shelf=g.xyz.length
  start=g.xyz.length
  g.curtain(low,5.81,2.51)
  g.pose(start,-.51,.66,.55,-.21,.176,-.69)
  start=g.xyz.length
  girder(g,true)
  g.pose(start,.74,.73,1.62,-.31,-.229,.4,6.85,.61,.355)
  g.member([1.7,-.02,1.86],[.86,2.68,-.47],.47,.61,Aggregate,0xc3b6a3,.73)
  g.member([-3.13,.07,2.06],[-2.71,2.56,-1.99],.21,.338,Steel,0x8a7662,.28)
  if(!low){
    start=g.xyz.length
    g.slab(2.72,1.4,.32,0xd8c9b6)
    g.pose(start,-2.4,.36,1.35,-.56,-.17,-.43)
    for(let j=0;j<3;j++){
      const x=-1.2+j*.29
      g.tube([[x,.61,.41],[x,.45,1.39],[x+.34,.56,1.88],[x+.18,.8+r()*.64,2.14]],.029,oxides[j],4)
    }
  }
  for(let i=0;i<(low?4:14);i++){
    const w=.082+.58*r()**2, a=i*2.4, d=3.36*Math.sqrt(r())
    const x=Math.cos(a)*d,z=Math.sin(a)*d*.69
    g.chip(x,.024+g.shelf(x,z,shelf),z,w,.17+w*r(),w*(.58+r()*.5),dust[i%6])
  }
  occlude(g)
  return g.finish()
}
