import { rng } from '../../core/math'
import { Finish as F } from '../homes/contract'
import { type Face, shade } from './face'

// Sashes, architrave, stone or painted projecting sill and shadow line.
// Keep a complete pane on the second layer behind the close muntins.
export function sash(f:Face,x:number,y:number,v:number,w:number,h:number,louver:boolean) {
  const {g,h:house}=f
  const trim=house.trim, dark=shade(house.accent,.85)
  const ledge=house.wall===F.Brick && v===f.d
  if (g.level===0) {
    f.panel(x,y+.079,v+.012,w-.158,h-.158,louver?F.Vent:F.Glass,louver?dark:0x91a8b7)
    return
  }
  if (g.level===1) {
    f.panel(x,y,v+.022,w,h,F.Paint,trim)
    f.panel(x,y+.061,v+.032,w-.122,h-.122,F.Rubber,dark)
    f.panel(x,y+.094,v+.043,w-.188,h-.188,louver ? F.Vent : F.Glass,louver ? dark : 0x91a8b7)
    if (!louver) f.panel(x,y+h*.46,v+.059,w-.14,.064,F.Paint,trim)
    return
  }
  f.block(x,y-.036,v+.061,w+.15,.079,.201,ledge?F.Stone:F.Paint,ledge ? 0xc1b59e : trim)
  f.block(x,y+h-.046,v+.051,w+.097,.074,.123,F.Paint,trim)
  f.panel(x,y+h-.075,v+.067,w-.01,.028,F.Paint,shade(trim,.71))
  for(const sign of [-1,1])
    f.block(x+sign*(w*.5-.034),y+.026,v+.037,.071,h-.052,.09,F.Paint,trim)
  if (louver) {
    const n=Math.max(3,Math.floor((h-.16)/.071))
    const step=(h-.16)/n, left=x-w*.5+.076, right=x+w*.5-.076
    for(let i=0;i<n;i++) {
      const a=y+.08+i*step
      f.g.quad(f.p(left,a,v+.092),f.p(right,a,v+.092),
        f.p(right,a+.78*step,v+.047),f.p(left,a+.78*step,v+.047), F.Metal,shade(house.accent,1.38))
    }
  } else {
    for (const sign of [-1,1])
      f.panel(x+sign*(w-.18)/6,y+h*.48,v+.054,.024,h*.52-.09,F.Paint,trim)
    f.panel(x,y+h*.71,v+.057,w-.18,.025,F.Paint,trim)
    f.block(x,y+h*.465,v+.063,w-.137,.052,.049,F.Paint,trim)
  }
}

function oculus(f:Face,center:number,r:number) {
  const {g,d,h}=f
  const dark=shade(h.accent,.71), trim=h.trim
  const P=(i:number,scale:number,z:number)=>{
    const angle=(i+.5)*Math.PI*.25
    return f.p(Math.cos(angle)*r*scale,center+Math.sin(angle)*r*scale,d+z)
  }
  if(!g.level) {
    for (let i=1;i<7;i++) g.tri(P(0,.94,.021),P(i,.94,.021),P(i+1,.94,.021),F.Rubber,dark)
    return
  }
  for(let i=0;i<8;i++) {
    if(g.level===1) {
      g.quad(P(i,1.16,.069),P(i+1,1.16,.069),P(i+1,.82,.069),P(i,.82,.069),F.Paint,trim)
      g.quad(P(i,1.16,.009),P(i+1,1.16,.009),P(i+1,1.16,.069),P(i,1.16,.069),F.Paint,shade(trim,.87))
    } else {
      g.quad(P(i,.82,.069),P(i+1,.82,.069),P(i+1,.779,.016),P(i,.779,.016),F.Paint,shade(trim,.65))
      g.quad(P(i,1.17,.066),P(i+1,1.17,.066),P(i+1,1.08,.094),P(i,1.08,.094),F.Paint,trim)
    }
  }
  if (g.level===2) {
    const step=r*.17
    for(let i=-4;i<=4;i++) {
      const half=(y:number)=>Math.min(.73*r,1.035*r-Math.abs(y))
      const low=step*(i-.41),high=step*(i+.41)
      g.quad(f.p(-half(low),center+low,d+.056),f.p(half(low),center+low,d+.056),
        f.p(half(high),center+high,d+.026),f.p(-half(high),center+high,d+.026),F.Paint,shade(trim,.64))
    }
  }
}

