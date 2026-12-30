import type {XZ} from '../../core/types'
import {rng} from '../../core/math'
import type {Site} from './sites'
import {finish,at,lamp,slab,lobby,iron,white,roofDeck,steel,louver,type Model,type Finish,type Point} from './model'
import {hotels,hotelEdge,cross,stations,corridors,petals,type Hotel} from './marina-site'
import {circle,turn} from './plan'

const tau=2*Math.PI
const pearl=finish(0xe6e3d8,37,.78,1.85),sand=finish(0xc1b7a1,37,1.6,2.63)
const glass=finish(0x628898,40,1.66,3.43),aqua=finish(0x347a81,39),lagoon=finish(0x526c77,10,1.18,3.43)
const stainless=finish(0xbfc5c5,1),champagne=finish(0xb89e72,1),dark=finish(0x454e54,1)
const ivory=finish(0xe0ddd1,1),casing=finish(0xb9baba,37),teak=finish(0xad8966,0,2.21,.21)
const green=finish(0x506235,37),fronds=[finish(0x283e25,41),finish(0x44552d,41),finish(0x6b7e39,41),finish(0x384f2f,41)]

function strip(m:Model,a:Point,b:Point,c:Point,d:Point,f:Finish){
  m.face([a,b,c],f)
  m.face([a,c,d],f)
}

function hotel(m:Model,h:Hotel){
  const left=h.x-h.width/2,right=h.x+h.width/2
  const edge=(u:number,y:number,front:boolean,d=0):Point=>{
    const x=left+h.width*u
    const [a,b]=hotelEdge(h,left,y),[p,q]=hotelEdge(h,right,y)
    return [x,y,(front?b+(q-b)*u:a+(p-a)*u)+d]
  }
  // Two flared half-slabs come together above the lobby. The cantilevers
  // at each floor line follow the local curve instead of a flat gable wall.
  for(const front of [false,true]){
    const sign=front?1:-1
    const plan=(y:number):XZ[]=>{
      const a=edge(0,y,front)[2],b=edge(1,y,front)[2]
      const width=13.74
      const p:XZ[]=[[left,a],[right,b],[right,b-width*sign],[left,a-width*sign]]
      return front?p.reverse():p
    }
    const cuts=[0,8,17.9,30.14,42.54,56.74,73.89,90.17,109.48,191.03]
    for(let j=1;j<cuts.length;j++){
      const y=cuts[j-1],t=cuts[j]
      m.loft(plan(y),plan(t),y,t,j===1?lobby:front?glass:lagoon,j===cuts.length-1?roofDeck:null)
      for(const u of [0,1]){
        const s=u===0?-1:1
        const [x,,a]=edge(u,y,front),b=edge(u,t,front)[2]
        const p=(k:number,z:number):XZ[]=>[
          [x+s*k,z-13.62*sign],[x+s*(k+1.52),z-13.62*sign],
          [x+s*(k+1.52),z+sign*1.07],[x+s*k,z+sign*1.07]
        ]
        const wall=(z:number)=>s*sign>0?p(-.2,z):p(-.2,z).reverse()
        m.loft(wall(a),wall(b),y,t,pearl,j===cuts.length-1?ivory:null,null,false)
        m.strut([x+s*.91,y,a+1.08*sign],[x+s*.91,t,b+1.08*sign],.56,white,.41)
        if(m.high)m.detail(()=>{
          for(let k=1;k<=4;k++)m.strut([x+s*1.36,y,a-2.74*k*sign],[x+s*1.36,t,b-2.74*k*sign],.046,sand,.07)
        })
      }
      if(front)m.detail(()=>{
        const bars=h.width>57?36:32
        for(let k=0;k<=bars;k++){
          const u=k/bars,out=k%2?.17:.325
          m.strut(edge(u,y,true,out),edge(u,t,true,out),k%2?.1:.16,k%2?steel:ivory,k%2?.29:.61)
        }
      })
      else{
        for(let k=1;k<16;k++)m.strut(edge(k/16,y,false,-.63),edge(k/16,t,false,-.63),.315,ivory,1.49)
      }
    }
    for(let floor=0;floor<54;floor++){
      const y=7.98+3.43*floor
      if(front)m.detail(()=>m.strut(edge(0,y,true,.54),edge(1,y,true,.54),.96,stainless,.23))
      else m.strut(edge(0,y,false,-.54),edge(1,y,false,-.54),2.76,ivory,.72)
      if(!front||floor%7===0)m.strut(edge(0,y+.84,front,.77*sign),edge(1,y+.84,front,.77*sign),.17,front?dark:white,.13)
      if(m.high)m.detail(()=>{
        for(const u of [0,1]){
          const [x,,z]=edge(u,y,front),w=x+(u===0?-1.36:1.36)
          m.strut([w,y,z-13.41*sign],[w,y,z+.72*sign],.065,sand,.061)
        }
      })
    }
    for(let k=0;k<=8;k++)m.beam(edge(k/8,0,front,.63*sign),edge(k/8,8.28,front,.73*sign),.67,sand,.6)
  }
  for(const u of [0,1]){
    for(const y of [8,19.27,36.18,55.91]){
      const a=edge(u,y,false,13.42),b=edge(u,y,true,-13.42)
      if(b[2]-a[2]>1.1)m.beam(a,b,.81,steel,.85)
    }
  }
  const [a,b]=cross(h.x),z=(a+b)*.5
  m.box(h.x,z,h.width*.89,19,186,194.1,louver,slab)
  // Walkways running through the lower lobbies end at each tower's lot.
  for(const [from,to] of corridors(h)){
    const along=(x:number,y:number):Point=>[x,y,cross(x)[1]-5.5]
    m.beam(along(from,4.93),along(to,4.93),8.45,lobby,9.83)
    m.beam(along(from,10.04),along(to,10.04),9.51,ivory,.65)
  }
}

