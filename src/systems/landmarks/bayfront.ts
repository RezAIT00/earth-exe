import type {XZ} from '../../core/types'
import {rng} from '../../core/math'
import type {Site} from './sites'
import {at,finish,lobby,iron,steel,white,slab,warm,roofDeck,type Point,type Model,type Finish} from './model'
import {turn} from './plan'
import {palm} from './marina'
import {halls,crystal,type Hall} from './bayfront-site'

const sky=finish(0x83a3b0,11,1.62,4.12),pool=finish(0x486774,2,1.65,4.73),zinc=finish(0x868e90,1)
const glass=finish(0x55717e,10,1.66,4.2),stone=finish(0xdecfb3,37,2.45,.92)
const bronze=finish(0x91794c,1),copper=finish(0xb19761,1),ivory=finish(0xeae7de,37,2.57,.98)
const planting=finish(0x4e652b,37),gravel=finish(0x938671,15)
const tau=Math.PI*2

function quad(m:Model,a:Point,b:Point,c:Point,d:Point,f:Finish){
  m.face([a,b,c],f)
  m.face([c,d,a],f)
}

function dome(m:Model){
  const n=m.high?56:28
  m.drum(0,0,16.17,-2.85,1.75,iron,28,16.35,stone)
  m.drum(0,0,9.1,1.68,12.84,glass,16,8.73,slab)
  const pos=(j:number,i:number,r=0):Point=>{
    const u=j/14*Math.PI/2
    return at(turn(tau*i/n,(14.86+r)*Math.cos(u),0),2.16+(15.24+r)*Math.sin(u))
  }
  m.drum(0,0,15.21,1.73,2.19,steel,28,14.92,white)
  for(let j=0;j<14;j++){
    for(let i=0;i<n;i++){
      const a=pos(j,i),b=pos(j+1,i),c=pos(j+1,i+1),d=pos(j,i+1)
      quad(m,a,b,c,d,j>=12?sky:pool)
      if(i%(m.high?2:1)===0)m.strut(a,b,.071,steel,.084)
      if(j<11)m.strut(a,d,.2,white,.17)
    }
  }
  m.beam([0,.65,-14.14],[16,.65,-53],4.2,slab,.53)
  m.beam([16,.65,-53],[56,.65,-64],4.2,slab,.53)
  for(const s of [-1,1]){
    m.beam([s*2,1.87,-14.14],[16+s*2,1.87,-53],.114,steel,.15)
    m.beam([16,1.87,-53+s*2],[56,1.87,-64+s*2],.114,steel,.15)
  }
}

function pavilion(m:Model){
  m.loft(crystal,crystal,-2.61,1.16,iron,stone)
  m.drum(0,0,8.83,1.11,15.3,glass,10,8.2,slab)
  const heights=[12,17.1,14.37,15.29,16.72,13,12.2]
  const top=crystal.map(([x,z],i):Point=>[x*.84-1.85,heights[i],z*.79-2.31])
  const p:Point=[-1.75,18.2,-1.82]
  for(let i=0;i<top.length;i++){
    const j=(i+1)%top.length,f=i%2?sky:pool
    const a=at(crystal[i],1.16),b=at(crystal[j],1.16)
    quad(m,a,top[i],top[j],b,f)
    m.face([p,top[j],top[i]],i%3===2?zinc:glass)
    m.strut(a,top[i],.32,white,.37)
    m.strut(top[i],top[j],.41,stainless,.38)
    m.strut(p,top[i],.17,steel)
    for(let k=1;k<7;k++){
      const u=k/7
      const left=a.map((v,l)=>v+(top[i][l]-v)*u) as Point
      const right=b.map((v,l)=>v+(top[j][l]-v)*u) as Point
      m.strut(left,right,.165,steel,.27)
    }
  }
  m.beam([6,.62,-11],[12,.62,-67],6.37,stone,.69)
  for(const s of [-1,1]){
    m.beam([6+s*3,1.86,-11],[12+s*3,1.86,-67],.16,steel,.16)
    for(let i=0;i<8;i++)m.strut([6+s*3+i*.75,.75,-11-7*i],[6+s*3+i*.75,1.86,-11-7*i],.1,steel)
  }
}
const stainless=finish(0xb2babc,1)
const groundCover=[finish(0x30432b,37),finish(0x607338,37),finish(0x455c34,37),finish(0x425730,37)]
const bed=finish(0x423526,37,.26,.31)
function underplant(m:Model,point:(s:number,d:number,y:number)=>Point,random:()=>number){
  // Small clumps of sword leaves grow out from a dark soil bed. Vary
  // flowering height and size along the walk to break up the repetition.
  const n=m.high?45:23
  for(let i=0;i<n;i++){
    const x=random()*5.96,z=random()*2-.98,h=.21+.32*random()
    const root=point(x-2.98,z,.623)
    for(let j=0;j<(m.high?6:4);j++){
      const a=j*2.39996+random()*.87
      const r=h*(.51+.72*random()),s=h*(.42+random()*.82)
      const left=turn(a,.16*r,-.11),right=turn(a,.16*r,.11),tip=turn(a,r,0)
      const p=(v:XZ,y:number):Point=>[root[0]+v[0],root[1]+y,root[2]+v[1]]
      const b=p(left,s*.26),c=p(tip,s),d=p(right,s*.29)
      const f=groundCover[(i+j)%4]
      m.face([b,c,d],f)
      m.face([d,c,b],f)
    }
  }
}

