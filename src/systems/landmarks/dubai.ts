import type {XZ} from '../../core/types'
import {at,finish,iron,lamp,lobby,louver,roofDeck,steel,warm,white,type Finish,type Model} from './model'
import {bridgeBase,downtownBase,ellipse,hotelLevels,hotelPlan,needles,pavilion,podiumRing,poolDeck,sailEdge,skyView,walk,type SkyTower} from './dubai-site'
import {rectangle} from './plan'

const porcelain=finish(0xe4e3dd,37),soffit=finish(0xbeb9af,37)
const silver=finish(0xd6dcdd,1),bronze=finish(0xa28461,1)
const pane=finish(0x54798e,2,1.49,4),shadow=finish(0x3c5466,10,1.36,3.96)
const pool=finish(0x3a999e,39),travertine=finish(0xcaba9f,0,1.4,.71)
const hedge=finish(0x55693e,37),teak=finish(0xaf8763,0,1.86,.18)
const glow=finish(0xd5dadc,36),enamel=finish(0xb7c5cc,1)

// A projecting slab with a real top, return and soffit. Interrupting the
// ribbons at the lift lobbies leaves a continuous vertical strip of glass.
function ribbon(m:Model,inner:XZ[],edge:XZ[],y:number,h:number,material:Finish,gap=0){
  const n=edge.length
  for(let i=0;i<n;i++){
    const j=(i+1)%n
    if(Math.abs(i+.5-n/4)<gap||Math.abs(i+.5-n*3/4)<gap)continue
    const a=edge[i],b=edge[j],c=inner[j],d=inner[i]
    m.face([at(a,y),at(a,y+h),at(b,y+h),at(b,y)],material)
    m.face([at(a,y+h),at(d,y+h),at(c,y+h),at(b,y+h)],soffit)
    m.face([at(a,y),at(b,y),at(c,y),at(d,y)],soffit)
    if(gap){
      const seam=(k:number)=>Math.abs(k-n/4)===gap||Math.abs(k-n*3/4)===gap
      if(seam(i))m.face([at(d,y),at(d,y+h),at(a,y+h),at(a,y)],material)
      if(seam(j))m.face([at(b,y),at(b,y+h),at(c,y+h),at(c,y)],material)
    }
  }
}

function lounge(m:Model,x:number,z:number,y:number){
  m.box(x,z,.88,2.16,y,y+.38,teak,porcelain)
  m.beam([x,y+.37,z-.49],[x,y+.92,z-1.33],.88,white,.13)
}

