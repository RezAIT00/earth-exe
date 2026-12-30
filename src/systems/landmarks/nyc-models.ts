import type { XZ } from '../../core/types'
import { black, brass, cutStone, Elevation, granite, nickel } from './entrance'
import { at, concrete, finish, iron, lamp, lobby, louver, roofDeck, steel, warm, white } from './model'
import type { Finish, Model, Point } from './model'
import { equipment, fan } from './roof'
import { rect, type Site } from './sites'

const stone=finish(0xd3c7b1), precast=finish(0xc0bdb4,37), shadow=finish(0x645f57,37)
const stainless=finish(0xd4d9d9,1), graphite=finish(0x42454a,1), vent=finish(0x79878d,19,1.36,.172)
const brick=finish(0xb76e49,12,2.63,4.54), terracotta=finish(0x9a563b,0,.28,.19)
const railing=finish(0x648392,13,1.31,1.08)
const matrix=finish(0x8299a6,2,1.52,3.25)

// Clockwise site plans, world units in the local street grid. The sign
// of u in an Elevation is the pedestrian's right when facing the building.
function facade(m:Model,p:XZ,q:XZ){
  const dx=q[0]-p[0],dz=q[1]-p[1],length=Math.hypot(dx,dz)
  const nx=dz/length,nz=-dx/length
  return {e:new Elevation(m,nx,nz,nx*p[0]+nz*p[1]),u:nz*p[0]-nx*p[1]-length/2,length}
}

// A three-sided projecting rib with its fourth face buried in the wall.
// The small top dressing stops rain entering the masonry from the terrace.
function blade(e:Elevation,u:number,lo:number,hi:number,width:number,depth:number,f:Finish){
  const a=u-width*.5,b=u+width*.5
  const profile=[[a,-.012],[a,depth],[b,depth],[b,-.012]]
  for(let i=1;i<profile.length;i++){
    const [x,z]=profile[i-1],[r,s]=profile[i]
    e.m.face([e.xyz(x,lo,z),e.xyz(r,lo,s),e.xyz(r,hi,s),e.xyz(x,hi,z)],f)
  }
  e.m.face(profile.map(([x,z])=>e.xyz(x,hi,z)),f)
}

function curb(m:Model,p:XZ[],y:number,h:number,f:Finish,w=.158){
  for(let i=0;i<p.length;i++)m.strut(at(p[i],y+h*.5),at(p[(i+1)%p.length],y+h*.5),w,f,h)
}

function levels(m:Model,lo:number,hi:number,split:number){
  // Joining the folds exactly at section cuts preserves both the wavy edge
  // and continuous UVs when the simulation pulls two floors apart.
  const ys=[lo]
  for(const s of m.b.sections){
    const next=Math.min(hi,s.y1),last=ys[ys.length-1]
    if(next<=last)continue
    const n=Math.max(1,Math.ceil((next-last)/split))
    for(let k=1;k<n;k++)ys.push(last+(next-last)*k/n)
    ys.push(next)
    if(next===hi)break
  }
  return ys
}

// 8 SPRUCE STREET
// Each bay has a steel return, a brushed face and two window lights. The
// bay axes slide sideways, while their outer edges follow travelling crests.
// This keeps the long pleats coherent across floors and around each setback.
function folds(m:Model,p:XZ,q:XZ,side:number,ys:number[],floor:number){
  const dx=q[0]-p[0],dz=q[1]-p[1],width=Math.hypot(dx,dz),ux=dx/width,uz=dz/width
  const bays=Math.max(2,Math.round(width/(m.high?3.57:5.18)))
  const pitch=width/bays, strips=m.high&&side%2===0?3:2,n=bays*strips
  const f={...matrix,pane:1,floor,origin:28.1}
  const point=(j:number,y:number,inner=false):Point=>{
    if(j===0)return at(p,y)
    if(j===n)return at(q,y)
    const index=Math.floor(j/strips),part=j%strips
    const t=(index+(part===0?0:part===1&&strips===3?.129:.364))*pitch
    const a=side*1.939+.211*t
    const sway=Math.sin(.087*y+a+.92*Math.sin(y*.041+side))
    const u=t+Math.min(1.73,t*.43,(width-t)*.43)*sway
    const phase=.51*t+.091*y+side*2.16+1.34*Math.sin(y*.069+a*.84)
    const crest=(.51+.49*Math.cos(phase))**1.53
    const d=inner?0:Math.min(.61*u,.61*(width-u),.222+1.87*crest+(part===1&&strips===3?.241:0))
    return [p[0]+ux*u+uz*d,y,p[1]+uz*u-ux*d]
  }
  let ring=Array.from({length:n+1},(_,j)=>point(j,ys[0]))
  for(let i=1;i<ys.length;i++){
    const y=ys[i],next=Array.from({length:n+1},(_,j)=>point(j,y))
    for(let j=0;j<n;j++){
      const part=j%strips,glazed=part===strips-1,offset=2*Math.floor(j/strips)
      m.face([ring[j],next[j],next[j+1],ring[j+1]],glazed?f:part===0&&strips===3?nickel:stainless,
        glazed?[offset,offset,offset+2,offset+2]:undefined)
      // Close the irregular scalloped edge against the straight slab.
      if(i===1&&m.high&&ys[0]>29){
        const lo=ys[i-1]
        m.face([point(j,lo,true),ring[j],ring[j+1],point(j+1,lo,true)],shadow)
      }
      if(i===ys.length-1){
        m.face([point(j,y,true),point(j+1,y,true),next[j+1],next[j]],roofDeck)
      }
    }
    ring=next
  }
}