// The arcade wraps around a broad public esplanade. Keep the granite
// troughs, lights, timber seats and bollards parallel to each bay, with
// space for the entrances, lily pond and the two pavilion walkways.
function promenade(m:Model,h:Hall,i:number,p:(u:number,v:number,y:number)=>Point){
  const [l]=h.line[i],w=h.line[i+1][0]-l
  if(w<12)return
  const bays=Math.max(1,Math.round(w/11.25))
  const random=rng(i*278+1254+h.x)
  const at=(u:number,d:number,y:number):Point=>{
    const [x,,z]=p(u,1,y)
    return [x,y,z+d]
  }
  const timber=finish(0x92684a),granite=finish(0xb7b0a3,37,.64,.32)
  for(let k=0;k<bays;k++){
    const u=(k+.5)/bays,x=l+w*u
    if(x>5&&x<30||Math.abs(x+157)<5.6||Math.abs(x-124)<5.6)continue
    const pt=(s:number,d:number,y:number)=>at(u+s/w,d,y)
    const rail=(a:number,b:number,d:number,y:number,r:number,f:Finish,depth:number)=>
      m.beam(pt(a,d,y),pt(b,d,y),r,f,depth)
    const grove=x< -12||x>68
    const d=grove?14.42:9.1
    rail(-3.37,3.37,d,.28,2.79,granite,.67)
    rail(-3.24,3.24,d,.591,2.46,bed,.105)
    if(grove)underplant(m,(x,z,y)=>pt(x,z+d,y),random)
    else rail(-3.2,3.2,d,.677,2.52,planting,.152)
    const [a,,b]=pt(0,d,.75)
    if(grove)palm(m,a,b,.612,6.78+random()*2.63,random)
    else m.drum(a,b,.46,.83,1.33,steel,10,.37,warm)
    if((k+i)%2===0){
      const r=pt(4,d,0),s=pt(4,d,5.67)
      m.strut(r,s,.163,iron,.163,.084)
      m.beam(s,pt(4,d+1.53,5.94),.26,iron,.17)
      m.strut(pt(4,d+.66,5.69),pt(4,d+1.48,5.84),.21,warm,.063)
      if(grove&&m.high){
        m.beam(pt(4,d,4.98),pt(4,d+1.12,4.98),.082,iron)
        m.strut(pt(4,d+.57,2.47),pt(4,d+.57,4.94),.055,i%2?bronze:pool,.95)
      }
    }
    if(m.high)m.detail(()=>{
      for(const s of [-1,1]){
        for(const j of [-1,1])m.strut(pt(j*1.82,d+s*1.65,0),pt(j*1.82,d+s*1.65,.47),.24,iron,.56)
        for(let j=0;j<4;j++)rail(-2.22,2.22,d+s*(1.46+j*.145),.49,.13,timber,.095)
        rail(-3.47,3.47,d+1.35*s,.58,.22,stone,.14)
      }
      for(const j of [-3.72,-.03,3.72]){
        const [x,,z]=pt(j,4.8,0)
        m.drum(x,z,.11,0,.74,zinc,7,.097,white)
      }
      for(let j=0;j<5;j++)rail(-3.52,3.52,1.35+j*.42,5.12-j*.095,.34,stainless,.082)
      for(const s of [-1,1])rail(.05*s,3.26*s,1.04,2.23,.17,lobby,4.28)
      rail(-3.41,3.41,1.19,4.16,.34,bronze,.55)
      for(const s of [-3.3,-1.31,0,1.31,3.3])m.strut(pt(s,1.23,0),pt(s,1.23,4.19),.135,bronze,.21)
      for(const j of [-3.39,3.39])m.strut(pt(j,.27,5.78),pt(j,3.09,4.62),.085,steel)
    })
  }
}

