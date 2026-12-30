import type {Context} from '../../core/types'
import {grade,type Suspension} from './sites'
import {Batch,Finish as F,type P} from './model'
import {Member} from './motion'
import type {SuspensionModel} from './span'

const pale=0xd2c5ab,ashlar=0xbab3a6,flint=0x978e7e,trim=0xe1d9c3,slate=0x535e68
const ink=0x37414a,cerulean=0x4c8bad,blue=0x396c8d,porcelain=0xe1e4da,joint=0x37627a
const bronze=0x997850,lantern=0xf6cb82,brick=0x985753
const stone=F.Stone,steel=F.Steel
const sides=[-1,1]
function crown(m:Batch,d:Batch,x:number,z:number,y:number,w:number,h:number,grand:boolean){
  // Square corner oriels carry four facets above a machicolated cornice.
  m.block(x,y,z,w,1.17,w,flint,stone)
  m.block(x,y+1.11,z,w+.27,.32,w+.27,trim,stone)
  m.block(x,y+1.43,z,w+.08,h-2.24,w+.08,slate,F.Slate,.32,.32)
  m.rod([x,y+h-.84,z],[x,y+h+.88,z],.129,bronze,7,F.Brass,.078)
  for(const a of sides)for(const b of sides){
    const p:P=[x+w*.51*a,y+1.42,z+w*.51*b]
    m.beam(p,[x+.1*a,y+h-.79,z+.1*b],grand?.19:.11,.17,flint)
    d.block(p[0],y+.24,p[2],.42,2.1,.4,trim,stone,.21,.21)
  }
  if(grand)m.rod([x,y+h+.41,z],[x,y+h+.77,z],.18,lantern,7,F.Marker,.135)
}

