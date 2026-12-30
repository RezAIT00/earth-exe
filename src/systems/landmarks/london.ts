import type {XZ} from '../../core/types'
import type {Site} from './sites'
import {finish,steel,iron,lobby,slab,louver,roofDeck,at,lamp,white,warm} from './model'
import type {Model,Finish,Point} from './model'
import {turn} from './plan'
import {shardPads,shardPlan,shardTips,axeR,bishopParts,bishopH,gardenSize,wedge} from './london-site'
import {belfast} from './belfast'

const sky=finish(0x7496a9,2,1.54,4.14),ice=finish(0x93b3c2,2,1.27,3.89)
const pale=finish(0x90a8b4,11,1.41,3.9),shadow=finish(0x375360,10,1.57,4.04)
const lead=finish(0x6b7f89,1),aluminium=finish(0xd9e2e6,1),zinc=finish(0x929da0,1)
const terracotta=finish(0xb05931,1),ochre=finish(0xe0ae44,1),signal=finish(0xec9f32,6)
const sunshade=finish(0x668692,38,1.54,4.14)
const grid=finish(0x536375,10,1.24,3.98),bay=finish(0x506d7a,13,1.45,4.05)
const tau=Math.PI*2

function shard(m:Model){
  m.loft(shardPlan(0),shardPlan(14),0,14,lobby,slab)
  // Continuous recessed envelope behind the nine measured perimeter runs.
  // The last blades extend above it, exposing the lateral steelwork.
  const core=(y:number)=>shardPlan(y).map(([x,z]):XZ=>[x*.962,z*.962])
  m.loft(core(13.8),core(245),13.8,245,shadow,roofDeck)
  m.drum(0,0,5.83,245,257.62,louver,8,4.12,slab)
  for(let j=0;j<shardPads.length;j++){
    const k=(j+1)%shardPads.length
    const [x,z]=shardPads[j],dx=shardPads[k][0]-x,dz=shardPads[k][1]-z
    const width=Math.hypot(dx,dz)
    const point=(f:number,y:number,out=.13):Point=>{
      const scale=1-.869*y/309.6
      return [(x+f*dx)*scale+.0045*y+dz*out/width,y,(z+f*dz)*scale-.0027*y-dx*out/width]
    }
    const end=shardTips[j],first=j%3===1?-.015:-.091,last=j%3===0?1.12:.977
    const surface=j%3===2?pale:j%3===0?sky:ice
    const levels=[8.72,29,57,93,126,161,186,207,223,235,245,252,264,277,293,end].filter(y=>y<=end)
    for(let i=1;i<levels.length;i++){
      const y=levels[i-1],t=levels[i]
      if(y>=t)continue
      const wall=[point(first,y),point(first,t),point(last,t),point(last,y)]
      const u=(w:number,v:number)=>(w-.5)*width*(1-.869*v/309.6)
      const f=[u(first,y),u(first,t),u(last,t),u(last,y)]
      m.face(wall,surface,f)
      if(y>=235)m.face(wall.reverse(),bay,f.reverse())
      m.strut(point(first,y,.23),point(first,t,.23),.29,aluminium,.34)
      m.strut(point(last,y,.2),point(last,t,.2),.26,steel,.34)
      if(y>=235){
        m.strut(point(first,y,-.17),point(last,y,-.17),.43,steel,.53)
        m.strut(point(first,y,-.23),point(last,t,-.23),.36,lead,.42)
        m.strut(point(last,y,-.23),point(first,t,-.23),.36,lead,.42)
      }
      if(m.high)m.detail(()=>{
        const n=Math.max(1,Math.round(width*(1-.869*y/309.6)/2.77))
        for(let v=1;v<n;v++)m.strut(point(v/n,y,.2),point(v/n,t,.2),.088,steel,.129)
      })
    }
    for(const y of [8.78,14.05,88.77,125.68,161.42,209,234.8,end-.26])
      m.strut(point(first,y,.19),point(last,y,.19),.22,aluminium,.42)
    for(const y of [92.52,124,156.1,207.1]){
      const s=point(first,y),t=point(last,y)
      m.beam(s,t,.44,lead,1.18)
    }
    for(let i=0;i<5;i++){
      m.strut(point(i/5,0,.31),point(i/5,9.24,.31),.63,iron,.45)
      m.strut(point(i/5,7.6,-.43),point(i/5,8.09,3.12),.22,aluminium,.36)
    }
    m.beam(point(.01,8.14,1.4),point(1,8.14,1.4),3.54,steel,.31)
    if(end>300){
      const p=point(.64,end)
      m.drum(p[0],p[2],.29,end-.58,end,lamp,8)
    }
  }
  for(let i=0;i<4;i++){
    const q=i*tau/4
    const pos=(y:number)=>at(turn(q,6.32-(y-237)*.057,0),y)
    m.strut(pos(243),pos(301),.55,steel,.5)
    for(let y=254;y<298;y+=8)m.strut(pos(y),at(turn(q+tau/4,6.32-(y-229)*.057,0),y+8),.24,zinc)
  }
}