function spruce(m:Model,p:XZ[]){
  const street={...lobby,floor:5.6,origin:0}
  m.loft(p,p,0,5.6,street,terracotta)
  m.loft(p,p,5.6,28.1,brick,roofDeck)
  for(let i=0;i<4;i++){
    const {e,u,length}=facade(m,p[i],p[(i+1)%4])
    const bays=Math.round(length/(m.high?5.22:9))
    for(let j=0;j<=bays;j++){
      const a=u+length*(j/bays-.5)
      m.detail(()=>e.box(a,0,.61,.41,.1,5.81,terracotta))
      if(m.high)m.detail(()=>blade(e,a,5.79,27.9,.4,.185,terracotta))
    }
    for(const h of [5.64,27.78])e.box(u,.08,length,.41,h-.24,h+.24,terracotta)
    if(m.high)m.detail(()=>{
      for(let j=1;j<5;j++)e.box(u,.068,length,.206,5.47+4.5*j,5.67+4.5*j,precast)
    })
    if(i===3){
      e.box(u,.99,13.3,2.47,4.1,4.55,steel,white)
      e.box(u,2.15,13.35,.31,4.24,4.63,stainless)
      if(m.high)m.detail(()=>{
        e.doors(u,.22,6.1,4,nickel)
        for(const s of [-1,1]){
          e.post(u+5.93*s,1.91,.154,.1,4.15,stainless,8)
          e.box(u+4.8*s,1.14,2,.121,4.03,4.11,warm)
        }
      })
    }
  }
  curb(m,p,28.1,.77,terracotta,.31)

  // School roof on 7, then the residential terraces on 24, 40 and 52.
  // The broad Beekman Street (south) elevation stays flat all the way up.
  const step=(252.1-28.1)/69
  const tiers=[
    [7,24,-22.39,23.9,23.45,-12.95,10.32,-24.58,-.77],
    [24,40,-21.68,22.18,22.81,-11.92,9.25,-23.52,.52],
    [40,52,-20.93,21.42,22.06,-11.23,8.44,-22.22,1.04],
    [52,77,-20.14,20.18,21.36,-10.81,7.55,-21.4,1.69],
  ]
  for(const [a,b,l,r,back,x0,x1,front,join] of tiers){
    const lo=28.1+(a-7)*step,hi=28.1+(b-7)*step
    const cross=rect(r-l,back-join,(l+r)/2,(back+join)/2)
    const stem=rect(x1-x0,join-front,(x1+x0)/2,(join+front)/2)
    const skin={...matrix,floor:step,origin:28.1}
    m.loft(cross,cross,lo,hi,skin,roofDeck)
    m.loft(stem,stem,lo,hi,skin,roofDeck)
    const plan=[stem[0],stem[1],stem[2],...cross.slice(1),cross[0],stem[3]]
    const ys=levels(m,lo,hi,m.high?10.12:21)
    for(let i=0;i<8;i++)if(i!==4)folds(m,plan[i],plan[(i+1)%8],i,ys,step)
    curb(m,plan,hi-.27,.27,stainless,.32)
    for(const x of [l,r])m.box(x,back,.62,.36,lo,hi,stainless)
    if(m.high)m.detail(()=>{
      const e=new Elevation(m,0,1,back)
      for(let j=1;j<5;j++)blade(e,l+(r-l)*j/5,lo,hi,.21,.094,steel)
    })
  }
  const top=28.1+70*step
  for(const [x,z,w,d,h] of [[0,11.7,38.96,18.4,265.2],[-1.63,-8.36,17.17,21.79,263.36]]){
    m.box(x,z,w,d,top,h,vent,roofDeck)
    const lip=rect(w,d,x,z)
    curb(m,lip,h-.26,.41,stainless,.364)
    for(const [u,v] of lip)m.box(u,v,.67,.65,top,h,stainless)
  }
  if(m.high)m.detail(()=>{
    for(const x of [-12.51,10.83])equipment(m,x,12.24,265.2,3)
    equipment(m,-1.72,-9,263.36,3)
    equipment(m,15.21,-11.67,28.1,2)
  })
  else for(const x of [-11.7,10.74])fan(m,x,11.9,265.2,1.69,1.16)
  m.box(-1.1,9.6,8.79,10.32,265.2,268.19,louver,steel)
  m.box(-1.1,9.6,3.6,3.9,268.19,269.78,iron)
  m.beam([-1.1,269,9.6],[-1.1,270.46,19.96],.58,nickel,.62)
  m.drum(-1.1,9.6,.168,269.7,271.21,steel,6)
  m.drum(-1.1,9.6,.199,271.21,271.6,lamp,6)
}

