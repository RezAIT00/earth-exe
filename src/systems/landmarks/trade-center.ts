import { lerp } from '../../core/math'
import type { XZ } from '../../core/types'
import { at, concrete, finish, iron, lamp, louver, polar, roofDeck, slab, steel, warm, white } from './model'
import type { Model, Point } from './model'
import { Elevation, black, granite, nickel } from './entrance'
import { rect, scaled } from './sites'
import { equipment, fan, pergola, skyGarden } from './roof'

const sky=finish(0x7196b2,13,1.524,4.064), sky2=finish(0x739cb6,13,1.524,4.064)
const baseGlass=finish(0x83a4ac,11,1.016,4.06), portal=finish(0x334750,16,1.79,2.99)
const shade=finish(0x7393a8,19,1.524,.2032), frost=finish(0xa2bfc7,1)
const beacon=finish(0xb7c4cc,36)

function wtcPodium(m:Model) {
  m.box(0,0,60.96,60.96,0,57,baseGlass,slab)
  m.box(0,0,61.36,61.36,0,.62,granite)
  for(const k of [-1,1]) for(const along of [false,true]) {
    const e=new Elevation(m,along?k:0,along?0:k,30.48)
    const box=e.box.bind(e)
    // The glass-fin screen opens onto four deep stainless portals. Each
    // carries cable-net glazing and a suspended laminated canopy.
    box(0,.247,23.7,.55,.17,15.35,portal)
    box(0,.36,25,1.26,15.35,16.2,nickel,iron)
    box(0,.99,24.84,.12,15.51,16.1,steel)
    for(const s of [-1,1]){
      box(s*12.05,.43,.78,1.15,.18,15.4,nickel)
      box(s*11.66,.62,.135,.94,.18,15.4,iron)
      box(s*12.05,1.014,.65,.086,.21,15.53,steel)
      box(s*12.05,1.04,.76,.11,.18,.86,granite)
    }
    // Projecting glass blades are supported on a dark perforated backing.
    for(let j=1;j<60;j+=m.high?1:2){
      const a=(j-30)*1.016, start=Math.abs(a)<12.5?16.21:.6
      const depth=.225+.16*(.5+.5*Math.cos(a*.25))
      box(a,.076,.15,.15,start,56.41,iron)
      const fin:XZ[]=[[a-.043,.093],[a+.043,.093],[a+.235,.19+depth],[a+.15,.19+depth]].map(([u,v])=>{
        const [x,,z]=e.xyz(u,0,v)
        return [x,z]
      })
      m.loft(fin,fin,start,56.41,frost,steel,iron,false)
      if(m.high)m.detail(()=>box(a+.194,depth+.19,.053,.053,start,56.39,steel))
    }
    for(let f=1;f<14;f++){
      const y=f*4.064
      if(y>16.2) box(0,.071,61,.155,y-.084,y+.089,nickel)
      else for(const s of [-1,1])box(18.75*s,.074,23.5,.16,y-.078,y+.076,iron)
    }
    for(let i=-6;i<=6;i++){
      const u=i*1.79
      box(u,.63,.046,.132,3.28,15.39,steel)
      if(m.high)m.detail(()=>{
        for(let j=1;j<4;j++)box(u,.734,.17,.11,3.29+j*2.99,3.43+j*2.99,iron)
      })
    }
    for(let j=1;j<4;j++)box(0,.615,23.46,.14,3.33+j*2.99,3.387+j*2.99,nickel)
    box(0,.68,23,.41,.16,3.23,black)
    e.panel(0,.896,22.88,.185,3.22,portal)
    box(0,.79,23.46,.67,3.22,3.78,nickel,black)
    m.detail(()=>{
      for(const i of [-1,0,1]) e.revolve(i*4.57,1.17,1.45,nickel)
      for(const s of [-1,1]){
        e.doors(s*8.67,.999,3.84,4,nickel)
        box(s*10.96,.97,.34,.42,.18,3.24,steel)
        box(s*2.28,.945,.087,.077,.18,3.21,nickel)
        box(s*2.28,.974,.28,.071,1.35,1.58,steel)
      }
    })
    box(0,3.38,22.87,6.13,5.21,5.39,frost,nickel)
    box(0,6.51,23.05,.2,5.08,5.49,steel)
    box(0,6.62,22.96,.046,5.15,5.27,iron)
    box(0,.83,22.96,.29,4.92,5.21,iron)
    e.sign(0,1.147,3.53,10.95,.475,along&&k<0?1:0,black)
    for(let i=-5;i<=5;i++){
      const u=i*2.14
      box(u,3.52,.115,6.04,4.98,5.21,iron,nickel)
      if(i%2===0){
        e.beam(u,5.41,6.1,u,9.12,.61,.064,steel)
        box(u,.787,.19,.51,8.87,9.3,steel)
        box(u,6.09,.24,.38,5.36,5.55,iron)
      }
      if(m.high)m.detail(()=>{
        box(u,1.98,1.54,.13,5.11,5.21,warm,warm)
        box(u,6.05,1.54,.08,5.12,5.21,steel,white)
      })
    }
    for(let j=0;j<3;j++)box(0,1.89+1.73*j,22.89,.091,5.08,5.21,nickel,steel)
    m.detail(()=>{for(let i=-6;i<=6;i+=m.high?1:2){
      const x=i*2.22
      e.post(x,7.46,.168,.126,.274,granite,m.high?9:6)
      e.post(x,7.46,.121,.23,1.15,nickel,m.high?9:6)
      if(m.high)m.detail(()=>{
        e.post(x,7.46,.125,1.045,1.089,iron,9)
        e.post(x,7.46,.128,1.149,1.205,steel,9,.087)
      })
    }})
  }
  m.box(0,0,61.32,61.32,56.44,57,steel)
}
const lower=rect(60.96,60.96)
const radius=45.72/Math.SQRT2
const crown:XZ[]=[[0,-radius],[radius,0],[0,radius],[-radius,0]]