function turret(m:Batch,d:Batch,x:number){
  // Two separate pylons let both traffic lanes run under the Gothic arch.
  m.block(x,-4.7,0,19.99,12.78,38.12,flint,stone,19.51,37.67)
  for(const s of sides){
    // Continuous cutwater and mouldings, traced from the same arc.
    const arc=(i:number,y:number,d=0):P=>{
      const a=i*Math.PI/16
      return [x+s*(9.77+d)*Math.cos(a),y,s*(18.8+(9.65+d)*Math.sin(a))]
    }
    for(let k=0;k<16;k++){
      m.quad(arc(k,-3.6),arc(k,7.97),arc(k+1,7.97),arc(k+1,-3.6),ashlar,stone)
      const tip:P=[x,7.97,18.8*s]
      m.quad(arc(k+1,7.97),arc(k,7.97),tip,tip,pale,stone)
      for(const h of [1.57,7.91])m.beam(arc(k,h,.19),arc(k+1,h,.19),.66,h===1.57?.67:.44,flint,stone)
      m.beam(arc(k,9.28),arc(k+1,9.28),.119,.122,blue)
      d.beam(arc(k,8.71),arc(k+1,8.71),.063,.063,ink)
      m.beam(arc(k,7.97),arc(k,9.35),.119,.119,blue)
    }
    m.block(x,7.78,18.95*s,20.37,.66,3.1,trim,stone)
    m.block(x,8.42,15.43*s,9.72,4.85,5.46,ashlar,stone)
    m.block(x,13.24,15.43*s,10.13,.5,5.72,trim,stone)
    m.block(x,13.74,15.43*s,10.06,2.71,5.63,slate,F.Slate,6.32,.34)
    m.block(x,7.99,7.95*s,9.65,37.87,4.47,ashlar,stone,9.42,4.28)
    for(const a of sides){
      const p=x+4.32*a,q=8.57*s
      m.block(p,8.51,q,3.21,37.92,3.18,pale,stone,3.09,3)
      for(const y of [16.43,25.19,39.84,44.91]){
        m.block(p,y,q,3.48,.68,3.42,trim,stone)
        d.block(p,y-.36,q,3.25,.29,3.25,flint,stone)
      }
      for(const y of [18.1,26.42,31.57,36.3,41.61]){
        m.block(p+a*1.57,y,q,.152,2.5,.65,ink,F.Glass)
        m.block(p,y,q+s*1.55,.71,2.47,.166,ink,F.Glass)
        d.block(p+a*1.59,y-.16,q,.27,.19,.93,trim,stone)
      }
      crown(m,d,p,q,46.32,3.61,11.16,true)
    }
    m.block(x,16.8,s*10.26,5.81,29.5,.38,pale,stone)
    for(const y of [18.2,26.36,31.42,36.53,41.72])for(let j=-1;j<=1;j++){
      m.block(x+1.52*j,y,s*10.46,.91,2.75,.15,ink,F.Glass)
      d.block(x+1.52*j,y-.17,s*10.51,1.29,.21,.26,trim,stone)
      d.block(x+1.52*j,y+2.69,s*10.52,1.04,.7,.28,flint,stone,.13,.21)
    }
  }
  m.block(x,23.34,0,9.74,23.22,14.81,ashlar,stone)
  for(const dir of sides)for(let j=0;j<12;j++){
    const p=(k:number,r:number,upper=false):P=>{
      const theta=1.14*k/12
      return [x+r,upper?23.34:16.57+6.41*Math.sin(theta)/Math.sin(1.14),
        dir*5.94*(Math.cos(theta)-Math.cos(1.14))/(1-Math.cos(1.14))]
    }
    const lo=(i:number)=>p(i,-4.88*dir),hi=(i:number)=>p(i,4.88*dir)
    m.quad(lo(j),hi(j),hi(j+1),lo(j+1),flint,stone,.68)
    for(const a of sides){
      const u=dir*a*4.88,k=a>0?j:j+1,n=a>0?j+1:j
      m.quad(p(k,u),p(n,u),p(n,u,true),p(k,u,true),pale,stone)
      m.beam(p(k,u),p(n,u),.49,.55,j%3?trim:pale,stone)
      const outer=u*1.054
      d.beam(p(k,outer),p(n,outer),.12,.27,flint,stone)
    }
  }
  for(const s of sides){
    const l=x+s*4.99
    for(const j of [-2,-1,0,1,2]){
      const u=j*2.21
      m.block(l,27.48,u,.26,8.93,1.32,ink,F.Glass)
      m.block(l,36.38,u,.35,1.37,1.53,slate,F.Slate,.31,.06)
      m.block(l,27.03,u,.45,.46,1.88,trim,stone)
      m.block(l+s*.11,27.52,u,.32,8.93,.17,pale,stone)
      d.block(l+s*.15,32.91,u,.32,.23,1.52,trim,stone)
      for(const a of sides)d.beam([l,36.25,u+.87*a],[l,38.15,u],.22,.24,trim,stone)
    }
    for(const y of [25.17,38.76,44.45,46.31])m.block(l,y,0,.76,.64,15.31,trim,stone)
    for(let j=-4;j<=4;j++){
      m.block(l,40.03,1.38*j,.34,3.17,.72,slate,F.Glass)
      d.block(l+s*.11,44.96,1.38*j,.57,1.96,.35,trim,stone)
    }
    for(let j=-3;j<=3;j++)d.block(l+s*.28,46.84,j*1.72,.56,.81,.62,flint,stone)
  }
  // Central slate pavilion and a taller pair of spires on the river elevation.
  m.block(x,46.55,0,8.23,9.17,16.16,slate,F.Slate,1.32,8.59)
  m.block(x,55.62,0,1.57,.49,9.46,bronze,F.Brass)
  for(const s of sides){
    m.block(x,43.44,s*8.25,5.94,7.38,4.38,pale,stone)
    m.block(x,46.98,s*10.44,2.19,2.59,.21,slate,F.Glass)
    crown(m,d,x,s*8.25,50.73,5.61,13.34,true)
    m.block(x+s*3.77,46.76,0,2.96,6.2,6.41,trim,stone,.25,.34)
    m.block(x+s*4.63,47.09,0,1.03,2.92,1.7,ink,F.Glass)
  }
  m.rod([x,55.94,0],[x,63.44,0],.118,whitePin,6,steel,.057)
  m.rod([x,63.31,0],[x,63.71,0],.186,bronze,6,F.Brass,.06)
  for(let i=0;i<9;i++){
    const pt=(t:number,k:number):P=>[x-1.08*t,60.79+2.31*k-.36*t,4.49*t]
    const a=i/9,b=(i+1)/9
    m.quad(pt(a,0),pt(a,1),pt(b,1),pt(b,0),porcelain,x===0?F.Union:F.London,1,[a,0,a,1,b,1,b,0])
  }
  for(const s of sides){
    for(let j=0;j<3;j++){
      const x0=x+(j-1)*2.42
      m.block(x0,9.16,18.19*s,1.54,2.65,.15,ink,F.Glass)
      d.block(x0,9.06,18.32*s,1.96,.23,.27,trim,stone)
      d.block(x0,11.84,18.31*s,1.83,.61,.29,trim,stone,.21,.25)
    }
    m.block(x,8.12,s*10.93,10.06,.82,2.48,flint,stone)
    for(const u of sides)d.block(x+5.56*u,17.88,10.14*s,.156,26.86,.17,bronze,F.Brass)
  }
}
const whitePin=0xd7d8cd

