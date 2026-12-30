import type { Builder, Home } from '../homes/contract'
import { faces, type Face } from './face'
import { gable } from './attic'
import { profile } from './cross'
import { slope } from './courses'
import { gutter } from './drainage'
import { exhausts, mechanical, rooflights } from './mechanical'

function features(sides:Face[],survey:boolean) {
  const h=sides[0].h
  if(survey && h.garage) return
  const side=h.roof==='gable' || (h.roof==='hip' && h.d>h.w*1.16 && (h.seed&1)===1)
  const front=side ? (h.drive===-1 || (!h.drive && (h.seed&2)) ? 3 : 1) : 0
  const back=sides[(front+2)%4]
  const kind=profile(sides[front],back,survey)
  // A full cross ridge or a bank of dormers already reads clearly in the
  // distance. Keep stacks in the survey on plain and single-gable roofs.
  if(survey && kind!==0) return
  mechanical(back,kind==='dormer'?0:kind,survey)
  if (!survey && h.roof==='hip' && !h.garage) {
    const flank=sides[(front+((h.seed&4)?1:3))%4]
    if ((h.seed>>>16)%10>=3) rooflights(flank)
    else exhausts(flank)
  }
}

/** Extra silhouettes only. Pass the four faces already used by rowHouse. */
export function surveyRoof(sides:Face[]):void {
  features(sides,true)
}

/** The house assembler calls this independently for each additive level. */
export default function build(g:Builder,h:Home):void {
  const sides=faces(g,h)
  for(const f of sides) {
    if (!f.sloped) {
      gable(f)
      continue
    }
    slope(f)
    gutter(f, f.dir%2===(h.roof==='gable'?1:0))
  }
  features(sides,false)
}
