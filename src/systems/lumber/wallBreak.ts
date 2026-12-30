import {clamp,rng} from '../../core/math'
import {Finish as F,type Point} from '../homes/contract'
import {clay,dust,pick,timber,type Remains} from './remains'

// Preserve one recognisable bay of the facade. The jambs share a leaning
// plane, but the loose sash and the opposite half of the lintel have slipped.
export function wallBreak(m:Remains,side:boolean){
  const {g,h,level}=m
  const r=rng(m.seed^(side?0x59d4f35:0x1153282))
  const a=side?m.b:m.a,b=side?m.a:m.b
  const sign=side?(r()<.5?1:-1):1
  const s=clamp(a*.47,.47,h.garage?.84:1.09)
  const shift=a*(.16+.33*r())*(r()<.5?-1:1)
  const z=b*(side?.86:.94),rack=(r()-.5)*.31
  const lean=(side?-.43:.19)+r()*.37,slump=(r()-.5)*.43
  const shrink=side?.8:.95
  const sill=.78+r()*.22,head=sill+1.16,half=.55
  const wall=h.wall,col=h.paint,brick=wall===F.Brick
  const wood=()=>pick(timber,r)
  const x0=side?z*sign:shift,z0=side?shift:z
  const base=m.bottom(x0,z0)+.016
  const pt=(i:number,j:number,d=0):Point=>{
    const u=shift+(i+j*slump)*s,v=sign*(z+(j*lean+i*rack+d)*s)
    const y=base+(j*shrink-i*slump)*s
    return side?m.point(v,u,y):m.point(u,v,y)
  }
  type XY=[number,number]
  const depth=brick?.231:.146
  const face=(a:XY,b:XY,c:XY,d:XY,mat=wall,tint=col)=>{
    const front=([x,y]:XY)=>pt(x,y),back=([x,y]:XY)=>pt(x,y,-depth)
    g.quad(front(a),front(b),front(c),front(d),mat,tint,[a,b,c,d])
    g.quad(back(d),back(c),back(b),back(a),F.Stucco,0xada18a,[d,c,b,a])
  }
  const edge=(a:XY,b:XY)=>{
    g.quad(pt(...a),pt(...b),pt(...b,-depth),pt(...a,-depth),
      brick?F.Concrete:F.Wood,brick?pick(clay,r):wood())
  }
  // Unequal courses, an open window and a return below the sill.
  const broken=side||r()<.29
  const w=1.3+.44*r(),u=1.17+.42*r()
  face([-w-.13,-.21],[u+.19,-.21],[u,.36],[-w,.36],F.Concrete,0x817d72)
  face([-w,.36],[u,.36],[u-.1,sill],[-w+.11,sill])
  edge([-w,.36],[-w+.11,sill]);edge([u,.36],[u-.1,sill])
  edge([-half,sill],[half,sill])
  const trim=(a:Point,b:Point,t=.093,d=.066)=>m.beam(a,b,t*s,d*s,h.trim,F.Paint,.017)
  trim(pt(-.667,sill,.057),pt(.695,sill-.026,.061),.212,.083)
  const ragged=[sill,(sill+head)*.5,head-.227,head+.07,head+.295]
  for(const k of [-1,1]){
    const stop=broken&&k>0?2:4
    let last=k*(k<0?w-.11:u-.1)
    const jamb=k*half
    for(let n=1;n<=stop;n++){
      const y=ragged[n],old=ragged[n-1]
      const x=k*(Math.abs(last)-(.037+r()*.14)+(n===2?.169:0))
      face([jamb,old],[last,old],[x,y],[jamb,y])
      edge([last,old],[x,y])
      if(n===stop)edge([x,y],[jamb,y])
      last=x
    }
    const top=ragged[stop]
    edge([jamb,sill],[jamb,top])
    trim(pt(jamb,sill,.032),pt(jamb+(k>0?.07:-.01),top-(k>0?.13:.06),.04))
    if(level){
      m.beam(pt(jamb,sill,-.127),pt(jamb,top,-.147),.076,.151,wood())
      trim(pt(.481*k,sill+.029,-.026),pt(.481*k,top-.118,.002),.044,.046)
      if(brick){
        for(let n=0;n<5;n++){
          const x=last-k*(.094+.195*(n%3)),y=top+.029+Math.floor(n/3)*.082
          m.beam(pt(x-.095,y,-.088),pt(x+.095,y,-.088),.167,.071,pick(clay,r),F.Brick)
        }
      }else{
        m.beam(pt(last,sill,-.164),pt(last-.104,top+.26,-.154),.081,.118,wood(),F.Wood,.093)
        for(let i=0;i<4;i++){
          const y=top-.18-i*.176
          const x=last+k*(.16+.6*r())
          m.beam(pt(jamb,y,.014),pt(x,y-.31*r(),.061),.035,.147,h.paint,F.Clapboard,.088)
        }
      }
    }
  }
  if(!broken){
    face([-half,head],[half,head],[half,head+.295],[-half,head+.295])
    edge([-half,head],[half,head]);edge([-half,head+.295],[half,head+.295])
    trim(pt(-.66,head,.051),pt(.65,head-.068,.06),.116,.147)
  }
  // Split across the wall just beside the lintel. Draw the dark separation
  // and a narrow exposed lip on the chipped edge on the same wall plane.
  if(level){
    const knots:XY[]=[[-.586,head+.291],[-.681,head+.123],[-.65,head-.021],[-.83,head-.095],
      [-.776,head-.227],[-.91,head-.478],[-.872,head-.56],[-1.031,head-.83]]
    for(let i=1;i<knots.length;i++){
      const [x,y]=knots[i-1],[u,v]=knots[i],w=.047-.005*i
      g.quad(pt(x,y,.013),pt(x+w,y,.013),pt(u+w,v,.013),pt(u,v,.013),F.Concrete,0x372d23)
      g.quad(pt(x,y,.011),pt(x-.018,y,.009),pt(u-.018,v,.009),pt(u,v,.011),F.Stucco,0xb7ac97)
    }
    trim(pt(-.476,sill+.44,.016),pt(.523,sill+.241,.127),.05,.063)
    trim(pt(-.047,sill+.34,.05),pt(-.129,sill+.032,.014),.032,.036)
    for(let i=0;i<7;i++){
      const x=-.47+i*.134
      g.tri(pt(x,sill+.03,-.026),pt(x+.133,sill+.03,-.026),pt(x+.11,sill+.09+.22*r(),-.021),F.Glass,0x626a69)
    }
    m.beam(pt(-w*.89,-.06,.035),pt(-w-.22,sill+.57,.041),.134,.078,wood())
  }
}

