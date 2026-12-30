import { lerp } from '../../core/math'
import type { XZ } from '../../core/types'
import { at, concrete, finish, iron, lamp, lobby, louver, roofDeck, slab, steel, warm, white } from './model'
import type { Model, Point } from './model'
import { rect, salesPlan, scaled } from './sites'
import { Elevation, nickel } from './entrance'
import { equipment, fan } from './roof'

const quartz=finish(0xddd8ca,37), limestone=finish(0xe5decc,37)
const punched=finish(0xd7d4c8,12,1.76,3.85)
const aluminum=finish(0xd4d4cd,1)

export function pyramid(m:Model) {
  const side=(y:number)=>53.04*(1-y/260)
  const plan=(y:number)=>rect(side(y),side(y))
  const spire=195.4
  // Ground-level glass pavilion recessed inside the open diagonal truss.
  m.box(0,0,34.15,34.15,0,16.21,lobby,slab)
  m.box(0,0,35,35,5.12,5.93,steel,slab)
  for(const s of [-1,1]){
    const e=new Elevation(m,0,s,17.075)
    e.vestibule(0,.11,13,nickel)
    e.box(0,1.84,12.15,4.3,4.46,4.66,aluminum,nickel)
    for(const sign of [-1,1]){
      e.beam(sign*5.45,4.65,3.75,sign*5.45,7.05,.26,.068,steel)
      e.box(sign*5.45,2.09,.12,4.17,4.29,4.48,steel)
    }
    if(m.high)m.detail(()=>{
      for(let j=-10;j<=10;j++){
        const u=j*1.6
        e.box(u,.065,.083,.173,Math.abs(u)<5.35?4.67:.16,15.93,aluminum)
      }
    })
  }
  for(let i=0;i<4;i++){
    const p=plan(0), q=plan(16.21), j=(i+1)%4
    const along=(t:number,y:number):Point=>{
      const frac=y/16.21
      const u=lerp(lerp(p[i][0],p[j][0],t),lerp(q[i][0],q[j][0],t),frac)
      const v=lerp(lerp(p[i][1],p[j][1],t),lerp(q[i][1],q[j][1],t),frac)
      return [u,y,v]
    }
    for(let k=0;k<4;k++) {
      const bottom=along((k+.5)/4,.18)
      m.beam(bottom,along(k/4,16.21),1.58,quartz,1.74,1.18)
      m.beam(bottom,along((k+1)/4,16.21),1.58,quartz,1.74,1.18)
      m.drum(bottom[0],bottom[2],1.36,.16,.86,concrete,8)
      if(m.high) {
        m.beam(along((k+.5)/4,16.21),along(k/4,8.25),.75,limestone,.8)
        m.beam(along((k+.5)/4,16.21),along((k+1)/4,8.25),.75,limestone,.8)
      }
    }
    m.beam(along(0,8.16),along(1,8.16),1.39,limestone,1.38)
    m.beam(along(0,15.88),along(1,15.88),1.81,limestone,1.94)
  }
  m.loft(plan(16.21),plan(spire),16.21,spire,punched,aluminum,concrete)
  // Sloping corners are solid piers, with deep windows between projecting
  // spandrel edges. The wings extend well beyond the habitable top floors.
  for(let i=0;i<4;i++) m.beam(at(plan(16.21)[i],16.21),at(plan(spire)[i],spire),1.22,quartz,1.25,.69)
  // Raised quartz mullions stop as the inclining corner pier reaches
  // each window stack. The glass remains recessed between the ribs.
  m.detail(()=>{
    for(const s of [-1,1])for(const along of [true,false]){
      for(let j=-13;j<=13;j+=m.high?1:2){
        const u=j*punched.pane
        const h=Math.min(spire,260*(1-(Math.abs(u)*2+.66)/53.04))
        const point=(y:number):Point=>along?[u,y,s*(side(y)*.5+.085)]:[s*(side(y)*.5+.085),y,u]
        m.strut(point(16.21),point(h),.35,quartz,.37)
      }
    }
  })
  for(let i=5;i<51;i+=m.high?1:2){
    const h=i*3.85
    const w=side(h)
    m.loft(rect(w+.33,w+.33),rect(w+.24,w+.24),h-.25,h+.14,limestone,limestone,concrete,false)
  }
  for(const sign of [-1,1]) {
    m.box(sign*9.75,0,7.41,6.57,121.3,213.85,quartz,slab)
    m.box(sign*9.75,0,7.5,6.66,213,215.1,aluminum,steel)
    m.box(sign*13.42,0,.14,4.9,205.45,212.75,louver)
    for(const k of [-1,1]) {
      m.box(sign*13.37,k*3.08,.33,.43,122,214,limestone)
      m.box(sign*8.09,k*3.29,.43,.18,177,213,limestone)
    }
    m.box(sign*12.1,0,2.5,4.65,215.1,216.3,steel)
    m.detail(()=>{
      for(const z of [-1.1,1.1])fan(m,sign*12.1,z,216.3,.921,.19)
      for(const z of [-2.97,-2.4,2.4,2.97])m.box(sign*13.43,z,.22,.21,122.1,212.96,quartz)
      for(let i=0;i<8;i++)m.box(sign*13.57,0,.19,4.99,205.62+i*.94,205.75+i*.94,steel)
    })
  }
  const tip=rect(.73,.73)
  m.loft(plan(spire),tip,spire,258.4,aluminum,white)
  for(let j=0;j<4;j++) {
    const k=(j+1)%4
    const line=(p:XZ[],t:number,y:number):Point=>[lerp(p[j][0],p[k][0],t),y,lerp(p[j][1],p[k][1],t)]
    for(let i=0;i<9;i++)m.beam(line(plan(spire),i/9,spire),line(tip,i/9,258.4),i===0?.34:.117,i===0?white:steel,.14,.066)
  }
  m.drum(0,0,.63,258.4,259.4,warm,8,.45)
  m.drum(0,0,.31,259.4,260,lamp,8)
}