function axe(m:Model){
  // Six interleaved atria rotate by half a bay on each two-floor truss.
  // Connect alternating ring nodes to give each diamond two real facets.
  const sectors=36,h=4.04
  const pos=(col:number,y:number,r=0)=>at(turn(tau*col/sectors,axeR(y)+r,0),y)
  m.drum(0,0,14.21,0,158.26,grid,18,11.52,roofDeck)
  m.drum(0,0,21.62,0,8.13,lobby,36,23.23,lead)
  for(let j=0;j<18;j++){
    const k=j*2
    m.strut(pos(k,0,-1.11),pos(k+1,2*h,.08),.75,lead,.62)
    m.strut(pos(k,0,-1.11),pos(k-1,2*h,.08),.75,aluminium,.62)
    m.strut(pos(k,0,-.89),pos(k+2,0,-.89),1.15,zinc,.56)
  }
  const levels=[...Array.from({length:39},(_,i)=>(i+2)*h),164.96,168.16,171.26,173.84,175.97,177.81,179.18,179.78]
  for(let i=1;i<levels.length;i++){
    const y=levels[i-1],t=levels[i]
    for(let j=0;j<sectors;j++){
      const a=j+(i-1)*.5
      const p=pos(a,y),q=pos(a+.5,t),r=pos(a+1.5,t),s=pos(a+1,y)
      const dark=(j+1)%6<2&&y<159.8
      const mat=dark?grid:y>159?bay:j%2?ice:pale
      const u=j*4.27
      m.face([p,q,s],mat,[u,u+2.135,u+4.27])
      m.face([s,q,r],mat,[u+4.27,u+2.135,u+6.405])
      if(y<160){
        m.strut(pos(a,y,.14),pos(a+.5,t,.14),j%2?.145:.26,j%2?zinc:aluminium,.17)
        m.strut(pos(a+1,y,.14),pos(a+.5,t,.14),j%2?.245:.13,j%2?steel:lead,.17)
      }else if(j%2===0)m.strut(pos(a,y,.062),pos(a+.5,t,.062),.13,zinc,.12)
      if(y<163&&(m.high||i%2===1))m.strut(pos(a,y,.105),pos(a+1,y,.105),.18,lead,i%2?.25:.14)
      if(m.high&&i%2===0&&j%2===0)m.detail(()=>{
        const [x,,z]=pos(a,y,.17)
        m.drum(x,z,.23,y-.16,y+.17,steel,6,.22)
      })
    }
  }
  m.drum(0,0,axeR(179.78),179.78,180,bay,18,.61,steel)
}

