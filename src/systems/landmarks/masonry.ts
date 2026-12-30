import { lerp } from '../../core/math'
import { concrete, copper, finish, gold, lamp, louver, roofDeck, slab, steel, verdigris } from './model'
import type { Finish, Model, Point } from './model'
import { bankingHall, broadway } from './historic'
import { Elevation } from './entrance'
import { rect } from './sites'

const faience=finish(0xdbcdb6), buff=finish(0xc7ae8e), shadow=finish(0xa39176)
const gothic=finish(0xd6c7ae,3,2.36,3.87), deco=finish(0xc7ad8b,4,2.07,3.64)
const patina=finish(0x5e8172,14), stone=finish(0xe0d5bf)
const vent={...louver,pane:.57,floor:.143}

function cornice(m:Model,x:number,z:number,w:number,d:number,y:number,h:number,f:Finish){
  m.box(x,z,w+.48,d+.48,y-h,y-h*.56,shadow)
  m.box(x,z,w+.92,d+.92,y-h*.56,y,f,concrete,shadow)
}

function piers(m:Model,x:number,z:number,w:number,d:number,lo:number,hi:number,spacing:number,f:Finish){
  for(const s of [-1,1]){
    const nx=Math.round(w/spacing),nz=Math.round(d/spacing)
    for(let i=0;i<=nx;i++){
      const u=x+w*(i/nx-.5)
      m.box(u,z+s*d*.5,i%3===0?.5:.29,.52,lo,hi,f)
    }
    for(let i=1;i<nz;i++){
      const v=z+d*(i/nz-.5)
      m.box(x+s*w*.5,v,.53,i%3===0?.5:.29,lo,hi,f)
    }
  }
}

// Weathered folded copper roof with raised standing seams, stepped flashing
// and narrow louvered dormers on all four faces.
function roof(m:Model,x:number,z:number,r:number,r2:number,lo:number,hi:number,f:Finish,dormers:number) {
  const p=rect(2*r,2*r,x,z), q=rect(2*r2,2*r2,x,z)
  m.loft(p,q,lo,hi,f,patina)
  for(let k=0;k<4;k++){
    const j=(k+1)%4, count=m.high?12:5
    const nx=(p[j][1]-p[k][1])/(2*r),nz=(p[k][0]-p[j][0])/(2*r)
    const locate=(t:number,y:number):Point=>{
      const s=(y-lo)/(hi-lo)
      return [lerp(lerp(p[k][0],p[j][0],t),lerp(q[k][0],q[j][0],t),s),y,
        lerp(lerp(p[k][1],p[j][1],t),lerp(q[k][1],q[j][1],t),s)]
    }
    for(let i=0;i<count;i++) {
      const w=i===0?.38:.13
      m.strut(locate(i/count,lo),locate(i/count,hi),w,i===0?verdigris:patina,w)
    }
    for(let i=0;i<dormers;i++){
      const [a,y,b]=locate((i+1)/(dormers+1),lo+1.2)
      const e=new Elevation(m,nx,nz,a*nx+b*nz)
      const centre=a*nz-b*nx
      e.box(centre,-.42,1.53,2.32,y,y+2.76,copper)
      e.panel(centre,.755,1.17,y+.2,y+2.54,vent)
      e.box(centre,.56,1.91,.76,y,y+.23,verdigris,patina)
      m.loft(rect(1.9,1.9,a,b),rect(.21,.21,a,b),y+2.75,y+4.14,verdigris,copper)
      if(m.high)m.detail(()=>{
        for(const side of [-1,1]){
          e.box(centre+side*.661,.752,.14,.19,y+.18,y+2.78,verdigris)
          e.beam(centre+side*.933,y+2.767,.942,centre,y+4.14,.115,.11,patina)
        }
        e.box(centre,.714,1.91,.48,y+2.58,y+2.79,verdigris,patina)
        e.post(centre,0,.096,y+4.09,y+4.65,gold,6,.038)
      })
    }
  }
  for(let i=1;i<4;i++){
    const t=i*.25, h=lerp(lo,hi,t), radius=lerp(r,r2,t)
    m.rim(rect(2*radius+.14,2*radius+.14,x,z),h,.15,verdigris,.19)
  }
}

function pinnacle(m:Model,x:number,z:number,lo:number,h:number,w:number) {
  const sides=m.high?8:6
  m.drum(x,z,w,lo,lo+h*.47,faience,sides,w*.85,null)
  m.drum(x,z,w*1.12,lo+h*.45,lo+h*.54,stone,sides)
  m.drum(x,z,w*.94,lo+h*.54,lo+h*.94,copper,sides,.11,null)
  m.drum(x,z,.115,lo+h*.94,lo+h,gold,6)
}