// 56 LEONARD STREET
// The underside is visible on both the projecting villas and the external
// terraces. The guard glazing sits inside the lip of each exposed slab.
function terrace(e:Elevation,u:number,y:number,w:number,reach:number){
  const m=e.m,l=u-w*.5,r=u+w*.5,d=reach-.1
  e.box(u,reach*.5,w,reach+.09,y+.022,y+.298,precast,shadow)
  const line=[[l+.084,0],[l+.084,d],[r-.084,d],[r-.084,0]]
  const g={...railing,origin:y+.298}
  for(let i=1;i<4;i++){
    const [a,b]=line[i-1],[c,v]=line[i]
    const top=e.xyz(a,y+1.373,b),end=e.xyz(c,y+1.373,v)
    m.face([e.xyz(a,y+.298,b),e.xyz(c,y+.298,v),end,top],g)
    if(m.high)m.detail(()=>{
      // Folded stainless cap. Return the top toward the balcony floor.
      const scale=.096/Math.hypot(c-a,v-b),du=(v-b)*scale,dv=(a-c)*scale
      m.face([top,end,e.xyz(c,y+1.44,v),e.xyz(a,y+1.44,b)],nickel)
      m.face([e.xyz(a,y+1.44,b),e.xyz(c,y+1.44,v),e.xyz(c+du,y+1.44,v+dv),e.xyz(a+du,y+1.44,b+dv)],steel)
    })
  }
}

function room(m:Model,x:number,z:number,w:number,d:number,lo:number,hi:number,f:Finish){
  // Cast perimeter band, recessed glass, and flush terrace roof.
  m.box(x,z,w+.237,d+.237,lo,lo+.356,precast,concrete,shadow)
  const glass={...f,origin:lo-f.floor*Math.floor(lo/4.13)}
  m.box(x,z,w,d,lo+.356,hi,glass,roofDeck)
}

// The slabs become deeper and more irregular again above the narrow waist.
// Each row specifies the villa ceiling, main volume, projection side,
// center along the wall, width of the projection and cantilever length.
const villas=[
  [199.44,-1.57,-.97,27.24,22.2,1,-1.7,13.73,6.62],
  [204.61,1.3,-1.9,24.79,19.69,2,2.86,13.48,7.02],
  [209.93,-2.15,.81,24.54,20.67,0,-2.35,13.08,6.77],
  [215.35,1.5,1.78,23.7,20.36,3,-2.22,12.86,7.4],
  [220.89,-1.97,-1.89,24.72,19.46,1,2.43,13.59,7.56],
  [226.12,2.02,.49,24.91,19.01,0,4.7,13.16,6.29],
  [231.44,-2.09,.21,22.38,20.05,2,-1.47,15.97,5.96],
  [236.99,.77,-1.76,25.33,19.28,3,1.39,14.61,6.84],
  [242.6,-1.11,1.83,22.5,19.25,1,-1.04,15.88,6.87],
  [248.05,.43,.15,21.1,17.27,0,-3.88,11.74,5.79],
]