function podium(m:Model,t:SkyTower){
  const outline=podiumRing(t.bays)
  m.loft(outline,outline,0,7.16,lobby,null,null,false)
  m.loft(outline,outline,7.16,14.6,shadow,null,null,false)
  m.loft(outline,outline,14.6,15,porcelain,null,null,false)
  // The edge towards the shared axis is an expansion joint, not an
  // exposed parapet. Only wrap trim around the street-facing perimeter.
  for(let i=0;i<outline.length;i++){
    const a=outline[i],b=outline[(i+1)%outline.length]
    if(a[0]===0&&b[0]===0)continue
    const count=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/6)
    for(const y of [6.99,10.86,14.8])m.strut(at(a,y),at(b,y),1.45,porcelain,.62)
    for(let k=0;k<count;k++){
      const p:XZ=[a[0]+(b[0]-a[0])*k/count,a[1]+(b[1]-a[1])*k/count]
      m.strut(at(p,0),at(p,7.15),.72,soffit,.83)
      if(m.high)m.detail(()=>{
        m.strut(at(p,7),at(p,15.94),.23,bronze,.34)
        m.strut(at(p,5.99),at(p,6.91),.84,warm,.86)
      })
    }
    m.strut(at(a,15.93),at(b,15.93),.17,silver,.17)
  }
  for(let i=1;i<t.bays.length;i++)m.cap(podiumRing(t.bays.slice(i-1,i+1)),15,travertine)
  const west=t.shaft.x<0
  const canopy={x:west?-49:53,z:west?68.8:-49,rx:17.1,rz:9.25}
  const rim=ellipse(canopy,m.high?28:16)
  m.loft(ellipse(canopy,rim.length,-1.4),rim,5.77,6.78,porcelain,silver,bronze,false)
  for(const s of [-1,1]){
    const x=canopy.x+s*10,z=canopy.z+(west?4.3:-4.3)
    m.drum(x,z,.58,0,5.94,soffit,8,.86)
    m.drum(x,z,.84,5.35,5.68,warm,8,.94)
  }
  const terrace={x:west?-50:51,z:west?41:-31.9,rx:19,rz:west?8.75:5.33}
  const basin=ellipse(terrace,24),coping=ellipse(terrace,24,.87)
  m.loft(coping,coping,15,15.44,porcelain,porcelain,null,false)
  m.cap(basin,15.49,pool)
  for(let j=-2;j<=2;j++){
    const x=terrace.x+j*7.1,z=terrace.z+(west?14:-9)
    m.drum(x,z,.1,15,18.38,bronze,6)
    m.drum(x,z,2.92,18.19,19.13,porcelain,8,.16,bronze,soffit)
    if(m.high)m.detail(()=>{
      for(const sign of [-1,1])lounge(m,x+sign*1.34,z,15)
    })
  }
  const p=ellipse(pavilion(t),20),q=ellipse(pavilion(t),20,1.41)
  m.loft(p,p,15,20.14,lobby,null,null,false)
  m.loft(q,q,20.14,20.74,porcelain,teak,soffit,false)
  for(let i=0;i<q.length;i+=2)m.strut(at(q[i],15),at(q[i],20.16),.25,bronze)
  for(let i=0;i<5;i++){
    const u=west?-22.5+i*5.86:6.5+i*5.86,v=west?-24:23-i*.64
    m.box(u,v,5.45,3.7,15,15.66,soffit,hedge)
    m.drum(u,v,1.27,15.66,17.17,hedge,9,1.5)
    m.drum(u,v,1.5,17.17,18.14,hedge,9,.71)
  }
}

function shaft(m:Model,t:SkyTower){
  const n=m.high?40:20,gap=m.high?2:1
  const body=ellipse(t.shaft,n,-1.24),lip=ellipse(t.shaft,n,.37)
  const pitch=(bridgeBase-15)/46
  const glass={...pane,origin:15,floor:pitch}
  m.loft(body,body,14.97,poolDeck-.19,glass,roofDeck)
  // Continuous lift bays terminate the balcony runs on each elevation.
  for(const s of [-1,1]){
    const x=t.shaft.x,z=t.shaft.z+s*(t.shaft.rz-1.14)
    const w=2*(t.shaft.rx-1.24)*Math.sin(2*Math.PI*gap/n)
    m.box(x,z,w,1.46,15,poolDeck-.07,shadow,silver)
    for(const d of [-1,1]){
      for(const u of [0,.54,3.58]){
        const px=x+d*(w/2-u)
        m.strut([px,15,z+s*.58],[px,poolDeck,z+s*.58],u===0?.48:.26,u===0?glow:silver,1.22)
      }
    }
    if(m.high)m.detail(()=>{
      for(let i=-3;i<=3;i++){
        const px=x+w*i/8
        m.strut([px,15,z+s*.84],[px,poolDeck,z+s*.84],.153,steel,.4)
      }
    })
  }
  for(let i=0;i<=51;i++){
    const y=15+i*pitch
    const transfer=i===12||i===30||i===45
    if(transfer){
      const ring=ellipse(t.shaft,n,-.71)
      m.loft(ring,ring,y+.22,y+2.41,louver,null,null,false)
      ribbon(m,body,lip,y+2.38,.34,glow,gap)
    }
    ribbon(m,body,lip,y-.21,transfer?.8:.61,transfer||i%4===0?glow:porcelain,gap)
    if(m.high)m.detail(()=>{
      for(let k=0;k<n;k++){
        if(Math.abs(k+.5-n/4)<gap||Math.abs(k+.5-3*n/4)<gap)continue
        const a=lip[k],b=lip[(k+1)%n]
        m.face([at(a,y+1.32),at(a,y+1.44),at(b,y+1.44),at(b,y+1.32)],silver)
        if(k%2===0){
          const p:XZ=[a[0]+(b[0]-a[0])*.025,a[1]+(b[1]-a[1])*.025]
          m.face([at(a,y+.32),at(a,y+1.42),at(p,y+1.42),at(p,y+.32)],steel)
        }
      }
    })
  }
  ribbon(m,body,lip,poolDeck-.72,.61,glow)
}