// A square antiprism. Every floor plate is obtained by intersecting the
// *same eight planar triangles* with a horizontal plane, never rotating boxes.
export function wtcSection(y:number):XZ[] {
  const t=(y-57)/360
  const outline:XZ[]=[]
  for(let i=0;i<4;i++) {
    for(const j of [i,(i+1)%4]) outline.push([lerp(lower[j][0],crown[i][0],t),lerp(lower[j][1],crown[i][1],t)])
  }
  return outline
}

function spire(m:Model){
  const n=m.high?48:24
  m.rim(scaled(crown,.966),417.47,.92,nickel,.37)
  m.rim(scaled(crown,.966),417.98,.126,beacon,.46)
  m.drum(0,0,11.75,417,423.5,louver,24,11.75,roofDeck)
  m.detail(()=>{
    for(const s of [-1,1]){
      equipment(m,14.15*s,0,417,2)
      if(m.high)equipment(m,0,15.1*s,417,1)
    }
    for(let i=0;i<4;i++){
      const [x,,z]=polar(29.72,i,4,417)
      m.drum(x,z,.31,417,418.21,iron,6,.215)
      m.drum(x,z,.23,418.21,418.56,lamp,6)
      const [a,,b]=polar(7.36,i+.5,4,423.5)
      m.box(a,b,3.19,3.26,423.5,424.49,louver,nickel)
      fan(m,a,b,424.49,1.38,.29)
      if(m.high){
        m.strut(polar(2.25,i+.5,4,423.85),polar(6.41,i+.5,4,423.85),.8,steel,.47)
        m.strut(polar(10.53,i,4,423.62),polar(20.23,i,4,426.63),.71,iron,.28)
      }
    }
  })
  for(const h of [418.1,422.1,426.1]) m.ring(0,0,22.1,2.9,h,.78,n,beacon)
  for(let i=0;i<24;i++){
    m.strut(polar(21.7,i,24,418.15),polar(21.7,i,24,426.2),.39,steel)
    m.strut(polar(21.5,i,24,418.7),polar(21.5,i+1,24,422.25),.22,iron)
    if(m.high) {
      m.strut(polar(21.5,i,24,422.65),polar(21.5,i+1,24,426.3),.23,steel)
      m.strut(polar(18,i,24,417.1),polar(21,i,24,422),.41,steel)
      m.beam(polar(20.75,i,24,426.77),polar(20.75,i,24,428+.42*(i%4)),.45,white)
    }
  }
  const levels=[[417,3.16],[433,3.03],[455,2.83],[477,2.28],[493,2.19],[511,1.6],[522,1.38],[532,1.04],[537.8,1.02]]
  for(let i=1;i<levels.length;i++){
    const [a,r]=levels[i-1], [b,q]=levels[i]
    m.drum(0,0,r*.77,a,b,i%2===0?steel:louver,12,q*.76)
    m.drum(0,0,r+.16,a,a+.78,beacon,16)
    for(let j=0;j<8;j+=m.high?1:2){
      m.strut(polar(r,j,8,a),polar(q,j,8,b),.23,beacon)
      if(m.high){
        m.strut(polar(r,j,8,a),polar((q+r)*.5,j+1,8,(a+b)*.5),.13,steel)
        m.strut(polar((q+r)*.5,j+1,8,(a+b)*.5),polar(q,j,8,b),.13,steel)
      }
    }
    if(i===2||i===4||i===6) for(let j=0;j<4;j++) {
      const [x,,z]=polar(r,j,4,b-1)
      m.drum(x,z,.25,b-1,b-.35,lamp,6)
    }
  }
  for(let i=0;i<8;i++) m.strut(polar(18.7,i+.5,8,425),polar(2.85,i+.5,8,461),.13,steel)
  m.drum(0,0,1.26,537.8,539.5,warm)
  m.drum(0,0,1.32,539.5,540.66,steel,12,.59)
  m.drum(0,0,.46,540.66,541.32,lamp)
}