function leonard(m:Model){
  const deck=finish(0x98a4a3,37),glass=finish(0x577082,13,1.49,4.08)
  // Recessed double-height entrance at Leonard and Church.
  m.box(-2.39,.07,30.78,24.54,0,6.29,{...lobby,floor:6.29})
  m.box(-12.64,.27,11.58,26.31,0,6.3,deck)
  const entrance=new Elevation(m,0,-1,12.2)
  entrance.box(-4,.95,12.3,2.24,3.72,4.02,iron,precast)
  for(const x of [-15.93,-5.23,4.64,14.83]){
    m.drum(x,-14.72,.55,0,6.31,deck,m.high?10:5,.521,null)
    if(m.high)m.drum(x,11.96,.52,0,6.31,deck,8,.487,null)
  }
  if(m.high)m.detail(()=>{
    entrance.doors(-3.41,.249,4.62,4,black)
    for(const s of [-1,1]){
      entrance.box(-4+s*4.37,1.55,2.14,.094,3.649,3.724,warm)
      entrance.box(-4+s*5.75,.24,.28,.466,.12,6.29,nickel)
    }
  })
  // Lobby, parking and amenities have wider floor plates at street level.
  for(const [a,b,x,z,w,d] of [
    [6.29,10.12,-.76,-.93,35.47,27.13],
    [10.12,14.52,.09,-1.41,37.27,29.14],
    [14.52,18.59,-1.14,-.74,35.72,28.22],
    [18.59,22.73,1.77,-2.42,33.38,27.91],
    [22.73,26.89,-1.29,-1.34,34.23,28.34],
    [26.89,31.71,1.09,-1.04,33.78,26.22],
  ]){
    room(m,x,z,w,d,a,b,{...glass,floor:b-a})
    if(m.high)m.detail(()=>{
      const e=new Elevation(m,0,-1,d*.5-z)
      for(let k=-2;k<=2;k++)blade(e,-x+k*w/5,a+.35,b,.163,.131,nickel)
    })
  }
  let y=31.71
  for(let i=0;i<50;i++){
    const v=villas[i-40]
    const h=v?v[0]:31.71+(194.26-31.71)*(i+1)/40
    const x=v?v[1]:.81*Math.cos(i*1.691),z=v?v[2]:-.93+.66*Math.sin(i*1.63)
    const w=v?v[3]:27.76-.065*i+1.35*Math.sin(i*.849)
    const d=v?v[4]:22.93-.06*i+1.12*Math.cos(i*1.811)
    const glazing={...glass,floor:h-y}
    room(m,x,z,w,d,y,h,glazing)
    const plan=rect(w,d,x,z)
    const side=v?v[5]:(i*3+Math.floor(i/5))%4
    const faces=plan.map((p,j)=>facade(m,p,plan[(j+1)%4]))
    const {e,u,length}=faces[side]
    const width=v?v[7]:length*(.36+.22*((i*7)%9)/8)
    const pos=u+(v?v[6]:(length-width)*((i*3)%11-5)*.092)
    const reach=v?v[8]:Math.min(3.27+1.79*((i*5)%7)/6,i<4?2.02:4.67)
    const [cx,,cz]=e.xyz(pos,y,reach/2)
    room(m,cx,cz,e.nx?reach:width,e.nx?width:reach,y+.01,h-.007,glazing)

    // Do not hollow out the silhouette at distance. Keep at least one
    // cantilevered terrace and its outer glass line on every floor.
    for(let j=0;j<(m.high?2:1);j++){
      const face=faces[(side+1+j*2)%4]
      const bw=face.length*(v?.52:.34+.104*Math.sin(i*.787+j))
      const offset=(face.length-bw)*.46*((i+j)%2?1:-1)
      terrace(face.e,face.u+offset,y,bw,i<4?1.78:v?4.63:2.09+(i*17+j*7)%5*.386)
    }
    if(m.high){
      const opp=faces[(side+2)%4]
      if(i%3!==1)terrace(opp.e,opp.u+.33*opp.length*(i%2?1:-1),y,opp.length*.294,2.89)
      // Express the alternating deep jambs and transfer members directly
      // on the glazed faces of the projecting units.
      const nose=new Elevation(m,e.nx,e.nz,e.plane+reach)
      const cols=v?5:2
      m.detail(()=>{
        for(let j=0;j<=cols;j++)blade(nose,pos+width*(j/cols-.5),y+.37,h-.015,
          j===0||j===cols?.254:.092,j===0||j===cols?.14:.068,j===0||j===cols?deck:nickel)
      })
      if(v){
        const corner=(i%2?1:-1)*width*.376
        nose.box(pos+corner,.09,.46,.43,y+.24,h,deck)
        nose.box(pos,.111,width+.19,.23,h-.314,h,precast,shadow)
      }
    }
    y=h
  }
  const rooftop=rect(21.1,17.27,.43,.15)
  curb(m,rooftop,y,.61,precast,.23)
  m.box(-.16,-.2,10.16,10.71,y,249.94,vent,roofDeck)
  m.box(-.16,-.2,10.33,10.87,249.94,250.2,nickel,roofDeck)
  for(const s of [-1,1]){
    if(m.high)m.detail(()=>equipment(m,.35+7.36*s,-.06,y-.097,3))
    else m.detail(()=>fan(m,7.45*s,-.28,y,1.36,1.21))
  }
}