function anchorage(m:Batch,d:Batch,x:number){
  m.block(x,-3.8,0,10.31,11.6,26.32,flint,stone)
  for(const s of sides){
    const z=s*8.31
    m.block(x,7.54,z,7.63,13.91,4.67,ashlar,stone)
    m.block(x,14.86,z,7.99,.49,5.06,trim,stone)
    crown(m,d,x,z,20.76,5.61,8.32,false)
    for(const a of sides){
      m.block(x+3.6*a,8.67,z,1.21,12.67,4.97,pale,stone)
      m.block(x+3.6*a,16.27,z,1.39,2.34,1.74,ink,F.Glass)
    }
  }
  m.block(x,18.74,0,6.31,2.72,15.16,pale,stone)
  m.block(x,21.43,0,6.66,2.36,16.22,slate,F.Slate,1,13.14)
  for(const a of sides)for(let j=-2;j<=2;j++)m.block(x+3.16*a,19.14,j*2.52,.21,1.68,1.31,ink,F.Glass)
}

function highway(m:Batch,d:Batch,b:Suspension,x:number,u:number,low:boolean){
  const a=grade(b,x),e=grade(b,u),mid=(x+u)/2,y=(a+e)/2
  const girder=(z:number,h:number,w:number,r:number,c:number,f:F=steel)=>
    m.beam([x,a+h,z],[u,e+h,z],w,r,c,f,true)
  girder(0,-.94,18.11,1.29,joint)
  girder(0,-.15,10.24,.3,0x636364,F.Road)
  for(const s of sides){
    girder(s*7.06,-.055,4.12,.43,ashlar,F.Cement)
    girder(s*4.78,.015,.118,.028,porcelain,F.Stripe)
    girder(s*9.14,-.62,.51,1.3,blue)
    girder(s*9.37,-.04,.13,.2,porcelain,F.TrimLight)
    girder(s*9.14,1.29,.16,.16,cerulean)
    girder(s*9.14,.47,.14,.18,blue)
    const n=Math.round((u-x)/(low?3.75:2.18))
    for(let j=0;j<n;j++){
      const t=x+(u-x)*j/n,v=x+(u-x)*(j+1)/n
      m.block(t,grade(b,t),s*9.14,.21,1.29,.22,porcelain)
      if(!low)for(const dir of [1,-1]){
        d.beam([t,grade(b,t)+.85+.41*dir,9.14*s],[v,grade(b,v)+.85-.41*dir,9.14*s],.086,.082,blue)
      }
    }
    if(Math.abs(mid)>7&&Math.abs(mid-b.span)>7){
      m.rod([mid,y+.15,s*8.81],[mid,y+4.2,s*8.81],.093,blue,6,steel,.06)
      m.rod([mid,y+4.2,s*8.81],[mid,y+4.91,s*8.81],.21,lantern,7,F.Lamp,.25)
      m.block(mid,y+4.91,s*8.81,.6,.26,.6,ink,steel,.08,.07)
    }
  }
  for(let a0=x+1;a0<u-2;a0+=5){
    m.beam([a0,grade(b,a0)+.017,0],[a0+2.24,grade(b,a0+2.24)+.017,0],.163,.021,porcelain,F.Stripe)
    m.block(a0,grade(b,a0)-1.93,0,.62,.59,18.72,cerulean)
  }
}

