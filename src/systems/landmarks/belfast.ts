import type {XZ} from '../../core/types'
import {at,finish,iron,lamp,steel,louver,white,type Model,type Point} from './model'
import {chamfered,rectangle} from './plan'
import {hull} from './london-site'

const haze=finish(0x899799,1), sea=finish(0x486269,1), deck=finish(0x99896e,0,.29,6)
const grey=finish(0x707d85,1), ivory=finish(0xc4c9c2,1),boot=finish(0x292c31,1)
const black=finish(0x202327,1),blue=finish(0x526e8c,1),smoke=finish(0x282d31,10,1.2,2.49)
const paint=[haze,sea,ivory,blue,grey,ivory,sea,haze,grey]
const moved=(p:XZ[],x:number,z=0)=>p.map(([u,v]):XZ=>[u+x,v+z])

function turret(m:Model,x:number,level:number,dir:number){
  m.drum(x,0,4.17,level,level+1.45,grey,12,4.09,iron)
  const a=moved(chamfered(8.42,8.74,1.46),x+.47*dir)
  const b=moved(chamfered(7.36,8.04,1.24),x-.14*dir)
  m.loft(a,b,level+1.37,level+4.86,haze,ivory)
  for(const s of [-1,0,1]){
    const y=level+2.85,z=s*1.98
    m.box(x+dir*4,z,1.59,1.34,y-.68,y+.78,iron)
    m.beam([x+dir*4.3,y,z],[x+dir*8.7,y+.54,z],.58,haze,.62,.44)
    m.beam([x+dir*8.67,y+.54,z],[x+dir*12.06,y+.95,z],.37,grey,.37,.29)
    m.beam([x+dir*11.98,y+.941,z],[x+dir*12.15,y+.963,z],.36,black,.34)
  }
  m.box(x,0,2.58,1.62,level+4.65,level+5.28,grey)
}

function truss(m:Model,x:number,base:number,top:number){
  m.drum(x,0,1.12,base,top-6,haze,9,.56,iron)
  m.drum(x,0,.54,top-6,top-.32,black,7,.24)
  m.drum(x,0,.22,top-.32,top,lamp,6)
  for(const s of [-1,1]){
    m.strut([x-3.72,base,s*3.61],[x,top-6,0],.58,grey,.49,.28)
    m.strut([x-10,base-1,6*s],[x,top-.58,0],.048,iron)
    m.strut([x+14,base-1,6*s],[x,top-.58,0],.051,iron)
  }
  for(let i=0;i<3;i++){
    const r=6.34-i*1.61,y=top-12+i*4.38
    m.box(x,0,1.21,2*r,y,y+.55,i===0?haze:black)
    m.beam([x,y-3.21,0],[x,y,-r],.18,grey)
    m.beam([x,y-3.21,0],[x,y,r],.18,grey)
    if(m.high)m.detail(()=>{for(let j=-6;j<=6;j++)m.box(x,r*j/6,.12,.12,y+.41,y+1.31,black)})
  }
  m.box(x,0,3.51,1.86,top-2.26,top-1.27,louver,iron)
}

