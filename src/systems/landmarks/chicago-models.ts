import type { XZ } from '../../core/types'
import { Elevation, black, brass, bronze, nickel } from './entrance'
import {
  at, concrete, finish, iron, lamp, lobby, louver, roofDeck, steel, warm,
  type Finish, type Model, type Point,
} from './model'
import { equipment, fan } from './roof'
import { rect, scaled, tau, type Site } from './sites'

const both=[-1,1]
const chalk=finish(0xe4e2d9), pewter=finish(0xb3b3ac,1), reveal=finish(0x67655e)
const gilded=finish(0xe7b252,1), shade=finish(0x272b2e,5,.85,.183)

// An elevation on any straight edge of a clockwise plan. Keep u increasing
// to the viewer's right, including on the diagonal river and plaza walls.
function wall(m:Model,p:XZ[],i:number) {
  const [x,z]=p[i],[a,b]=p[(i+1)%p.length],width=Math.hypot(a-x,b-z)
  const nx=(b-z)/width,nz=(x-a)/width
  return {e:new Elevation(m,nx,nz,x*nx+z*nz),u:((x+a)*nz-(z+b)*nx)/2,width}
}

function belt(m:Model,p:XZ[],y:number,h:number,f:Finish,top=f) {
  m.loft(p,p,y-h,y,f,top,reveal,false)
}

// Wacker Drive. In plan a narrow stack nests into each wide neighbour.
// Alternating the slope also makes the middle roof the widest of the three.
const bays=[[-.24,-.12,96],[26.25,3.5,72],[52.74,7.34,48]]
const glass=[0x275379,0x33698d,0x447f9f,0x5c99b7,0x76b0c3,0x93c3d1].map(t=>finish(t,2))
const transom=finish(0x274050,1), capGlass=finish(0x455d6a,19,1.49,.145)
const hall=9.7, pitch=3.615
const level=(i:number)=>hall+i*pitch
const flare=(k:number,i:number)=>Math.abs(((i+k*12)%24)/12-1)
function square(k:number,i:number){
  const [x,z]=bays[k],w=28.16-3.2*flare(k,i)
  return rect(w,w,x,z)
}

function transfer(m:Model) {
  // The lifted central bay spans Field Boulevard. The podium beyond the
  // third stack is lower and wider, with its own glazed roof enclosure.
  for(const k of [0,2]){
    const [x,z]=bays[k]
    m.box(x,z,23.3,23.3,0,hall,lobby,iron)
    const front=new Elevation(m,0,-1,11.65-z)
    const back=new Elevation(m,0,1,11.65+z)
    for(const e of [front,back]){
      const u=x*e.nz
      for(let j=-2;j<=2;j++){
        if(j===0)continue
        e.box(u+j*5.87,.24,.68,.99,.02,hall,nickel)
        if(m.high)m.detail(()=>e.box(u+j*5.87,.757,.086,.064,.24,8.87,steel))
      }
      e.box(u,1.58,10.26,4.11,4.59,5.08,nickel,pewter)
      m.detail(()=>{
        if(m.high)e.doors(u,.02,3.29,2,nickel)
        else{
          e.panel(u,.1,3.29,.17,3.22,{...lobby,pane:1.645,floor:3.05,origin:.17})
          for(const j of [-1,0,1])e.box(u+j*1.645,.126,.117,.13,.15,3.27,nickel)
          e.box(u,.12,3.56,.16,3.12,3.34,steel)
        }
        for(const s of both){
          e.beam(u+s*4.66,.16,3.24,u+s*4.66,4.67,3.24,.22,steel)
          e.box(u+2.52*s,2.29,3.39,.17,4.51,4.6,warm,warm)
        }
      })
    }
  }
  const [cx,cz]=bays[1]
  m.box(cx,cz,26.7,1.8,0,hall,shade,iron)
  for(const s of both)for(const j of both){
    const x=cx+s*11.78,z=cz+j*9.86
    m.strut([x+s*.7,0,z],[x-s*1.5,hall,z],1.34,concrete,1.56)
  }
  for(const s of both)m.box(cx,cz+11.17*s,28.7,2.43,7.94,hall,transom,nickel,steel)
  const east=rect(25.57,32.18,78.94,12)
  m.box(65.08,8.31,2.66,19.24,0,56.82,transom,roofDeck)
  m.loft(east,east,0,hall,lobby,iron)
  m.loft(east,east,hall,54.7,{...glass[2],floor:3.75,pane:1.60,origin:hall},null)
  m.loft(east,east,54.7,58.34,capGlass,roofDeck)
  m.rim(east,58.65,.7,nickel,.26)
  m.box(79.27,10,10,14,58.34,59,louver,roofDeck)
  if(m.high)m.detail(()=>{
    equipment(m,79.38,9,59,2)
    for(const i of [0,2]){
      const {e,u}=wall(m,east,i)
      for(let j=-3;j<=3;j++)e.box(u+j*3.195,.17,.125,.44,0,54.75,steel)
    }
  })
}

