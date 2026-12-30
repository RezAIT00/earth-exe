import type {XZ} from '../../core/types'
import type {Site} from './sites'
import {at,finish,iron,lamp,lobby,louver,polar,roofDeck,slab,steel,warm,white,type Finish,type Model,type Point} from './model'
import {circle,turn,chamfered} from './plan'
import {financialPlan,jinMao,pearlCenters,shanghaiPlan,shoulder} from './pudong-site'
const pearl=finish(0xd7d4c9,0),nickel=finish(0xb6c1c7,1),bright=finish(0xe8edec,1)
const zinc=finish(0x949799,1),beige=finish(0xb6a88b),charcoal=finish(0x444c50,1)
const sky=finish(0x7d9fb2,2,1.64,4.27),jade=finish(0x658a9d,2,1.46,4.3),office=finish(0x435965,10,1.44,4.39)
const port=finish(0x628295,11,1.7,3.6),silver=finish(0x91a0a6,2,1.39,4.06)
const red=finish(0xb32d47,1),rose=finish(0xb4627b,1),wine=finish(0x602438,1)
const tau=2*Math.PI

function spiral(m:Model){
  const n=m.high?48:30
  // At the crown the inner shaft emerges into the open notch of the
  // double wall. Keep that opening visible looking down from above.
  m.drum(0,0,22,0,558,office,18,17,roofDeck)
  m.drum(0,0,18.9,558,583,port,22,18.3,roofDeck)
  m.drum(0,0,11.8,583,590,louver,16,11.6,steel)
  for(let i=0;i<8;i++){
    const [x,z]=turn(tau*i/8,14.18,0)
    m.drum(x,z,1.8,583,584.88,iron,8,1.8,steel)
  }
  const ring=shanghaiPlan(0,n,2.45)
  m.loft(ring,shanghaiPlan(13,n,.71),0,13,lobby,slab)
  for(const y of [2.4,9.6,12.8])m.rim(shanghaiPlan(y,n,2.54-y*.123),y,.51,bright,.78)
  for(let i=0;i<n;i+=2){
    m.strut(at(ring[i],.24),at(shanghaiPlan(13,n,.77)[i],13.39),.65,steel)
  }
  const floors=[13,35,57,76,80,102,124,146,150,172,194,216,220,242,264,286,290,
    312,334,356,360,382,404,426,430,452,474,496,500,522,544,562,570,589]
  for(let j=1;j<floors.length;j++){
    const y=floors[j-1],h=floors[j]
    const lo=shanghaiPlan(y,n),hi=shanghaiPlan(h,n)
    const band=h-y<=8
    m.loft(lo,hi,y,h,band?port:sky,null)
    if(band)m.rim(lo,y,.54,nickel,.54)
    // The swept silver leading edge and two return channels are continuous
    // physical mullions. A single horizontal cut opens each affected bay.
    for(let i=0;i<n;i++){
      const seam=i===0||i===1||i===n-1
      if(!seam&&i%(m.high?3:5))continue
      m.strut(at(lo[i],y),at(hi[i],h),i===0?1.52:seam?.94:.28,i===1?charcoal:i===0?bright:nickel,seam?1.17:.38)
    }
    if(m.high)m.detail(()=>{
      for(let i=0;i<n;i++)if(i%3)m.strut(at(lo[i],y),at(hi[i],h),.14,steel,.26)
    })
  }
  const top=shanghaiPlan(632,n),base=shanghaiPlan(589,n)
  const tip=(j:number):Point=>at(top[j],632-34*j/n)
  for(let i=0;i<n-1;i++){
    const a=at(base[i],589),b=at(base[i+1],589),c=tip(i),d=tip(i+1)
    m.face([a,c,d],jade,[i*3,i*3,(i+1)*3])
    m.face([a,d,b],jade,[i*3,(i+1)*3,(i+1)*3])
    m.strut(c,d,.78,bright,.73)
    m.strut(a,c,i===0?.92:.35,nickel)
    if(i%4===0)m.strut([c[0]*.56,585,c[2]*.56],c,.38,iron)
  }
  m.strut(at(base[n-1],589),tip(n-1),1.12,nickel)
  const a=tip(0)
  m.drum(a[0],a[2],.45,631,632,lamp,8)
}