function fenchurch(m:Model){
  // Widening slabs lean out over the streets on both sides. Bronze louvres
  // screen the bowed south elevation, with white vertical fins on the ends.
  const plan=(y:number,delta=0):XZ[]=>{
    const [w,d,q]=gardenSize(y)
    return [[-w-delta,q-d-delta],[w+delta,q-d-delta],[w+delta,q+d+delta],[-w-delta,q+d+delta]]
  }
  m.box(0,0,22,28,0,145,grid,roofDeck)
  const levels=[0,8,16,31,45,59,76,90,106,118,132,143]
  for(let i=1;i<levels.length;i++){
    const y=levels[i-1],t=levels[i],a=plan(y),b=plan(t)
    if(i===1)m.loft(a,b,y,t,lobby,slab)
    else{
      for(let k=0;k<4;k++){
        const j=(k+1)%4
        const w=Math.hypot(a[j][0]-a[k][0],a[j][1]-a[k][1]),v=Math.hypot(b[j][0]-b[k][0],b[j][1]-b[k][1])
        m.face([at(a[k],y),at(b[k],t),at(b[j],t),at(a[j],y)],k===2?sunshade:sky,[-w/2,-v/2,v/2,w/2])
      }
      if(t===143)m.cap(b,t,roofDeck)
      for(const s of m.b.sections)if(s.y1>y&&s.y1<t){
        m.cap(plan(s.y1),s.y1-.02,roofDeck)
        m.cap(plan(s.y1),s.y1+.02,slab,false)
      }
    }
    const test=(k:number,u:number,v:number,atTop:boolean,r=.4)=>{
      const ring=atTop?b:a
      return at([ring[k][0]+Math.sign(ring[k][0])*r+u,ring[k][1]+v],atTop?t:y)
    }
    for(const s of [-1,1]){
      const j=s===1?1:0
      for(let n=0;n<=24;n++){
        const p=test(j,0,0,false),q=test(j,0,0,true)
        p[2]+=2*gardenSize(y)[1]*n/24;q[2]+=2*gardenSize(t)[1]*n/24
        m.strut(p,q,n%4===0?.74:.38,white,1.03)
      }
      m.strut(test(j,0,-.52,false),test(j,0,-.52,true),.98,aluminium,.84)
      m.strut(test(3-j,0,.52,false),test(3-j,0,.52,true),.98,aluminium,.84)
      for(let n=1;n<=8;n++){
        const k=n/9
        const [w,d,c]=gardenSize(y),[x,z,e]=gardenSize(t)
        const p:Point=[w*s*k,y,c-d-.15],q:Point=[x*s*k,t,e-z-.15]
        m.strut(p,q,.23,steel,.34)
      }
    }
    if(y>0)for(const k of [0,.25,.5,.75,1]){
      const u=a[2][0]*(k*2-1),v=b[2][0]*(k*2-1)
      m.strut([u,y,a[2][1]+.21],[v,t,b[2][1]+.21],.2,zinc,.26)
    }
  }
  const [w,d,q]=gardenSize(143)
  for(let i=0;i<=22;i++){
    const u=w*(i/11-1),h=159.46-.0088*u*u
    for(const sign of [-1,1])m.strut([u,143,q+sign*d],[u,h,q+sign*d],.22,steel,.33)
    m.beam([u,h,q-d],[u,h,q+d],i%2?.28:.51,white,1.08)
    if(i===22)continue
    const v=u+w/11,h2=159.46-.0088*v*v
    m.face([[u,h,q-d],[u,h,q+d],[v,h2,q+d],[v,h2,q-d]],bay)
    for(const side of [-1,1]){
      const z=q+side*d
      const p:Point[]=[[u,143,z],[u,h,z],[v,h2,z],[v,143,z]]
      m.face(side>0?p.reverse():p,shadow)
    }
  }
  for(const side of [-1,1]){
    m.box(w*side,q,.94,2*d,143,152.9,bay,slab)
    for(let j=0;j<=24;j++)m.strut([w*side,143,q-d+j*d/12],[w*side,153.27,q-d+j*d/12],.52,white,.96)
    m.beam([w*side,153.26,q-d-.41],[w*side,153.26,q+d+.41],1.12,white,1.31)
  }
  m.rim(plan(143,.42),143,.87,white,1.01)
}

