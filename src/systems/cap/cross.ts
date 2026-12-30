import { rng } from '../../core/math'
import { Finish as F } from '../homes/contract'
import { dormers, sash } from './attic'
import { type Face, shade } from './face'
import { exhausts, rooflights } from './mechanical'

/**
 * A secondary gable sprung from the same eave as the main roof. The two
 * valley lines run from the ends of the bargeboard to the common apex.
 * Because all pitches are planar, fitting those three points also fits the
 * complete footprint, even on a narrowing hip.
 */
function wing(f:Face,u:number,half:number,reach:number,survey:boolean) {
  const {g,h,lip,z,trim,shingles}=f
  const rear=z-reach, peak=f.at(rear), pitch=(peak-lip)/half
  const fly=Math.max(.19,f.edge)
  const wall=z-fly
  const bottom=f.at(wall)-.018
  const span=(peak-bottom)/pitch
  const slopeLength=Math.hypot(half,peak-lip)
  const siding=h.wall===F.Brick || h.wall===F.Shake ? F.Shake : F.Clapboard
  const paint=h.wall===F.Brick ? shade(trim,.83) : h.paint
  const c=shade(shingles,((h.seed>>>11)&1)?1.066:.921)
  if (g.level===0) {
    const ridge=f.p(u,peak,z), tie=f.s(u,rear)
    g.tri(f.p(u-half,lip,z),ridge,tie,F.Roof,c,[[0,0],[0,slopeLength],[-reach,slopeLength]])
    g.tri(ridge,f.p(u+half,lip,z),tie,F.Roof,c,[[0,slopeLength],[0,0],[reach,slopeLength]])
    g.tri(f.p(u-span,bottom,wall),f.p(u+span,bottom,wall),f.p(u,peak,wall),siding,paint,
      [[-span,bottom],[span,bottom],[0,peak]])
  }
  if(survey) return
  const base=bottom+.173
  const paired=span>2.1 && peak-base-pitch>1.046 && (h.seed&8)!==0
  const ww=paired?.808:Math.min(1.085,span*.56)
  const clear=peak-base-pitch*(paired?ww+.115:ww*.5+.076)-.264
  if(clear>.336) {
    if(paired) for(const sign of [-1,1])
      sash(f,u+sign*(ww+.04)*.5,base,wall,ww,Math.min(1.215,clear),false)
    else sash(f,u,base,wall,ww,Math.min(1.17,clear),clear<.834)
  }
  for (const sign of [-1,1]) {
    const toe=u+half*sign, l=Math.min(u,toe), r=Math.max(u,toe)
    const a=sign===1?peak:lip,b=sign===1?lip:peak
    if (g.level===0) {
      // A chalked fly rafter against a dark roof, visible from the air.
      g.quad(f.p(l,a-.142,z+.019),f.p(r,b-.142,z+.019),
        f.p(r,b,z+.019),f.p(l,a,z+.019),F.Paint,trim)
    } else if (g.level===1) {
      // Ridge tiles and continuous zinc valley pan. The outer lip follows
      // the main pitch, the upstand follows the transverse pitch.
      const rim=u+sign*.17, fade=rear+.17*pitch/f.pitch
      g.quad(f.p(u,peak+.059,z+.024),f.p(rim,peak-.17*pitch+.018,z+.024),
        f.s(rim,fade,.018),f.s(u,rear,.059),F.Roof,shade(c,1.18))
      const width=.102*Math.hypot(half,reach)/reach
      g.quad(f.s(toe,z,.035),f.s(toe+sign*width,z,.015),
        f.s(u+sign*width,rear,.015),f.s(u,rear,.035),F.Flashing,0x686660)
      g.quad(f.p(l,a-.142,wall),f.p(r,b-.142,wall),
        f.p(r,b-.142,z+.019),f.p(l,a-.142,z+.019),F.Paint,shade(trim,.79))
      g.quad(f.p(l,a-.032,z+.028),f.p(r,b-.032,z+.028),
        f.p(r,b+.008,z+.039),f.p(l,a+.008,z+.039),F.Flashing,shade(c,.78))
    } else {
      const n=Math.ceil(reach/.379)
      for(let i=1;i<n;i++) {
        const v=z-reach*i/n, y=peak-.16*pitch
        if (y<f.at(v-.042)) break
        g.quad(f.p(u,peak+.063,v),f.p(u+.16*sign,y+.027,v),
          f.p(u+.16*sign,y+.036,v-.042),f.p(u,peak+.076,v-.042),F.Roof,shade(c,.76))
      }
      g.quad(f.p(l,a-.119,z+.033),f.p(r,b-.119,z+.033),
        f.p(r,b-.085,z+.041),f.p(l,a-.085,z+.041),F.Paint,shade(trim,.88))
    }
  }
  if(g.level===1) {
    f.panel(u,bottom+.033,wall+.037,2*span-.27,.092,F.Paint,trim)
    f.patch(u,wall-.01,wall+.106,2*span+.046,.024,F.Flashing,0x565552)
  }
}

/**
 * Return the free half of the opposite slope for the service stack on a
 * through gable. Zero means that whole slope is free. Both roof extensions
 * share the seed and center in house space, independent of streaming order.
 */
export function profile(f:Face,opposite:Face,survey=false):number|'dormer' {
  const {h,x,run,lip}=f
  if (h.garage) return 0
  const r=rng(h.seed^0x61b490ab)
  const rise=h.ridge-lip
  const broad=x>=3.46 && run>=2.83 && rise>=1.246
  if (dormers(f,survey)) return 'dormer'
  if (!broad || r()>.724) {
    if (!survey && ((h.seed&8) || !rooflights(f))) exhausts(f)
    return 0
  }
  const through=h.roof!=='hip' && x>5.85 && rise>1.43 && r()<.444
  const sign=r()<.5?-1:1
  const reach=through ? run : run*(.717+.19*r())
  const free=f.span(f.z-reach)-.26
  const limit=through ? .394*x : Math.min(.734*x,x-.415)
  const half=Math.min(limit,4.05,reach*f.pitch*(1.23+.77*r()))
  if (half<1.54||free<0) {
    if(!survey) exhausts(f)
    return 0
  }
  const offset=through ? x*(.45+.063*r()) :
    Math.min(free,x-half-.345)*(r()<.34?0:.57+.37*r())
  wing(f,sign*offset,half,reach,survey)
  if (!through) return 0
  wing(opposite,-sign*offset,half,reach,survey)
  return sign
}