// 70 PINE STREET
const ashlar=finish(0xbdb2a2,4,2.17,3.748), pearl=finish(0xcec4b4,12,2.11,3.74)
const porphyry=finish(0x6c4740,0,1.29,1.77), opal=finish(0xd5dfe4,36)

// A limestone miniature of the entire tower forms the center mullion of
// each main portal. Its stepped shoulders divide the two banks of doors.
function pinePortal(e:Elevation,u:number){
  const m=e.m
  const arch=[[5.83,.16],[5.83,10.4],[4.81,12.46],[2.15,14.3],[0,14.87],
    [-2.15,14.3],[-4.81,12.46],[-5.83,10.4],[-5.83,.16]]
  const frame=arch.map(([a,y])=>e.xyz(u+a,y,.352))
  m.face(frame,{...lobby,pane:1.31,floor:3.43},arch.map(([a])=>a))
  for(let i=1;i<frame.length;i++){
    m.strut(frame[i-1],frame[i],.71,cutStone,.72)
    if(m.high)m.detail(()=>{
      const point=(j:number)=>e.xyz(u+arch[j][0]*.928,arch[j][1]*.965,.597)
      m.strut(point(i-1),point(i),.151,nickel)
    })
  }
  e.box(u,.433,10.86,.54,3.24,3.88,graphite,black)
  e.box(u,.448,10.71,.31,7.47,7.94,nickel,black)
  for(const s of [-1,1]){
    e.box(u+6.19*s,.086,.981,.991,.08,10.23,stone)
    e.box(u+6.19*s,.378,1.02,.64,.08,2.27,porphyry)
  }
  if(!m.high)return
  m.detail(()=>{
    for(const s of [-1,1]){
      const center=u+3*s
      e.doors(center,.421,4.28,3,nickel)
      e.lantern(u+5.952*s,.935,3.01,.283)
      e.box(center,.77,4.79,.13,3.44,3.557,brass)
      for(let i=1;i<=4;i++){
        const at=u+1.049*i*s
        e.box(at,.432,.078,.19,3.91,14.41-i*.488,stainless)
        e.beam(at,8.04,.517,u+s*.15,14.28-i*.121,.517,.098,nickel)
      }
    }
    e.box(u,.61,1.36,.86,.15,2.51,porphyry)
    e.box(u,.71,1.44,.79,2.51,2.83,stone)
    for(const [a,b,w] of [[2.83,3.44,1.17],[3.44,4.33,.94],[4.33,5.64,.61],[5.64,6.21,.42],[6.21,6.57,.24]]){
      e.box(u,.704,w,w*.5,a,b,cutStone)
    }
    e.post(u,.704,.063,6.57,7.064,nickel,6,.024)
  })
}

