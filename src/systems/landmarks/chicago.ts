import { rng } from '../../core/math'
import type { XZ } from '../../core/types'
import { at, concrete, finish, iron, lamp, lobby, louver, polar, roofDeck, slab, steel, warm, white, windowGlass } from './model'
import type { Model, Point } from './model'
import { oval, rect, riverPlan, scaled, tau } from './sites'
import { Elevation, nickel } from './entrance'
import { equipment, fan } from './roof'

const bronze=finish(0x343439,1), anodized=finish(0x49484b,1), smoke=finish(0x434e59,10,1.524,3.948)
const black=finish(0x25272b,5,1.52,.28), red=finish(0x96372c,1)

function antenna(m:Model,x:number,z:number,from:number,tip:number,r:number) {
  const span=tip-from
  const n=m.high?8:4
  m.drum(x,z,r,from,from+span*.23,steel,10,r*.64)
  for(let i=0;i<5;i++){
    const a=from+span*(i*.135+.14), b=from+span*((i+1)*.135+.14)
    const R=r*(1-i*.125), S=r*(1-(i+1)*.125)
    m.drum(x,z,R*.61,a,b,white,8,S*.54)
    m.drum(x,z,R*1.06,a,a+.63,steel,12)
    for(let j=0;j<n;j++){
      const p=polar(R,j,n,a,x,z)
      m.strut(p,polar(S,j,n,b,x,z),.18,white)
      if(m.high) m.strut(p,polar(S,j+1,n,b,x,z),.115,anodized)
    }
  }
  for(let i=0;i<7;i++){
    const y=from+span*(.815+.026*i)
    m.drum(x,z,r*(.32-i*.022),y,y+span*.026,i%2?white:red,8)
  }
  m.drum(x,z,.37,tip-.55,tip,lamp,8)
}

export function willis(m:Model) {
  const unit=22.86
  const heights=[[201.2,356,262],[442.1,442.1,356],[262,356,201.2]]
  for(let iz=0;iz<3;iz++)for(let ix=0;ix<3;ix++){
    const x=(ix-1)*unit,z=(iz-1)*unit,h=heights[iz][ix]
    m.box(x,z,unit-.025,unit-.025,0,h,smoke,slab)
    // The perimeter columns and recessed mechanical bands stop where two
    // tubes adjoin. Only the exposed elevation receives detail.
    for(const sign of [-1,1]) for(const across of [false,true]) {
      const low=(across?heights[iz]?.[ix+sign]:heights[iz+sign]?.[ix])??0
      if(low>=h) continue
      const edge=(u:number,d:number):XZ=>across?[x+sign*d,z+u]:[x+u,z+sign*d]
      for(let j=0;j<=5;j++){
        const [a,b]=edge(unit*(j/5-.5),unit*.5+.02)
        const w=j===0||j===5?.65:.43
        const plan=rect(across?.41:w,across?w:.41,a,b)
        m.loft(plan,plan,low,h,anodized,null,null,false)
      }
      for(const y of [0,109.2,261.1,350,432.3]){
        const top=Math.min(h,y+9.1)
        if(y<low||top<y) continue
        const [a,b]=edge(0,unit*.5+.105)
        m.box(a,b,across?.23:unit,across?unit:.23,y,top,y?black:lobby)
      }
      const [a,b]=edge(0,unit*.5+.16)
      m.box(a,b,across?.38:unit,across?unit:.38,h-1.42,h+.001,bronze)
    }
    m.box(x,z,unit-.4,unit-.4,h,h+.41,bronze,roofDeck)
    m.rim(rect(unit-.76,unit-.76,x,z),h+.61,.53,anodized,.32)
    for(const sign of [-1,1]){
      m.box(x+sign*5.2,z,5.1,9.1,h+.41,h+1.4,anodized,louver)
      if(m.high)m.detail(()=>{for(let j=-1;j<=1;j++)fan(m,x+sign*5.2,z+j*2.95,h+1.4,1.24,.31)})
    }
  }
  for(const x of [-unit,0]) {
    m.box(x,0,15.9,14,442.5,446.5,black,iron)
    antenna(m,x+(x<0?-1.8:1.8),0,446.5,x<0?527:520.4,2.38)
    for(const s of [-1,1]) {
      m.drum(x+6*s,-5.7,.25,446.5,458,steel,6,.11)
      m.drum(x+6*s,-5.7,.24,458,458.7,lamp,6)
    }
  }
  // The four glass boxes on the west side of the Skydeck.
  for(let i=0;i<4;i++){
    const z=(i-1.5)*3.69
    m.box(-35.06,z,1.65,2.82,411.8,414.85,windowGlass,steel,steel)
    for(const s of [-1,1])m.box(-35.96,z+s*1.39,.125,.12,411.75,414.95,steel)
  }
  m.box(0,35.95,47.9,7.03,5.39,6.05,anodized,bronze,steel)
  const e=new Elevation(m,0,1,34.29)
  e.vestibule(0,.17,10,anodized)
  m.detail(()=>{
    for(const s of [-1,1]){
      const u=14.71*s
      e.box(u,.19,8.83,.39,.16,4.29,bronze)
      e.panel(u,.4,8.25,3.29,4.12,lobby)
      e.doors(u,.35,6.75,6,anodized)
      for(const k of [-1,1]){
        e.box(u+k*3.86,.453,.83,.34,.19,4.31,anodized)
        e.box(u+k*3.86,.63,.15,.09,1.17,3.78,warm,warm)
      }
    }
  })
  for(let i=-5;i<=5;i++) {
    if(i!==0)m.drum(i*4.43,38.51,.22,.16,5.4,steel,8)
    e.box(i*4.43,2.88,2.08,.22,5.27,5.41,warm,warm)
  }
}