function screens(m:Model,a:number,b:number){
  if(b-a<8)return
  for(let j=1;j<4;j++){
    const h=lerp(a,b,j*.25)
    m.loft(scaled(wtcSection(h),1.003),scaled(wtcSection(h+.18),1.003),h,h+.18,nickel,null,null,false)
  }
  if(!m.high)return
  const p=scaled(wtcSection(a),1.003),q=scaled(wtcSection(b),1.003)
  for(let i=0;i<p.length;i++){
    const j=(i+1)%p.length
    const point=(ring:XZ[],y:number,u:number):Point=>{
      const [x,z]=ring[i],dx=ring[j][0]-x,dz=ring[j][1]-z
      const t=.5+u/Math.hypot(dx,dz)
      return [x+t*dx,y,z+t*dz]
    }
    const span=(ring:XZ[])=>Math.hypot(ring[i][0]-ring[j][0],ring[i][1]-ring[j][1])
    const half=Math.floor((Math.min(span(p),span(q))*.5-.57)/3.048)
    for(let k=-half;k<=half;k++)m.strut(point(p,a,k*3.048),point(q,b,k*3.048),.128,steel)
  }
}

export function oneWorld(m:Model) {
  wtcPodium(m)
  const runs:[number,number,typeof sky][]=[
    [57,61.2,shade],[61.2,187.1,sky],[187.1,191.1,shade],[191.1,345.4,sky],
    [345.4,361.7,shade],[361.7,389.9,sky2],[389.9,406.2,shade],[406.2,417,sky],
  ]
  for(const [a,b,f] of runs){
    m.loft(wtcSection(a),wtcSection(b),a,b,f,null)
    if(f===shade)m.detail(()=>screens(m,a,b))
  }
  m.cap(crown,417,roofDeck)
  // A recessed structural core and actual floor plates are revealed through
  // broken glazing. Their levels match the 13 ft 4 in curtain-wall module.
  const core=finish(0x343737), ceiling=finish(0x696961)
  m.box(0,0,24,24,57,416.95,core)
  for(let i=15;i<=102;i+=m.high?1:2) {
    const h=i*4.064
    const p=scaled(wtcSection(h),.988)
    m.loft(p,p,h-.16,h+.16,concrete,slab,ceiling,false)
  }
  for(let i=0;i<8;i++) {
    const a=scaled(wtcSection(57),.933)[i], b=scaled(wtcSection(417),.91)[i]
    m.strut(at(a,57),at(b,416.7),.83,iron)
    if(m.high) {
      const c=scaled(wtcSection(57),.933)[(i+1)%8], d=scaled(wtcSection(417),.91)[(i+1)%8]
      m.strut([.5*(a[0]+c[0]),57,.5*(a[1]+c[1])],[.5*(b[0]+d[0]),416.7,.5*(b[1]+d[1])],.58,iron)
    }
  }
  for(let i=0;i<4;i++) {
    const a=at(lower[i],57), b=at(crown[i],417), c=at(lower[(i+1)%4],57)
    m.strut(a,b,.68,steel,.57)
    m.strut(c,b,.68,steel,.57)
    m.strut(at(crown[(i+1)%4],417),b,.61,steel,.8)
  }
  for(const y of [61.2,187.1,191.1,345.4,361.7,389.9,406.2]){
    const a=scaled(wtcSection(y),1.003), b=scaled(wtcSection(y+.29),1.003)
    m.loft(a,b,y,y+.29,steel,null,null,false)
  }
  if(m.high){
    // Staggered maintenance rails catch a razor-thin highlight on each facade.
    for(let i=3;i<87;i+=4){
      const y=57+4.064*i
      m.loft(scaled(wtcSection(y),1.002),scaled(wtcSection(y+.095),1.002),y,y+.095,frost,null,null,false)
    }
  }
  spire(m)
}

