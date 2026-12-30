import {faces} from '../cap/face'
import {surveyRoof} from '../cap'
import {design} from '../shell/design'
import {Finish as F,type Home,type Builder} from './contract'

// Beyond the detailed blocks each storey keeps its original geometry,
// wall finish and opening schedule. The thin hardware and the insides of
// the reveals would often cover less than one pixel combined at this range.
// These pieces use the same sections as their close counterparts.
export function rowHouse(g:Builder,h:Home){
  const house=design(h)
  const sides=faces(g,h)
  for(const f of sides){
    const e=house.elevations[f.dir]
    const {d,w,lip,x,z,end,stop}=f
    for(let i=0;i<e.floors.length;i++){
      const s=e.floors[i]
      const top=i===e.floors.length-1?lip:s.top
      const bottom=i===0?.06:s.y
      g.quad(f.p(-w,bottom,d),f.p(w,bottom,d),f.p(w,top,d),f.p(-w,top,d),
        s.wall,s.paint,[[-w,bottom],[w,bottom],[w,top],[-w,top]])
      for(const o of s.openings){
        const v=d+.066
        const window=o.kind==='window'
        g.quad(f.p(o.l,o.b,v),f.p(o.r,o.b,v),f.p(o.r,o.t,v),f.p(o.l,o.t,v),
          window?F.Glass:F.Paint,window?0x94a2ae:o.kind==='garage'?h.trim:h.accent,[[0,0],[1,0],[1,1],[0,1]])
      }
    }
    if(!f.sloped) {
      g.tri(f.p(-x,lip,d),f.p(x,lip,d),f.p(0,h.ridge,d),h.wall,h.paint)
    } else {
      const dist=f.run*Math.hypot(1,f.pitch)
      if(end===0)g.tri(f.s(-x,z),f.s(x,z),f.s(0,stop),F.Roof,f.shingles,[[-x,0],[x,0],[0,dist]])
      else g.quad(f.s(-x,z),f.s(x,z),f.s(end,stop),f.s(-end,stop),F.Roof,f.shingles,
        [[-x,0],[x,0],[end,dist],[-end,dist]])
    }
  }
  surveyRoof(sides)
}