function crown(m:Model,t:SkyTower){
  const n=m.high?36:24
  for(let k=0;k<t.crown.length;k++){
    const [base,p]=t.crown[k],last=k===t.crown.length-1
    const top=last?t.height-1.24:t.crown[k+1][0]
    const inner=ellipse(p,n,-.71),edge=ellipse(p,n,.26)
    const levels=top-base>8?2:1
    const pitch=(top-base)/levels
    m.loft(inner,inner,base-.25,top,last?louver:{...shadow,floor:pitch,origin:base},roofDeck)
    for(let i=0;i<levels;i++){
      const y=top-i*pitch
      ribbon(m,inner,edge,y-.61,.68,glow)
      if(!last)ribbon(m,inner,ellipse(p,n,-.27),y-pitch*.5,.24,silver)
    }
    if(last){
      m.rim(ellipse(p,n,-.49),top+.23,.39,steel,.24)
      m.box(p.x,p.z,p.rx*.91,7,top,top+.81,louver,steel)
      for(let i=-2;i<=2;i++){
        const x=p.x+i*p.rx*.16
        m.drum(x,p.z,1.22,top+.81,top+1.04,steel,10,1.13,iron)
        if(m.high)m.detail(()=>m.ring(x,p.z,.71,.19,top+1.03,.11,10,steel))
      }
      for(const d of [-1,1]){
        const x=p.x+d*p.rx*.7
        m.box(x,p.z,4.51,3.84,top,top+.62,iron,louver)
        m.drum(x,p.z,.14,top+.62,t.height-.25,steel,6)
        m.drum(x,p.z,.22,t.height-.25,t.height,lamp,8)
      }
    }
  }
}

// Rolled lower shell, three glazed levels and a full-width pool coping.
// Both halves terminate at x = 0 so the seam stays closed until a failure.
function skyBridge(m:Model,side:number){
  const x=side*21.25
  const courses:[number,number,Finish][]=[
    [0,13,soffit],[.64,18.4,soffit],[2.1,23.7,porcelain],[3.54,26.4,silver],
    [4.17,26.9,glow],[9.13,26.9,shadow],[9.89,28.1,porcelain],
    [14.74,28.1,pane],[15.69,28.85,porcelain],[20.61,28.85,shadow],[22,30,glow]
  ]
  for(let i=1;i<courses.length;i++){
    const [y,w]=courses[i-1],[h,d,f]=courses[i]
    m.loft(rectangle(42.5,w,x),rectangle(42.5,d,x),bridgeBase+y,bridgeBase+h,f,
      i===courses.length-1?teak:null,i===1?soffit:null)
  }
  for(const d of [-1,1]){
    for(const [y,w] of [[4.17,13.45],[9.89,14.05],[15.69,14.425]]){
      m.strut([0,bridgeBase+y,d*w],[side*39,bridgeBase+y,d*w],.49,silver,.19)
      if(m.high)m.detail(()=>{
        for(let j=1;j<17;j++){
          const a=side*j*2.1
          m.strut([a,bridgeBase+y,d*w],[a,bridgeBase+y+5,d*w],.127,steel,.36)
        }
      })
    }
    for(let j=0;j<3;j++){
      const a=side*j*8,b=side*(j+1)*8
      const low=bridgeBase+4.13,high=bridgeBase+9.31
      m.strut([a,j%2?high:low,d*13.58],[b,j%2?low:high,d*13.58],.46,silver,.43)
    }
    m.strut([0,poolDeck+1.12,d*14.89],[side*40,poolDeck+1.12,d*14.89],.17,silver,.16)
    for(let j=1;j<=13;j++)m.strut([side*j*3,poolDeck,d*14.89],[side*j*3,poolDeck+1.12,d*14.89],.11,steel)
  }
  // The infinity edge faces the lake. Narrow the ends where they pass
  // the stepped crowns, leaving the whole seventy metre run in the sun.
  const half:XZ[]=[[0,4.36],[22,4.36],[29,6.16],[35,10.58],[35,14.38],[0,14.38]]
  const basin:XZ[]=side>0?half:half.map(([a,z]):XZ=>[-a,z]).reverse()
  m.loft(basin,basin,poolDeck,poolDeck+.51,pool,pool,null,false)
  for(let i=0;i<basin.length-1;i++){
    m.strut(at(basin[i],poolDeck+.54),at(basin[i+1],poolDeck+.54),.24,white,.13)
  }
  for(let k=0;k<3;k++){
    const u=side*(4.34+k*7.66)
    m.box(u,-9.33,6.21,6.22,poolDeck,poolDeck+.24,teak)
    for(const a of [-2.72,2.72])for(const b of [-11.9,-6.67])
      m.strut([u+a,poolDeck,b],[u+a,poolDeck+3.3,b],.18,bronze)
    m.box(u,-9.33,6.44,6.5,poolDeck+3.15,poolDeck+3.45,white,porcelain,teak)
  }
  if(m.high)m.detail(()=>{
    for(let k=0;k<14;k++)lounge(m,side*(1.09+k*1.67),1.61,poolDeck)
  })
}

