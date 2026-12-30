import type { XZ } from '../../core/types'
import { finish, type Model } from '../landmarks/model'
import { base, brass, bronze, copper, lime, lit, patina, timber } from './material'
import { Wall } from './stonework'

const concrete=finish(0xb2ab9c,54)
const apron=finish(0x995f49,56)

// Each terminal station and slope is the intersection with the private
// edge of the public sidewalk. This matters where the plot meets the street
// obliquely, particularly the triangular site at Hinman and Grove.
export function walk(m:Model,x:number,z:number,w:number,end:number,slope:number,brick=false) {
  const at=(u:number)=>end+slope*u
  const paving=brick?apron:concrete
  const segment=(a:number,b:number,y:number,f:typeof paving)=>{
    const plan:XZ[]=[[a,z],[b,z],[b,at(b)],[a,at(a)]]
    m.loft(plan,plan,.087,y,base,f,null,false)
  }
  const lo=x-w*.5,hi=x+w*.5
  // A single riser at the street keeps the paved forecourt clear of the
  // district grass blades even when the camera stands on top of the path.
  segment(lo,hi,.333,paving)
  for(const u of [lo,hi-.17])segment(u,u+.17,.339,brick?concrete:apron)
  if(w>3.8) {
    // Narrow runner at either end of the broad landings.
    for(const u of [lo+.317,hi-.379])segment(u,u+.062,.338,brick?concrete:apron)
  }
}

// Freestanding cast masonry pier and glass lantern at a landing. It is
// inside the garden, behind the public pedestrian route.
function pier(m:Model,x:number,z:number){
  m.box(x,z,.519,.519,.109,.348,base)
  m.box(x,z,.428,.428,.348,1.18,lime)
  m.box(x,z,.542,.542,1.164,1.274,lime)
  m.drum(x,z,.18,1.274,1.366,bronze,8,.139)
  m.drum(x,z,.14,1.367,1.83,lit,8,.182)
  m.drum(x,z,.233,1.824,2.037,bronze,8,.048)
  m.detail(()=>{
    m.drum(x,z,.036,2.036,2.13,brass,6,.02)
    for(const a of [-1,1])for(const b of [-1,1])m.strut(
      [x+a*.094,1.33,z+b*.094],[x+a*.132,1.85,z+b*.132],.027,bronze)
  })
}

export function lamps(m:Model,x:number,z:number,w:number) {
  for(const s of [-1,1])pier(m,x+s*(w*.5+.329),z)
}

export function board(m:Model,x:number,z:number,row:number) {
  const e=new Wall(m,x,z)
  e.box(0,0,3.036,.189,.824,1.765,timber)
  e.box(0,.1,2.829,.052,.931,1.661,bronze)
  e.plaque(0,1.171,.14,2.766,.398,row)
  e.box(0,.041,3.226,.437,1.75,1.833,copper)
  e.box(0,.09,3.096,.312,.748,.85,base)
  for(const s of [-1,1]){
    e.box(1.479*s,0,.197,.282,.167,1.7,timber)
    e.box(1.479*s,0,.344,.367,.142,.479,base)
    m.drum(x+1.479*s,z,.128,1.815,1.953,patina,8,.042)
  }
  m.detail(()=>{
    e.box(0,.153,2.536,.031,1.029,1.045,brass)
    for(const s of [-1,1]){
      e.box(s*1.403,.161,.041,.068,.944,1.769,copper)
      e.box(s*.995,.24,.337,.13,1.666,1.725,bronze)
      e.box(s*.995,.226,.291,.123,1.64,1.667,lit)
    }
  })
}
