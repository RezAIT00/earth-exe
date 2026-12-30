import { Elevation, black, brass, bronze, cutStone, granite } from './entrance'
import { finish, gold, iron, lobby } from './model'
import type { Finish, Model } from './model'

const band=finish(0xd7c9b1), face=finish(0xc6b496), base=finish(0x8f806c)
const smoked=finish(0x433d38,16,1.29,3.18)

// Carved stone rings share the spring line of a pointed Tudor arch.
// Deeper rings sit farther back inside the reveal.
function arch(e:Elevation,u:number,y:number,w:number,h:number,v:number,r:number,f:Finish,n:number){
  for(const side of [-1,1])for(let i=0;i<n;i++){
    const t=i/n, q=(i+1)/n
    const x=u+side*w*(1-t*t), a=y+t*h
    const x2=u+side*w*(1-q*q), b=y+q*h
    e.beam(x,a,v,x2,b,v,r,f,r)
  }
}
function rosette(e:Elevation,u:number,y:number,v:number,r:number){
  const n=12
  for(let j=0;j<n;j++){
    const a=Math.PI*2*j/n,b=Math.PI*2*(j+1)/n
    const a0=u+r*Math.cos(a),a1=y+r*Math.sin(a)
    e.beam(a0,a1,v,u+r*Math.cos(b),y+r*Math.sin(b),v,.087,brass)
    if(j%2===0)e.beam(u,y,v,a0,a1,v,.043,gold)
  }
  e.box(u,v,.25,.16,y-.12,y+.12,gold)
}

export function broadway(m:Model) {
  const e=new Elevation(m,1,0,28.95)
  e.box(0,.07,43.86,.22,.19,1.21,base)
  e.box(0,.11,10.71,.44,.18,12.71,face)
  e.box(0,.34,8.64,.22,.19,10.5,bronze)
  e.panel(0,.47,8.48,.19,9.55,smoked)
  e.box(0,.21,12.64,.69,12.14,12.73,band)
  for(const side of [-1,1]){
    e.box(side*4.86,.37,1.02,.96,.14,8.62,cutStone)
    e.box(side*4.87,.53,1.24,1.13,.17,1.44,base)
    e.box(side*4.83,.54,1.31,1.22,7.36,7.87,band,base)
  }
  arch(e,0,7.8,4.82,4.36,.69,.67,band,m.high?9:6)
  m.detail(()=>{
    e.box(0,.53,8.68,.34,3.26,4.18,bronze,black)
    e.sign(0,.828,3.35,7.21,.578,2,black)
    e.box(0,.71,8.7,.19,4.12,4.19,brass)
    e.revolve(0,.83,1.51,brass)
    for(const side of [-1,1]) {
      e.doors(side*2.998,.588,2.23,2,brass)
      e.lantern(side*4.85,1.34,3.64,.24)
      e.box(side*4.81,1.13,.67,.09,1.89,2.63,bronze)
      e.sign(side*4.81,1.19,2.083,.62,.26,6,bronze)
      for(const x of [4.37,4.61,5.09,5.34]){
        e.post(side*x,.85,.104,1.43,7.46,band,8)
        e.post(side*x,.85,.154,7.08,7.37,base,8,.217)
      }
    }
    arch(e,0,7.64,4.36,3.93,.688,.21,base,9)
    arch(e,0,7.65,4.51,4.07,.856,.16,cutStone,9)
    arch(e,0,7.8,5.12,4.51,.84,.115,face,9)
    e.panel(0,.475,2.51,9.54,10.78,smoked)
    for(let i=-4;i<=4;i++){
      const u=i*.93
      e.box(u,.54,.094,.123,4.17,10.68-Math.abs(i)*.427,brass)
      if(m.high && Math.abs(i)>1)arch(e,u,7.91,.445,.88,.59,.073,brass,4)
    }
    for(const h of [5.24,7.9,8.97])e.box(0,.555,8.26,.143,h,h+.112,bronze)
    if(m.high)rosette(e,0,9.385,.63,1.075)
    // Bronze spandrel rails and two tiers of glazed storefronts under the
    // carved limestone sill. The projecting balustrade straddles the arch.
    for(const s of [-1,1]) for(let j=0;j<3;j++){
      const u=s*(8.03+5.48*j)
      e.box(u,.076,4.8,.276,.32,11.96,bronze)
      e.panel(u,.234,4.56,.5,11.76,smoked)
      for(let i=-2;i<=2;i++)e.box(u+i*.939,.297,.082,.132,.61,11.73,brass)
      for(const h of [.37,3.8,7.62,11.5]){
        e.box(u,.266,4.86,.278,h,h+.52,bronze)
        e.box(u,.41,4.87,.072,h+.46,h+.55,brass)
      }
      e.box(u+s*2.62,.166,.61,.55,.18,12.48,cutStone)
      e.box(u+s*2.62,.21,.84,.64,.18,1.38,base)
      if(m.high)arch(e,u,10.57,2.36,1.37,.45,.18,band,6)
    }
    e.box(0,1.06,12.42,.99,12.41,12.9,band,base)
    for(let i=-11;i<=11;i++)e.box(i*.53,1.43,.204,.21,12.78,13.96,cutStone)
    e.box(0,1.42,12.54,.34,13.87,14.12,band)
    for(let i=-4;i<=4;i++)e.box(i*1.4,1.01,.28,.92,12.04,12.43,base)
  })
}