function hall(m:Model,h:Hall){
  const line=h.line
  const rngTree=rng(122+h.x)
  const top=(bay:number,u:number,v:number,y:number):Point=>{
    const a=line[bay],b=line[bay+1]
    const z=(1-u)*(a[1]+(a[2]-a[1])*v)+u*(b[1]+(b[2]-b[1])*v)
    return [a[0]-h.x+u*(b[0]-a[0]),y,z]
  }
  for(let i=0;i<line.length-1;i++){
    const p=(u:number,v:number,y:number)=>top(i,u,v,y)
    promenade(m,h,i,p)
    const plate=(a:number,b:number):XZ[]=>[p(0,a,0),p(1,a,0),p(1,b,0),p(0,b,0)].map(([x,,z])=>[x,z])
    const plinth=plate(.001,.992)
    m.loft(plinth,plinth,0,13.86,lobby,gravel)
    const back=plate(.023,.652)
    m.loft(back,back,13.86,21.58,glass,roofDeck)
    const spine=plate(.651,.889)
    m.loft(spine,spine,13.86,19.8,pool,slab)
    // Green terraces descend from the glazed arcade to the promenade.
    const hedge=plate(.917,.972)
    m.loft(hedge,hedge,13.85,14.57,zinc,planting)
    const w=line[i+1][0]-line[i][0]
    const count=Math.ceil(w/(m.high?5.27:8.26))
    for(let j=0;j<count;j++){
      const k=(j+.5)/count
      const [x,,z]=p(k,.949,14.53)
      if(rngTree()<.84)palm(m,x,z,14.52,rngTree()*1.82+3.26,rngTree)
      m.strut(p(k,.993,.25),p(k,1.001,14.16),.39,stone,.42)
      m.strut(p(k,.886,13.95),p(k,.91,20.13),.45,ivory,.47)
    }
    for(const y of [1,6.97,13.3])m.strut(p(0,.996,y),p(1,.996,y),1.51,y>2?bronze:stone,y>2?.83:1.73)
    for(const y of [8.74,9.84,10.94,12.04])m.strut(p(0,1,y),p(1,1,y),1.28,copper,.19)
    const roof=(j:number,t:number,v:number)=>{
      const glass=j===1
      return p(t,glass?.645+v*.256:.019+v*.631,glass?19.61+Math.sin(v*Math.PI)*8.45:
        21.48+Math.sin(v*Math.PI)*12.52)
    }
    for(const band of [0,1]){
      const n=band===0?14:10
      const material=band?sky:(h.id==='bay-theatre'?zinc:ivory)
      for(let k=0;k<n;k++){
        const a=k/n,b=(k+1)/n
        const pt=(u:number,v:number)=>roof(band,u,v)
        quad(m,pt(0,a),pt(0,b),pt(1,b),pt(1,a),material)
        const bottom=band?19.78:21.46
        if(i===0)quad(m,pt(0,b),pt(0,a),[pt(0,a)[0],bottom,pt(0,a)[2]],[pt(0,b)[0],bottom,pt(0,b)[2]],pool)
        if(i===line.length-2)quad(m,pt(1,a),pt(1,b),[pt(1,b)[0],bottom,pt(1,b)[2]],[pt(1,a)[0],bottom,pt(1,a)[2]],pool)
        if(band===1||k%3===0)m.strut(pt(0,a),pt(1,a),.29,band?white:stainless,.26)
        for(let t=0;t<count;t++){
          if(!band&&t%2===1)continue
          const s=t/count
          m.strut(pt(s,a),pt(s,b),band?.36:.61,band?white:sandRib,.49)
        }
      }
    }
    m.strut(p(0,.892,19.52),p(1,.892,19.52),1.67,white,1.37)
    if(m.high)m.detail(()=>{
      for(const y of [6.4,12.73])m.strut(p(0,.996,y),p(1,.996,y),.91,warm,.095)
      for(const u of [.036,.242,.428,.62,.85])m.strut(p(u,.911,14.33),p(u,.911,20.96),.138,stainless)
    })
  }
}
const sandRib=finish(0xc3baab,1)
export function buildBayfront(m:Model,site:Site){
  if(site.id==='bay-dome'){dome(m);return true}
  if(site.id==='bay-crystal'){pavilion(m);return true}
  const h=halls.find(h=>h.id===site.id)
  if(!h)return false
  hall(m,h)
  return true
}
