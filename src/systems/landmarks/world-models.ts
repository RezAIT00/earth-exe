import type {XZ} from '../../core/types'
import {finish,steel,iron,roofDeck,lobby,louver,lamp,at,slab,white} from './model'
import type {Model,Finish} from './model'
import type {Site} from './sites'
import {eiffel} from './paris'
import {buildGarden} from './gardens'
import {buildBayfront} from './bayfront'
import {buildBay} from './marina'
import {buildLondon} from './london'
import {tocho,cocoon} from './tokyo'
import {buildPudong} from './pudong'
import {market} from './souk'
import {buildDubai} from './dubai'
import {wings,halfWidth,turn,lobe} from './world-sites'

const titanium=finish(0xc0cacf,1), chrome=finish(0xe3e9e7,1)
const champagne=finish(0xb79c72,1),limestone=finish(0xb8a988,0)
const silver=finish(0x7195ac,2,1.47,3.92), shade=finish(0x4f7188,11,1.45,3.92)
const crown=finish(0x7d9caf,2,1.38,4.05)
const tau=2*Math.PI
function deck(m:Model,ring:XZ[],y0:number,y1:number,f:Finish,top:Finish=f){
  m.loft(ring,ring,y0,y1,f,top,null,false)
}

function entrance(m:Model,i:number){
  const a=i*tau/3
  const p=(u:number,v:number)=>turn(a,u,v)
  const plan=[[8,-20],[70,-12.9],[93,0],[70,12.9],[8,20]].map(([u,v])=>p(u,v))
  m.loft(plan,plan,0,14.45,lobby,limestone)
  deck(m,plan,14.45,15,white)
  const bridge=[[64,-8],[83,-8],[94,0],[83,8],[64,8]].map(([u,v])=>p(u,v))
  deck(m,bridge,5.2,5.68,champagne,titanium)
  for(const s of [-1,1]){
    const first=p(17.4,19*s),last=p(70.8,13*s)
    for(let j=0;j<9;j++){
      const foot=p(18+6.55*j,s*(19.2-.744*j))
      m.strut(at(foot,.1),at(foot,14.92),.54,limestone,.55)
      if(m.high)m.detail(()=>{
        m.strut(at(foot,.15),at(p(18.4+6.55*j,s*(19.8-.744*j)),6.1),.125,chrome)
      })
    }
    for(const y of [1,6.5,12.65,14.95])m.beam(at(first,y),at(last,y),.85,titanium,.47)
    m.strut(at(p(86,5.48*s),.1),at(p(86,5.48*s),5.33),.42,steel)
  }
  const [x,z]=turn(a+Math.PI/3,23.5,0)
  m.drum(x,z,12.2,0,12.5,lobby,m.high?24:12,13.7,slab)
  m.drum(x,z,14,12.5,14.7,titanium,18,12,roofDeck)
  m.drum(x,z,9.4,14.7,16.05,shade,18,7.1,titanium)
}

