import {rng} from '../../core/math'
import type {Building,XZ} from '../../core/types'
import {finish,iron,steel,warm,type Finish,type Model} from './model'
import {canopy,frontage} from './souk'
import {palm} from './marina'

// Only the lake sides of the four existing map parcels. Keep each lot's
// original roof, collision geometry, section cuts, address and damage state.
const lots=[
  {x:74.27,z:-12.34,n:21,end:11,wrap:true},
  {x:176.31,z:10.78,n:15,end:10,wrap:true},
  {x:265.06,z:89.08,n:18,end:13,wrap:false},
  {x:366.66,z:144.11,n:10,end:5,wrap:true}
]
export function promenadeLot(b:Building){
  if(b.height!==20||b.kind!=='commercial')return -1
  return lots.findIndex(l=>b.outline.length===l.n&&Math.hypot(b.x-l.x,b.z-l.z)<.75)
}

const plinth=finish(0x594e44,37),sand=finish(0xd1b695,37,1.3,.86)
const stone=finish(0xbca684,0,1.82,.42),travertine=finish(0xe5d7bd,37,1.4,1.9)
const bay=finish(0x496575,16,1.63,5.53),windowGlass=finish(0x486278,10,1.54,5.86)
const gallery=finish(0x648393,16,2.17,11.76),tinted=finish(0x416377,2,1.57,5.9)
const bronze=finish(0xb39564,1),teak=finish(0x755546),jade=finish(0x535e34,37)
const lattice=finish(0xebdbc1,43,.63,.83),white=finish(0xece3da,37)
const canvas=[finish(0xe4d1b0),finish(0x77543c),finish(0xc4b19d)]

type Front=ReturnType<typeof frontage>

// A movable screen hinged along one edge. Positive rotation about +Y opens
// towards the water. The two sides, ribs and cap move as one cut assembly.
function wing(m:Model,{pt}:Front,s:number,w:number){
  const x=s+.07,r=w-.15,d=1.54,a=.196
  const axis=pt(x,6.16,d)
  const at=(u:number,y:number,o=0)=>pt(x+u*Math.cos(a)-Math.sin(a)*o,y,d+Math.sin(a)*u+Math.cos(a)*o)
  const y0=6.22,y1=17.65
  m.hinge(axis,1.27,()=>{
    for(let side=0;side<2;side++){
      const a=side?r:0,b=side?0:r
      m.face([at(a,y0),at(a,y1),at(b,y1),at(b,y0)],lattice,[a,a,b,b],[0,y1-y0,y1-y0,0])
    }
    for(const u of [0,r])m.strut(at(u,y0),at(u,y1),.116,white,.12)
    for(const y of [y0,y1])m.strut(at(0,y),at(r,y),.119,travertine,.145)
    if(m.high)m.detail(()=>{
      for(const y of [8.97,11.91,14.83]){
        m.strut(at(0,y,.041),at(r,y,.041),.079,bronze,.071)
      }
    })
  })
  m.strut(axis,pt(x,18.1,d),.163,iron)
}

// Miter the slab at each change in direction so that even the curved
// dining terraces have continuous floors, railings and overhangs.
function joint(a:XZ,b:XZ,c:XZ){
  const x=b[0]-a[0],z=b[1]-a[1],u=c[0]-b[0],v=c[1]-b[1]
  const d=Math.hypot(x,z)*Math.hypot(u,v)+x*u+z*v
  return Math.max(-.62,Math.min(.62,(x*v-z*u)/Math.max(.001,d)))
}