function windFloor(m:Model,p:XZ[],q:XZ[],a:number,b:number) {
  // The dark band below the summit is a real two-storey opening. Only
  // the core and the piers span it, leaving sky visible at the corners.
  m.loft(p,p,a,a+.44,transom,iron,nickel)
  m.loft(q,q,b-.42,b,transom,iron,iron)
  m.box(-.24,-.12,9.25,10.8,a+.44,b-.42,shade,iron)
  for(const s of both)for(const j of both){
    m.box(-.24+8.64*s,-.12+j*8.68,1.13,1.13,a+.44,b-.42,iron)
    if(m.high)m.box(-.24+3.55*s,-.12+j*10.35,.61,.78,a+.44,b-.42,nickel)
  }
  if(m.high)m.detail(()=>{
    m.rim(scaled(p,.95),a+1.49,.126,steel,.11)
    for(let i=0;i<4;i++){
      const {e,u}=wall(m,p,i)
      for(let j=-5;j<=5;j++)e.box(u+j*2.29,-.664,.076,.1,a+.44,a+1.46,nickel)
      e.box(u,-.69,21,.13,b-.61,b-.39,steel)
    }
  })
}

function vistaRoof(m:Model,k:number,end:number) {
  const y=level(end),[x,z]=bays[k],p=square(k,end)
  const top=k===0?361.32:y+1.26
  m.loft(p,p,y,top,capGlass,roofDeck)
  m.rim(scaled(p,.985,x,z),top+.31,.69,nickel,.34)
  m.box(x,z,k?9:12.8,9.8,top,top+1.08,louver,steel)
  if(!k){
    for(const [a,b] of scaled(p,.93,x,z)){
      m.box(a,b,.28,.28,top,362.55,steel)
      m.box(a,b,.25,.25,362.55,362.9,lamp)
    }
  }
  m.detail(()=>{
    if(k)equipment(m,x-7.43,z+1.4,top,2)
    else for(const s of both)fan(m,x+3.47*s,z,top+1.08,2.31,.25)
    if(m.high){
      const lip=scaled(p,.923,x,z)
      m.rim(lip,top+1.33,.081,steel,.089)
      for(let i=0;i<4;i++){
        const {e,u,width}=wall(m,lip,i)
        for(let j=-3;j<=3;j++)e.box(u+j*width/6,0,.09,.09,top,top+1.32,nickel)
      }
    }
  })
}

function stRegis(m:Model){
  transfer(m)
  for(let k=0;k<3;k++){
    const [,z,end]=bays[k]
    for(let i=0;i<end;){
      const a=level(i),p=square(k,i)
      if(!k&&i===84){
        windFloor(m,p,square(k,86),a,level(86))
        i=86
        continue
      }
      const next=m.high?i+1:(Math.floor(i/4)+1)*4
      const b=level(next),q=square(k,next)
      const tint=glass[Math.min(5,Math.floor(6*(1-flare(k,(i+next)/2))))]
      // Six glass coatings darken towards each waist. Each high-detail
      // slab steps over by 133 mm per side at the recessed metal spandrel.
      const width=p[1][0]-p[0][0]
      const panes={...tint,floor:pitch,pane:width/18,origin:hall}
      m.loft(p,m.high?p:q,a,m.high?b-.215:b,panes,null,i===0?steel:null)
      if(m.high){
        for(const side of [1,3]){
          if((side===1&&i<(bays[k+1]?.[2]??0))||(side===3&&k>0))continue
          const {e,u}=wall(m,p,side)
          e.panel(u+e.nx*1.54,.048,3.02,a,b-.211,{...bronzeGlass,origin:hall,floor:pitch,pane:1.51})
        }
        m.loft(p,q,b-.215,b,transom,null,null,false)
        m.detail(()=>{
          for(const edge of [0,2]){
            const {e,u}=wall(m,p,edge)
            // Projecting transom noses cast narrow shadows between panes.
            e.panel(u,.058,width,b-.23,b-.175,nickel)
          }
        })
      }
      i=next
    }
    for(let i=0;i<end;i+=12){
      const first=!k&&i===84?86:i
      const p=square(k,first),q=square(k,i+12)
      for(let j=0;j<4;j++){
        // Skip the east and west returns buried inside the neighbouring
        // volume. The northeast and southwest arrises remain in silhouette.
        if((j===2&&i<(bays[k+1]?.[2]??0))||(j===0&&k>0))continue
        m.strut(at(p[j],level(first)),at(q[j],level(i+12)),.219,transom)
      }
      if(m.high)m.detail(()=>{
        // Bronze-grey fins flank the side service slots that separate
        // full-height apartments from the recessed balcony bays.
        for(const s of both){
          if((s===1&&i<(bays[k+1]?.[2]??0))||(s===-1&&k>0))continue
          const left=p[s>0?1:0][0],right=q[s>0?1:0][0]
          for(const offset of [-1,1]){
            const v=z+offset*1.54-1.54
            m.strut([left,level(first),v],[right,level(i+12),v],.154,nickel,.38)
          }
        }
      })
    }
    vistaRoof(m,k,end)
  }
}