const blue=finish(0x7294a4,2,1.52,4.57)
const crown=finish(0x99acb5,9,1.31,.57)
const silver=finish(0xd5dce0,1)

export function salesforce(m:Model) {
  const n=m.high?44:24
  // Curvature grows toward the top. Keep window mullions aligned in height
  // while allowing the extruded sunshade depth to vary around each corner.
  const plan=(y:number,delta=0)=>salesPlan(25.45-5.46*(y/326.1)**2.66+delta,n)
  const envelope=scaled(plan(0),.92)
  m.loft(envelope,envelope,0,10.16,lobby,steel)
  m.loft(plan(0,.28),plan(0,.28),10,10.57,silver,steel,aluminum)
  for(let i=0;i<n;i+=m.high?2:1) {
    const [x,z]=plan(0,-.63)[i]
    if(z>0&&Math.abs(x)<1)continue
    m.drum(z>0&&Math.abs(x)<5.7?Math.sign(x)*6.46:x,z,.49,.16,10.15,steel,m.high?16:10)
  }
  m.box(0,25.61,18.45,6.7,5.63,5.94,silver,steel,white)
  const e=new Elevation(m,0,1,25.45*.92)
  e.vestibule(0,.19,14,nickel)
  for(const s of [-1,1]){
    e.beam(s*7.75,5.92,5.31,s*7.75,9.22,.08,.077,steel)
    e.sign(s*7.74,.11,2.73,2.26,.32,15,iron)
    e.box(s*7.74,.027,2.71,.145,.19,3.59,iron)
  }
  for(let i=-3;i<=3;i++)m.box(i*2.45,25.6,1.46,4.4,5.56,5.64,warm)
  const breaks=[10.57,46,91.4,137.1,182.8,228.5,255.92,279.2,295.89,311.3,326.1]
  for(let i=1;i<breaks.length;i++){
    const a=breaks[i-1], b=breaks[i]
    m.loft(plan(a),plan(b),a,b,a<279?blue:crown,null)
    const p=plan(a,.14),q=plan(b,.14)
    for(let j=0;j<n;j+=m.high?1:2) m.beam(at(p[j],a),at(q[j],b),.108,steel,.27)
  }
  for(let i=3;i<=71;i+=m.high?1:2) {
    const y=4.57*i
    const inner=plan(y,-.08)
    const proj:XZ[]=plan(y).map(([x,z])=>{
      const t=(Math.abs(x)-Math.abs(z))/(Math.abs(x)+Math.abs(z))
      const k=1.007+.018*t*t
      return [x*k,z*k]
    })
    m.loft(proj,proj,y-.26,y+.13,silver,null,null,false)
    if(m.high)for(let j=0;j<n;j++){
      const k=(j+1)%n
      m.face([at(inner[j],y+.13),at(inner[k],y+.13),at(proj[k],y+.13),at(proj[j],y+.13)],steel)
      m.face([at(proj[j],y-.26),at(proj[k],y-.26),at(inner[k],y-.26),at(inner[j],y-.26)],iron)
    }
  }
  for(const y of [45.7,146.24,255.92,279.1]){
    m.loft(plan(y,.14),plan(y+1.67,.14),y,y+1.67,louver,null,null,false)
  }
  const edge=plan(326.1,.26)
  m.loft(edge,edge,325.23,326.1,silver,null,null,false)
  m.cap(plan(322.55),322.55,roofDeck)
  m.loft(plan(322.55).reverse(),plan(326.1).reverse(),322.55,326.1,aluminum,null,null,false)
  m.box(0,0,14,27.41,322.55,325.05,louver,roofDeck)
  m.rim(rect(13.77,27),325.15,.55,silver,.39)
  m.detail(()=>{
    for(const s of [-1,1]){
      equipment(m,12.3*s,-7.35,322.55,4)
      equipment(m,12.3*s,6.8,322.55,3)
      for(const k of [-1,0,1])fan(m,3.39*s,k*8.17,325.05,2.74,.53)
    }
  })
  for(let i=0;i<edge.length;i++){
    const j=(i+1)%edge.length, a=edge[i],b=edge[j]
    m.beam(at(a,326),at(b,326),.41,white,.2)
    if(i%(n/4)===0)m.drum(a[0],a[1],.35,325.5,326.1,lamp,8)
  }
}
