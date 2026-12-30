import { rng } from '../../core/math'
import { Finish as F, type Point } from '../homes/contract'
import { type Face, shade } from './face'

/** A chimney is scribed to the shingles. Each corbel courses out toward a
 * weathered coping slab. The flues are hollow, with a rolled clay rim. */
function stack(f:Face,x:number,z:number,width:number,depth:number,brick:number,extra:number,survey:boolean) {
  const {g,h}=f
  const front=z+depth*.5, back=z-depth*.5
  const left=x-width*.5, right=x+width*.5
  const top=Math.max(f.at(back)+1.143+extra,h.ridge+.532+extra*.47)+(survey?.104:0)
  const a=f.at(front)-.032,b=f.at(back)-.032
  if (g.level===0) {
    f.panel(x,a,front,width,top-a,F.Brick,brick)
    g.quad(f.p(right,b,back),f.p(left,b,back),f.p(left,top,back),f.p(right,top,back),F.Brick,brick)
    for(const side of [-1,1]) {
      const u=x+side*width*.5
      const v=side>0?front:back,t=side>0?back:front
      g.quad(f.s(u,v,-.032),f.s(u,t,-.032),f.p(u,top,t),f.p(u,top,v),F.Brick,brick)
    }
    if(survey) {
      g.quad(f.p(left,top,front),f.p(right,top,front),f.p(right,top,back),f.p(left,top,back),F.Concrete,0xbdaf99)
      return
    }
    f.block(x,top-.009,z,width+.189,.113,depth+.189,F.Concrete,0xbdaf99)
    f.patch(x,back-.17,front+.217,width+.317,.023,F.Flashing,0x534e4c)
    return
  }
  const base=top+.104
  const two=width>.789
  const lead=0x645f5d
  if(g.level===1) {
    f.block(x,top-.196,z,width+.073,.089,depth+.073,F.Brick,shade(brick,.88))
    f.block(x,top-.11,z,width+.117,.106,depth+.117,F.Brick,shade(brick,1.08))
    f.panel(x,a+.025,front+.012,width+.037,.21,F.Flashing,lead)
  } else {
    f.block(x,top-.043,z,width+.134,.029,depth+.134,F.Brick,shade(brick,.64))
    f.block(x,base-.012,z,width+.107,.04,depth+.107,F.Stone,0xa09382)
    // Two planes form the cricket on the high side. A stepped reglet
    // overlaps apron flashing on both cheek walls.
    const saddle=f.s(x,back-.53,.016), ridge=f.s(x,back,.194)
    for (const side of [-1,1]) {
      const u=x+side*(width*.5+.016)
      g.tri(f.s(u,back,.02),ridge,saddle,F.Flashing,0x706f6b)
      const count=Math.max(3,Math.ceil(depth/.167))
      for(let i=0;i<count;i++) {
        const p=back+depth*i/count, q=p+depth/count+.009, y=f.at(q)+.192
        const v=u+side*i*.001
        g.quad(f.s(v,p,.006),f.s(v,q,.006),f.p(v,y,q),f.p(v,y,p),
          F.Flashing,i%2?0x7d7976:0x757370)
        g.quad(f.p(v,y,p),f.p(v,y,q),f.p(v+side*.017,y-.028,q),f.p(v+side*.017,y-.028,p),
          F.Flashing,0x4d4742)
      }
    }
    f.block(x,a+.191,front+.017,width+.067,.046,.052,F.Flashing,0x565253)
  }
  for (const u of two ? [x-width*.22,x+width*.22] : [x]) {
    const radius=two?.127:.153
    const rim=base+.197+extra*.106
    const clay=two && u<x ? 0x99543c:0xab674f
    const P=(y:number)=>f.p(u,y,z)
    if(g.level===1) {
      g.tube(P(base),P(rim),radius,F.Stucco,clay,8,false,radius*.92)
      g.tube(P(rim-.037),P(rim-.029),radius*.9,F.Rubber,0x211d1b,8,true)
    } else {
      g.tube(P(rim-.043),P(rim+.009),radius*.94,F.Stucco,clay,10,false,radius*1.097)
      g.tube(P(rim+.009),P(rim+.019),radius*1.097,F.Stucco,0xbf876a,10,false,radius*.806)
      g.tube(P(rim+.019),P(rim-.034),radius*.806,F.Rubber,0x42332c,10,false)
      g.tube(P(base+.018),P(base+.058),radius+.029,F.Concrete,0x877d70,8,false,radius)
    }
  }
}

