import type {XZ} from '../../core/types'
import type {Site} from './sites'
import {circle,rectangle,turn,chamfered} from './plan'
const pi=Math.PI

// A rounded triangular outer skin rolls around a fixed circular core.
// A decreasing radius plus the second harmonic keeps each cross-section convex.
export function shanghaiPlan(y:number,n=30,trim=0):XZ[]{
  const t=y/632,a=-1.418-2.0944*t
  const r=49.7*(1-.565*t+.03*t*t)+trim
  return Array.from({length:n},(_,j)=>{
    const q=j*2*pi/n
    return turn(a,r*(Math.cos(q)+.14*Math.cos(2*q)),r*(Math.sin(q)-.14*Math.sin(2*q)))
  })
}

// In the local diagonal axes the square becomes a diamond. Progressively
// cut back the opposing corners, keeping a straight, narrow crown.
export function financialPlan(y:number):XZ[]{
  const depth=42.35-34.11*(Math.min(492,y)/492)**1.18
  const a=42.56-depth
  return [[-42.56,0],[-a,-depth],[a,-depth],[42.56,0],[a,depth],[-a,depth]]
}
export function shoulder(sign:number,height:number):XZ[]{
  const p=financialPlan(height),q=15.9+(height-430)*.24
  const a:XZ[]=[[q,p[2][1]],p[2],p[3],p[4],[q,p[4][1]]]
  return sign>0?a:a.map(([x,z]):XZ=>[-x,z]).reverse()
}

export const jinMao=[
  [18,46],[60,44.3],[99,42.42],[136,40.23],[170,38.4],[202,36.91],
  [231,35.46],[257,34.7],[280,33.83],[300,33.1],[316,32.3],[329,31.56],
  [340,30.7],[348,29.5],[356,26.87],[364,22.98],[375,18.6],[382,13.9]
]
export function jinPlan(r:number):XZ[]{
  const a=Math.min(r*.78,26.83),w=Math.min(9.08,r*.31)
  return [[-w,-r],[w,-r],[w,-a],[a,-a],[a,-w],[r,-w],[r,w],[a,w],[a,a],[w,a],[w,r],[-w,r],[-w,a],[-a,a],[-a,w],[-r,w],[-r,-w],[-a,-w],[-a,-a],[-w,-a]]
}
export const pearlCenters=[0,1,2].map(i=>turn(2*pi*i/3,9.18,0))
const pearlLevels=[[12,43],[24,36],[36,30],[48,24],[56,20],[68,18],[83,25],[100,20],[108,14],
  [125,14],[170,14],[215,14],[253,14],[263,20],[280,20],[295,13],[300,4.2],[340,6.2],
  [355,3.1],[405,1.46]]
const shanghaiSteps=[21,55,93,132,170,212,248,288,325,365,402,441,483,522,560,592,613]
const pearlFeet=(base:number)=>{
  const radius=43.3-32.9*(base+6)/56
  return pearlCenters.map(([x,z])=>circle(6.22,10,x*radius/9.18,z*radius/9.18))
}
export const pudong:Site[]=[
  {id:'shanghai-tower',name:'Shanghai Tower',lat:31.2355814,lon:121.5012397,angle:0,height:632,
   plan:shanghaiPlan(0,30,3.2),plaza:circle(64,24),tiers:shanghaiSteps.map(y=>[y,shanghaiPlan(y)])},
  {id:'swfc',name:'Shanghai World Financial Center',lat:31.2365776,lon:121.5030415,angle:-50.08,height:492,
   plan:financialPlan(0),tiers:[30,78,126,174,222,270,318,366,398,430,440,450,460,470].map(y=>[y,financialPlan(y)]),
   supports:[430,440,450,460].map(y=>[y,[shoulder(-1,y+5),shoulder(1,y+5)]])},
  {id:'jin-mao',name:'Jin Mao Tower',lat:31.2372527,lon:121.5013973,angle:0,height:421,
    plan:jinPlan(46),pieces:[rectangle(54.3,54.3),rectangle(18.35,92),rectangle(92,18.35)],
    tiers:[...jinMao.slice(0,-1).map(([y],i):[number,XZ[]]=>[y,jinPlan(jinMao[i+1][1])]),
      [382,chamfered(21,21,5)],[397,circle(4.5,8)],[408,circle(1.25,8)]]},
  {id:'oriental-pearl',name:'Oriental Pearl Tower',lat:31.2418912,lon:121.4952617,angle:-10.25,height:468,
    plan:circle(48.2,24),plaza:circle(58,24),tiers:pearlLevels.map(([y,r])=>[y,circle(r)]),
    supports:[0,12,24,36,48,56,108,125,170,215].map(y=>[y,[
      ...pearlCenters.map(([x,z])=>circle(4.68,10,x,z)),...y<56?pearlFeet(y):[]]])}
]