export function gable(f:Face) {
  const {g,h,x,w,d,z,pitch}=f
  const e=h.eave, r=h.ridge
  const random=rng(h.seed^0x7bed6152)
  const craftsman=!h.garage && random()<.36
  const shake=craftsman || (h.wall===F.Brick && random()<.47)
  const wall=shake ? F.Shake : h.wall
  const color=shake ? (h.wall===F.Brick ? shade(h.trim,.81) : shade(h.paint,.92)) : h.paint
  // A garage uses a plain open rake down to the fascia rather than a boxed
  // return. A single end triangle meets the two rakes across the whole span.
  const reveal=h.garage?f.lip-e:.14
  const width=h.garage?x:w
  const yb=h.garage?e:r-reveal-w*pitch
  const pediment=!craftsman && !h.garage && w>3.28 && ((h.seed>>>11)&3)===0
  if (g.level===0) {
    // The frieze under the triangle closes the wall at exactly eave height.
    if(!h.garage) g.quad(f.p(-w,e,d),f.p(w,e,d),f.p(w,yb,d),f.p(-w,yb,d),wall,color,
      [[-w,e],[w,e],[w,yb],[-w,yb]])
    g.tri(f.p(-width,yb,d),f.p(width,yb,d),f.p(0,r-reveal,d),wall,color,[[-width,yb],[width,yb],[0,r-reveal]])
  }
  {
    const rise=r-e
    const glazed=!h.garage && rise>1.96 && random()<(f.dir===0?.76:.48)
    const pair=glazed && w>3.96 && rise>2.45 && random()<.64
    const ww=glazed ? Math.min(pair?.88:1.09,w*.254) : Math.min(.76,w*.213)
    const clearPorch=f.dir===0 && h.floors===1 && !h.garage && h.porchDepth>.73
    const base=e+Math.max(clearPorch?.495:.162,rise*(glazed?.126:.275))
    const max=r-reveal-(pair ? ww+.09 : ww*.5+.09)*pitch-base-.165
    const wh=Math.min(max,glazed ? 1.24 : .61)
    if (wh>.36) {
      if (!glazed && !h.garage && random()<.45) oculus(f,base+wh*.5,Math.min(ww,wh)*.49)
      else if (pair) for (const side of [-1,1]) sash(f,side*(ww+.043)*.5,base,d,ww,wh,false)
      else sash(f,0,base,d,ww,wh,!glazed)
    }
    if (g.level===1) {
      f.block(0,e,d+.02,w*2+.045,.123,.081,F.Paint,h.trim)
      if (pediment) {
        // A short return on each end of a classical boxed cornice.
        for (const side of [-1,1]) {
          const run=Math.min(w*.392,1.175)
          const u=(w-run*.5)*side
          f.block(u,e+.002,(d+z)*.5,run,.157,z-d,F.Paint,h.trim)
          f.block(u,e+.141,(d+z)*.5,run+.076,.062,z-d+.055,F.Flashing,shade(h.trim,.72))
        }
      }
    }
    else if (g.level===2) {
      f.block(0,e+.101,d+.048,2*w+.084,.044,.116,F.Metal,shade(h.trim,.83))
      if (pediment) {
        const count=Math.min(29,Math.ceil((w*2-2.68)/.236))
        for(let k=0;k<count;k++) {
          const u=(k/(count-1)-.5)*(w*2-2.68)
          f.block(u,e+.039,d+.079,.079,.065,.059,F.Paint,h.trim)
        }
      }
      if (craftsman) {
        // Exposed square purlin ends and a braced king post on the fly rafter.
        const drop=Math.min(.62,r-e-.48)
        f.block(0,r-drop,z-.031,.139,drop-.065,.149,F.Paint,h.accent)
        for (const sign of [-1,1]) {
          const span=Math.min(.86,(drop-.12)/pitch)
          g.tube(f.p(0,r-drop+.064,z),f.p(sign*span,r-span*pitch-.091,z),
            .05,F.Paint,h.accent,4,false)
        }
      }
    }
  }
  for (const sign of [-1,1]) {
    const u=sign*x, inside=sign*w
    const l=Math.min(u,0), j=Math.max(u,0)
    const a=r-Math.abs(l)*pitch, b=r-Math.abs(j)*pitch
    if (g.level===0) {
      g.quad(f.p(l,a-reveal,z),f.p(j,b-reveal,z),f.p(j,b,z),f.p(l,a,z),F.Paint,f.trim)
      g.quad(f.p(l,a-reveal,d),f.p(j,b-reveal,d),f.p(j,b-reveal,z),f.p(l,a-reveal,z),F.Paint,shade(f.trim,.83))
      if(h.garage) continue
      // Boxed cornice returns close the overhanging corners beneath the rake.
      const left=Math.min(u,inside),right=Math.max(u,inside)
      g.quad(f.p(left,e,z),f.p(right,e,z),f.p(right,r-right*sign*pitch-reveal,z),
        f.p(left,r-left*sign*pitch-reveal,z),F.Paint,h.trim)
      g.quad(f.p(inside,e,(sign>0?d:z)),f.p(inside,e,(sign>0?z:d)),
        f.p(inside,yb,(sign>0?z:d)),f.p(inside,yb,(sign>0?d:z)),F.Paint,shade(h.trim,.85))
    } else if (g.level===1) {
      g.quad(f.p(l,a-.032,z+.007),f.p(j,b-.032,z+.007),
        f.p(j,b+.007,z+.013),f.p(l,a+.007,z+.013),F.Flashing,shade(h.shingles,.79))
    } else {
      g.quad(f.p(l,a-.107,z+.018),f.p(j,b-.107,z+.018),
        f.p(j,b-.069,z+.019),f.p(l,a-.069,z+.019),F.Paint,shade(h.trim,.88))
      g.quad(f.p(l,a,z),f.p(j,b,z),f.p(j,b+.007,z+.025),f.p(l,a+.007,z+.025),F.Flashing,0x4d4a47)
      if (craftsman && f.edge>.19) {
        for (const fraction of [.31,.73]) {
          const at=sign*w*fraction, top=r-Math.abs(at)*pitch-.157
          f.block(at,top-.125,(d+z)*.5,.142,.151,z-d+.041,F.Paint,shade(h.accent,1.18))
          f.block(at,top-.109,z+.015,.113,.09,.029,F.Wood,h.accent)
          g.tube(f.p(at,top-.068,z+.028),f.p(at,top-.068,z+.043),.018,F.Metal,0x625e54,6,true)
          if (fraction>.6 && top-e>.57) {
            f.block(at,top-.496,d+.033,.143,.405,.09,F.Paint,h.accent)
            g.tube(f.p(at,top-.44,d+.06),f.p(at,top-.11,z-.041),.074,F.Paint,h.accent,4,false)
          }
        }
      }
    }
  }
}

