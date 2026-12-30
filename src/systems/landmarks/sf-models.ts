import type { XZ } from '../../core/types'
import type { Site } from './sites'
import { rect, scaled } from './sites'
import type { Finish, Model, Point } from './model'
import { at, finish, iron, lamp, lobby, louver, roofDeck, steel, warm, white } from './model'
import { black, brass, bronze, Elevation, granite, nickel } from './entrance'
import { equipment } from './roof'

const porcelain=finish(0xd5dce0,1), moonlight=finish(0xb6c9da,36)
function between(a:XZ,b:XZ,t:number):XZ {
  return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
}
function edge(ring:XZ[],fn:(a:XZ,b:XZ,i:number)=>void) {
  ring.forEach((a,i)=>fn(a,ring[(i+1)%ring.length],i))
}

// 555 California. Each half of a folded bay has a single punched opening
// per storey. Number them around the wall to keep office lighting independent.
const carnelian=finish(0x884e3e), shadowStone=finish(0x633c32)
const arcade=10, coping=2.26, pitch=(237.44-coping-arcade)/51
const shoulder=arcade+48*pitch, roof=arcade+51*pitch, intake=arcade+30*pitch
const block={...finish(0x914f39,12,1,pitch),origin:arcade}
const plenum=finish(0x41312c,5,.71,.22)
function fold(m:Model,a:XZ,b:XZ,rise:number,top:number,id:number,y0=arcade) {
  const dx=b[0]-a[0], dz=b[1]-a[1], k=rise/Math.hypot(dx,dz)
  const tip:XZ=[(a[0]+b[0])*.5+dz*k,(a[1]+b[1])*.5-dx*k]
  const ring=[a,tip,b]
  const lintel=top-(top>shoulder?coping:.53)
  for(let i=0;i<2;i++){
    const p=ring[i], q=ring[i+1], u=2*id+i
    const panel=(y:number,h:number,f:Finish)=>{
      m.face([at(p,y),at(p,h),at(q,h),at(q,y)],f,[u,u,u+1,u+1])
    }
    if(y0<intake) {
      panel(y0,intake,block)
      panel(intake,intake+2*pitch,{...block,origin:intake,floor:2*pitch})
      panel(intake+2*pitch,lintel,block)
    } else panel(y0,lintel,block)
    panel(lintel,top,carnelian)
    if(m.high)m.detail(()=>{
      // Projecting jambs catch low sunlight on alternating bay returns.
      const jamb=between(p,q,i===0?.055:.945)
      const offset:XZ=[dz*k*.052,-dx*k*.052]
      const end=between(p,q,i===0?.128:.872)
      const c:XZ=[jamb[0]+offset[0],jamb[1]+offset[1]]
      const [l,r]=i===0?[c,end]:[end,c]
      m.face([at(l,y0),at(l,lintel),at(r,lintel),at(r,y0)],shadowStone)
      const [v,w]=i===0?[jamb,c]:[c,jamb]
      m.face([at(v,y0),at(v,lintel),at(w,lintel),at(w,y0)],carnelian)
      // A bronze grille replaces the glass in the two-storey plant intake.
      if(y0<intake){
        const lo=intake+.34*pitch, hi=intake+1.71*pitch
        const grille=(t:number,h:number):Point=>{
          const [x,z]=between(p,q,t)
          return [x+offset[0],h,z+offset[1]]
        }
        m.face([grille(.21,lo),grille(.21,hi),grille(.79,hi),grille(.79,lo)],plenum)
      }
    })
  }
  m.cap(ring,top,shadowStone)
  m.cap(ring,y0,shadowStone,false)
  for(const s of m.b.sections){
    if(s.y1>y0&&s.y1<top){
      m.cap(ring,s.y1-.02,shadowStone)
      m.cap(ring,s.y1+.02,shadowStone,false)
    }
  }
}