const bark=finish(0x635a4f,42,1,.132),collar=finish(0x564935,42,1,.086)
export function palm(m:Model,x:number,z:number,root:number,r:number,random:()=>number){
  const s=r*(.73+.224*random()),bearing=random()*tau
  const lean=turn(bearing,s*(.048+.077*random()),0)
  const head:Point=[x+lean[0],root+s,z+lean[1]]
  const foot:Point=[x,root,z]
  const bend:Point=[x+lean[0]*.28,root+s*.47,z+lean[1]*.28]
  const sides=m.high?8:5
  const ring=(p:Point,rad:number)=>circle(rad,sides,p[0],p[2])
  const mid=ring(bend,.132),neck=ring(head,.096)
  m.loft(ring(foot,.204),mid,root,bend[1],bark,null,null,false)
  m.loft(mid,neck,bend[1],head[1],bark,null,null,false)
  m.drum(head[0],head[2],.127,head[1]-.5,head[1]+.06,collar,7,.254)
  const n=m.high?19:12, steps=m.high?5:3
  const high=Math.min(root+s*1.65,root>190?206.92:1000)
  const roll=random()*tau
  for(let i=0;i<n;i++){
    const rank=(i+.15)/n
    const a=roll+i*2.399963+random()*.44
    const len=s*(.32+.233*Math.sin(rank*Math.PI)+random()*.154)
    const span=len*(.093+.049*random())
    const lift=.061+.99*rank, curve=1.03-.68*rank+random()*.26
    const twist=random()*.84-.405
    const f=fronds[(i%3+(rank>.63?1:0))%4]
    const p=(u:number,d:number):Point=>{
      const k=span*(.031+.969*Math.sin(.042+u*3.086))
      const [dx,dz]=turn(a,len*u*(1.-.67*rank*rank)*(1.-.27*(1-rank)*u*u),d*k+twist*u*u*len*.42)
      const up=len*(u*lift-curve*u*u)-k*Math.abs(d)*(.82+d*twist)
      const rise=up>0?up/(1+up/Math.max(.054,high-head[1])):up
      return [head[0]+dx,head[1]+rise,head[2]+dz]
    }
    // Fold both halves away from the midrib. The reverse side receives
    // transmitted sunlight, and remains visible from underneath the crown.
    const leaf=(a:Point,b:Point,c:Point,u:number[],v:number[])=>{
      m.face([a,b,c],f,u,v)
      m.face([c,b,a],f,u.reverse(),v.reverse())
    }
    for(let k=0;k<steps;k++){
      const a=k/steps,b=(k+1)/steps
      const mid=p(a,0),next=p(b,0)
      for(const d of [-1,1]){
        const left=p(a,d),right=p(b,d)
        leaf(mid,left,next,[a,a,b],[0,d,0])
        leaf(left,right,next,[a,b,b],[d,d,0])
      }
    }
  }
}