function greenwich(m:Model) {
  // The west wall follows Greenwich Street at a slight angle to the tower.
  const len=Math.hypot(56.5,12)
  const e=new Elevation(m,-56.5/len,12/len,(56.5*48-12*28.5)/len*.965)
  const centre=-8.7
  for(let i=-12;i<=12;i++) {
    const u=centre+i*2.19
    e.box(u,.04,.059,.145,.18,18.31,nickel)
    if(m.high&&i%2===0)m.detail(()=>{
      for(let j=1;j<=5;j++)e.box(u,.12,.17,.14,j*3.05-.084,j*3.05+.084,steel)
    })
  }
  for(let j=1;j<=5;j++)e.box(centre,.06,53,.103,j*3.05-.043,j*3.05+.043,nickel)
  e.box(centre,.18,18.47,.48,.16,3.56,black)
  e.panel(centre,.43,18.21,.19,3.37,portal)
  e.box(centre,1.91,19.54,4.24,5.67,5.96,steel,white)
  e.box(centre,4.06,19.87,.22,5.65,6.08,nickel)
  e.sign(centre,.537,3.58,8.8,.46,4,black)
  m.detail(()=>{
    for(const s of [-1,1]){
      e.revolve(centre+s*2.06,.71,1.52,nickel)
      e.doors(centre+s*6.31,.49,4.02,4,nickel)
      for(const i of [2.67,8.68]){
        const u=centre+i*s
        e.beam(u,9.32,.16,u,5.94,3.91,.071,steel)
        e.box(u,2.07,.14,4.14,5.42,5.7,iron)
      }
    }
  })
}

export function threeWorld(m:Model, plan:XZ[]){
  const glazing=finish(0x648ca6,2,1.59,4.12)
  m.loft(scaled(plan,.965),scaled(plan,.965),0,18.3,{...portal,pane:2.19,floor:3.05})
  greenwich(m)
  m.loft(plan,plan,18.3,62.5,glazing,roofDeck,iron)
  for(const y of [18.3,33,56,60.85]) {
    const p=scaled(plan,1.002)
    m.loft(p,p,y,y+1.25,y>60?steel:louver,null)
  }
  // The 17th-floor outdoor lounge opens onto the memorial-facing setback.
  const outer=[plan[4],plan[5],plan[0],[-9,-28.5] as XZ]
  for(let i=0;i<3;i++){
    m.strut(at(outer[i],62.94),at(outer[i+1],62.94),.31,nickel,.91)
    m.strut(at(outer[i],63.51),at(outer[i+1],63.51),.38,steel,.17)
  }
  m.detail(()=>{
    skyGarden(m,-22.55,20.6,62.5)
    pergola(m,-22.8,11.4,62.5)
    if(m.high)skyGarden(m,-23.44,1.5,62.5)
    equipment(m,-38.11,-18.3,62.5,3)
    if(m.high)equipment(m,-32.88,-18.3,62.5,3)
    m.box(-20.3,-16.3,13.77,14.47,62.5,65.85,louver,roofDeck)
    m.rim(rect(13.61,14.33,-20.3,-16.3),66,.39,steel,.18)
    for(const s of [-1,1])fan(m,-20.3+s*3.22,-16.3,65.85,2.51,.54)
  })
  const parts=[
    [18.8,0,55.4,59,62.5,218.85],[18.8,-5.2,55.4,48.6,218.85,285],[18.8,.2,55.4,37.8,285,329]
  ]
  for(const [x,z,w,d,y0,y1] of parts){
    m.box(x,z,w,d,y0,y1===329?327.1:y1,glazing,roofDeck)
    const band=rect(w+.45,d+.45,x,z)
    m.loft(band,band,y1-3.4,y1-.44,louver,null)
    if(y1===329) m.rim(rect(w-.22,d-.22,x,z),328.04,1.86,iron,.38)
    else {
      const side=y1===285?-1:1
      m.box(x,29.36*side,w,.23,y1,y1+.95,nickel)
      m.box(x,29.36*side,w,.29,y1+1.04,y1+1.15,steel)
      m.detail(()=>skyGarden(m,x,24*side,y1))
    }
    m.rim(rect(w+.3,d+.3,x,z),y1-.2,.62,steel,.54)
    for(const s of [-1,1]){
      for(const end of [-1,1])m.strut([x+w*.5*s,y0,z+d*.5*end],[x+w*.5*s,y1,z+d*.5*end],.92,steel)
    }
  }
  // Exposed stainless diamond bracing on the two short elevations.
  for(const s of [-1,1]){
    const x=18.8+28.05*s
    const p=(z:number,y:number):Point=>[x,y,z]
    for(const t of [-1,1]){
      m.strut(p(t*18.4,18.31),p(t*18.4,329),1.05,steel)
      for(let i=0;i<8;i++){
        const y=18.4+i*38.8
        m.strut(p(0,y),p(t*18.4,y+19.4),.97,steel,.88)
        m.strut(p(t*18.4,y+19.4),p(0,y+38.8),.97,steel,.88)
      }
      if(s===1)for(let j=1;j<9;j++) {
        const u=18.8+(j-5)*5.55
        for(const [,z,,d,a,b] of parts) m.strut([u,a,z+t*(d*.5+.05)],[u,b,z+t*(d*.5+.05)],.19,steel,.45)
      }
    }
    // Broad paths flank the two rooftop mechanical banks.
    m.box(18.8,8*s,37.6,9.8,327.12,328.86,louver,iron)
    for(let i=0;i<4;i++) fan(m,5.6+i*8.9,8*s,328.86,2.8,.07)
  }
}