function skylight(f:Face,x:number,z:number,w:number) {
  const {g,pitch}=f
  const run=.852/Math.hypot(1,pitch)
  const a=z-run,b=z+run
  const lead=0x646260
  const L=x-w*.5,R=x+w*.5
  if(g.level===0) {
    for(const v of [a,b]) g.quad(f.s(L,v),f.s(R,v),f.s(R,v,.151),f.s(L,v,.151),F.Metal,0x484a4a)
    for(const u of [L,R]) g.quad(f.s(u,b),f.s(u,a),f.s(u,a,.151),f.s(u,b,.151),F.Metal,0x484a4a)
    g.quad(f.s(L,b,.151),f.s(R,b,.151),f.s(R,a,.151),f.s(L,a,.151),F.Glass,0x829baa,
      [[0,0],[1,0],[1,1],[0,1]])
  } else if (g.level===1) {
    f.patch(x,a-.13,b+.19,w+.26,.024,F.Flashing,lead)
    for(const u of [L+.023,R-.023]) {
      f.patch(u,a-.01,b+.01,.071,.164,F.Metal,0x97938c)
    }
    for(const v of [a,b]) f.patch(x,v-.031,v+.031,w+.025,.171,F.Metal,0x87847e)
    f.patch(x,z-.018,z+.018,w,.162,F.Metal,0x646562)
  } else {
    for(const u of [L+.023,R-.023])
      f.patch(u+Math.sign(x-u)*.042,a,b,.012,.158,F.Rubber,0x343737)
  }
}

// Hip roofs have two extra exposures. A broad rooflight or close pair on
// one of them can be seen even when both short ends face away from view.
export function rooflights(f:Face) {
  const {h,run,stop}=f
  if (run<3.68) return false
  const v=stop+run*.598,room=f.span(v-1.04)
  if (room<1.13) return false
  if (room>1.98 && (h.seed&128)) {
    skylight(f,-.789,v,1.21)
    skylight(f,.789,v,1.21)
  } else skylight(f,(room-1.1)*((h.seed&1024)?.585:-.585),v,1.41)
  return true
}

// Pressed metal attic exhausts, folded flush at the upper edge. The canopy,
// two triangular cheeks and screened face cost six triangles per vent.
export function exhausts(f:Face,side=0) {
  const {g,h,run,stop,shingles}=f
  const back=stop+Math.min(run*.283,1.083)
  const front=back+.648
  const span=f.span(back)-.32
  const room=span*(side?.5:1)
  if(room<.49||run<1.86) return
  const n=room>3.23 && (h.seed&32)?3:room>1.57?2:1
  const step=Math.min((room-.46)*2/Math.max(1,n-1),1.32+(h.seed%15)*.061)
  const center=side*room
  const tint=(h.seed&256)?0x8d8f8d:shade(shingles,.713)
  const a=f.at(back),b=f.at(front)
  const rise=Math.min(.254,(a-b)*.93)
  for(let i=0;i<n;i++) {
    const x=center+(i-(n-1)*.5)*step, left=x-.346, right=x+.346
    if(g.level===0) {
      g.quad(f.s(left,front,rise),f.s(right,front,rise),f.s(right,back),f.s(left,back),F.Metal,tint)
      f.panel(x,b,front,.692,rise,F.Vent,0x343533)
      g.tri(f.s(left,front),f.s(left,front,rise),f.s(left,back),F.Flashing,tint)
      g.tri(f.s(right,front),f.s(right,back),f.s(right,front,rise),F.Flashing,tint)
    } else if(g.level===1) {
      f.patch(x,back-.085,front+.146,.858,.023,F.Flashing,shade(tint,.68))
      f.block(x,b+rise-.056,front+.004,.759,.063,.104,F.Metal,tint)
    } else {
      for(const sign of [-1,1]) f.block(x+sign*.327,b+.016,front,.042,rise-.039,.057,F.Metal,tint)
      for(let j=1;j<4;j++)
        f.panel(x,b+rise*j*.19,front+.016,.639,.019,F.Flashing,0x888b85)
    }
  }
}

