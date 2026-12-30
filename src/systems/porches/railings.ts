import { Finish as F, type Point } from '../homes/contract'
import type { Joinery } from './joinery'
import { ground, shade, sides } from './plan'

function newel(m: Joinery, x: number, z: number, bottom: number, top: number) {
  const { iron, rail, dark, style, cream } = m.plan
  const mat = iron ? F.Metal : F.Paint, color = iron ? dark : rail
  if (m.g.level === 1) {
    m.shaft(x,z,bottom,top,iron ? .034 : .098,mat,color)
    return
  }
  const base = iron ? .074 : .126
  m.box(x,bottom+.018,z,base,.036,base,mat,shade(color,.8))
  if (iron) {
    m.box(x,top-.006,z,.044,.018,.044,mat,color)
    return
  }
  m.box(x,top-.038,z,.124,.055,.124,F.Paint,shade(rail,.92))
  m.box(x,top-.006,z,.143,.027,.143,F.Paint,rail)
  const w = .069
  for (const s of sides) {
    const apex:Point = [x,top+.044,z]
    m.tri([x-s*w,top+.007,z+s*w],[x+s*w,top+.007,z+s*w],apex,F.Paint,rail)
    m.tri([x+s*w,top+.007,z+s*w],[x+s*w,top+.007,z-s*w],apex,F.Paint,rail)
  }
  if (style === 'victorian') {
    m.tube([x,top+.039,z],[x,top+.084,z],.022,F.Paint,cream,7,false,.049)
    m.tube([x,top+.084,z],[x,top+.135,z],.049,F.Paint,cream,7,false,.008)
  }
}

/** Handrail and shoe run parallel, pickets remain plumb along the rake. */
function panel(m: Joinery, a: Point, b: Point) {
  const { style, iron, rail, dark, timber, stained, h } = m.plan
  const length = Math.hypot(a[0]-b[0],a[2]-b[2])
  if (length < .13) return
  const mat = iron ? F.Metal : F.Paint, color = iron ? dark : rail
  const position = (t: number, dy: number): Point =>
    [a[0]+t*(b[0]-a[0]), a[1]+t*(b[1]-a[1])+dy, a[2]+t*(b[2]-a[2])]
  const member = (height: number, w: number, thick: number, f: F, c: number) =>
    m.beam(position(0,height),position(1,height),w,thick,f,c)
  if (m.g.level === 1) {
    member(.876,iron ? .041 : .084,iron ? .024 : .068,mat,color)
    member(.123,iron ? .023 : .053,iron ? .024 : .063,mat,color)
  } else if (!iron) {
    member(.915,.103,.025,stained ? F.Wood : F.Paint,stained ? timber : shade(rail,1.035))
    member(.841,.061,.024,F.Paint,shade(rail,.82))
    if (style === 'prairie') member(.693,.047,.041,F.Paint,rail)
  } else {
    member(.73,.022,.017,F.Metal,color)
    member(.889,.038,.009,F.Shiny,shade(color,1.32))
  }
  // Place the exact same posts in both views. At medium range only the
  // fourths are drawn, leaving the other openings for the near pass to fill.
  const spacing = length > 6 ? .168 : iron ? .13 : style === 'craftsman' ? .15 : .137
  const n = Math.ceil(length/spacing)
  for (let i = 1; i < n; ++i) {
    if ((i % 4 === 2) !== (m.g.level === 1)) continue
    const [x,y,z] = position(i/n,0)
    const w = iron ? .015 : style === 'craftsman' ? .059 : style === 'prairie' ? .038 : .034
    if (style === 'victorian' && i%4 === 1 && length < 4) {
      // Turned maple spindle with square mortised ends and two beads.
      m.shaft(x,z,y+.134,y+.276,.046,mat,color)
      m.tube([x,y+.266,z],[x,y+.408,z],.017,mat,color,6,false,.035)
      m.tube([x,y+.408,z],[x,y+.697,z],.035,mat,color,6,false,.014)
      m.shaft(x,z,y+.69,y+.867,.043,mat,color)
    } else {
      m.shaft(x,z,y+.131,y+.871,w,mat,color)
      if (m.g.level === 2 && iron && i % 4 === 0 && (h.seed&1)) {
        for (const dir of sides) {
          m.tube([x,y+.436,z],[x,y+.436+dir*.073,z],.028,F.Metal,shade(color,1.26),4,false,.009)
        }
      }
    }
  }
}

export function rails(m: Joinery) {
  const { canopy, half, floor, depth, treads, run, riser, guard, axis, line, posts,
    inner, iron, masonry, base, baseColor, timber } = m.plan
  if (m.g.level === 0 || !guard || depth < .35) return
  const covered = canopy !== 'open'
  const corner = covered ? axis : half-.057
  const z = covered ? line : depth-.068
  for (const s of sides) {
    const x = s*corner
    const stair = s*.854
    const wide = corner > 1.259
    const y = floor-.011
    const lead = depth-.061
    const descending = run > .306 && treads >= 2
    // The side rail returns to a pilaster clear of the window trim.
    const anchor = Math.min(z*.47,.151)
    newel(m,x,anchor,y,floor+.94)
    panel(m,[x,floor,anchor],[x,floor,z])
    if (!covered) newel(m,x,z,y,floor+.927)
    if (wide) {
      const end = posts > 1 ? s*inner : stair
      panel(m,[x,floor,z],[end,floor,z])
      if (posts === 1) {
        newel(m,stair,z,y,floor+.966)
      } else if (descending) {
        // A short level return connects the stair rail to the inner pier.
        m.beam([end,floor+.876,z],[stair,floor+.876,lead],.073,.063,iron ? F.Metal : F.Paint,
          iron ? m.plan.dark : m.plan.rail)
      }
    } else if (descending) {
      m.beam([x,floor+.876,z],[stair,floor+.876,lead],.073,.062,iron ? F.Metal : F.Paint,
        iron ? m.plan.dark : m.plan.rail)
    }
    if (!descending) continue
    const top = wide && posts === 1 ? z : lead
    const low = floor-treads*riser, last = depth+run-.042
    panel(m,[stair,floor,top],[stair,low,last])
    newel(m,stair,last,ground,low+.946)
    if (m.g.level === 2) {
      if (!iron) {
        m.beam([s*.79,floor-.086,depth-.035],[s*.79,low-.096,last],.061,.144,
          masonry ? base : F.Wood,masonry ? baseColor : timber,true)
      }
      // Expanded footing at grade hides the last tread/stringer joint.
      m.box(stair,ground+.037,last,iron ? .099 : .147,.074,iron ? .099 : .149,F.Concrete,m.plan.stone)
    }
  }
}