function pineBase(m:Model,p:XZ[]){
  m.loft(p,p,0,8.73,{...lobby,floor:4.365,pane:1.609},stone)
  m.loft(p,p,8.73,16.89,{...pearl,pane:2.34},stone)
  m.loft(p,p,16.89,38.51,ashlar,roofDeck)
  for(let j=0;j<3;j++){
    const {e,u,length}=facade(m,p[j],p[j+1])
    const count=[12,5,11][j]
    const main=(j===1?u:-e.plane*e.nx/e.nz)
    const west=main-29.7*e.nz
    for(let k=0;k<=count;k++){
      const pos=u+length*(k/count-.5)+(j===2&&k===0?.55:0)
      if(Math.abs(pos-main)<6.57||Math.abs(pos-west)<4.49&&j!==1)continue
      e.box(pos,.018,.876,.572,0,3.87,porphyry)
      blade(e,pos,3.86,16.93,.81,.26,cutStone)
    }
    if(m.high)m.detail(()=>{
      for(const y of [.91,4.16,8.74,16.77])e.box(u,.103,length,.244,y-.155,y+.155,y<4.2?granite:stone)
      for(let k=0;k<count;k++){
        const a=u+length*((k+.5)/count-.5)
        if(Math.abs(a-main)<6.58)continue
        // Stepped diamonds in the limestone spandrels.
        const ring=[e.xyz(a,12.04,0),e.xyz(a+.59,12.69,0),e.xyz(a,13.34,0),e.xyz(a-.59,12.69,0)]
        for(let n=0;n<4;n++)m.face([ring[n],ring[(n+1)%4],e.xyz(a,12.69,.353)],stone)
      }
    })
    if(j===1){
      e.box(u,.146,6.87,.32,3.27,3.93,nickel,black)
      if(m.high)m.detail(()=>e.revolve(u,.276,1.386,nickel))
    }else{
      pinePortal(e,main)
      e.box(west,.142,8.21,.51,6.87,7.44,cutStone)
      for(const s of [-1,1])e.box(west+3.72*s,.158,.69,.56,.16,6.88,stone)
      if(m.high)m.detail(()=>{
        e.panel(west,.061,5.67,.21,3.06,{...lobby,pane:1.41,floor:2.85,origin:.21})
        e.box(west,.155,5.89,.32,3.06,3.35,nickel,black)
        for(let k=-2;k<=2;k++)e.box(west+1.42*k,.094,.123,.132,.16,3.09,nickel)
        for(const side of [-1,1])e.box(west+side*1.42,.172,.74,.072,1.12,1.185,brass)
      })
    }
  }

  // Cedar, Pearl and Pine retreat at different floors. The longer west
  // shoulder steps back later than the setback over the Pearl frontage.
  let lo=38.51
  for(const [hi,left,right,north,south] of [
    [46.08,-42.36,30.85,-17.64,17.54],[57.49,-38.03,30.85,-16.24,16.34],
    [65.02,-38.03,27.26,-15.71,15.81],[76.36,-33.44,27.26,-14.43,14.53],
    [87.78,-33.44,23.21,-13.58,13.63],[99.15,-28.72,23.21,-12.74,12.76],
    [106.69,-28.72,20.17,-11.78,11.93],[114.27,-24.52,20.17,-10.86,10.91],
  ]){
    const plan=rect(right-left,south-north,(right+left)*.5,(south+north)*.5)
    m.loft(plan,plan,lo,hi,ashlar,roofDeck)
    curb(m,plan,hi,.417,stone,.2)
    if(m.high)m.detail(()=>{
      for(let j=0;j<4;j++){
        const {e,u,length}=facade(m,plan[j],plan[(j+1)%4])
        const count=Math.round(length/6.37)
        for(let k=0;k<=count;k++){
          const pos=u+length*(k/count-.5)
          blade(e,pos,lo,hi,.352,.176,stone)
        }
      }
    })
    lo=hi
  }
  if(m.high)m.detail(()=>{
    equipment(m,-20.66,-4.45,lo,2)
    equipment(m,-20.66,4.45,lo,2)
  })
  else m.detail(()=>fan(m,-20.66,-1.6,lo,1.49,1.1))
}