// An applied pilaster has no invisible rear face or internal floor caps.
// Side returns are important on the two oblique riverfront elevations.
function rib(e:Elevation,u:number,w:number,a:number,b:number,d:number,f:Finish){
  e.panel(u,d,w,a,b,f)
  for(const s of both){
    const x=u+s*w/2
    const p=[e.xyz(x,a,0),e.xyz(x,b,0),e.xyz(x,b,d),e.xyz(x,a,d)]
    e.m.face(s>0?p:p.reverse(),f)
  }
}

const cream=finish(0xd7cfc0), ivory=finish(0xeee9df), porcelain=finish(0xf1f2ee)
const whiteFlute=finish(0xe7e5db,18), bronzeGlass=finish(0x392f29,16,1.72,4.22)
const opal=finish(0xf5f3e9,7), hands=finish(0x20262b)
const casement=(tint:number,pane:number,lo:number,hi:number,floors:number):Finish=>({
  ...finish(tint,12,pane,(hi-lo)/floors),origin:lo-Math.round(lo/3.81)*(hi-lo)/floors,
})

// Faces and dial furniture are part of the clock's fracture section. The
// three concentric reveals stand clear of the shaft on all four sides.
function clock(m:Model,e:Elevation,u:number,y:number){
  const count=m.high?40:20
  const pt=(a:number,r:number,v:number,w=0)=>
    e.xyz(u+r*Math.cos(a)-w*Math.sin(a),y+r*Math.sin(a)+w*Math.cos(a),v)
  const disk=(r:number,v:number,f:Finish)=>m.face(Array.from({length:count},(_,i)=>pt(i*tau/count,r,v)),f)
  disk(3.56,.096,reveal)
  disk(3.41,.16,porcelain)
  disk(3.119,.22,bronze)
  disk(2.985,.25,opal)
  if(m.high)m.detail(()=>{
    for(let i=0;i<count;i++){
      const a=i*tau/count,b=(i+1)*tau/count
      m.face([pt(a,3.43,0),pt(b,3.43,0),pt(b,3.43,.16),pt(a,3.43,.16)],ivory)
    }
    for(let j=0;j<60;j++)if(j%5!==0){
      const a=j*tau/60
      m.face([pt(a,2.63,.277,-.024),pt(a,2.84,.277,-.026),pt(a,2.84,.277,.026),pt(a,2.63,.277,.024)],bronze)
    }
  })
  for(let i=0;i<12;i++){
    const a=i*tau/12
    m.face([pt(a,1.86,.286),pt(a,2.63,.286,-.183),pt(a,2.84,.286),pt(a,2.63,.286,.183)],hands)
  }
  for(const [time,r,v,w] of [[10+8/60,1.93,.326,.14],[1.6,2.79,.371,.091]]){
    const a=Math.PI/2-time*tau/12
    m.face([pt(a,-.47,v,-w*.56),pt(a,r*.72,v,-w),pt(a,r,v),pt(a,r*.72,v,w),pt(a,-.47,v,w*.56)],hands)
  }
  disk(.227,.399,hands)
  if(m.high)disk(.087,.422,gilded)
}

function pinnacle(m:Model,x:number,z:number,y:number,h:number,r:number) {
  m.box(x,z,r*1.73,r*1.73,y,y+h*.34,ivory)
  m.drum(x,z,r,y+h*.34,y+h*.58,porcelain,4,r*.56)
  m.drum(x,z,r*.59,y+h*.58,y+h,chalk,4,.057)
}