// A lead boot, soil stack or short concentric B vent and cap.
function vent(f:Face,x:number,z:number,capped:boolean,permanent=false) {
  const {g}=f
  const y=f.at(z)
  const P=(h:number)=>f.p(x,y+h,z)
  const end=capped?.793:.498
  const radius=capped?.119:.068
  const col=capped?0xb1b0aa:0x54504e
  if (g.level===(permanent?0:1)) {
    f.patch(x,z-.292,z+.28,.478,.022,F.Flashing,0x615d56)
    g.tube(P(-.117),P(end),radius,F.Metal,col,permanent?5:7,false)
  }
  if (g.level===1 && capped)
    g.tube(P(end-.008),P(end+.09),.209,F.Metal,col,7,true,.073)
  if (g.level===2) {
    g.tube(P(-.113),P(.171),radius+.086,F.Rubber,0x494641,8,false,radius+.014)
    g.tube(P(.145),P(.184),radius+.024,F.Flashing,0x847e74,8,false)
    if (capped) {
      g.tube(P(end-.166),P(end-.037),radius+.013,F.Metal,0x4b4946,9,false)
      for(let i=0;i<3;i++) g.tube(P(end-.17+.05*i),P(end-.14+.05*i),.168,F.Metal,col,8,false,.121)
    } else {
      g.tube(P(end-.039),P(end),radius+.008,F.Metal,0x6f6c67,8,false)
      g.tube(P(end-.026),P(end-.021),radius*.989,F.Rubber,0x191716,8,true)
    }
  }
}

// A compact Yagi aerial on an earthed roof bracket. The feeder drops to
// the weather boot in a loose hanging curve and runs to a cable entry.
function aerial(f:Face,x:number,z:number) {
  const {g}=f
  if(g.level===0) return
  const y=f.at(z)
  const P=(u:number,h:number,v:number)=>f.p(x+u,y+h,z+v)
  const zinc=0xa3a6a4
  if (g.level===1) {
    f.patch(x,z-.177,z+.157,.263,.029,F.Flashing,0x695954)
    g.tube(P(0,-.061,0),P(0,1.92,0),.034,F.Metal,zinc,5,false)
    g.tube(P(-.74,1.76,0),P(.73,1.76,0),.022,F.Metal,zinc,4,false)
  } else {
    for(let k=0;k<6;k++) {
      const length=.489-.046*k,u=-.656+k*.263
      g.tube(P(u,1.781,-length),P(u,1.781,length),.013,F.Metal,zinc,4,false)
    }
    for(const sign of [-1,1])
      g.tube(f.s(x+.364*sign,z+.176,.007),P(0,.842,0),.02,F.Metal,zinc,5,false)
    const cable:Point[]=[P(.36,1.76,0),P(.17,1.39,.065),P(.039,1.34,.046),
      P(.038,.205,.049),P(-.102,.092,.063),f.s(x-.31,z+.18,.037),f.s(x-.79,z+.18,.031)]
    for(let j=1;j<cable.length;j++) g.tube(cable[j-1],cable[j],.015,F.Rubber,0x2a2a2a,4,false)
    g.tube(f.s(x-.79,z+.18,-.031),f.s(x-.79,z+.18,.076),.061,F.Rubber,0x454343,6,true)
  }
}

/** One service slope opposite the dormers. Limit every penetration to
 * the available width at its uphill edge so hip tiles stay continuous. */
export function mechanical(f:Face,free=0,survey=false) {
  const {h,g,run,stop}=f
  if (h.garage && (!g.level || (h.seed&7)!==0)) return
  const r=rng(h.seed ^ 0x76ba9e2)
  const side=free || (r()<.5?-1:1)
  const masonry=h.wall===F.Brick && h.floors>=2 && h.w*h.d>142
  const chimney=!h.garage && r()<(masonry?1:.837)
  const z=stop+run*(.308+.245*r())
  const span=f.span(z-.6)
  if (chimney && span>1.021) {
    const width=.756+r()*.492, depth=.559+r()*.243
    const x=side*(span-.977)*(.425+r()*.535)
    const brick=h.wall===F.Brick ? h.paint : [0x92533b,0x975944,0x754837,0xb08367][Math.floor(r()*4)]
    stack(f,x,z,width,depth,brick,r()*.697,survey)
  } else if(!survey && !h.garage && !free && run>3.2) {
    exhausts(f,side)
  }
  if(survey) return
  // A transverse ridge reserves the other half all the way to the eave.
  if(free) {
    vent(f,free*.976,stop+run*.696,true,true)
    return
  }
  const v=stop+run*.637, half=f.span(v-1.024)
  const optic=!h.garage && run>3.64 && half>1.845 && r()<(h.roof==='hip'?.194:.392)
  if (optic) skylight(f,-side*Math.max(1.226,half*.536),v,1.256)
  const back=stop+run*.256
  const room=f.span(back-.31)
  if (room>1.46) {
    const u=-side*Math.max(.942,room*.53)
    const tv=!h.garage && room>2.08 && r()<.127
    if(tv) aerial(f,u,back)
    else vent(f,u,back,r()<.68,!h.garage&&!optic)
  } else if (!h.garage && !optic && half>1.26) {
    vent(f,-side*(half-.456),v,true,true)
    return
  }
  if (!h.garage && run>3.82 && half>2.357 && !optic)
    vent(f,-side*(half-.47),v,r()<.26)
}