// Remnant of a clay flue with staggered loose courses and a dark throat.
export function chimney(m:Remains){
  const {a,b,h,g,height,level}=m
  if(h.garage||!m.top)return
  const r=rng(m.seed^0x3142848)
  const x=a*(r()<.5?-.6:.6),z=b*(r()-.5)*1.25
  const t=height+1.04+.91*r(),bend=(r()-.5)*.53
  const pt=(u:number,v:number,y:number)=>m.point(x+u+y*bend,z+v-y*.154,y)
  const corners=[[-.385,-.244],[.385,-.244],[.385,.244],[-.385,.244]]
  const tint=h.wall===F.Brick?h.paint:pick(clay,r)
  for(let j=0;j<4;j++){
    const [x0,z0]=corners[j],[x1,z1]=corners[(j+1)%4]
    const len=j%2===0?.77:.488
    g.quad(pt(x0,z0,0),pt(x1,z1,0),pt(x1,z1,t),pt(x0,z0,t),F.Brick,tint,[[0,0],[len,0],[len,t],[0,t]])
    if(level)for(let k=0;k<(j%2?2:3);k++){
      const n=j%2?2:3
      const brick=(u:number,v:number)=>pt((x0+(x1-x0)*u/n)*.82,(z0+(z1-z0)*u/n)*.78,t+.055+v*.097)
      const count=Math.floor(1+3*r())
      for(let q=0;q<count;q++)m.beam(brick(k,q),brick(k+.96,q),.13,.096,pick(clay,r),F.Brick)
    }
  }
  g.quad(pt(-.385,-.244,t),pt(.385,-.244,t),pt(.385,.244,t),pt(-.385,.244,t),F.Concrete,0x30221c)
}