function wrigleyCrown(m:Model,south:XZ[]){
  const {e,u}=wall(m,south,2)
  const planar=(w:number,d=w,offset=-6.13):XZ[]=>rect(w,d,u,offset).map(([a,b])=>{
    const [x,,z]=e.xyz(a,0,b)
    return [x,z]
  })
  const [x,,z]=e.xyz(u,0,-6.13)
  const shaft=planar(12.56), dial=planar(12.93)
  m.loft(shaft,shaft,66.38,94.38,casement(0xe8e6de,2.53,66.38,94.38,7),chalk)
  m.loft(dial,dial,94.38,104.04,porcelain,ivory)
  for(let i=0;i<4;i++){
    const {e:a,u:b}=wall(m,shaft,i)
    a.panel(b,.053,7.64,66.4,93.86,casement(0xddd9cd,7.64/3,66.4,93.86,7))
    for(const s of both){
      rib(a,b+s*5.02,2.5,66.41,94.43,.235,whiteFlute)
      rib(a,b+s*1.274,.41,66.41,94.43,.193,porcelain)
      if(m.high)rib(a,b+s*3.852,.35,66.41,94.43,.321,ivory)
    }
    const {e:face,u:mid}=wall(m,dial,i)
    clock(m,face,mid,99.14)
    for(const s of both){
      rib(face,mid+5.58*s,1.05,94.27,104,.27,whiteFlute)
      if(m.high)for(const dy of [-1,1]){
        const y=99.14+dy*3.12
        const c=mid+s*3.97
        face.panel(c,.152,1.17,y-.58,y+.58,cream)
        m.face([face.xyz(c-.49,y,.182),face.xyz(c,y-.51,.182),face.xyz(c+.49,y,.182),face.xyz(c,y+.51,.182)],ivory)
      }
    }
  }
  belt(m,planar(13.71),94.69,.59,ivory)
  belt(m,planar(14.14),104.36,.64,porcelain)
  m.loft(planar(12.23),planar(12.23),104.36,111.33,ivory,chalk)
  for(let i=0;i<4;i++){
    const {e:a,u:b}=wall(m,planar(12.23),i)
    for(const j of [-1,0,1]){
      a.panel(b+j*2.6,.02,1.84,104.9,110.65,shade)
      if(m.high)m.detail(()=>{
        a.box(b+j*2.6,.13,2.13,.29,108.31,108.64,porcelain)
        a.panel(b+j*2.6,.04,.185,105,110.41,pewter)
      })
    }
    if(m.high)for(const s of both)for(const offset of [1.29,4.1])
      rib(a,b+s*offset,.42,104.4,111.38,.34,whiteFlute)
  }
  belt(m,planar(13.18),111.68,.59,porcelain)
  for(const [a,b] of planar(11.8))pinnacle(m,a,b,111.68,3.52,.57)
  m.loft(planar(10.47),planar(8.11),111.68,114.87,whiteFlute,ivory)
  belt(m,planar(8.79),115.17,.43,porcelain)
  // The tiny round belvedere has daylight between the columns, a dark
  // central stair drum, a copper dome and a very slender flagstaff.
  m.drum(x,z,3.91,115.17,115.87,porcelain,16)
  m.drum(x,z,1.65,115.87,121.73,shade,12)
  for(let j=0;j<12;j++){
    const v=tau*j/12,a=x+3.32*Math.cos(v),b=z+3.32*Math.sin(v)
    m.drum(a,b,.335,115.87,121.72,porcelain,m.high?7:4,.252,null)
    if(m.high)m.detail(()=>m.drum(a,b,.38,121.11,121.64,ivory,6))
  }
  m.drum(x,z,4.01,121.61,122.23,chalk,16,4.15,ivory,reveal)
  m.drum(x,z,3.79,122.23,123.81,whiteFlute,16,2.37)
  m.drum(x,z,2.37,123.81,124.67,porcelain,16,.93)
  m.drum(x,z,1,124.66,126.08,ivory,8,.44)
  m.drum(x,z,.19,126.08,133.26,pewter,6,.07)
  m.drum(x,z,.104,133.26,133.5,gilded,6)
}