function california(m:Model) {
  const bay=6.1
  const bottom=rect(72,32.2)
  m.loft(bottom,bottom,0,arcade,lobby,null)
  const front=new Elevation(m,0,-1,16.1)
  for(const side of [-1,1]){
    const e=new Elevation(m,0,side,19.06)
    for(let i=-6;i<6;i++){
      const u=bay*(i+.5)
      e.box(u,0,1.32,1.36,0,arcade,carnelian)
      if(m.high)m.detail(()=>{
        e.box(u,0,1.42,1.48,0,.61,shadowStone)
        e.box(u,0,1.44,1.51,8.96,arcade,shadowStone)
        e.box(u,.697,.76,.084,.7,8.91,shadowStone)
        e.box(u,.752,.53,.049,3.36,3.46,warm)
      })
    }
    for(let i=-2;i<=2;i++)m.box(side*38.3,i*6.57,1.53,1.54,0,arcade,carnelian)
  }
  front.box(0,1,16.83,2.32,4.56,5.01,bronze,brass)
  front.box(0,2.15,16.9,.13,4.85,5.02,brass)
  front.box(0,.91,17,2.01,0,.17,granite)
  m.detail(()=>{
    if(!m.high)return front.doors(0,.16,3.1,2,bronze)
    front.revolve(0,1,1.43,brass)
    for(const s of [-1,1]){
      front.doors(s*5.4,.16,2.61,2,bronze)
      front.box(s*7.79,1.33,.13,.13,.17,4.56,brass)
      front.box(s*5.4,1.5,2.52,.12,4.51,4.57,warm)
    }
  })
  // The pleats end independently below the two roof terraces. Their
  // staggered cutbacks reveal pairs of flat windows on the wall behind.
  const stops=[
    [48,45,44,48,42,40,43,46,48,45,44,47,48],[48,45,40,42,47,48],
    [48,47,43,41,48,44,42,39,45,48,44,46,48],[48,41,42,43,46,48]
  ]
  let id=0
  for(const crown of [false,true]){
    const y=crown?shoulder:arcade, h=crown?roof:shoulder
    const p=rect(bay*(crown?9:13),6.6*(crown?4:6))
    m.loft(p,p,y,h,{...block,pane:bay/2},roofDeck,crown?null:shadowStone)
    m.rim(p,h+coping/2,coping,shadowStone,.32)
    edge(p,(a,b,i)=>{
      const count=stops[i].length-(crown?(i%2?2:4):0)
      for(let j=0;j<count;j++){
        const top=crown||stops[i][j]===48?h+coping:arcade+pitch*stops[i][j]+.19
        fold(m,between(a,b,j/count),between(a,b,(j+1)/count),2.04,top,id++,y)
      }
    })
  }
  m.box(0,0,16,22,roof,roof+1.49,plenum,roofDeck)
  for(const s of [-1,1]){
    m.box(s*25.83,s*11.7,.37,.37,roof,roof+coping-.14,bronze)
    m.box(s*25.83,s*11.7,.31,.31,roof+coping-.14,roof+coping,lamp)
    if(m.high)m.detail(()=>{
      equipment(m,s*13.7,-1,roof,5)
      equipment(m,s*34.76,3,shoulder,3)
      for(let i=0;i<9;i++)m.box(s*3.9,i*2.32-9.28,6.36,1.16,roof+1.49,roof+1.71,louver)
    })
  }
}

// Thin raked roofs have an inner return, a coping and vertical standards.
// Heights include a separate allowance for the 120 mm coping above.
function screen(m:Model,p:XZ[],base:number,heights:number[],skin:Finish,trim:Finish) {
  edge(p,(a,b,i)=>{
    const h=heights[i],k=heights[(i+1)%p.length]
    const count=Math.max(1,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/1.42))
    m.face([at(a,base),at(a,h),at(b,k),at(b,base)],skin,[0,0,count,count])
    m.face([at(b,base),at(b,k),at(a,h),at(a,base)],louver)
    m.beam(at(a,h),at(b,k),.28,trim,.24)
    m.beam(at(a,base),at(a,h+.1),.27,trim)
    if(m.high)m.detail(()=>{
      for(let j=1;j<count;j++){
        const v=j/count, here=between(a,b,v)
        m.strut(at(here,base),at(here,h+(k-h)*v),.107,steel,.16)
      }
    })
  })
}