// A closed steel hull with a curved underside and a narrow rim. Cells on
// adjacent towers use the same endpoints. Each moves with its own support.
function park(m:Model,h:Hotel){
  const a=stations[h.from][0],b=stations[h.to][0]
  const deck=200.34
  for(let i=h.from;i<h.to;i++){
    const p=stations[i],q=stations[i+1]
    const footprint=(r:number):XZ[]=>{
      const section=(v:number[],s:number):XZ=>[v[0],(v[1]+v[2]+s*r*(v[2]-v[1]))*.5]
      return [section(p,-1),section(q,-1),section(q,1),section(p,1)]
    }
    const cuts=[[189.65,.246],[190.23,.48],[191.22,.683],[192.98,.85],[194.9,.947],[197.21,1],[199.82,1],[deck,1.015]]
    for(let j=1;j<cuts.length;j++){
      const [y,r]=cuts[j-1],[t,s]=cuts[j]
      const lo=footprint(r),hi=footprint(s)
      const f=j===7?ivory:j===6?dark:j<3?casing:pearl
      for(let k=0;k<4;k++){
        if(k===1&&i+1<h.to||k===3&&i>h.from)continue
        const next=(k+1)%4
        strip(m,at(lo[k],y),at(hi[k],t),at(hi[next],t),at(lo[next],y),f)
      }
      if(j===1)m.cap(lo,y,stainless,false)
      if(j===7)m.cap(hi,t,teak)
    }
    for(const u of [1,2]){
      const at=(v:number[],y:number):Point=>[v[0],y,v[u]]
      for(const y of [197.26,198.64,199.77,deck+1.28])m.strut(at(p,y),at(q,y),.23,y===198.64?champagne:steel,.16)
      m.strut(at(p,deck-.42),at(p,deck+1.31),.16,iron,.16)
      if(m.high)m.detail(()=>{
        const n=Math.ceil((q[0]-p[0])/1.81)
        for(let j=1;j<n;j++){
          const x=p[0]+j*(q[0]-p[0])/n,z=p[u]+j*(q[u]-p[u])/n
          m.strut([x,deck,z],[x,deck+1.31,z],.072,stainless,.093)
        }
      })
    }
    const lo=Math.max(-70,p[0]),hi=Math.min(81,q[0])
    if(hi<=lo)continue
    const pool=(edge:number)=>{
      const left=cross(lo)[1]-.96,right=cross(hi)[1]-.96
      const ring:XZ[]=[[lo,left-12.2-edge],[hi,right-12.2-edge],[hi,right+edge],[lo,left+edge]]
      return ring
    }
    m.loft(pool(.57),pool(.57),deck,deck+.39,pearl,ivory,null,false)
    m.loft(pool(0),pool(0),deck+.39,deck+.44,aqua,aqua,null,false)
    for(const s of [-.92,-13.12]){
      m.strut([lo,deck+.48,cross(lo)[1]+s],[hi,deck+.48,cross(hi)[1]+s],.18,white,.125)
    }
  }
  const random=rng(0x531+h.from)
  const west=Math.max(-134,a+3),east=Math.min(157,b-3)
  for(let x=west;x<east;x+=3.2+random()*2.11){
    const [u,v]=cross(x)
    const z=u+4.13+random()*1.4
    m.drum(x,z,2.78,deck,deck+.65,iron,9,2.78,green)
    palm(m,x,z,deck+.55,4.18+random()*1.16,random)
    if(x< -75||x>86){
      const edge=v-5.64-random()*5
      m.drum(x,edge,2.68,deck,deck+.59,teak,8,2.71,green)
      palm(m,x,edge,deck+.54,3.6+random()*1.87,random)
    }
  }
  if(m.high)m.detail(()=>{
    for(let x=Math.max(-68,a+1);x<Math.min(81,b-1);x+=1.58){
      const z=cross(x)[1]-15.73
      if(random()>.17){
        m.box(x,z,.81,1.84,deck+.04,deck+.42,dark,ivory)
        m.beam([x,deck+.43,z-.22],[x,deck+.84,z-.94],.81,ivory,.113)
      }
    }
  })
  for(const x of [h.x-16,h.x+9]){
    const [u,v]=cross(x)
    const r=x>82||x< -70?6.44:4.43
    const z=(u+v)*.5-(r<5?4.8:0)
    m.box(x,z,15.26,r*2,deck,204.73,glass,slab)
    m.box(x,z,16.92,r*2+1.48,204.69,205.24,white,roofDeck)
    m.box(x+2,z,8.31,r,205.13,206.3,louver,iron)
    m.drum(x+2,z,.17,206.23,207,lamp,7)
  }
}