function bridge(m:Model,x:number,y:number,w:number,h:number){
  // The inner walls share the same skew. Run both decks exactly between
  // them, with the joist ends just inside the two walls.
  const ring:XZ[]=[[x-w/2,-26-(x-w/2+18.4)*14/58.7-.24],[x+w/2,-26-(x+w/2+18.4)*14/58.7-.24],
    [x+w/2,-9.2-(x+w/2+17.9)*11/45.9+.24],[x-w/2,-9.2-(x-w/2+17.9)*11/45.9+.24]]
  const trim=y>20?pewter:ivory
  m.loft(ring,ring,y,y+h,y>20?lobby:casement(0xd5d3ca,2.21,y,y+h,1),roofDeck,reveal)
  for(const i of [1,3]){
    const {e,u,width}=wall(m,ring,i)
    for(const j of [y+.27,y+h-.14])e.box(u,.09,width,.36,j-.2,j+.2,trim,reveal)
    if(m.high)for(let j=-3;j<=3;j++)rib(e,u+j*width/8,.18,y+.46,y+h-.29,.16,trim)
  }
}

function wrigley(m:Model,site:Site){
  const [north,quay,service]=site.pieces!
  // The south foundation is the river wall. Set the upper street wall
  // back along its two adjoining lines so cornices stay above dry land.
  const south:XZ[]=[...quay.slice(0,3),[6.53,13.86],[-17.03,17.07]]
  m.loft(quay,quay,0,.29,reveal,cream)
  m.loft(service,service,0,5.31,cream,roofDeck)
  for(const p of [north,south]){
    const [cx,cz]=p===north?[14,-47]:[2,-2]
    const wide=(s:number)=>scaled(p,s,cx,cz)
    m.loft(p,p,p===south?.29:0,6.14,lobby,null)
    m.loft(p,p,6.14,11.6,casement(0xd2caba,2.43,6.14,11.6,1),null)
    m.loft(p,p,11.6,53.74,casement(0xe5e0d4,2.46,11.6,53.74,11),null)
    m.loft(p,p,53.74,66.38,casement(0xeee9dd,2.46,53.74,66.38,3),null)
    for(const y of [6.14,11.6,53.74,58.04,66.38]){
      belt(m,wide(y===66.38?1.034:1.023),y,y===66.38?.92:.537,ivory,y===66.38?roofDeck:ivory)
      if(m.high)belt(m,wide(1.014),y-.49,.55,cream)
    }
    m.rim(wide(.993),66.92,1.12,whiteFlute,.47)
    for(let i=0;i<p.length;i++){
      const {e,u,width}=wall(m,p,i)
      if(width<4)continue
      const n=Math.floor((width-1.08)/4.92)
      for(let j=-n;j<=n;j++){
        const mid=u+j*2.46
        if(p===south&&i===2&&Math.abs(j)<=2)continue
        if(j%2===0){
          rib(e,mid,.58,0,6.23,.31,cream)
          if(m.high)m.detail(()=>e.box(mid,.176,.73,.42,.14,1.03,reveal))
        }
        if(m.high&&j%2===0)rib(e,mid,.38,11.47,53.66,.156,ivory)
        if(m.high||j%2===0)rib(e,mid,.4,53.81,66.22,.22,whiteFlute)
      }
      for(const s of both)rib(e,u+s*(width/2-.66),1.29,.02,66.26,.225,cream)
      if(m.high&&width>10)m.detail(()=>{
        e.box(u,.23,width,.53,65.23,65.49,whiteFlute,reveal)
        for(let j=-n;j<=n;j+=2){
          const [x,,z]=e.xyz(u+j*2.46,66.38,-.28)
          m.box(x,z,.39,.36,66.38,67.98,ivory)
          m.drum(x,z,.24,67.98,68.46,porcelain,4,.061)
        }
      })
    }
  }
  bridge(m,20,9.21,5.78,4.51)
  bridge(m,5.6,51.18,3.57,3.84)
  // The north annex has its own lower, stepped end pavilion.
  const {e,u:mid}=wall(m,north,3)
  const u=mid-1.7
  e.box(u,-9.91,14.21,19.67,66.38,71.13,casement(0xe2ded3,2.73,66.38,71.13,1))
  e.box(u,-9.91,14.64,20,70.82,71.52,ivory)
  e.box(u,-10.44,10.71,13.55,71.52,78.63,casement(0xeee8db,2.66,71.52,78.63,2))
  e.box(u,-10.44,11.41,14.11,78.31,79.03,porcelain)
  for(const s of both){
    const [x,,z]=e.xyz(u+s*4.72,0,-4.29)
    pinnacle(m,x,z,79.03,2.98,.52)
  }
  e.box(u,-10.44,6.15,6.15,79.03,81.41,whiteFlute)
  e.post(u,-10.44,2.83,81.41,85.36,chalk,8,1.09)
  e.post(u,-10.44,.17,85.36,91.35,pewter,6,.074)
  wrigleyCrown(m,south)
  const front=wall(m,south,2)
  // Continue the central bay down through both stringcourses to the portal.
  // The lower shoulders step back on either side of the bell tower.
  for(const s of both){
    const f=front.e,x=front.u+s*8.21
    f.box(x,-4.25,3.83,8.33,66.38,72.01,casement(0xe9e5d8,2.08,66.38,72.01,1))
    f.box(x,-4.25,4.23,8.88,71.87,72.54,porcelain,cream)
    const [a,,b]=f.xyz(x+s*1.39,0,-.39)
    pinnacle(m,a,b,72.54,3.12,.41)
    rib(f,front.u+s*5.08,2.28,11.51,66.43,.36,whiteFlute)
    if(m.high){
      for(const dx of [4.06,6.16])rib(f,front.u+s*dx,.234,11.51,72.15,.49,porcelain)
      for(const j of [.95,2.6])f.panel(x,.126,.39,66.47+j,66.69+j,ivory)
    }
  }
  front.e.panel(front.u,.18,7.53,11.66,53.18,casement(0xddd9cd,2.51,11.66,53.18,11))
  front.e.panel(front.u,.18,7.53,53.75,65.68,casement(0xe5e2d6,2.51,53.75,65.68,3))
  for(const s of both)rib(front.e,front.u+s*1.255,.42,11.56,66.42,.338,ivory)
  front.e.box(front.u,.36,6.92,.85,0,10.96,whiteFlute)
  front.e.panel(front.u,.815,5.35,.21,7.29,bronzeGlass)
  if(!m.high)front.e.doors(front.u,.83,3.51,2,brass)
  const arch:Point[]=[]
  for(let j=0;j<=16;j++){
    const a=Math.PI*j/16
    arch.push(front.e.xyz(front.u+2.675*Math.cos(a),7.29+2.675*Math.sin(a),.815))
  }
  m.face(arch,bronzeGlass)
  if(m.high)m.detail(()=>{
    for(let j=1;j<arch.length;j++)m.strut(arch[j-1],arch[j],.18,bronze)
    front.e.doors(front.u,.83,4.64,4,brass)
    for(const s of both)front.e.lantern(front.u+s*3.07,1.22,3.59,.23)
    equipment(m,-7,-46,66.38,3)
    equipment(m,6,-48,66.38,4)
    equipment(m,-8,1.81,66.38,2)
  })
}

