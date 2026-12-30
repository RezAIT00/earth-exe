import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three'
import { rng } from '../../core/math'

const tau=Math.PI*2, phi=2.399963
const v=(x=0,y=0,z=0)=>new Vector3(x,y,z)
const polar=(a:number,r:number,y:number)=>v(Math.cos(a)*r,y,Math.sin(a)*r)
const gray=(s:number)=>new Color().setScalar(s)
const light=(color:number,k=1)=>new Color(color).multiplyScalar(k)
const iron=0x45524f, tip=0x888b7b, stem=0x888451
export type Level=0|1|2

class Form {
  readonly p:number[]=[]
  readonly n:number[]=[]
  readonly uv:number[]=[]
  readonly color:number[]=[]
  readonly leaf:number[]=[]
  readonly indices:number[]=[]
  readonly rand=rng(3038563)

  point(p:Vector3,n:Vector3,tile:number,u:number,w:number,c:Color,flex=0,leaf=0){
    this.p.push(p.x,p.y,p.z)
    this.n.push(n.x,n.y,n.z)
    // Inset every sample to keep the gutter through the first mip levels.
    this.uv.push(((tile%4)+.012+.976*u)*.25,1-((tile>>2)+.988-.976*w)*.25)
    this.color.push(c.r,c.g,c.b)
    this.leaf.push(flex,leaf)
  }
  quad(a:number,b:number,c:number,d:number){
    this.indices.push(a,b,c,a,c,d)
  }
  tube(a:Vector3,b:Vector3,r:number,end:number,paint:number,sides=5,flex=0){
    const axis=b.clone().sub(a).normalize()
    const p=v().crossVectors(axis,Math.abs(axis.y)>.94?v(1,0,0):v(0,1,0)).normalize()
    const q=v().crossVectors(axis,p),base=this.p.length/3
    for(let i=0;i<sides;i++){
      const angle=i*tau/sides
      const n=p.clone().multiplyScalar(Math.cos(angle)).addScaledVector(q,Math.sin(angle))
      this.point(a.clone().addScaledVector(n,r),n,14,i/sides,0,light(paint,.72),flex*a.y)
      this.point(b.clone().addScaledVector(n,end),n,14,i/sides,1,light(paint,1.05),flex*b.y)
      const j=base+i*2,k=base+(i+1)%sides*2
      this.quad(j,k,k+1,j+1)
    }
  }

  // Each leaflet unfolds along its own bent midrib. Rotate the side rails with
  // the tip to create a shallow keel, with normals from the whole tuft.
  shoot(a:Vector3,angle:number,reach:number,rise:number,width:number,tile:number,
        bow:number,steps:number,fold:boolean,exposure:number,flex=1){
    const rand=this.rand,twist=(rand()-.5)*.71,curl=(rand()-.5)*(tile===12?.068:.36)
    const stride=fold?3:2,base=this.p.length/3
    const hue=new Color().setRGB(.87+.29*rand(),.9+.19*rand(),.87+.24*rand())
    if(tile===8)hue.setRGB(1.12,1.14+rand()*.58,1.1+rand()*.24)
    const flower=tile===8||tile===9
    for(let j=0;j<=steps;j++){
      const t=j/steps,ax=angle+t*twist
      const p=a.clone().add(polar(angle+twist*.35*t,reach*t,rise*t+bow*4*t*(1-t)))
      const transverse=polar(ax+Math.PI/2,1,curl*(.5+t))
      for(let i=0;i<stride;i++){
        const w=i/(stride-1),side=w*2-1
        const pos=p.clone().addScaledVector(transverse,width*.5*side)
        if(fold && i===1)pos.y+=width*.11
        const normal=v(pos.x*.77,flower?1:Math.max(.17,pos.y*.63+.11),pos.z*.77)
          .addScaledVector(transverse,side*(fold?.23:.1)).normalize()
        const shade=flower?1:(.56+.44*t)*(i===1&&fold?1.18:1)
        const u=tile===12?w/3+Math.abs(Math.sin(angle*13))*.66:w
        this.point(pos,normal,tile,u,t,hue.clone().multiplyScalar(exposure*shade),
          Math.max(0,p.y)*flex,tile===10?.48:1)
        const id=base+j*stride+i
        if(j && i)this.quad(id-stride-1,id-stride,id,id-1)
      }
    }
    return a.clone().add(polar(angle+twist*.35,reach,rise))
  }