// A centered shed dormer, or one/two smaller cross gables. Both roof planes
// end at their exact intersection with the main roof, including the valleys.
export function dormers(f:Face,survey=false) {
  const {h,g,pitch,run,z,lip}=f
  const random=rng(h.seed ^ 0x4fa92c31)
  const rise=h.ridge-lip
  if (h.garage || rise<1.544 || random()>(f.dir===0?.79:.52)) return false
  const shallow=rise<2.03
  const vf=z-Math.max(f.edge+(shallow?.223:.32),run*(.155+.1*random()))
  const y=f.at(vf)
  const space=h.ridge-y-.148
  if (space<(shallow?1.126:1.43)) return false
  const shed=shallow || (random()<(h.roof==='hip'?.57:.34) && space>1.68)
  const lift=shed ? Math.min(.31,2.9*pitch*.28,space*(shallow?.128:.17)) : .524
  const wh=Math.min(1.63,space-lift)
  if (wh<.965) return false
  const top=y+wh, peak=top+lift
  const rear=f.z-(peak-f.lip)/pitch
  const side=f.z-(top-f.lip)/pitch
  const available=f.span(shed?rear:side)-.275
  const hw=Math.min(available,shed ? 1.79+random()*(f.w>6.5?1.26:.94) : .962+random()*.326)
  if (hw<(shed?1.18:.804)) return false
  const pair=!shed && f.span(rear)>2 && available>3.21 && random()<.56
  const gap=pair?Math.min(f.span(rear)-.32,available-hw,2.2+f.w*.074):0
  const windows=shed ? (hw>2.685?4:hw>1.84?3:2) : 1
  const hipped=!shed && random()<(h.roof==='hip'?.57:.187)
  for (const offset of pair?[-gap,gap]:[0]) {
    const a=hw+.124, front=vf+.18
    const crest=peak, drip=shed?top-.18*lift/(vf-rear):top-.124*lift/hw
    const ridgeEnd=hipped ? front-Math.min(.92,(vf-side)*.52):front
    const P=(u:number,t:number,v:number)=>f.p(offset+u,t,v)
    const paint=h.wall===F.Brick?shade(h.trim,.85):h.paint
    const base=y-.021
    const spacing=(hw*2-.32)/windows
    // Keep the exact pitches, valleys and cheek walls in the distant mesh.
    // At that distance a small twin's window and casing occupy a pixel or
    // two together, so tint its front to the average of glazing and siding.
    if (survey && !pair)
      f.panel(offset,y+.176,vf+.036,hw*2-.57,wh-.398,F.Glass,0x91a8b7)
    if (!survey) for(let k=0;k<windows;k++)
      sash(f,offset+(k-(windows-1)*.5)*spacing,y+.108,vf,Math.min(1.08,spacing-.075),wh-.263,false)
    if (g.level===0) {
      f.panel(offset,base,vf,hw*2,top-base,F.Clapboard,survey && pair ? shade(paint,.838) : paint)
      if (!survey && (shed||hipped)) f.panel(offset,drip-.116,front,a*2,.116,F.Paint,f.trim)
      if (shed) {
        const v=Math.hypot(front-rear,crest-drip)
        g.quad(P(-a,drip,front),P(a,drip,front),P(a,crest,rear),P(-a,crest,rear),
          F.Roof,f.shingles,[[-a,0],[a,0],[a,v],[-a,v]])
      }
      else if (hipped)
        g.tri(P(-a,drip,front),P(a,drip,front),P(0,crest,ridgeEnd),F.Roof,f.shingles,
          [[-a,0],[a,0],[0,Math.hypot(crest-drip,front-ridgeEnd)]])
      else g.tri(P(-hw,top,vf),P(hw,top,vf),P(0,crest,vf),F.Clapboard,paint,[[0,0],[hw*2,0],[hw,lift]])
    } else {
      if (g.level===1) {
        f.patch(offset,vf-.035,vf+.153,hw*2+.21,.019,F.Flashing,0x645d54)
        f.panel(offset,y,vf+.014,hw*2,.084,F.Flashing,0x6c6761)
      } else {
        if (shed||hipped) {
          g.quad(P(-a,drip-.116,vf),P(a,drip-.116,vf),P(a,drip-.116,front),P(-a,drip-.116,front),F.Paint,shade(h.trim,.8))
          g.tube(P(-a,drip-.051,front+.025),P(a,drip-.051,front+.025),.036,F.Metal,h.trim,6,true)
        }
        if (!shed) g.tube(P(0,crest,ridgeEnd),P(0,crest,rear),.052,F.Roof,shade(f.shingles,1.15),5,true)
      }
    }
    for(const sign of [-1,1]) {
      const u=sign*hw, e=sign*a
      const back=shed ? rear : side
      const heel=shed ? peak : top
      const valley=shed ? rear : z-(drip-lip)/pitch
      const l=Math.min(e,0), j=Math.max(e,0)
      const ya=l===0?crest:drip, yb=j===0?crest:drip
      if (g.level===0) {
        const foot=P(u,base,vf), head=P(u,top,vf), toe=P(u,heel,back)
        g.tri(foot,sign===1?toe:head,sign===1?head:toe,F.Clapboard,paint,
          sign===1 ? [[0,0],[back-vf,heel-base],[0,top-base]] : [[0,0],[0,top-base],[vf-back,heel-base]])
        if (!shed) {
          const b1=j===0?rear:valley,b2=l===0?rear:valley
          const vl=l===0?Math.hypot(a,crest-drip):0, vr=j===0?Math.hypot(a,crest-drip):0
          const fl=l===0?ridgeEnd:front,fr=j===0?ridgeEnd:front
          g.quad(P(l,ya,fl),P(j,yb,fr),P(j,yb,b1),P(l,ya,b2),F.Roof,f.shingles,
            [[fl,vl],[fr,vr],[b1,vr],[b2,vl]])
        }
      } else if (g.level===1) {
        if (!shed && !hipped) g.quad(P(l,ya-.103,front),P(j,yb-.103,front),P(j,yb,front),P(l,ya,front),F.Paint,h.trim)
        const left=sign===1?front:valley,right=sign===1?valley:front
        const yl=sign===1||!shed?drip:heel, yr=sign===1&&shed?heel:drip
        g.quad(P(e,yl-.103,left),P(e,yr-.103,right),P(e,yr,right),P(e,yl,left),F.Paint,h.trim)
        f.block(offset+u,y,vf,.086,wh-.064,.104,F.Paint,h.trim)
      } else {
        // Return the soffit to the clapboard cheek. Each lap stops at the
        // rising line of step flashing, rather than running through the roof.
        const inner=sign*(hw-.008), out=sign*a
        const y1=drip-.103,y2=(shed?crest:drip)-.103
        g.quad(P(inner,y1,front),P(out,y1,front),P(out,y2,valley),P(inner,y2,valley),F.Paint,shade(h.trim,.84))
        for (let k=1;k<11;k++) {
          const at=y+k*.14
          if (at>top-.18) break
          const far=z-(at-lip-.072)/pitch
          const left=u-.003*sign, right=u+.015*sign
          g.quad(P(left,at+.029,vf),P(right,at,vf),P(right,at,far),P(left,at+.029,far),
            F.Paint,shade(paint,.91))
        }
        // Soldered valley and visible steps where clapboards meet the shingles.
        if (!shed) {
          const ca=P(0,crest+.022,rear), cb=P(e,drip+.022,valley)
          g.quad(ca,cb,P(e+sign*.087,drip+.011,valley),P(sign*.087,crest+.011,rear),F.Flashing,0x625e58)
          if(hipped) g.tube(P(0,crest,ridgeEnd),P(e,drip,front),.041,F.Roof,shade(f.shingles,1.09),5,true)
          else g.quad(P(l,ya-.103,vf),P(j,yb-.103,vf),P(j,yb-.103,front),P(l,ya-.103,front),F.Paint,shade(h.trim,.82))
        }
        f.patch(offset+u+sign*.046,back,vf,.135,.021,F.Flashing,0x7c7972)
        const count=Math.min(14,Math.ceil((vf-back)/.205))
        for(let i=0;i<count;i++) {
          const start=back+(vf-back)*i/count, end=back+(vf-back)*(i+1)/count
          const height=Math.min(f.at(start)+.068,top-.02+(shed ? lift*(vf-start)/(vf-back) : 0))
          const x=u+sign*(.011+i*.00065)
          if(height>f.at(start)+.006) g.quad(P(x,f.at(start),start),P(x,f.at(end),end),
            P(x,height,end),P(x,height,start),F.Flashing,i%2?0x74706b:0x666462)
        }
      }
    }
  }
  return true
}