export function riverTower(m:Model){
  const blue=finish(0x67879b,2,1.52,3.73)
  const planes=[[108,43,0,0,60],[89.55,42.5,-8.96,60,120],[71.6,40.75,-.14,120,200],[51.85,36.94,-9.64,200,345]]
  for(const [w,d,x,y0,y1] of planes){
    const p=riverPlan(w,d,x,m.high?13:7)
    if(y0===0){
      const lobby=scaled(p,.91,x)
      m.loft(lobby,lobby,0,11,windowGlass,slab)
      for(let i=0;i<10;i++){
        const a=-42.6+i*7.57
        m.drum(Math.abs(a+16)<5?a+Math.sign(a+16)*2.66:a,20.5,.67,.15,11,steel,12)
      }
      for(let i=0;i<10;i++)m.drum(-30.4+i*7.57,-20.5,.67,.15,11,steel,12)
      m.box(-16,22,24.7,7.2,5.4,5.91,steel,steel,white)
      new Elevation(m,0,1,19.565).vestibule(-16,.04,12,nickel)
      for(let i=-4;i<=4;i++)m.box(i*2.15-16,22,.64,3.7,5.22,5.37,warm)
    }
    m.loft(p,p,y0||11,y1-3.3,blue,null,y0?null:steel)
    const rim=scaled(p,1.006,x)
    m.loft(rim,rim,y1-3.3,y1-.72,louver)
    m.loft(rim,rim,y1-.72,y1,steel,roofDeck)
    const stripe=scaled(p,1.0025,x)
    for(let i=Math.ceil((y0||11)/3.73);i*3.73<y1-3.65;i+=m.high?1:2)
      m.loft(stripe,stripe,i*3.73-.2,i*3.73+.13,steel,null,null,false)
  }
  const top=oval(12.86,9.67,m.high?24:14,1.64,-7)
  m.loft(top,top,345,356.9,blue,steel)
  m.detail(()=>equipment(m,-24,2,345,3))
  m.rim(top,356.55,.61,steel,.67)
  m.drum(9.35,-6.7,2.1,356.9,372.1,steel,12,1.49)
  m.drum(9.35,-6.7,1.49,372.1,399.88,white,12,.79)
  m.drum(9.35,-6.7,.79,399.88,422.55,steel,10,.34)
  for(let i=1;i<=7;i++)m.drum(9.35,-6.7,2.1-.215*i,357+7.5*i,357.6+7.5*i,iron,12)
  m.drum(9.35,-6.7,.41,422.55,423.1,lamp,8)
}