// Fremont's exoskeleton follows a tapering four-sided plan. The podium
// keeps its service notch. All four mega-columns land on occupied corners.
const emerald=finish(0x397f6f,11,1.1,3.3), silver=finish(0xc1cbd1,1)
const fremontFoot:XZ[]=[[-19,-16.4],[19,-16.4],[19,6.27],[-19,16.32]]
const transfer=11.08, terrace=148.7, residences=155.16, penthouse=218.12
const fremontSection=(y:number)=>scaled(fremontFoot,1-.176*Math.max(0,y-transfer)/(penthouse-transfer),.8,.6)

function fremontLobby(m:Model) {
  for(const [x,z] of fremontFoot)m.box(x,z,1.6,1.57,0,1.33,nickel)
  m.box(0,-5.29,35.75,21.72,0,6.32,lobby,iron)
  m.box(-6.25,10.67,23.25,10.2,0,6.32,lobby,iron)
  m.box(0,-5.29,38.4,23.72,6.32,transfer,emerald,roofDeck,black)
  m.box(-6.6,11.67,25.2,10.2,6.32,transfer,emerald,roofDeck,black)
  for(const [nx,nz,d,w,mid] of [[-1,0,19.24,33.95,-.19],[0,-1,17.19,38.4,0],
      [1,0,19.24,23.72,5.29],[0,1,16.81,25.2,-6.6]]){
    const e=new Elevation(m,nx,nz,d)
    e.box(mid,0,w,.54,6.27,6.97,silver,iron)
    e.box(mid,0,w,.54,10.3,transfer,silver,iron)
    const bays=2*Math.round(w/10)
    for(let i=0;i<bays;i++){
      const u=mid+w*(i/bays-.5), q=w/bays
      const low=i%2===0?6.71:10.65, high=i%2===0?10.65:6.71
      m.strut(e.xyz(u,low,.03),e.xyz(u+q,high,.03),.44,porcelain,.83)
      if(m.high)m.detail(()=>e.box(u+q*.5,.27,q-.13,.067,6.86,6.938,moonlight))
    }
  }
  const door=new Elevation(m,-1,0,17.875)
  door.box(-.8,1,15.4,2.04,0,.17,granite)
  door.box(-.8,1,15.4,2.28,4.06,4.36,silver,black)
  door.box(-.8,2.18,15.47,.13,4.19,4.38,porcelain)
  m.detail(()=>{
    if(!m.high)return door.doors(-.8,.16,3.1,2,nickel)
    door.revolve(-.8,.71,1.43,nickel)
    for(const side of [-1,1]){
      door.doors(-.8+4*side,.16,2.6,2,nickel)
      door.box(-.8+side*6.88,.89,.18,.18,.17,4.06,steel)
      door.box(-.8+side*3.8,1.58,6.9,.11,4,4.07,warm)
    }
    for(let i=-7;i<=7;i++)if(Math.abs(i)>3)door.box(2.06*i,.064,.11,.25,0,6.32,iron)
  })
}

// One triangular-folded glass unit per mullion. Their staggered normals
// give the subtle change of reflected skyline across the actual curtain.
function foldedGlass(m:Model,y:number,h:number,glass:Finish) {
  const low=fremontSection(y), high=fremontSection(h)
  m.loft(low,high,y,h,glass,roofDeck,iron)
  if(!m.high)return
  m.detail(()=>edge(low,(a,b,i)=>{
    const dx=b[0]-a[0], dz=b[1]-a[1], w=Math.hypot(dx,dz)
    const count=Math.round(w/1.63), pane={...glass,pane:1}
    const point=(ring:XZ[],t:number,height:number,d:number):Point=>{
      const [x,z]=between(ring[i],ring[(i+1)%4],t)
      return [x+d*dz/w,height,z-d*dx/w]
    }
    for(let j=0;j<count;j++){
      const u=j/count, v=(j+1)/count, off=32*i+j
      const p=point(low,u,y,.056), q=point(high,u,h,.056)
      const r=point(high,v,h,.242), s=point(low,v,y,.242)
      m.face([p,q,r,s],pane,[off,off,off+1,off+1])
      m.face([s,r,point(high,v,h,.056),point(low,v,y,.056)],nickel)
    }
  }))
}