  // A light blade ribbon. Its hooked tip is supported by several segments
  // rather than a straight triangular fan when seen at eye level.
  blade(a:Vector3,angle:number,len:number,reach:number,w:number,k:number){
    const base=this.p.length/3
    for(let j=0;j<=4;j++){
      const t=j*.25, pos=a.clone().add(polar(angle,reach*t*t,len*(1.5*t-.5*t**4)))
      const side=polar(angle+1.57+t*.38,w*(1-.975*t*t),w*t*.31)
      const normal=polar(angle,1.14-t,.12+t*.89).normalize()
      const color=light(0xa4b65f,(.24+.88*t)*k)
      this.point(pos.clone().sub(side),normal,14,.15,t,color,pos.y*1.22,1)
      this.point(pos.clone().add(side),normal,14,.36,t,color,pos.y*1.22,1)
      const idx=base+j*2
      if(j)this.quad(idx-2,idx-1,idx+1,idx)
    }
  }

  flower(root:Vector3,a:number,h:number,r:number,orange:boolean){
    const center=root.clone().add(polar(a,.22*h,h))
    this.tube(root,center,.0043,.0028,stem,3,1)
    for(let k=1;k<4;k++) {
      const leaf=root.clone().lerp(center,k*.22)
      this.shoot(leaf,a+k*phi,.06,.034,.05,1,.02,1,false,1.08)
    }
    const tilt=this.rand()*.85
    const base=center.clone().sub(polar(a,r,r*tilt))
    this.shoot(base,a,r*2,r*2*tilt,2*r,orange?9:8,-r*.27,2,true,1.38)
  }
  build(plant=false){
    let reach=0,h=0
    for(let j=0;j<this.p.length;j+=3){
      reach=Math.max(reach,Math.hypot(this.p[j],this.p[j+2]))
      h=Math.max(h,this.p[j+1])
    }
    if(plant)for(let j=0;j<this.p.length;j+=3){
      this.p[j]*=.974/reach
      this.p[j+1]=Math.max(-.01,this.p[j+1]/h)
      this.p[j+2]*=.974/reach
    }
    const geo=new BufferGeometry()
    for(const [name,data,stride] of [['position',this.p,3],['normal',this.n,3],['uv',this.uv,2],
      ['color',this.color,3],['folium',this.leaf,2]] as const)geo.setAttribute(name,new Float32BufferAttribute(data,stride))
    geo.setIndex(this.indices)
    return geo
  }
}

export function shrub(level:Level) {
  const m=new Form(), r=m.rand
  // Broad inner fans occupy the same space at every distance. The outer
  // branches carry progressively finer spray clusters and single folded tips.
  for(let i=0;i<4;i++){
    const a=phi*i
    m.shoot(polar(a,.03,.006),a,.53,.78+r()*.25,1.52,i%2?4:13,.1,level===2?1:2,false,.91)
  }
  if(level<2)for(let i=0;i<12;i++){
    const a=i*phi+r()*.4, outer=i%3!==0
    const base=polar(a,outer?.22:.06,.09+r()*.18)
    if(!level)m.tube(polar(a,.08,0),base,.019,.008,0x775934,4,.71)
    m.shoot(base,a,outer?.56:.21,outer?.42+r()*.32:.71+r()*.26,.68+r()*.34,i%2?2:3,.063,level?1:2,!level,.86+r()*.39)
  }
  if(!level)for(let i=0;i<13;i++){
    const a=i*phi+r()*.57, t=.27+r()*.5
    const start=polar(a,t*.41,.18)
    const end=polar(a,t,.99-.45*t+r()*.19)
    m.tube(start,end,.008,.0038,0x857340,3,1)
    for(let j=0;j<6;j++){
      const u=.42+j*.115, base=start.clone().lerp(end,u)
      const f=.089+.062*r()
      m.shoot(base,a+(j%2?-1:1)*(.36+r()*1.33),f,.02+r()*.068,f*.69,j%3?0:1,.026,2,true,.72+u*.6)
    }
  }
  if(level<2)for(let i=0;i<6;i++){
    const a=i*phi+.27
    m.shoot(polar(a,.22,.12),a,.46,.054+r()*.22,.48,i%2?2:3,.15,level?1:3,!level,.84)
  }
  return m.build(true)
}