function finance(m:Model){
  m.drum(0,0,10.12,0,424,office,12,10.12,roofDeck)
  const stops=[0,14,55,97,139,181,223,265,307,349,391,430]
  for(let k=1;k<stops.length;k++){
    const y=stops[k-1],h=stops[k],a=financialPlan(y),b=financialPlan(h)
    m.loft(a,b,y,h,y===0?lobby:jade,h===430?slab:null)
    for(let i=0;i<6;i++)m.strut(at(a[i],y),at(b[i],h),i%3===0?1.29:1.92,i%3===0?steel:bright,1.16)
    m.rim(b,h,.73,steel,.49)
    if(k%2===0){
      m.rim(b,h-1.71,2.7,charcoal,.42)
      m.rim(b,h-3.15,.4,bright,.48)
    }
    // Diagonal structural braces visible through the two broad elevations.
    if(y>0)for(const j of [1,4]){
      const corner=(p:XZ[],t:number):XZ=>[p[j][0]*(1-t)+p[j+1][0]*t,p[j][1]]
      const l=at(corner(a,.03),y),r=at(corner(a,.97),y)
      m.strut(l,at(corner(b,.97),h),.38,steel,.51)
      m.strut(r,at(corner(b,.03),h),.38,steel,.51)
      if(m.high)m.detail(()=>{
        for(let i=1;i<10;i++)m.strut(at(corner(a,i/10),y),at(corner(b,i/10),h),.152,nickel,.23)
      })
    }
  }
  // The sky bridge connects the two shoulders over an actual air gap.
  for(const sign of [-1,1]){
    const a=shoulder(sign,430),b=shoulder(sign,470)
    m.loft(a,b,430,470,jade,null)
    for(let i=0;i<5;i++)m.strut(at(a[i],430),at(b[i],470),i===0||i===4?1.53:1.12,bright,1.16)
    m.rim(a,430,.65,nickel,.35)
    m.rim(b,470,.7,nickel,.35)
  }
  const lip=financialPlan(470),crown=financialPlan(492)
  m.loft(lip,crown,470,492,office,roofDeck,steel)
  for(const y of [470.5,474.3,478.1,486.7,491.48])m.rim(financialPlan(y),y,y>491?.9:.61,nickel,.65)
  for(let j=0;j<6;j++){
    m.strut(at(lip[j],470),at(crown[j],492),1.26,bright)
    if(j===0||j===3)m.drum(crown[j][0],crown[j][1],.42,491.42,492,lamp,6)
  }
  for(const d of [-1,1]){
    m.box(d*25,0,8.62,7.18,491.79,492,iron)
    m.box(d*14,0,10,5.3,.1,11,office)
  }
}

function golden(m:Model){
  m.box(0,0,26.84,26.84,0,375,office,roofDeck)
  const p=(i:number,x:number,y:number,z:number)=>at(turn(i*Math.PI/2,x,z),y)
  let low=0
  for(let j=0;j<jinMao.length;j++){
    const [h,r]=jinMao[j]
    const a=Math.min(26.83,r*.78),w=Math.min(9.08,r*.31)
    const shell=chamfered(a*2,a*2,Math.min(4.1,a*.178))
    m.loft(shell,shell,low,h,low?silver:lobby,roofDeck)
    m.rim(shell,h-.37,.75,bright,.62)
    for(let i=0;i<4;i++){
      const wall=[[-w,a-.25],[w,a-.25],[w,r-1.28],[w-1.28,r],[1.1-w,r],[-w,r-1.28]]
        .map(([x,z])=>turn(i*Math.PI/2,x,z))
      if(r>a+1.6)m.loft(wall,wall,low,h,office,roofDeck)
      for(const sign of [-1,1]){
        const x=sign*(w-.61)
        m.strut(p(i,x,low,r-.52),p(i,x,h,r-.52),1.38,nickel,.97)
        const span=r-a
        if(span>2.1){
          const y=Math.min(5.62,(h-low)*.48)
          m.beam(p(i,x,h-y,r-.4),p(i,x,h,r+1.34),.68,bright,.58)
        }
      }
      const e=Math.min(4.1,a*.178)
      m.strut(p(i,a-e*.55,low,a-e*.55),p(i,a-e*.55,h,a-e*.55),1.78,steel,1.6)
      m.beam(p(i,-w-.16,h-.68,r),p(i,w+.16,h-.68,r),.98,bright,.95)
      if(m.high)m.detail(()=>{
        for(let k=-3;k<=3;k++)m.strut(p(i,k*w*.205,low,r+.06),p(i,k*w*.205,h,r+.06),.174,steel,.41)
        for(const side of [-1,1])for(const t of [.27,.58,.83]){
          const x=side*(w+(a-e-w)*t)
          m.strut(p(i,x,low,a+.12),p(i,x,h,a+.12),.236,nickel,.34)
        }
      })
    }
    low=h
  }
  // Open steel lantern with diminishing octagonal rings and a mast.
  const crown=[[375,15.3],[382,11.23],[390,8.75],[397,4.8],[407,1.23]]
  m.drum(0,0,8.31,375,400,louver,8,2.25)
  for(let j=1;j<crown.length;j++){
    const [y,r]=crown[j-1],[h,u]=crown[j]
    m.ring(0,0,r,.74,y,.89,8,nickel)
    for(let i=0;i<8;i++){
      m.strut(polar(r,i,8,y),polar(u,i,8,h),.63,bright)
      m.strut(polar(r,i,8,y),polar(u,i+1,8,h),.34,steel)
    }
  }
  m.drum(0,0,1.19,402,420.55,steel,10,.49)
  m.drum(0,0,.5,420.55,421,lamp,6)
}