// A single diagonal on each elevation joins a pair of diagonals on
// adjacent elevations at the same node. The side colours are exposed
// at grazing angles along the edges of the bright aluminium casings.
function megaFrame(m:Model,y:number,h:number,parity:number,width:number) {
  const p=fremontSection(y), q=fremontSection(h)
  edge(p,(a,b,i)=>{
    const j=(i+1)%4, back=i%2===parity
    const dx=b[0]-a[0], dz=b[1]-a[1], w=Math.hypot(dx,dz)
    const start=p[back?j:i],end=q[back?i:j]
    const offset=(v:XZ,h:number,k:number):Point=>[v[0]+k*dz/w,h,v[1]-k*dx/w]
    m.beam(at(a,y),at(q[i],h),1.19,silver,1.16)
    m.beam(offset(start,y,.53),offset(end,h,.53),.72,porcelain,width)
    if(m.high)m.detail(()=>{
      m.strut(offset(start,y,.19),offset(end,h,.19),.46,iron,width+.22)
      m.strut(offset(start,y,.903),offset(end,h,.903),.042,nickel,.057)
      // Sleeve bands follow the sloping member at bolted field splices.
      for(const t of [.19,.39,.61,.81]){
        const along=(s:number)=>offset(between(start,end,s),y+(h-y)*s,.52)
        m.strut(along(t-.0012),along(t+.0012),.816,silver,width+.088)
      }
    })
  })
}

function fremont(m:Model) {
  fremontLobby(m)
  const office={...finish(0x3d606c,2,1.56,(terrace-transfer)/34),origin:transfer}
  const upper={...finish(0x52727e,13,1.51,(penthouse-residences)/18),origin:residences}
  foldedGlass(m,transfer,terrace,office)
  foldedGlass(m,residences,penthouse,upper)
  megaFrame(m,.56,80.2,0,1.54)
  megaFrame(m,80.2,terrace,1,1.54)
  megaFrame(m,residences,penthouse,0,1.16)

  const deck=fremontSection(terrace), cap=fremontSection(residences)
  m.loft(scaled(deck,.84),scaled(cap,.84),terrace,residences,finish(0x233e4a,10,1.6,3.23),null)
  for(const [ring,y] of [[deck,terrace],[cap,residences]] as const){
    m.rim(ring,y,1.02,porcelain,1.21)
    if(m.high)m.rim(ring,y-.24,.065,moonlight,1.27)
  }
  edge(deck,(a,b,i)=>{
    const centre=between(a,b,.5)
    m.beam(at(a,terrace),at(cap[i],residences),1.18,silver)
    m.strut(at(centre,terrace),at(cap[i],residences),.92,porcelain,.88)
    m.strut(at(centre,terrace),at(cap[(i+1)%4],residences),.92,porcelain,.88)
    if(m.high)m.detail(()=>{
      m.strut(at(a,terrace+1.59),at(b,terrace+1.59),.11,nickel,.1)
      for(let j=1;j<12;j++){
        const v=between(a,b,j/12)
        m.strut(at(v,terrace+.41),at(v,terrace+1.59),.086,silver)
      }
    })
  })

  // Saddle-shaped crown with the mast on just one of the high corners.
  const roof=fremontSection(penthouse)
  screen(m,roof,penthouse,[230.65,219.35,230.65,219.35],
    {...finish(0x6f888f,11,1,3.65),origin:penthouse},moonlight)
  m.box(0,-2,13.3,10.8,penthouse,222.18,louver,roofDeck)
  m.box(0,-1.58,8,6.04,222.18,223.7,nickel,roofDeck)
  if(m.high)m.detail(()=>{
    for(const s of [-1,1])equipment(m,s*10.84,-1,penthouse,3)
    for(let i=0;i<6;i++)m.box(0,-4+i*.98,7.16,.44,223.7,223.91,iron)
  })
  const [x,z]=roof[0]
  m.drum(x,z,.7,penthouse,230.81,silver,8,.46)
  m.drum(x,z,.45,230.81,240.9,moonlight,8,.224)
  m.drum(x,z,.22,240.9,244.08,white,8,.112)
  m.drum(x,z,.156,244.08,244.4,lamp,8)
  if(m.high)for(const y of [228,231.1,235.7,239.8])m.drum(x,z,.55-(y-228)*.017,y,y+.13,nickel,8)
}