function fin(m:Model,i:number,length:number,y0:number,y1:number){
  const width=halfWidth(length),base=length>21?14.17:10.2
  const n=m.high?14:8
  const ring=lobe(i,length,width,base,n)
  const f=length>30?silver:crown
  m.loft(ring,ring,y0,y1-.55,f,null)
  deck(m,ring,y1-.55,y1,titanium,roofDeck)
  const outer=lobe(i,length+.18,width+.17,base+.13,n)
  m.rim(outer,y1+.35,.72,chrome,.24)
  // Paired stainless fins separate the curved glazed bays. The major
  // double-height mechanical floors continue through all three wings.
  const a=i*tau/3
  for(const sign of [-1,1]){
    const u=length-Math.min(width,length*.47)
    for(let j=0;j<2;j++){
      const p=turn(a,u-j*.56,(width+.21)*sign)
      m.strut(at(p,y0),at(p,y1+.61),.27,titanium,.41)
    }
    if(length>29){
      const count=Math.floor((u-8)/7.5)
      for(let j=1;j<count;j++){
        const t=j/count
        const pt=turn(a,7.85+(u-7.85)*t,sign*(base+(width-base)*t+.17))
        m.strut(at(pt,y0),at(pt,y1),.29,steel,.34)
      }
    }
  }
  if(m.high)m.detail(()=>{
    for(let j=2;j<outer.length-2;j++){
      m.strut(at(outer[j],y0),at(outer[j],y1+.37),.108,titanium,.185)
    }
    m.rim(outer,y1+1.12,.109,steel,.13)
    for(let j=1;j<outer.length-1;j++)m.strut(at(outer[j],y1+.54),at(outer[j],y1+1.15),.083,steel)
  })
  for(const y of [66,128,198,271,343,420,496,570]){
    if(y1<y+.2||y0>y+6.4)continue
    const lo=Math.max(y+.03,y0),hi=Math.min(y1-.05,y+6.5)
    if(hi-lo<.1)continue
    m.loft(outer,outer,lo,hi,louver,null,null,false)
    for(const h of [lo,hi])m.rim(outer,h,.54,chrome,.33)
  }
  if(length>21){
    const [x,z]=turn(a,length-4,0)
    m.drum(x,z,1.13,y1,y1+.89,iron,6,1.13,steel)
    if(length<60)m.drum(x,z,.25,y1+.88,y1+1.48,lamp,6)
  }
}

function khalifa(m:Model){
  for(let i=0;i<3;i++){
    entrance(m,i)
    let base=14.98
    for(const [top,len] of wings[i]){fin(m,i,len,base,top);base=top}
  }
  // A continuous buttressed core stays visible through the staggered
  // terraces as the outer bays fall away towards the steel pinnacle.
  const n=m.high?30:18
  m.drum(0,0,16.2,0,520,shade,n,15.4,roofDeck)
  m.drum(0,0,15.27,520,580,crown,n,14.3,titanium)
  for(let i=0;i<3;i++){
    const a=(i+.5)*tau/3
    for(const sign of [-1,1]){
      const q=turn(a,16.22,sign*1)
      m.beam(at(q,15),at(turn(a,15.41,sign*.62),520),.62,chrome,.72,.47)
    }
  }
  for(const [j,[y,h,r]] of [[580,605,13.62],[605,625,11.77],[625,645,10.62],[645,660,9.4],
    [660,680,8.92],[680,700,7.6],[700,710,6.35],[710,720,4.81],[720,740,3.62],[740,760,2.34]].entries()){
    const a=(j%3)*tau/3
    const [x,z]=turn(a,r*.14,0)
    m.drum(x,z,r,y,h-.52,j<6?crown:titanium,n,r*.99,null)
    m.drum(x,z,r+.08,h-.52,h,chrome,n,r+.08,slab)
    const [u,v]=turn(a,r*.83,0)
    m.drum(u,v,r*.53,y,h-1.2,j<5?silver:titanium,m.high?14:8,r*.4,chrome)
    m.drum(u,v,.18,h-1.18,h+.5,lamp,6)
    if(m.high)for(let k=0;k<6;k++){
      const [dx,dz]=turn(k*tau/6,r+.06,0)
      m.strut([x+dx,y,z+dz],[x+dx,h,z+dz],.22,chrome)
    }
  }
  m.drum(0,0,1.59,759,790,titanium,12,1.31)
  m.drum(0,0,1.31,790,823.6,steel,12,.71)
  for(const h of [761,782,798,811,821])m.drum(0,0,1.7-(h-761)*.009,h,h+.52,iron,12)
  m.drum(0,0,.72,823.6,827.45,chrome,10,.49)
  m.drum(0,0,.52,827.45,828,lamp,8,.46)
}
export function buildWorldTower(m:Model,site:Site){
  switch(site.id){
    case 'tocho':tocho(m);return true
    case 'cocoon':cocoon(m);return true
    case 'eiffel':eiffel(m);return true
    case 'al-bahar':market(m);return true
    case 'khalifa':khalifa(m);return true
    default:return buildDubai(m,site.id)||buildPudong(m,site)||buildLondon(m,site)||buildBay(m,site)||buildBayfront(m,site)||buildGarden(m,site)
  }
}