// A ground layer fills the spaces between root crowns. Each plant is a mix
// of short tussocks, three-leaf rosettes, and curled ochre leaves on the soil.
export function groundcover() {
  const m=new Form(),r=m.rand
  // Individual short blades keep their silhouette where a foreshortened
  // strip of a mown lawn would merge into a single line through the mips.
  for(let i=0;i<27;i++){
    const a=i*phi,base=polar(a,Math.sqrt((i+.25)/27)*.89,-.006)
    const height=.15+r()*.085
    for(let j=0;j<3;j++){
      const dir=a+phi*j+r()*.46,h=height*(.66+r()*.43)
      const point=base.clone().add(polar(dir,r()*.034,0))
      const normal=polar(dir,.54,.83).normalize(),k=m.p.length/3
      const side=polar(dir+1.57,.006+r()*.005,0)
      m.point(point.clone().sub(side),normal,14,.3,0,light(0x57672f,.6),0,1)
      m.point(point.clone().add(side),normal,14,.5,0,light(0x57672f,.6),0,1)
      m.point(point.add(polar(dir,.019+r()*.055,h)),normal,14,.4,1,light(0xa9bc64,.61+r()*.47),h,1)
      m.indices.push(k,k+1,k+2)
    }
  }
  for(let i=0;i<14;i++){
    const a=phi*i+r()*.46, pos=polar(a,Math.sqrt(r())*.89,.002)
    const w=.22+r()*.34
    for(let k=0;k<2;k++)m.shoot(pos,a+k*1.41,.065,.06+r()*.084,w,6,.025,1,false,.61+.45*r())
  }
  for(let i=0;i<5;i++){
    const a=i*phi,pos=polar(a,.17+.67*r(),.014)
    for(let j=0;j<3;j++)m.shoot(pos,a+j*2.09,.067,.034,.077,1,.015,1,false,1.45)
  }
  for(let i=0;i<6;i++){
    const a=r()*tau,root=polar(i*phi,.29+r()*.61,.016)
    const start=m.color.length
    m.shoot(root,a,.095+r()*.046,.008,.084,i%2?0:1,.014,2,false,.86,0)
    for(let j=start;j<m.color.length;j+=3){
      m.color[j]*=2.49
      m.color[j+1]*=.47
      m.color[j+2]*=.25
    }
  }
  return m.build(true)
}

export function grass(level:Level,bloom=false){
  const m=new Form(),r=m.rand
  for(let j=0;j<(level===2?3:level?7:10);j++) {
    const a=j*phi,core=j<3
    m.shoot(polar(a,core?.01:.37,0),a,core?.25:.31,core?.68+r()*.24:.33+r()*.34,
      core?1.43:j%3?.87:.43,core?7:j%3?6:12,.08,level?1:2,false,.89+r()*.28,1.28)
  }
  if(level!==2) {
    for(let j=0;j<3;j++){
      const a=j*2.095
      m.shoot(polar(a,.077,0),a,.35,1+r()*.22,.72,bloom?11:10,.075,2,false,bloom?1.16:1.03,1.4)
    }
    if(!level){
      for(let i=0;i<26;i++){
        const a=phi*i+r()*.26
        m.blade(polar(a,r()*.22,0),a,.32+r()*.58,.24+r()*.39,.006+r()*.009,.66+r()*.52)
      }
      if(bloom)for(let i=0;i<12;i++){
        const a=i*phi
        m.flower(polar(a,.15+r()*.48,0),a,.57+r()*.65,.04+r()*.035,i%4===1)
      }
    }
  }
  return m.build(true)
}
export function bracken(close:boolean) {
  const m=new Form(),r=m.rand
  for(let i=0;i<(close?21:12);i++){
    const a=i*phi+r()*.5,reach=.31+r()*.63
    m.shoot(polar(a,.08,.009),a,reach,1.06-.95*reach,.19+r()*.15,5,.32,close?5:2,close,.7+r()*.61)
  }
  for(let i=0;i<4;i++) m.shoot(v(),i*phi,.34,.41,.88,3,.07,1,false,.72)
  return m.build(true)
}