export function belfast(m:Model){
  // Port and starboard have independently broken-up paint. Haze grey
  // and blue bands run through the waterline and up to the gunwale.
  m.loft(hull,hull,-4.2,-.52,boot,null)
  for(let i=0;i<hull.length;i++){
    const j=(i+1)%hull.length,a=hull[i],b=hull[j]
    const interpolate=(t:number):XZ=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.ceil(length/9)
    for(let k=0;k<n;k++){
      const t0=k/n,t1=(k+1)/n
      const upper=(t:number)=>interpolate(t+Math.sin((i*n+t*n)*1.72)*t*(1-t)/n)
      m.face([at(interpolate(t0),-.52),at(upper(t0),5.42),at(upper(t1),5.42),at(interpolate(t1),-.52)],paint[(i*4+k)%9])
    }
  }
  m.loft(hull,hull,5.42,5.94,haze,deck)
  m.rim(hull,5.87,.24,iron,.28)
  if(m.high)m.detail(()=>{
    m.rim(hull,6.94,.086,steel,.085)
    m.rim(hull,6.45,.066,iron,.065)
    for(let i=0;i<hull.length;i++){
      const [x,z]=hull[i],[u,v]=hull[(i+1)%hull.length],n=Math.ceil(Math.hypot(u-x,v-z)/2.4)
      for(let j=0;j<n;j++){
        const a=x+(u-x)*j/n,b=z+(v-z)*j/n
        m.strut([a,5.94,b],[a,6.95,b],.086,grey)
        if(j%5!==0)m.drum(a,b,.19,3.93,4.31,black,6,.19,steel)
      }
    }
  })
  // The continuous upper deck crosses the first cut plane and links the
  // two ends while the bridge and masts can break off above it.
  const upper=chamfered(112,14.4,4.1)
  m.loft(upper,upper,5.86,8.82,sea,deck)
  m.rim(upper,8.74,.41,ivory,.86)
  for(const d of [-1,1]){
    turret(m,d*63.8,5.94,d)
    turret(m,d*48.7,8.82,d)
    for(let i=0;i<3;i++){
      const x=-14+i*19
      m.drum(x,d*7.67,2.41,6,11.17,haze,10,2.72,grey)
      m.box(x,d*7.67,3.31,3.82,11.16,13.14,ivory,grey)
      for(const s of [-1,1])m.beam([x+.49*s,12.59,d*9.52],[x+1.36*s,13.88,d*12.24],.23,grey,.23,.15)
    }
    m.box(-29,d*5.64,10,1.21,14.42,17.62,grey)
    for(const x of [-3,12,29]){
      const p=moved(chamfered(9.98,2.45,1),x,d*5.91)
      m.loft(p,p,10.21,12.13,haze,ivory)
      for(const s of [-1,1])m.beam([x+s*3.3,11,d*3.9],[x+s*3.3,14,d*6.71],.17,steel)
    }
    m.drum(d*80,0,1.65,5.91,7.19,grey,8,1.3,iron)
    m.box(d*85,0,2.81,4.14,5.88,7.23,grey,ivory)
  }
  for(const [x,z,lo,hi,w,d,f] of [
    [-29,0,8.82,14.3,24,12.56,grey],[-29,0,14.3,18.17,15.63,11.28,haze],
    [-30,0,18.17,21.24,11.54,10.38,ivory],[-31,0,21.24,22.77,10.45,9.56,smoke],
    [-30,0,22.77,23.79,12,10.6,haze],[-34,0,23.79,25.44,4.13,4.32,sea],
    [15,0,8.82,13.61,44.46,9.19,haze],[23,0,13.61,16.1,19.51,7.63,grey],
    [30,0,16.1,19.23,6.24,5.48,ivory]
  ] as const){
    const p=moved(chamfered(w,d,Math.min(1.39,d*.18)),x,z)
    m.loft(p,p,lo,hi,f,grey)
    m.rim(p,hi-.08,.24,ivory,.52)
  }
  for(const x of [-4.58,22.3]){
    const top=x>0?22.24:24.1
    m.drum(x,0,3.15,11.04,top-2.26,haze,18,2.78,iron)
    m.drum(x,0,2.81,top-2.26,top,black,18,2.69,louver)
    m.drum(x,0,3.02,top-2.55,top-2.16,steel,18)
    for(const s of [-1,1])m.strut([x+3.1,12,s*1.04],[x+2.82,top+.12,s*1.04],.28,black)
  }
  truss(m,-27.06,23.74,41)
  truss(m,12.96,13.52,30.76)
  m.beam([-27.09,38.12,0],[12.73,30.22,0],.071,iron)
  // Mooring fittings and the floating walkway on the south bank.
  for(const s of [-1,1]){
    m.beam([s*81,6.61,4.59],[s*73,1.54,16.65],.145,black)
    m.drum(s*73,16.65,.94,-3,1.88,grey,8,.93,white)
  }
  const walk=rectangle(28,3.22,8,14.22)
  m.loft(walk,walk,-2.64,-.39,boot,deck)
  m.beam([8,6.67,8.1],[8,.24,13.69],2.49,grey,.54)
}
