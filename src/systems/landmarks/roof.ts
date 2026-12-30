import { rng } from '../../core/math'
import { at, concrete, finish, iron, louver, roofDeck, steel } from './model'
import type { Model } from './model'
import { oval, rect, tau } from './sites'
import { black, nickel } from './entrance'

export function fan(m:Model,x:number,z:number,y:number,r:number,h:number) {
  const n=m.high?16:10
  const circle=oval(r,r,n,x,z)
  m.loft(circle,circle,y,y+h,nickel,null,null,false)
  circle.reverse()
  const grille={...finish(0x91989e,17,r,r),origin:z}
  m.face(circle.map(p=>at(p,y+h)),grille,circle.map(p=>p[0]-x))
  if(m.high)m.detail(()=>m.drum(x,z,r*.14,y+h,y+h+.064,iron,8))
}

// Compact equipment banks with a common plinth, acoustical louvres, intake
// fans and a pair of return pipes fastened to the long side of the housing.
export function equipment(m:Model,x:number,z:number,y:number,units:number) {
  const d=units*3.2+.32
  m.box(x,z,3.62,d+.3,y,y+.28,iron,roofDeck)
  m.box(x,z,3.31,d,y+.28,y+1.77,louver,steel)
  m.box(x,z,3.44,d+.14,y+1.77,y+1.88,nickel,nickel)
  for(let i=0;i<units;i++)fan(m,x,z+3.2*(i+.5-units*.5),y+1.88,1.36,.25)
  if(m.high)m.detail(()=>{
    for(let i=0;i<=units;i++) {
      for(const s of [-1,1])m.box(x+s*1.69,z+(i/units-.5)*d,.14,.19,y+.26,y+1.83,steel)
    }
    for(const h of [.65,1.02]){
      const end=d*.5-.41
      m.strut([x+2.06,y+h,z-end],[x+2.06,y+h,z+end],.16,nickel)
      for(const s of [-1,1])m.beam([x+1.66,y+h,z+s*end],[x+2.14,y+h,z+s*end],.16,steel)
    }
  })
}

const wood=finish(0x9b7854), soil=finish(0x3c3629)
const greens=[0x62703d,0x818245,0x466032,0x394522,0x9f9a5f].map(c=>finish(c))
function bed(m:Model,x:number,z:number,y:number,w:number){
  m.box(x,z,w,1.32,y,y+.62,concrete,soil)
  m.rim(rect(w,1.32,x,z),y+.615,.086,nickel,.082)
  // Leave the fine, randomly swept clumps of ornamental grass for close views.
  const random=rng(Math.floor(x*9421+z*25))
  const count=Math.floor(w*(m.high?26:8))
  for(let i=0;i<count;i++){
    const angle=random()*tau, a=Math.cos(angle), b=Math.sin(angle)
    const u=x+(random()-.5)*(w-.43), v=z+(random()-.5)*.93
    const h=y+.94+random()*.57
    const r=(.09+.13*random())*(m.high?1:1.35)
    m.face([[u+a*r,y+.59,v+b*r],[u-a*r,y+.59,v-b*r],[u-b*.31,h,v+a*.31]],greens[i%greens.length])
  }
}

export function skyGarden(m:Model,x:number,z:number,y:number) {
  for(const s of [-1,1]){
    const u=x+s*7
    bed(m,u,z+2.27,y,6.8)
    m.box(u,z+1.36,5.66,.48,y,y+.42,black)
    m.box(u,z+1.36,5.88,.62,y+.42,y+.499,wood)
    if(m.high)for(const k of [-1,1]){
      const a=u+k*1.59
      m.drum(a,z-.17,.35,y,y+.09,iron,8)
      m.drum(a,z-.17,.059,y+.09,y+.73,nickel,6)
      m.drum(a,z-.17,.613,y+.73,y+.81,wood,12)
      m.box(a,z-1.33,.49,.52,y+.41,y+.47,nickel)
      m.box(a,z-1.58,.49,.052,y+.46,y+.89,wood)
      for(const j of [-1,1])m.box(a+j*.2,z-1.34,.04,.436,y,y+.43,iron)
    }
  }
}

export function pergola(m:Model,x:number,z:number,y:number) {
  for(const s of [-1,1]){
    for(const k of [-1,0,1])m.box(x+5.47*k,z+s*2.51,.16,.17,y,y+3.11,nickel)
    m.box(x,z+s*2.51,11.3,.23,y+2.93,y+3.2,iron)
  }
  for(let j=-10;j<=10;j++)m.box(x+j*.529,z,.248,5.41,y+3.17,y+3.32,wood,wood,wood)
  m.box(x,z,8.1,.91,y+.72,y+.82,wood)
  for(const k of [-1,1]){
    m.box(x+k*3.6,z,.26,.82,y,y+.74,iron)
    m.box(x,z+k*1.05,7.4,.42,y+.38,y+.465,wood)
    for(const i of [-1,0,1])m.box(x+3*i,z+1.05*k,.15,.36,y,y+.396,iron)
  }
}