const jade=finish(0x3c5347), glaze=finish(0x556752,18), malachite=finish(0x304538,1)
const gilt=finish(0xc89646,1), granite=finish(0x26272a), amber=finish(0xe2a650,7)
const reed=finish(0xb47a32,18)

// Polychrome terracotta reliefs. A stepped stem, splayed fan of leaves and
// recessed bronze quills repeat at the mullion heads and above the doors.
function palmette(e:Elevation,u:number,d:number,y:number,w:number,h:number) {
  const pt=(x:number,t:number,depth=0)=>e.xyz(u+x*w,y+t*h,d+depth)
  for(let k=-2;k<=2;k++){
    const tip=k*.231,top=1-Math.abs(k)*.092
    const a=pt(.012*k,0),b=pt(tip+.06,top-.13),c=pt(tip,top),f=pt(tip-.06,top-.13)
    const keel=pt(tip*.54,top*.625,.084)
    e.m.face([a,b,keel],gilt)
    e.m.face([b,c,keel],gilded)
    e.m.face([c,f,keel],gilded)
    e.m.face([f,a,keel],reed)
  }
}

function carbideEntrance(m:Model,p:XZ[]){
  for(const i of [0,1]){
    const {e,u,width}=wall(m,p,i)
    const count=i===0?8:6
    for(let j=0;j<count;j++){
      const w=width/count,mid=u+(j+.5-count/2)*w
      e.panel(mid,.036,w-.69,.42,5.03,{...lobby,pane:(w-.69)/3,floor:4.61,origin:.42})
      e.panel(mid,.04,w-.83,5.72,9.03,{...bronzeGlass,pane:(w-.83)/2,floor:3.31,origin:5.72})
      rib(e,mid-w/2+.086,.49,0,10.54,.206,black)
      if(m.high)m.detail(()=>{
        e.box(mid,.163,w-.48,.34,5.04,5.24,bronze,granite)
        for(const s of both)e.panel(mid+s*(w-.69)/6,.093,.076,.41,5.04,brass)
        e.panel(mid,.084,.083,5.72,9.03,brass)
      })
    }
    e.box(u,.09,width,.34,9.53,10.49,black,bronze)
    e.box(u,.24,width,.24,10.42,10.54,gilt)
  }
  const {e,u}=wall(m,p,1)
  e.box(u,.35,6.51,.82,.12,8.99,black,granite)
  e.panel(u,.805,4.92,.22,8.03,bronzeGlass)
  e.box(u,.97,5.42,.68,3.55,3.86,brass,amber)
  e.panel(u,.818,4.91,3.89,7.67,reed)
  if(!m.high)e.doors(u,.82,3.51,2,brass)
  for(const s of both){
    e.box(u+s*2.93,.813,.59,.42,.21,8.91,brass)
    e.box(u+s*2.93,1.025,.33,.08,1.32,6.67,opal)
    e.box(u+s*2.93,1.084,.41,.14,6.6,6.85,gilt)
  }
  if(m.high)m.detail(()=>{
    e.doors(u,.82,4.38,4,brass)
    for(let j=-6;j<=6;j++)rib(e,u+j*.358,.076,4.03,7.18,.861,gilded)
    palmette(e,u,.93,4.26,3.72,3.53)
    for(const s of both)palmette(e,u+s*2.91,1.052,6.84,.69,1.53)
  })
}