export function promenade(m:Model,lot:number){
  const p=m.b.outline,{n,end,wrap}=lots[lot],rnd=rng(41911+lot)
  for(let j=wrap?-1:0;j<=end;j++){
    const i=(j+n)%n,A=p[i],B=p[(i+1)%n]
    const F=frontage(m,A,B),{width:w,pt,band,face}=F
    const start=j===(wrap?-1:0),last=j===end
    const l=start?0:joint(p[(i+n-1)%n],A,B)
    const r=last?0:joint(A,B,p[(i+2)%n])
    const left=(d:number,y:number)=>pt(-l*d,y,d)
    const right=(d:number,y:number)=>pt(w+r*d,y,d)
    const layer=(y:number,h:number,d:number,f:Finish,inside=.02,top:Finish=f,bottom:Finish=plinth)=>{
      const a=left(d,y),b=left(d,y+h),c=right(d,y+h),e=right(d,y)
      const u=left(inside,y),v=left(inside,y+h),t=right(inside,y+h),q=right(inside,y)
      m.face([a,b,c,e],f)
      m.face([b,v,t,c],top)
      m.face([u,a,e,q],bottom)
      if(start)m.face([u,v,b,a],f)
      if(last)m.face([e,c,t,q],f)
    }
    const screen=lot===1&&j>=0&&j<3
    const curve=lot===0&&j>=2&&j<=10||lot===2&&j<=10
    const deep=lot===1?4.79:lot===3?3.93:4.36
    const count=Math.max(1,Math.round(w/(curve?5.85:7.62))),pitch=w/count
    const glass=lot===2?tinted:windowGlass
    // Continuous podium. The darker bronze strip hangs under a pale deck.
    layer(.05,.46,.91,plinth,.01,stone)
    layer(.49,4.72,.24,bay)
    layer(4.74,.36,1.29,teak)
    layer(5.09,.18,deep-.23,bronze)
    layer(5.27,.46,deep,travertine,.01,sand,teak)
    layer(5.73,.185,deep+.06,stone,deep-.28)
    layer(6.69,.089,deep-.03,iron,deep-.156)
    if(m.high)m.detail(()=>{
      layer(5.207,.084,deep+.01,warm,deep-.205)
      layer(6.15,.061,deep-.042,steel,deep-.1)
    })
    layer(5.7,12.33,.27,screen?gallery:glass)
    if(screen){
      const blades=[7,3,8][j]
      for(let k=0;k<blades;k++)wing(m,F,w*k/blades,w/blades)
      layer(17.79,.32,deep+.08,white,.1,bronze,teak)
      layer(17.68,.128,deep-.13,warm,deep-.29)
    }else if(curve){
      layer(11.48,.44,2.74,sand,.14,travertine,teak)
      layer(11.32,.17,2.62,bronze,2.38)
      layer(12.85,.1,2.54,iron,2.42)
      layer(17.53,.58,2.91,travertine)
      if(m.high)m.detail(()=>{
        layer(11.49,.09,2.76,warm,2.58)
        layer(17.41,.119,2.76,warm,2.54)
      })
    }else{
      layer(11.49,.54,1.74,stone)
      layer(17.44,.67,1.83,stone)
    }
    layer(18.075,1.479,1.35,curve?travertine:sand)
    layer(19.551,.22,1.58,bronze)
    layer(19.77,.222,1.84,travertine,-.21)
    for(let k=0;k<count;k++){
      const x=pitch*k,s=x+pitch*.5
      band(x-.33,x+.33,2.74,curve?travertine:stone,4.96,1.14,.01)
      band(x-.43,x+.43,.72,plinth,.67,1.27,.01)
      if(!screen){
        band(x-.28,x+.28,11.94,curve?bronze:sand,12.28,curve?.814:1.54,.08)
        if(!curve)band(x-.415,x+.415,17.53,travertine,.89,1.69,.09)
      }
      if(m.high)m.detail(()=>{
        const length=.92+rnd()*1.24
        face(s-length*.5,s+length*.5,4.49,4.76,.64,warm)
        for(const u of [s-.69,s+.69])m.strut(pt(u,.51,.33),pt(u,4.52,.33),.081,bronze)
        for(let a=0;a<4;a++){
          const u=x+pitch*(a+.5)/4
          m.strut(pt(u,5.74,deep-.11),pt(u,6.71,deep-.11),.054,steel)
          if(curve)m.strut(pt(u,11.9,2.49),pt(u,12.88,2.49),.057,iron)
        }
      })
      if(j<0||w<5.6||pitch<4.3)continue
      const [tx,,tz]=pt(s,5.76,deep-1.62)
      if(!screen&&k===0&&([4,9].includes(j)&&curve||lot===3&&j===3||lot===1&&j===7)){
        m.drum(tx,tz,.93,5.73,6.32,teak,8,1.08,jade)
        palm(m,tx,tz,6.24,4.1+rnd()*.62,rnd)
      }else if(!screen&&j%4!==1){
        canopy(m,tx,5.76,tz,1.441,canvas[(lot+j)%3])
      }else if(!screen){
        band(s-1.58,s+1.58,6.09,teak,.67,deep-.45,deep-1.46)
        band(s-1.48,s+1.48,6.52,jade,.36,deep-.55,deep-1.4)
      }
    }
  }
}