function leadenhall(m:Model){
  const z=(y:number)=>wedge(y)[2][1]
  const blue=finish(0x608193,2,1.48,4.02)
  m.box(0,-22.68,41.6,10.38,0,218.52,shadow,roofDeck)
  m.box(0,-11.42,16.06,14.1,0,219.81,grid,roofDeck)
  m.loft(wedge(26),wedge(224.5),26,224.5,blue,roofDeck,steel)
  m.rim(wedge(224.5),223.97,1.04,aluminium,1.03)
  for(const side of [-1,1]){
    // The load path remains visible beneath the public forecourt.
    for(const x of [8.52,16.4,21.12]){
      const a=x*side
      m.beam([a,0,-14.81],[a,26,26.67],1.25,aluminium,1.53)
      m.beam([a,0,-14.81],[a,26,-14.81],1.86,lead,1.82)
      m.strut([a,0,14],[a,24.64,-9.24],.85,steel,.93)
    }
    m.strut([24.58*side,.2,27.66],[24.58*side,26,29.4],1.69,steel,1.6)
    m.strut([24.58*side,26,29.4],[24.58*side,224.18,z(224.18)+.42],1.48,aluminium,1.48)
    for(const x of [5.1,10.42,15.64,20.38]){
      m.box(x*side,-28.06,3.87,1.25,3.61,217.62,bay,slab)
      m.box((x-1.9)*side,-28.79,.85,1.11,4.44,219.03,ochre,steel)
      m.box(x*side,-29.09,3.21,1.03,12+(x*13)%176,16.43+(x*13)%176,terracotta,slab)
    }
    for(let i=0;i<7;i++){
      const t=26+i*27.9,h=t+27.9,x=24.76*side,ox=24.96*side
      const back=-15.97
      m.strut([x,t,back],[x,h,z(h)],1.12,aluminium,.89)
      m.strut([x,t,z(t)],[x,h,back],1.12,zinc,1.14)
      m.strut([ox,t,back],[ox,t,z(t)+.6],1.2,steel,1.48)
      m.strut([ox,t,back],[ox,h,back],1.23,aluminium,1.1)
      {
        const end=side*24.45
        m.strut([end,t,z(t)+.86],[0,h,z(h)+.86],.86,steel,.86)
        m.strut([end,t,-29.62],[0,h,-29.62],.72,lead,.83)
      }
      m.strut([0,t,z(t)+.77],[24.48*side,h,z(h)+.77],.86,steel,.86)
      m.strut([0,t,-29.74],[20.61*side,h,-29.74],.61,steel,.72)
      m.box(x,-16.15,1.97,2.18,t-1.25,t+1.35,zinc,slab)
      m.box(x,z(t),1.83,1.97,t-.87,t+1.26,lead,steel)
    }
    m.box(side*10.47,-21.76,20.86,10.98,218.48,222.88,louver,slab)
    m.drum(side*19,-22.27,.19,222.54,224.23,lamp,7)
  }
  for(let n=0;n<=48;n++){
    const y=26+n*4.04
    m.strut([-24.36,y,z(y)+.41],[24.36,y,z(y)+.41],1.04,n%7?zinc:aluminium,n%7?.39:1.48)
    if(m.high||n%2===0)m.strut([-20.58,y,-29.43],[20.58,y,-29.43],.83,n%7?lead:ochre,n%7?.31:1.23)
  }
  m.box(0,3.3,12.92,19.77,0,6.96,lobby,steel)
  for(let j=0;j<3;j++)m.box(-4.4+j*4.4,13,3.14,.13,6.1,6.29,warm)
}

function bishopsgate(m:Model){
  const parts=[ice,sky,pale,sky,bay,sky,pale]
  for(const [j,plan] of bishopParts.entries()){
    const h=bishopH[j]
    m.loft(plan,plan,0,11.92,lobby,steel)
    m.loft(plan,plan,11.89,h-5.63,parts[j],null)
    m.loft(plan,plan,h-5.63,h-.79,j===0?sky:louver,slab)
    m.loft(plan,plan,h-.79,h,lead,roofDeck)
    m.rim(plan,h-.5,.72,aluminium,.45)
    for(let i=0;i<plan.length;i++){
      const a=plan[i],b=plan[(i+1)%plan.length]
      m.strut(at(a,0),at(a,h-.18),.58,steel,.53)
      const width=Math.hypot(a[0]-b[0],a[1]-b[1])
      if(m.high)m.detail(()=>{
        const n=Math.round(width/4.14)
        for(let k=1;k<n;k++){
          const pt:XZ=[a[0]+k*(b[0]-a[0])/n,a[1]+k*(b[1]-a[1])/n]
          m.strut(at(pt,.1),at(pt,h-5.14),.18,steel,.23)
          m.strut(at(pt,.1),at(pt,12.05),.56,iron,.71)
        }
      })
    }
    for(const y of [11.73,26.28,92.9,167.72,227.61,h-5.39]){
      if(y>h-1)continue
      m.rim(plan,y,y===11.73?1.33:.47,y===167.72?lead:steel,.43)
      if(m.high)m.detail(()=>m.rim(plan,y-1.18,.185,zinc,.32))
    }
  }
  // Recessed plant terraces sit below the glazed upper parapet.
  for(const [x,z,y] of [[-30,20,223],[28,-31,252],[-5,-23,260]]){
    m.box(x,z,5.22,5.89,y-.25,y+2.45,louver,slab)
    for(const s of [-1,1])m.drum(x+s*1.25,z,.97,y+2.45,y+2.86,zinc,10,.96,iron)
  }
  m.drum(4,1,.52,277.34,278,signal,8)
}

export function buildLondon(m:Model,site:Site){
  switch(site.id){
    case 'shard':shard(m);return true
    case 'axe':axe(m);return true
    case 'leadenhall':leadenhall(m);return true
    case 'bishopsgate':bishopsgate(m);return true
    case 'fenchurch':fenchurch(m);return true
    case 'belfast':belfast(m);return true
    default:return false
  }
}