function chain(m:Batch,d:Batch,x:number,sign:number,b:Suspension,lo:number,hi:number){
  const y=(t:number)=>15.87+24.23*(1-t)**2.26+2.74*t**4
  for(const s of sides){
    const z=s*8.47
    for(let k=lo;k<hi;k++){
      const a=k/20,c=(k+1)/20,start=x+sign*b.side*a,end=x+sign*b.side*c
      const point=(t:number,v:number,h:number):P=>[v,y(t)+h,z]
      m.beam(point(a,start,0),point(c,end,0),.87,1.32,cerulean,F.BlueChain)
      m.beam(point(a,start,2.54),point(c,end,2.54),.86,.99,cerulean,F.BlueChain)
      m.beam(point(a,start,k%2?2.54:0),point(c,end,k%2?0:2.54),.62,.52,blue,F.BlueChain)
      m.beam(point(a,start,2.96),point(c,end,2.96),.93,.16,porcelain,F.TrimLight)
      if(k>0&&k<20){
        m.rod(point(a,start,-.19),[start,grade(b,start)-.43,z],.194,cerulean,6,steel)
        m.block(start,y(a)-.69,z,.86,1.02,1.24,joint)
        d.block(start,y(a)-.22,z,.31,.41,1.35,bronze,F.Brass)
      }
    }
  }
}
function gallery(m:Batch,d:Batch,a:number,b:number){
  for(const side of sides){
    const z=side*6.77
    for(const [h,r,c] of [[39.97,.87,cerulean],[40.93,.57,porcelain],[44.18,.47,porcelain],[44.73,.5,blue]])
      m.beam([a,h,z],[b,h,z],4.18,r,c,c===porcelain?F.TrimLight:F.BlueChain,true)
    m.block((a+b)*.5,41.19,z,b-a,2.78,3.76,ink,F.Glass)
    for(let k=0;k<6;k++){
      const start=a+k*(b-a)/6,end=a+(k+1)*(b-a)/6
      for(const s of sides){
        const v=z+2.07*s
        m.beam([start,40.78,v],[end,44.4,v],.25,.26,porcelain)
        m.beam([start,44.4,v],[end,40.78,v],.22,.23,cerulean)
        m.block(start,40.43,v,.26,4.11,.23,blue)
        d.block(start,43.93,v,.51,.31,.24,brick)
      }
    }
  }
}

// Keep the upper walkways, rising chains and bascules in distinct collapse
// groups. They share the same physics and reset sequence as the US crossings.
export function towerBridge(m:Batch,d:Batch,b:Suspension,low:boolean):SuspensionModel{
  m.axis=d.axis=b
  const towers:Member[]=[],members:Member[]=[]
  const select=(s:number,h:number,w:number,l:number,tower=false)=>{
    const part=new Member(b,s,h,l,w,tower?'tower':'span')
    m.member=d.member=part
    ;(tower?towers:members).push(part)
  }
  for(const [x,s] of [[0,-1],[b.span,1]]){
    select(x,31.27,21,11,true)
    turret(m,d,x)
    select(x+s*b.side,16.56,22,10,true)
    anchorage(m,d,x+s*b.side)
    for(let j=0;j<5;j++){
      select(x+s*b.side*(j+.5)/5,22,18.42,b.side/5)
      chain(m,d,x,s,b,4*j,4*j+4)
    }
    for(let j=0;j<2;j++){
      const a=x-s*(5+18.23*j),v=x-s*(5+18.23*(j+1))
      select((a+v)*.5,42.3,17.13,18.23)
      gallery(m,d,Math.min(a,v),Math.max(a,v))
    }
  }
  const cuts=[b.start,-b.side,0,b.span*.5,b.span,b.span+b.side,b.end]
  for(let i=1;i<cuts.length;i++){
    const a=cuts[i-1],z=cuts[i],n=Math.round((z-a)/19)
    for(let j=0;j<n;j++){
      const u=a+(z-a)*j/n,v=a+(z-a)*(j+1)/n
      select((u+v)*.5,grade(b,(u+v)*.5),18.69,v-u)
      highway(m,d,b,u,v,low)
      if(i===1||i===6)m.block(u,-4.46,0,1.83,Math.max(.11,grade(b,u)+3),16.83,flint,stone)
    }
  }
  m.member=d.member=undefined
  return {site:b,members,towers}
}

export function towerDeck(ctx:Context,t:SuspensionModel){
  const prior=ctx.walkSurface,b=t.site
  const floor=(x:number,z:number)=>{
    const w=(z-b.z)*b.dx-(x-b.x)*b.dz
    if(Math.abs(w)>9.24)return prior?.(x,z)
    const s=(x-b.x)*b.dx+(z-b.z)*b.dz
    if(s<b.start||s>b.end)return prior?.(x,z)
    for(const part of t.members)if(part.y<12&&part.failed&&Math.abs(s-part.station)<=part.length*.5)return prior?.(x,z)
    return grade(b,s)+(Math.abs(w)>5.06?.16:.025)
  }
  ctx.walkSurface=floor
  return ()=>{if(ctx.walkSurface===floor)ctx.walkSurface=prior}
}