function observatory(m:Model){
  const n=m.high?40:24,outer=ellipse(walk,n),inner=ellipse(walk,n,-1.08)
  const belly=ellipse({...walk,rx:walk.rx*.83,rz:walk.rz*.83},n)
  m.loft(belly,outer,212,214.81,soffit,silver,shadow,false)
  m.loft(outer,outer,214.81,215.5,porcelain,silver,null,false)
  m.loft(inner,inner,215.5,219.5,lobby,null,null,false)
  m.loft(outer,outer,219.5,220.29,glow,roofDeck,soffit,false)
  m.rim(outer,220.62,.21,silver,.23)
  for(let i=0;i<n;i++){
    if(inner[i][0]<77)continue
    m.strut(at(inner[i],215.5),at(inner[i],219.5),.23,steel)
    if(m.high)m.detail(()=>m.strut(at(outer[i],220.26),at(outer[i],220.91),.08,steel))
  }
  // Glass chute on the outer face of the observation gallery.
  m.beam([79,219.5,10.4],[88,215.5,9.01],1.69,pane,1.66)
  for(const y of [-.74,.74])m.strut([79,219.5+y,11.26],[88,215.5+y,9.89],.144,silver)
}

function lakeTerrace(m:Model){
  const plan=downtownBase
  m.loft(plan,plan,0,7.2,lobby,null,null,false)
  m.loft(plan,plan,7.2,20,shadow,null,null,false)
  for(let i=0;i<plan.length;i++){
    const a=plan[i],b=plan[(i+1)%plan.length]
    m.cap([[20,-21],a,b],20,travertine)
    const count=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/5.4)
    for(let j=0;j<count;j++){
      const x=a[0]+(b[0]-a[0])*j/count,z=a[1]+(b[1]-a[1])*j/count
      m.strut([x,0,z],[x,20,z],.71,soffit,.81)
      if(m.high)m.detail(()=>m.strut([x,5.92,z],[x,7.14,z],.82,warm,.94))
    }
  }
  for(const y of [7.2,11.4,15.6,19.8])m.rim(plan,y,1.05,porcelain,1.78)
  const water={x:34,z:-73,rx:17.46,rz:32.54}
  const verge=ellipse(water,28,1.14)
  m.loft(verge,verge,20,20.52,white,porcelain,null,false)
  m.cap(ellipse(water,28),20.58,pool)
  for(let i=0;i<7;i++){
    const z=-95+i*7.42
    m.drum(58,z,.11,20,23.53,bronze,6)
    m.drum(58,z,2.83,23.16,24.14,porcelain,8,.14,bronze,soffit)
    if(m.high)m.detail(()=>{for(const x of [56.6,59.4])lounge(m,x,z,20)})
  }
  const garden={x:4,z:-37,rx:19,rz:6.34}
  const border=ellipse(garden,20)
  m.loft(border,border,20,20.89,soffit,hedge,null,false)
  for(const x of [-9,-4,1,6,11,16])m.drum(x,-37,1.71,20.85,22.51,hedge,10,1.43)
}