function museum(m:Model){
  const n=m.high?30:16
  m.drum(0,0,8.6,-2.28,9.02,lobby,n,9.45,iron)
  m.drum(0,0,8.95,8.65,20.81,casing,n,19.06,roofDeck)
  m.ring(0,0,16.7,5.91,20.74,1.51,n,pearl)
  m.drum(0,0,9.68,20.71,21,lagoon,n)
  for(let i=0;i<10;i++){
    const a=i*tau/10,s=petals[i],r=36.5+(s-22)*.191
    const tip=turn(a,15.9,0)
    m.strut(at(turn(a,12,0),0),at(tip,12.6),1.05,steel,1.35)
    m.strut(at(turn(a+.056,15,0),0),at(turn(a-.05,12.8,0),13),.54,iron,.66)
    // The outward face sweeps up to meet the skylight. A hollow central
    // well and the ribs between adjacent petals remain visible from above.
    const point=(u:number,v:number,inside:boolean):Point=>{
      const top=s-2.2*v*v
      const y=inside?(17.9+(top-17.9)*u**2.34):(9.26+(top-9.26)*u**2.04)
      const delta=(inside?7.8:0)*(1-u*.11)
      const len=14.3+(r-14.3)*Math.sin(u*1.49)-delta-1.07*v*v*u
      const az=a+v*(.318-.116*u**1.51)
      return at(turn(az,len,0),y)
    }
    const segments=m.high?26:16,rows=m.high?12:8
    for(let k=0;k<segments;k++){
      const u=k/segments,v=(k+1)/segments
      for(let j=0;j<rows;j++){
        const t=j*2/rows-1,z=(j+1)*2/rows-1
        strip(m,point(u,t,false),point(v,t,false),point(v,z,false),point(u,z,false),pearl)
        strip(m,point(u,t,true),point(u,z,true),point(v,z,true),point(v,t,true),casing)
      }
      for(const d of [-1,1]){
        const p=d===1?u:v,q=d===1?v:u
        strip(m,point(p,d,false),point(q,d,false),point(q,d,true),point(p,d,true),ivory)
        m.strut(point(u,d,false),point(v,d,false),.16,sand,.214)
      }
    }
    for(let j=0;j<rows;j++){
      const u=2*j/rows-1,v=2*(j+1)/rows-1
      strip(m,point(1,u,false),point(1,u,true),point(1,v,true),point(1,v,false),lagoon)
      m.strut(point(1,u,false),point(1,v,false),.28,ivory,.23)
      m.strut(point(1,u,false),point(1,u,true),.162,stainless,.17)
    }
  }
}

export function buildBay(m:Model,site:Site){
  if(site.id==='artscience'){museum(m);return true}
  const h=hotels.find(p=>p.id===site.id)
  if(!h)return false
  hotel(m,h)
  park(m,h)
  return true
}