// A square shoulder with deeply clipped corners, carried up through the
// gold lantern in progressively smaller steps.
function chamfer(x:number,z:number,w:number,d:number,c:number):XZ[]{
  const l=x-w/2,r=x+w/2,a=z-d/2,b=z+d/2
  return [[l+c,a],[r-c,a],[r,a+c],[r,b-c],[r-c,b],[l+c,b],[l,b-c],[l,a+c]]
}

function carbideLantern(m:Model,x:number,z:number){
  const plan=(w:number)=>chamfer(x,z,w,w,.18*w)
  const stem=plan(4.55)
  m.loft(plan(7.51),plan(6.31),137.64,140.42,gilt,gilded)
  m.loft(plan(6.09),plan(5.72),140.42,142.85,reed,gilded)
  m.loft(stem,stem,142.85,152.36,gilded,gilt)
  for(const i of [0,2,4,6]){
    const {e,u}=wall(m,stem,i)
    e.panel(u,.04,1.84,143.02,148.48,reed)
    for(let j=0;j<5;j++){
      const y=143.15+j*1.055
      e.panel(u,.071,1.52,y,y+.796,amber)
      if(m.high)e.box(u,.161,1.91,.29,y+.72,y+.89,gilded,reed)
    }
    // Dark circular intake at each cardinal point of the crown.
    e.panel(u,.045,1.72,148.98,150.71,gilt)
    const disk=(r:number,v:number,f:Finish)=>m.face(Array.from({length:m.high?16:8},(_,j)=>{
      const a=tau*j/(m.high?16:8)
      return e.xyz(u+r*Math.cos(a),149.86+r*Math.sin(a),v)
    }),f)
    disk(.821,.084,gilded)
    disk(.681,.117,shade)
    if(m.high){
      disk(.513,.138,brass)
      disk(.489,.16,shade)
      palmette(e,u,.12,150.88,1.69,1.37)
    }
    for(const s of both){
      rib(e,u+1.19*s,.41,142.84,151.83,.37,gilded)
      if(m.high)e.panel(u+1.19*s,.39,.07,143.23,151.66,amber)
    }
  }
  m.loft(plan(4.58),plan(4.21),152.36,153.08,gilded,gilt)
  m.loft(plan(4.21),plan(3.12),153.08,153.3,reed,gilded)
}