// Octagonal recesses, paired projecting window stacks and four short
// returns reproduce the eight-tiered outline on either side of the shaft.
function pineShaft(m:Model){
  const lo=114.27,hi=207.84
  m.box(0,0,22.12,17.16,lo,hi,ashlar,roofDeck)
  for(const s of [-1,1]){
    const front=new Elevation(m,0,s,8.58)
    if(m.high)for(const k of [-1,0,1])blade(front,k*1.747,lo,hi,.299,.188,stone)
    for(const t of [-1,1]){
      const facet:XZ[]=[[2.61,8.58],[11.06,8.58],[9.71,9.94],[3.52,9.94]]
      const plan=facet.map(([x,z]):XZ=>[x*t,z*s])
      if(s*t<0)plan.reverse()
      m.loft(plan,plan,lo,hi,pearl,roofDeck)
      const e=new Elevation(m,0,s,9.94)
      for(let i=0;i<=3;i++){
        if(!m.high&&i!==0&&i!==3)continue
        const u=(3.52+i*2.06)*s*t
        blade(e,u,lo,hi+.35,i%3===0?.434:.239,i%3===0?.281:.164,stone)
        if(m.high)m.detail(()=>{
          for(const y of [lo+1.2,hi-3.2])e.box(u,.124,.494,.43,y,y+1.39,cutStone)
        })
      }
    }
    // Narrow finger walls terminate in descending roof decks at both
    // ends of the rectangular central shaft.
    for(const [left,right,d,y] of [[11.06,13.3,9.44,204.09],[13.3,17.23,4.68,200.35]]){
      const x=s*(left+right)/2
      m.box(x,0,right-left,d,lo,y,pearl,roofDeck)
      const e=new Elevation(m,s,0,right)
      for(const a of [-1,1])blade(e,a*(d*.5-.112),lo,y+.46,.381,.24,cutStone)
      if(m.high)for(const a of [-1,1]){
        const end=new Elevation(m,0,a,d*.5)
        blade(end,x*a,lo,y,.28,.195,stone)
      }
      m.box(x,0,right-left+.23,d+.24,y,y+.45,stone,roofDeck)
    }
  }

  // A sequence of narrow, chamfered terraces carries the glass observatory.
  let base=hi
  for(const [y,a,b,c] of [[215.29,10.91,8.54,1.19],[222.74,9.81,8.44,1.49],
    [230.18,8.51,7.81,1.66],[237.63,7.34,6.71,1.62],[245.07,6.14,5.71,1.71],
    [248.83,5.41,5.11,1.42],[252.41,4.56,4.34,1.27]]){
    const plan:XZ[]=[[-a+c,-b],[a-c,-b],[a,-b+c],[a,b-c],[a-c,b],[-a+c,b],[-a,b-c],[-a,-b+c]]
    m.loft(plan,plan,base,y,y>245.1?{...lobby,origin:base,floor:y-base}:pearl,roofDeck)
    curb(m,plan,y-.24,.426,stone,.289)
    if(m.high){
      for(const [x,z] of plan)m.box(x,z,.46,.468,base,y+.39,cutStone)
      for(let i=0;i<8;i+=2){
        const {e,u}=facade(m,plan[i],plan[i+1])
        for(const s of [-1,1])blade(e,u+s*1.06,base,y,.286,.251,stone)
      }
    }
    base=y
  }
}

function pine(m:Model,plan:XZ[]){
  pineBase(m,plan)
  pineShaft(m)
  // The shaft terminates in a 27-foot tiered lantern beneath 97 feet
  // of faceted stainless steel. Narrow light strips follow its uprights.
  for(const [lo,hi,r] of [[252.41,255.34,3.81],[255.34,258.06,3.04],[258.06,260.64,2.28]]){
    m.drum(0,0,r,lo,hi,opal,8)
    m.drum(0,0,r+.08,hi-.24,hi,stainless,8)
    if(m.high)for(let i=0;i<8;i++){
      const a=i*Math.PI/4,x=r*Math.cos(a),z=r*Math.sin(a)
      m.box(x,z,.181,.181,lo,hi,nickel)
    }
  }
  const tip=290.2
  m.drum(0,0,1.95,260.64,264.41,steel,8,1.47)
  m.drum(0,0,1.47,264.41,282.13,stainless,8,.458)
  m.drum(0,0,.458,282.13,tip-.54,steel,8,.126)
  m.drum(0,0,.21,tip-.54,tip,lamp,6)
  if(m.high){
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,c=Math.cos(a),s=Math.sin(a)
      m.strut([c*1.47,264.4,s*1.47],[c*.459,282.13,s*.459],.121,i%2?nickel:opal,.117,.057)
    }
    for(const [y,r] of [[264.41,1.57],[271.62,1.155],[278.07,.755],[282.13,.525]])
      m.drum(0,0,r,y,y+.172,nickel,8)
  }
}

export function buildTower(m:Model,site:Site):boolean{
  switch(site.id){
    case 'pine-70': pine(m,site.plan);return true
    case 'leonard-56': leonard(m);return true
    case 'spruce-8': spruce(m,site.plan);return true
    default:return false
  }
}