export function oculus(m:Model) {
  const ceramic=finish(0xebe9dc,1)
  const shell=finish(0x65828f,2,1.41,3.14)
  const ribs=m.high?56:32, n=m.high?7:4
  // Cross sections of a lenticular glazed vault. Each rib follows a curved
  // soffit, breaks through the eaves and tapers to a point above the plaza.
  const rib=(i:number,j:number,s:number):Point=>{
    const t=i/ribs*2-1, arch=Math.sqrt(1-t*t)
    const a=j/n*Math.PI*.5
    return [t*(54.2-7.4*Math.sin(a)),.17+(9.4+12.8*arch)*Math.sin(a),s*(.42+(3.3+12.72*arch)*Math.cos(a))]
  }
  // The long skylight bridges the two banks of roof ribs. The glazing
  // folds down at the short ends to meet the pair of entry canopies.
  for(let i=0;i<ribs;i++) {
    m.face([rib(i,n,-1),rib(i,n,1),rib(i+1,n,1),rib(i+1,n,-1)],frost)
  }
  for(const s of [1,-1]) {
    const end=s>0?ribs:0
    for(let j=0;j<n;j++){
      const a=rib(end,j,s),b=rib(end,j,-s)
      m.face([a,b,rib(end,j+1,-s),rib(end,j+1,s)],shell)
      if(j>0)m.strut(a,b,.095,white)
    }
    for(let i=0;i<=ribs;i++){
      const t=i/ribs*2-1, arch=Math.sqrt(1-t*t)
      for(let j=0;j<n;j++){
        const a=rib(i,j,s), b=rib(i,j+1,s)
        if(i<ribs) {
          const c=rib(i+1,j+1,s), d=rib(i+1,j,s)
          m.face(s===1?[a,d,c,b]:[a,b,c,d],shell)
        }
        m.strut(a,b,.54,ceramic,.66)
      }
      const root=rib(i,1,s), elbow=rib(i,Math.ceil(n*.5),s)
      const tip:Point=[t*66.5,16+35.15*arch,s*(7.4+20.6*arch)]
      m.strut(elbow,root,.72,ceramic,.9)
      m.strut(root,[lerp(root[0],tip[0],.36),lerp(root[1],tip[1],.4),lerp(root[2],tip[2],.14)],.94,ceramic,1.26,.73)
      m.beam([lerp(root[0],tip[0],.36),lerp(root[1],tip[1],.4),lerp(root[2],tip[2],.14)],tip,.73,ceramic,.65,.09)
      if(i<ribs){
        const a=rib(i,n,s),b=rib(i+1,n,s)
        m.strut(a,b,.33,white,.66)
      }
    }
    m.box(52.8*s,0,2.35,8,.15,8.2,portal)
    m.box(54.72*s,0,5.95,9.7,4.5,4.86,white)
    for(let i=-2;i<=2;i++) m.box(54.05*s,i*1.74,.19,.16,.16,4.5,white)
    const e=new Elevation(m,s,0,53.975)
    e.sign(0,.24,3.486,6.83,.416,5,black)
    m.detail(()=>e.doors(0,.186,6.86,6,nickel))
  }
}