function carbide(m:Model) {
  // Full frontage on South Water and Michigan. Keep cornices clear of the
  // mapped low hotel wing sharing the south party wall.
  const base=rect(39.27,24.74,0,-.34)
  m.loft(base,base,0,10.56,granite,brass)
  m.loft(base,base,10.56,87.82,casement(0x354c3f,2.45,10.56,87.82,20),roofDeck)
  carbideEntrance(m,base)
  for(let i=0;i<4;i++){
    const {e,u,width}=wall(m,base,i)
    const n=Math.round(width/4.9)
    for(let j=1-n;j<n;j++){
      const x=u+j*2.45
      if(j%2===0){
        rib(e,x,.775,10.56,87.83,.28,j%4?jade:glaze)
        if(i<2){
          e.panel(x,.303,.37,11.13,17.08,gilt)
          if(m.high)m.detail(()=>{
            e.panel(x,.342,.162,11.09,16.19,malachite)
            palmette(e,x,.36,15.69,1.09,2.22)
            palmette(e,x,.36,83.11,1.04,2.43)
          })
        }
      }else if(m.high)rib(e,x,.279,10.56,87.8,.123,malachite)
    }
    for(const s of both)rib(e,u+s*(width*.5-.41),.82,10.56,87.82,.227,glaze)
  }
  belt(m,rect(39.69,25.18,0,-.34),86.27,.253,gilt)
  belt(m,rect(39.92,25.31,0,-.34),87.99,.57,jade,roofDeck)
  m.rim(base,88.48,1.07,malachite,.32)
  const x=8.19,z=-1.05
  const apron=chamfer(x,z,22.41,22.42,1.01)
  const shaft=chamfer(x,z,21.33,21.28,2.02)
  const crown=chamfer(x,z,18.27,18.27,2.34)
  m.loft(apron,apron,87.99,92.37,casement(0x435945,2.48,87.99,92.37,1),malachite)
  m.loft(shaft,shaft,92.37,126.74,casement(0x394f42,2.46,92.37,126.74,9),jade)
  m.loft(crown,crown,126.74,137.64,casement(0x475844,2.28,126.74,137.64,3),roofDeck)
  for(let i=0;i<8;i++){
    const {e,u,width}=wall(m,shaft,i)
    if(i%2===1){
      rib(e,u,width-.25,92.36,125.69,.33,glaze)
      rib(e,u,.59,115.25,126.73,.49,gilt)
      if(m.high)palmette(e,u,.54,123.07,1.77,3.54)
      continue
    }
    for(let j=-3;j<=3;j++){
      const mid=u+j*2.46
      rib(e,mid,j%2?.41:.73,92.33,126.72,.276,j%2?jade:glaze)
      if(m.high&&j%2===0)e.panel(mid,.31,.096,97.2,124.08,malachite)
    }
    for(const s of both){
      const mid=u+s*(width/2-.46)
      rib(e,mid,.93,92.23,127.17,.455,jade)
      e.box(mid,.34,.91,.93,122.1,127.26,malachite)
      e.panel(mid,.826,.182,121.48,127.25,gilt)
    }
    e.box(u,.27,width-.63,.62,125.68,126.14,gilt)
    const {e:c,u:v,width:w}=wall(m,crown,i)
    c.box(v,.178,w,.402,134.77,135.06,gilded)
    c.box(v,.17,w,.39,135.16,136.67,malachite)
    c.box(v,.16,w,.41,136.76,137.13,gilt)
    for(const s of both){
      c.box(v+s*5.46,.31,1.17,.91,126.74,139.36,jade)
      c.panel(v+s*5.46,.799,.38,129.31,139.36,gilt)
      c.box(v+s*5.46,.33,1.21,.96,138.97,139.46,gilded)
      if(m.high)palmette(c,v+s*5.46,.83,135.16,1.14,3.73)
    }
    if(m.high)m.detail(()=>{
      for(let j=-5;j<=5;j++){
        const a=v+j*.88
        m.face([c.xyz(a-.407,135.91,.419),c.xyz(a,135.41,.419),c.xyz(a+.407,135.91,.419),c.xyz(a,136.41,.419)],gilded)
        c.panel(a,.444,.297,135.76,136.07,bronze)
      }
    })
  }
  m.loft(scaled(crown,1.022,x,z),scaled(crown,.86,x,z),137.64,138.01,malachite,roofDeck)
  carbideLantern(m,x,z)
  m.detail(()=>{
    equipment(m,-13.77,-5.47,87.99,2)
    m.box(-9.45,3.74,7.26,8.51,87.99,90.51,louver,roofDeck)
    if(m.high){
      for(const s of both)fan(m,-9.45,3.74+s*1.89,90.51,1.49,.39)
      for(const s of both)m.box(-10.21,3.74+s*4.54,7.92,.48,87.99,88.74,pewter)
    }
  })
}

export function buildTower(m:Model,site:Site):boolean{
  switch(site.id){
    case 'st-regis':stRegis(m);return true
    case 'wrigley':wrigley(m,site);return true
    case 'carbide-carbon':carbide(m);return true
    default:return false
  }
}