export function bankingHall(m:Model) {
  const e=new Elevation(m,0,1,28.65)
  // Rusticated base, bronze entrance screen, tapering fluted columns.
  e.box(0,.13,43.85,.52,.15,.93,base)
  e.box(0,.25,43.7,.68,18.21,19.78,face)
  e.box(0,.34,44,.84,19.76,20.34,band,base)
  for(let i=-4;i<=4;i++){
    const x=i*4.53
    if(Math.abs(i)<1)continue
    e.post(x,.54,.623,.32,17.91,cutStone,m.high?18:10,.498)
    e.box(x,.54,1.51,1.46,17.63,18.68,band,base)
    e.box(x,.53,1.61,1.64,.16,1.24,base)
    m.detail(()=>{
      for(const [y,r] of [[1.22,.81],[1.38,.719],[1.56,.67],[17.24,.59],[17.41,.64]])e.post(x,.54,r,y,y+.148,band,12)
      for(const s of [-1,1])e.box(x+s*.51,1.22,.237,.15,17.65,18.42,base)
    })
  }
  e.box(0,.65,8.26,1.62,.17,8.1,bronze)
  e.panel(0,1.483,7.64,.2,7.81,lobby)
  e.box(0,1.075,8.77,1.37,7.97,8.26,brass,iron)
  m.detail(()=>{
    for(const s of [-1,1]){
      e.lantern(s*3.85,1.92,3.03,.255)
      e.box(s*3.87,1.64,.48,.29,.15,7.93,brass)
      e.box(s*3.91,1.85,.26,.133,.16,1.1,granite)
      e.box(s*3.87,1.88,.23,.16,1.27,2.14,black)
      e.doors(s*2.55,1.54,1.92,2,brass)
    }
    e.revolve(0,1.76,1.37,brass)
    e.box(0,1.65,7.57,.27,3.26,4.32,brass,black)
    e.sign(0,1.81,3.34,7.09,.865,3,black)
    for(let j=-4;j<=4;j++)e.box(.801*j,1.572,.082,.15,4.31,7.97,brass)
    for(let j=0;j<3;j++)e.box(0,1.56,7.55,.17,4.93+j*1.32,5.014+j*1.32,bronze)
    for(const s of [-1,1])for(let i=0;i<3;i++){
      const u=s*(6.795+i*4.53)
      e.panel(u,.181,3.81,1.1,17.4,smoked)
      for(let k=-1;k<=1;k++)e.box(u+k*.91,.241,.092,.167,1.06,17.7,brass)
      for(const y of [1.03,4.77,9.14,13.43,17.51]){
        e.box(u,.29,4.09,.331,y,y+.45,bronze)
        e.box(u,.455,4.1,.12,y+.38,y+.47,brass)
      }
      e.box(u,.35,3.95,.66,1.,1.39,band)
      e.box(u,.198,4.3,.61,.19,1.,granite)
      if(m.high)arch(e,u,15.39,1.87,2.11,.41,.23,band,5)
    }
    for(let i=-31;i<=31;i++)e.box(i*.678,.796,.29,.258,19.28,19.75,cutStone)
    e.box(0,.61,43.79,.78,18.62,18.84,base,base)
    e.box(0,.77,43.83,.65,20.22,20.51,band,base)
    e.box(0,1.2,8.97,1.33,8.31,8.73,band,base)
    for(const s of [-1,1])e.box(s*4.11,1.26,.55,.91,7.42,8.42,cutStone)
  })
}