function globe(m:Model,y:number,radius:number,large:boolean){
  const n=m.high?28:18,bands=large?14:8
  for(let k=0;k<bands;k++){
    const a=(k/bands-.5)*Math.PI*.955,b=((k+1)/bands-.5)*Math.PI*.955
    const low=y+radius*Math.sin(a),high=y+radius*Math.sin(b)
    const r=radius*Math.cos(a),u=radius*Math.cos(b)
    const horizontal=large&&Math.abs(k+.5-bands/2)<1.01
    const f=horizontal?port:k%3===1?rose:red
    m.drum(0,0,r,low,high,f,n,u,null)
    if(large){
      m.ring(0,0,r+.09,.22,low,.17,n,k%2?wine:pearl)
      for(let i=0;i<n;i++){
        m.strut(polar(r,i,n,low),polar(u,i+1,n,high),.147,rose)
        if(m.high)m.detail(()=>m.strut(polar(r,i,n,low),polar(u,i-1,n,high),.125,steel))
      }
    }
  }
  m.ring(0,0,radius*1.046,.89,y-.48,.98,n,pearl)
  if(large)m.ring(0,0,radius*1.05,.77,y+.59,.21,n,warm)
}
function broadcast(m:Model){
  const n=m.high?20:12
  for(const [x,z] of pearlCenters){
    m.drum(x,z,4.58,.1,275,pearl,n,4.5,slab)
    const [a,b]=[x*4.74,z*4.74]
    m.drum(a,b,5.84,0,3.01,beige,n,5.13)
    m.loft(circle(4.67,n,a,b),circle(4.36,n,x,z),2.94,61.7,white,slab)
    if(m.high){
      for(const sign of [-1,1]){
        const p=turn(sign*1.22,x*.497,z*.497)
        m.strut([x+p[0],1,z+p[1]],[x+p[0],259,z+p[1]],.35,nickel,.45)
      }
    }
  }
  m.drum(0,0,6.6,0,119,port,12,6.38)
  for(const y of [118,140,163,185,208,230]){
    const floor=circle(12.39,6)
    m.loft(floor,floor,y,y+8.1,office,steel)
    m.rim(floor,y+1.4,.62,white,.54)
    for(const [x,z] of pearlCenters){
      const [a,b]=turn(Math.PI/3,x*.83,z*.83)
      m.drum(a,b,4.93,y+1,y+7.12,rose,10,4.91,pearl)
    }
  }
  globe(m,93.5,24.99,true)
  globe(m,275,22.51,true)
  m.drum(0,0,4.17,274,349,pearl,n,3.41)
  globe(m,350.9,7.44,false)
  m.drum(0,0,2.62,350,407,white,n,2.19)
  m.drum(0,0,1.24,406.94,467.23,steel,12,.71)
  for(let y=360;y<465;y+=12){
    const r=y<404?2.63:1.23
    m.drum(0,0,r,y,y+5.85,red,12,r-.18)
    m.drum(0,0,r+.22,y+5.81,y+6.18,bright,12)
  }
  m.drum(0,0,.7,467.21,468,lamp,8)
}

export function buildPudong(m:Model,site:Site){
  switch(site.id){
    case 'shanghai-tower':spiral(m);return true
    case 'swfc':finance(m);return true
    case 'jin-mao':golden(m);return true
    case 'oriental-pearl':broadcast(m);return true
    default:return false
  }
}