// Millennium Tower. Three contiguous, independently capped prisms form
// the Mission and Fremont elevations. The central crystal runs past both
// end volumes and the silver blades follow its oblique parapet.
const stem:XZ[]=[[-13.14,-13.38],[-11.41,-16.17],[8.27,-16.17],[9.99,-13.38],
  [9.99,14.94],[8.51,15.65],[-12.41,16.22],[-13.14,15.13]]
const west:XZ[]=[[-22.59,-14.15],[-13.14,-14.15],[-13.14,13.22],[-23.36,13.22],[-23.36,-2.94]]
const east:XZ[]=[[9.99,-13.99],[22.41,-13.99],[23.33,-13.07],[23.33,15.95],[9.99,15.95]]
const cobalt=finish(0x3a6890,13,1.49,3.21), bayGlass=finish(0x547995,2,1.46,3.21)
const podium=8.43, spacing=3.21
const crown=(p:XZ[])=>p.map(([x])=>196.88-(x+13.14)*.34)

function blade(m:Model,c:XZ,d:XZ,t:number,y:number,h:number) {
  const [x,z]=between(c,d,t), dx=d[0]-c[0],dz=d[1]-c[1], len=Math.hypot(dx,dz)
  const pt=(u:number,v:number):XZ=>[x+(u*dx+v*dz)/len,z+(u*dz-v*dx)/len]
  const relief=m.high?.31:.052
  const a=pt(-.066,relief),b=pt(.066,relief)
  const side=(p:XZ,q:XZ,f:Finish)=>m.face([at(p,y),at(p,h),at(q,h),at(q,y)],f)
  side(a,b,porcelain)
  if(m.high)m.detail(()=>{
    side(pt(-.064,0),a,nickel)
    side(b,pt(.064,0),steel)
    m.cap([pt(-.064,0),a,b,pt(.064,0)],h,steel)
    m.cap([pt(-.064,0),a,b,pt(.064,0)],y,iron,false)
  })
}

function missionWing(m:Model,p:XZ[],levels:number,inner:number) {
  const y=podium+spacing*levels
  m.loft(p,p,podium,y,{...bayGlass,origin:podium},roofDeck,iron)
  edge(p,(a,b,i)=>{
    if(i===inner)return
    // White slab noses visible beyond the dark horizontal shadow line.
    const d=Math.hypot(a[0]-b[0],a[1]-b[1])
    const nx=(b[1]-a[1])/d, nz=(a[0]-b[0])/d
    const u:XZ=[a[0]+.119*nx,a[1]+.119*nz], v:XZ=[b[0]+.119*nx,b[1]+.119*nz]
    for(let j=1;j<=levels;j++){
      const h=podium+spacing*j
      m.face([at(u,h-.167),at(u,h),at(v,h),at(v,h-.167)],steel)
      if(m.high)m.detail(()=>{
        m.face([at(a,h),at(b,h),at(v,h),at(u,h)],porcelain)
        m.face([at(u,h-.167),at(v,h-.167),at(b,h-.167),at(a,h-.167)],iron)
      })
    }
    m.beam(at(a,podium),at(a,y),.25,steel)
  })
  m.rim(p,y+.34,.68,silver,.28)
  const [x,z]=p[0], side=x>0?1:-1
  const cx=side>0?16.14:-18.13
  m.box(cx,z+13.33,6.98,16.55,y,y+1.18,louver,roofDeck)
  if(m.high)m.detail(()=>equipment(m,cx,-.22,y+1.18,4))
}