// Slender ceramic piers stand proud of the hotel glass. At every setback
// the balcony returns turn in to leave a continuous open terrace.
function suites(m:Model){
  for(const [i,level] of hotelLevels.entries()){
    const {base,top,floors}=level,pitch=(top-base)/floors
    const body=hotelPlan(level,.945),lip=hotelPlan(level)
    const curtain={...(i<2?pane:shadow),floor:pitch,origin:base}
    m.loft(body,body,base-.14,top,curtain,roofDeck)
    for(let j=0;j<floors;j++){
      const y=base+j*pitch
      ribbon(m,body,lip,y+.04,i<2?.45:.58,i<2?enamel:glow)
      if(m.high)m.detail(()=>{
        for(let k=0;k<lip.length;k++){
          const a=lip[k],b=lip[(k+1)%lip.length]
          m.face([at(a,y+1.52),at(a,y+1.64),at(b,y+1.64),at(b,y+1.52)],silver)
        }
      })
    }
    const edge=hotelPlan(level,1.02)
    for(let k=0;k<edge.length;k++){
      const a=edge[k],b=edge[(k+1)%edge.length]
      const amount=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/(i===0?7.43:10.5))
      for(let j=0;j<amount;j++){
        const x=a[0]+(b[0]-a[0])*j/amount,z=a[1]+(b[1]-a[1])*j/amount
        const wide=i<2&&j===0&&[0,4,8,10,14,16,20,22].includes(k)
        m.strut([x,base,z],[x,top,z],wide?1.74:.31,wide?porcelain:silver,wide?1.51:.49)
        if(wide)m.strut([x,base,z],[x,top,z],.44,warm,1.83)
      }
    }
    const belt=hotelPlan(level,.96)
    m.loft(belt,belt,top-3.1,top-.99,louver,null,null,false)
    ribbon(m,body,hotelPlan(level,1.054),top-1.11,1.16,glow)
    m.rim(hotelPlan(level,1.037),top+.74,.19,warm,.19)
  }
}

function sail(m:Model){
  // The curved screen sweeps up towards the paired pinnacles. Each bay
  // is ruled between two vertical frames, leaving a sloping metal coping.
  const n=m.high?26:14
  for(let j=0;j<n;j++){
    const a=sailEdge(j/n),b=sailEdge((j+1)/n)
    for(const s of [-1,1]){
      const p=at([a.x,s*a.z],a.h),q=at([b.x,s*b.z],b.h)
      const wall=[at([a.x,s*a.z],257.8),p,q,at([b.x,s*b.z],257.8)]
      m.face(s<0?wall:wall.reverse(),glow)
      m.strut(p,q,.84,silver,.91)
      m.strut([a.x,258,s*a.z],p,.31,steel,.42)
      m.strut([p[0],p[1]-1.27,p[2]],[q[0],q[1]-1.27,q[2]],.47,enamel,.47)
    }
    m.face([[a.x,a.h,a.z],[b.x,b.h,b.z],[b.x,b.h,-b.z],[a.x,a.h,-a.z]],silver)
  }
  for(const k of [0,n]){
    const {x,h,z}=sailEdge(k/n)
    const end=[at([x,-z],257.8),at([x,-z],h),at([x,z],h),at([x,z],257.8)]
    m.face(k?end:end.reverse(),steel)
  }
  for(const x of needles){
    m.drum(x,0,.62,278,306.51,silver,10,.37)
    m.drum(x,0,.38,306.51,307,lamp,8)
  }
}

export function buildDubai(m:Model,id:string){
  if(id==='address-downtown'){
    lakeTerrace(m)
    suites(m)
    sail(m)
    return true
  }
  const tower=skyView.find(t=>t.id===id)
  if(!tower)return false
  podium(m,tower)
  shaft(m,tower)
  crown(m,tower)
  skyBridge(m,Math.sign(tower.shaft.x))
  if(tower.shaft.x>0)observatory(m)
  return true
}
