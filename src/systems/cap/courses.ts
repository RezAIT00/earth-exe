import { rng } from '../../core/math'
import { Finish as F } from '../homes/contract'
import { type Face, shade } from './face'

/** Draw each course along its own eave. Projecting all four sides onto XZ
 * would run the shingle tabs vertically on two sides of every hip. */
export function slope(f:Face) {
  const {g,h,x,z,w,d,lip,end,stop,pitch,shingles,trim}=f
  const m=Math.hypot(1,pitch)
  const y=h.eave
  if (g.level===0) {
    const v=(z-stop)*m
    // The bottom courses accumulate more moisture. Split the actual plane
    // along a course boundary, with matching UVs and no coplanar decals.
    const age=(h.seed>>>17)&7
    const band=age>1&&!h.garage ? (2+age%4)*.156 : 0
    const row=z-band/m,half=f.span(row)
    if (band) g.quad(f.s(-x,z),f.s(x,z),f.s(half,row),f.s(-half,row),
      F.Roof,shade(shingles,.887+age*.008),[[-x,0],[x,0],[half,band],[-half,band]])
    if (end) g.quad(f.s(-half,row),f.s(half,row),f.s(end,stop),f.s(-end,stop),
      F.Roof,shingles,[[-half,band],[half,band],[end,v],[-end,v]])
    else g.tri(f.s(-half,row),f.s(half,row),f.s(0,stop),F.Roof,shingles,[[-half,band],[half,band],[0,v]])
    f.panel(0,y,z,2*x,lip-y,F.Paint,trim)
    const outer=h.garage&&h.roof!=='hip'?w:x
    const inner=h.roof==='hip'?w:outer
    g.quad(f.p(-inner,y,d),f.p(inner,y,d),f.p(outer,y,z),f.p(-outer,y,z),F.Paint,shade(trim,.86))
  } else if (g.level===1) {
    f.panel(0,lip-.041,z+.008,2*x,.047,F.Flashing,shade(shingles,.72))
    g.quad(f.p(-x,lip+.006,z+.033),f.p(x,lip+.006,z+.033),f.s(x,z,.009),f.s(-x,z,.009),
      F.Roof,shingles,[[-x,-.033],[x,-.033],[x,0],[-x,0]])
    // Shadow under the drip edge.
    f.panel(0,y+.016,z+.005,2*x,.042,F.Paint,shade(trim,.8))
  } else {
    // The first two exposed shingle butts kick up off the starter strip.
    // Vary the width of individual laminated tabs, including repaired ones.
    const random=rng(h.seed ^ Math.imul(0x66fe097,f.dir+1))
    for (let row=0;row<2;row++) {
      const v=z-(.158+row*.156)/m
      const back=v-.127/m
      const span=f.span(back)-.042
      const count=Math.min(row?13:21,Math.floor(span*2/.5))
      const step=span*2/count
      for(let j=0;j<count;j++) {
        const a=-span+(j+.021)*step, b=a+step*(.72+.25*random())
        const height=.009+.006*random()
        const tint=shade(shingles,.87+random()*.17)
        g.quad(f.s(a,v,height),f.s(b,v,height),f.s(b,back,.003),f.s(a,back,.003),
          F.Roof,tint,[[a,(z-v)*m],[b,(z-v)*m],[b,(z-back)*m],[a,(z-back)*m]])
        if (!row) g.quad(f.s(a,v,.001),f.s(b,v,.001),f.s(b,v,height),f.s(a,v,height),F.Rubber,shade(tint,.62))
      }
    }
  }
  if (end) ridge(f)
  if (h.roof==='hip') for(const sign of [-1,1]) hipCap(f,sign)
}

function ridge(f:Face) {
  const {g,end,shingles}=f
  const dark=shade(shingles,.73)
  // Both slopes run to the same folded ridge, meeting without end gaps.
  if (g.level===0)
    g.quad(f.s(-end,.163,.009),f.s(end,.163,.009),f.s(end,0,.053),f.s(-end,0,.053),F.Roof,shade(shingles,1.16))
  if (g.level===1) {
    g.quad(f.s(-end,.163),f.s(end,.163),f.s(end,.163,.015),f.s(-end,.163,.015),F.Rubber,dark)
    for (const i of [-1,1])
      g.tri(f.s(i*end,0),f.s(i*end,.163,.009),f.s(i*end,0,.053),F.Flashing,dark)
  }
  if (g.level===2) {
    const count=Math.min(60,Math.ceil(end*2/.314))
    for(let j=1;j<count;j++) {
      const p=-end+2*end*j/count
      g.quad(f.s(p,.163,.016),f.s(p+.037,.163,.025),f.s(p+.037,0,.071),f.s(p,0,.058),
        F.Roof,j%3?dark:shade(shingles,.89))
    }
  }
}

function hipCap(f:Face,sign:number) {
  const {g,h,end,x,z,stop,run}=f
  const width=.138*Math.hypot(x-end,run)/run
  const right=sign>0
  // One half of the folded hip on each adjoining slope. The upper tips of
  // the two caps on a triangular end converge to a single ridge endpoint.
  const P=(t:number,inset:boolean,extra:number)=>{
    const w=x+(end-x)*t, offset=inset?Math.min(width,w):0
    return f.s(sign*(w-offset),z+(stop-z)*t,(inset?.014:.053)+extra)
  }
  const tint=shade(f.shingles,1.14)
  if (g.level===0) {
    const t=end ? 1 : 1-width/x
    g.quad(P(0,right,0),P(0,!right,0),P(t,!right,0),P(t,right,0),F.Roof,tint)
    if (!end) g.tri(P(t,right,0),P(t,!right,0),P(1,false,0),F.Roof,tint)
  } else if (g.level===2) {
    const n=Math.min(24,Math.ceil(Math.hypot(x-end,run,h.ridge-f.lip)/.4))
    for(let j=1;j<n;j++) {
      const a=j/n,b=(j+.084)/n
      if(!end && b>=1-width/x) break
      g.quad(P(a,right,.005),P(a,!right,.005),P(b,!right,.016),P(b,right,.016),F.Roof,shade(f.shingles,.76))
    }
  }
}