export function woolworth(m:Model) {
  const x=14.25
  m.box(0,0,57.9,44,0,13,gothic)
  cornice(m,0,0,57.9,44,13.5,1.3,faience)
  // The back of the Broadway slab is open between the Park Pl and Barclay wings.
  for(const [a,b,w,d] of [[14.25,0,29.4,44],[-14.7,-14.2,28.5,15.6],[-14.7,14.2,28.5,15.6]]) {
    m.box(a,b,w,d,13.5,106,gothic,roofDeck)
    piers(m,a,b,w,d,13.6,106,m.high?4.75:7.25,faience)
    for(const y of [16,99.4,105.9]) cornice(m,a,b,w,d,y,y>90?1.23:.67,stone)
    m.loft(rect(w+.44,d+.44,a,b),rect(w-3.8,d-3.8,a,b),106,111.2,copper,roofDeck)
    for(const [u,v] of rect(w-.75,d-.75,a,b)) pinnacle(m,u,v,101,14,1.12)
  }
  broadway(m)
  for(const [w,d,a,b] of [[26.1,25.6,105.9,170],[21.65,21.05,170,190],[20.95,18.6,190,203]]) {
    m.box(x,0,w,d,a,b,gothic,slab)
    piers(m,x,0,w,d,a,b,m.high?2.36:4.72,stone)
    cornice(m,x,0,w,d,b,1.44,stone)
    m.rim(rect(w+.28,d+.28,x),b-1.58,.23,patina,.36)
    if(m.high)m.rim(rect(w+.32,d+.32,x),b-2.35,.29,faience,.53)
    for(const [u,v] of rect(w-.25,d-.25,x,0)) {
      m.drum(u,v,1.27,a,b,faience,8,1.05)
      pinnacle(m,u,v,b-2.8,b>190?17:11,b>190?1.3:1.02)
    }
    if(m.high) for(const side of [-1,1]) for(const k of [-1,0,1]){
      pinnacle(m,x+k*w*.24,side*d*.5,b-2,6,.48)
      pinnacle(m,x+side*w*.5,k*d*.24,b-2,6,.48)
    }
  }
  roof(m,x,0,10.2,5.8,203,218.5,copper,3)
  m.box(x,0,11.8,11.8,218.5,224.35,gothic)
  piers(m,x,0,11.8,11.8,218.5,224.35,2.31,faience)
  cornice(m,x,0,11.8,11.8,224.4,.52,stone)
  m.rim(rect(11.99,11.99,x),218.67,.43,verdigris,.37)
  roof(m,x,0,6.64,.9,224.35,238.9,patina,1)
  m.drum(x,0,.88,238.9,240.06,gold,8,.35)
  m.drum(x,0,.17,240.06,241.4,gold,8)
}

export function wallStreet(m:Model) {
  // Pine Street wing, recessed light well and stepped buff-brick street walls.
  const wings=[[-14.4,-18.5,63,20.3,88],[-1.8,9.95,38.2,36.8,95],[0,17.9,43.7,21.5,84]]
  for(const [x,z,w,d,y] of wings) {
    m.box(x,z,w,d,0,23,finish(0xd9ccb6,4,3.15,5.7),concrete)
    cornice(m,x,z,w,d,23,1.25,stone)
    m.box(x,z,w,d,23,y,deco,slab)
    piers(m,x,z,w,d,23,y,6.2,buff)
    cornice(m,x,z,w,d,y,1.33,faience)
    m.box(x,z,w-3.1,d-2.8,y,y+6,deco,slab)
  }
  bankingHall(m)
  for(const [w,d,a,b] of [[39.3,32.1,91,116],[34.5,30.46,116,130],[28.35,28.35,130,211.9],[26.3,26.3,211.9,224.8],[24.3,24.3,224.8,230.1]]) {
    m.box(0,0,w,d,a,b,deco,slab)
    cornice(m,0,0,w,d,b,1.21,faience)
    piers(m,0,0,w,d,a,b,m.high?4.12:6.1,faience)
    if(a===130) for(const [u,v] of rect(w-1,d-1)) m.box(u,v,1.75,1.75,a,b+.75,buff)
  }
  for(const [u,v] of rect(22.7,22.7)) {
    m.box(u,v,2.22,2.22,225,233.2,stone)
    m.box(u,v,2.41,2.41,232.61,233.17,faience)
    m.drum(u,v,1.15,233.2,235.96,verdigris,8,.11)
  }
  roof(m,0,0,11.94,2.96,230.1,256.1,verdigris,3)
  m.box(0,0,6.25,6.25,256.1,259.74,vent)
  for(const y of [256.21,259.59])m.rim(rect(6.35,6.35),y,.39,copper,.41)
  for(const [u,v] of rect(5.83,5.83))m.box(u,v,.72,.72,256.1,259.8,patina)
  m.loft(rect(6.21,6.21),rect(2.5,2.5),259.74,263,copper,verdigris)
  m.drum(0,0,1.26,263,265.2,verdigris,8,.58)
  m.drum(0,0,.38,265.2,281.91,steel,8,.156)
  m.drum(0,0,.27,281.91,282.5,lamp,8)
}