function column(m:Form,p:Vector3,h:number,r:number){
  m.tube(p,p.clone().add(v(0,h,0)),r,r*.9,iron,7)
  for(const d of [h-.046,h]){
    const a=p.clone().add(v(0,d,0))
    m.tube(a,a.clone().add(v(0,.023,0)),r*1.39,r*1.34,iron,7)
  }
  m.tube(p.clone().add(v(0,h+.023,0)),p.clone().add(v(0,h+.061,0)),1.32*r,.002,tip,7)
}
function rail(m:Form,a:Vector3,b:Vector3,count:number,h:number){
  const p=(u:number,y:number)=>a.clone().lerp(b,u).add(v(0,y,0))
  for(const y of [.081,h-.13])m.tube(p(0,y),p(1,y),.013,.013,iron,5)
  for(let i=0;i<count;i++){
    const x=(i+.12)/count, z=(i+.88)/count
    m.tube(p(x,.061),p(x,h-.083),.009,.009,iron,4)
    m.tube(p(z,.061),p(z,h-.083),.009,.009,iron,4)
    let prev=p(x,h-.083)
    for(let k=1;k<=5;k++){
      const u=(1-Math.cos(k*Math.PI/5))*.5
      const next=p(x+u*(z-x),h-.083+.072*Math.sin(k*Math.PI/5))
      m.tube(prev,next,.009,.009,iron,4)
      prev=next
    }
  }
}
export function fence(){
  const m=new Form(),a=v(-1.13,0,0),b=v(1.13,0,0)
  column(m,a,.53,.031)
  rail(m,a,b,9,.49)
  m.tube(v(-1.13,.018,0),v(1.13,.018,0),.048,.048,0x979382,6)
  return m.build()
}
export function guard(){
  const m=new Form(),r=m.rand
  const p=[v(-.656,0,.656),v(-.656,0,-.656),v(.656,0,-.656),v(.656,0,.656)]
  for(let i=0;i<4;i++){
    column(m,p[i],.395,.024)
    if(i<3)rail(m,p[i],p[i+1],5,.385)
  }
  for(let i=0;i<19;i++){
    const a=i*phi,root=polar(a,.4+r()*.085,.008)
    m.shoot(root,a,.135,.22+r()*.23,.37+r()*.17,i%4?2:7,.05,2,false,1)
    if(i%2)m.shoot(root,a+.14,.22,.16,.165,5,.17,4,false,1.1)
    if(i%3===1)m.flower(root,a,.27+r()*.21,.04,i%2===0)
  }
  return m.build()
}
export function planter(){
  const m=new Form(),r=m.rand
  // Cast-stone bowl with a dark foot, bronze reveal, rolled lip and recessed soil.
  const rings:[number,number,number][]=[
    [.28,-.08,0x574e42],[.28,.052,0x7c7160],[.33,.078,0xbfb59f],[.326,.119,0xa59c8a],
    [.386,.392,0xc5beae],[.386,.403,0x736449],[.39,.427,0x76684e],[.403,.434,0xd2c7ae],
    [.407,.48,0xcbbda9],[.389,.502,0xe2d6c3],[.341,.502,0xc6beae],[.335,.446,0x877968],[.001,.445,0xeeeeee]]
  for(let i=1;i<rings.length;i++) {
    const count=i>=3&&i<=5?144:36
    const [a,y]=rings[i-1],[b,h,tone]=rings[i],base=m.p.length/3
    for(let j=0;j<=count;j++){
      const angle=j*tau/count,normal=polar(angle,h-y,a-b).normalize()
      const flute=Math.cos(angle*36)
      if(i===4)normal.add(polar(angle+Math.PI/2,.28*Math.sin(angle*36),0)).normalize()
      const soil=i===rings.length-1
      m.point(polar(angle,a+(i===4||i===5?.004*flute:0),y),normal,soil?15:14,j/count,0,light(tone,i===4?.68+.16*flute:1))
      m.point(polar(angle,b+(i===3||i===4?.004*flute:0),h),normal,soil?15:14,j/count,1,light(tone,i===4?1.02+.19*flute:1.02))
      const k=base+2*j
      if(j)m.quad(k-2,k-1,k+1,k)
    }
  }
  for(let i=0;i<18;i++){
    const a=i*phi
    const root=polar(a,.04+r()*.19,.45)
    m.shoot(root,a,.18,.25+r()*.33,.46,i%3?3:7,.046,2,true,1.03,.53)
    if(i%2===1)m.shoot(polar(a,.27,.46),a,.223,-.055,.156,5,.17,4,false,1,.52)
    if(i%2===0)m.flower(root,a,.34+r()*.24,.049,i%3===0)
  }
  return m.build()
}