const limestone=finish(0xcac0a9), edge=finish(0xd7ccb4), rail=finish(0x8f887a,1)
const shade=finish(0x655f56), apartment=finish(0x37464c,2,1.61,2.825)
function parking(m:Model) {
  const random=rng(m.b.seed)
  const carPaint=[0x873831,0x37464e,0x848785,0xa69e8d,0x304860,0x534942,0xbebab0].map(c=>finish(c,1))
  const n=m.high?48:32, flights=19, pitch=2.56
  const base=4.42
  m.drum(0,0,16.1,0,base,windowGlass,32,16.1,slab)
  new Elevation(m,0,1,15.98).vestibule(0,.12,11,rail)
  m.drum(0,0,6.5,base,55,shade,16)
  for(let i=0;i<16;i++) {
    const [x,,z]=polar(12.92,i+.5,16,0)
    m.drum(x,z,.5,base,55,concrete,6)
  }
  // Continuous inclined ramp, including undersides visible from street level.
  for(let i=0;i<flights*n;i++){
    const y=base+pitch*i/n, y2=y+pitch/n
    const a=polar(18.2,i,n,y), b=polar(18.2,i+1,n,y2), c=polar(6.35,i+1,n,y2), d=polar(6.35,i,n,y)
    const shift=(p:Point,h:number):Point=>[p[0],p[1]+h,p[2]]
    m.face([a,d,c,b],slab)
    m.face([shift(a,-.255),shift(b,-.255),shift(c,-.255),shift(d,-.255)],shade)
    m.face([shift(a,-.26),shift(a,.22),shift(b,.22),shift(b,-.26)],limestone)
    if(m.high) m.face([shift(a,.59),shift(a,.68),shift(b,.68),shift(b,.59)],iron)
    if(m.high && i%2===0 && random()>.42)m.detail(()=>{
      const make=(r:number,w:number):XZ=>{
        const t=tau*(i+.5)/n
        return [r*Math.cos(t)-w*Math.sin(t),r*Math.sin(t)+w*Math.cos(t)]
      }
      const paint=carPaint[Math.floor(random()*carPaint.length)]
      const chassis=[make(13.27,-.87),make(17.45,-.87),make(17.45,.87),make(13.27,.87)]
      m.loft(chassis,chassis,y+.16,y+.83,paint,paint)
      const roof=[make(13.9,-.78),make(16.32,-.78),make(16.32,.78),make(13.9,.78)]
      m.loft(roof,scaled(roof,.77,...make(15,0)),y+.83,y+1.42,iron,paint)
    })
  }
}

export function marina(m:Model){
  parking(m)
  m.drum(0,0,16.65,51.79,55.45,louver,32,16.65,concrete,shade)
  m.drum(0,0,16.75,54.37,55.46,limestone,32)
  m.drum(0,0,15.93,55.46,168.46,apartment,32)
  const steps=m.high?5:3
  for(let i=0;i<16;i++){
    const angle=i*tau/16, c=Math.cos(angle), s=Math.sin(angle)
    const radial=(x:number,z:number):XZ=>[x*c-z*s,x*s+z*c]
    const arc:XZ[]=[]
    for(let j=0;j<=steps;j++) {
      const a=(j/steps-.5)*Math.PI
      arc.push(radial(16.04+3.58*Math.cos(a),3.16*Math.sin(a)))
    }
    const [cx,cz]=radial(15.97,3.14)
    m.drum(cx,cz,.295,55.46,168.89,limestone,6)
    const back=radial(15.18,0)
    for(let k=0;k<=40;k++){
      const y=55.46+k*2.825
      m.cap([back,...arc],y+.24,limestone)
      if(m.high) m.cap([back,...arc],y,shade,false)
      for(let j=0;j<steps;j++){
        const a=arc[j], b=arc[j+1]
        m.face([at(a,y),at(a,y+.26),at(b,y+.26),at(b,y)],edge)
        m.face([at(a,y+.96),at(a,y+1.08),at(b,y+1.08),at(b,y+.96)],rail)
        if(m.high && j%2===0){
          const [x,z]=a
          m.detail(()=>m.face([[x,y+.23,z],[x,y+1,z],[x-.073*s,y+1,z+.073*c],[x-.073*s,y+.23,z+.073*c]],rail))
        }
      }
    }
  }
  m.drum(0,0,16.28,168.46,169.25,limestone,32,16.28,roofDeck)
  m.drum(0,0,6.75,169.25,171.1,louver,24)
  m.drum(0,0,5.25,171.1,178.2,limestone,24)
  m.drum(0,0,5.74,178.2,179.2,edge,24)
  m.ring(0,0,15.91,.21,170.34,.14,32,rail)
}