function missionLobby(m:Model) {
  const base:XZ[]=[[-20.67,-12.19],[-19.04,-13.32],[20.3,-13.32],[22,-11.49],
    [22,12.98],[19.88,14.08],[-11.88,14.08],[-20.67,11.49]]
  m.loft(base,base,0,podium,lobby,null)
  const e=new Elevation(m,-1,0,20.67)
  e.box(0,1.04,16.94,2.16,0,.17,granite)
  e.box(0,1.06,16.94,2.3,4.26,4.57,bronze,black)
  e.box(0,2.19,17,.16,4.44,4.64,brass)
  for(const side of [-1,1]) {
    for(let j=-2;j<=2;j++){
      const z=side>0&&j===-2?12.68:side*13.82
      m.box(j*9,z,.83,.94,0,podium,nickel)
    }
    e.box(side*9.94,.71,1.61,1.23,0,podium,granite)
    e.box(side*8.01,1.62,.22,.29,.17,4.26,brass)
  }
  m.detail(()=>{
    if(!m.high)return e.doors(0,.12,3.1,2,bronze)
    e.revolve(0,1.06,1.43,brass)
    for(const s of [-1,1]){
      e.doors(s*4.59,.12,2.86,2,bronze)
      for(let j=0;j<4;j++)e.box(s*(j*2+.78),1.84,1.37,.14,4.21,4.27,warm)
    }
    const gallery=new Elevation(m,0,1,14.08)
    for(let j=-3;j<5;j++){
      gallery.box(j*3.51,.18,.13,.49,0,podium,steel)
      gallery.box(j*3.51+1.76,.29,3.36,.47,3.69,3.88,nickel)
    }
    gallery.box(1.87,.27,28.2,.71,7.64,7.98,iron)
    gallery.box(1.87,.63,28.21,.064,7.68,7.76,warm)
  })
}

function millennium(m:Model) {
  missionLobby(m)
  missionWing(m,west,54,1)
  missionWing(m,east,55,4)
  const roof=podium+spacing*56, heights=crown(stem)
  m.loft(stem,stem,podium,roof,{...cobalt,origin:podium},roofDeck,iron)
  screen(m,stem,roof,heights,{...finish(0x4d748b,11,1,spacing),origin:roof},steel)
  for(const i of [1,5]){
    const a=stem[i],b=stem[i+1]
    const count=Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/1.17)
    for(let j=0;j<=count;j++){
      const t=j/count
      blade(m,a,b,t,podium,heights[i]+(heights[i+1]-heights[i])*t)
    }
  }
  for(const i of [0,3,4,7])m.beam(at(stem[i],podium),at(stem[i],roof),.263,nickel)
  m.box(-4.55,-1,12.31,19.2,roof,roof+1.91,louver,roofDeck)
  m.box(-5.09,-3,9.92,10.74,roof+1.91,roof+3.11,nickel,roofDeck)
  if(m.high)m.detail(()=>{
    equipment(m,4.77,-1,roof,5)
    equipment(m,-7.82,-2.67,roof+3.11,2)
    for(let i=0;i<8;i++)m.box(-2.74,-7+i*1.16,3.9,.78,roof+3.11,roof+3.43,louver)
  })
  for(const sign of [-1,1]){
    m.box(-11.39,sign*13.47,.24,.24,roof,195.3,steel)
    m.box(-11.39,sign*13.47,.27,.27,195.3,195.62,lamp)
  }
}

export function buildTower(m:Model,site:Site):boolean {
  switch(site.id){
    case '555-california': california(m);return true
    case '181-fremont': fremont(m);return true
    case 'millennium-sf': millennium(m);return true
    default:return false
  }
}
