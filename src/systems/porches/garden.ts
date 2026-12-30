import { rng } from '../../core/math'
import { Finish as F, type Point } from '../homes/contract'
import type { Joinery } from './joinery'
import { shade, sides } from './plan'

function planters(m: Joinery, x: number, z: number, scale: number) {
  const { h, floor: y } = m.plan
  const r = rng(h.seed ^ (x > 0 ? 0x73966 : 0x75f1))
  const clay = [0xac6043,0xb86e52,0x8a533a,0x475558,0x756854][h.seed%5]
  const stack = (a: number, b: number, lower: number, upper: number, color: number, caps = false) => {
    m.tube([x,y+a*scale,z],[x,y+b*scale,z],lower*scale,F.Stucco,color,12,caps,upper*scale)
  }
  stack(.001,.044,.143,.15,shade(clay,.67),true)
  stack(.035,.323,.113,.177,clay)
  stack(.281,.299,.178,.182,shade(clay,.76))
  stack(.299,.345,.19,.192,shade(clay,1.1),true)
  stack(.345,.351,.163,.166,0x372c23,true)
  const point = (a: number, radius: number, height: number, offset=0): Point => [
    x+scale*(Math.cos(a)*radius-Math.sin(a)*offset),
    y+height*scale,
    z+scale*(Math.sin(a)*radius+Math.cos(a)*offset),
  ]
  // Fold each blade along its vein, with a second section that droops
  // past the rim. Outer leaves are darker and longer than the inner whorl.
  const leaves = [0x324322,0x415d37,0x507040,0x56703c,0x64823e]
  for (let i=0; i<24; ++i) {
    const angle = i*2.39996+r()*.42, t = i/24
    const reach = .314-.153*t+r()*.042
    const bend = .414+.195*t+r()*.07
    const width = .024+r()*.052
    const a = point(angle,.052,.339)
    const l = point(angle,reach*.63,bend,-width)
    const v = point(angle,reach*.61,bend+.025)
    const b = point(angle,reach,bend-.14+.211*t)
    const u = point(angle,reach*.61,bend,width)
    const c = leaves[Math.floor(r()*leaves.length)]
    m.tri(a,v,l,F.Paint,shade(c,.72))
    m.tri(a,u,v,F.Paint,shade(c,.88))
    m.tri(l,v,b,F.Paint,c)
    m.tri(v,u,b,F.Paint,shade(c,1.18))
  }
  if (h.seed%4 === 0) return
  const bloom = [0xbe5962,0xad3438,0xf6e5cc,0xd78889,0xab7fa1][(h.seed>>>2)%5]
  for (let i=0; i<6; ++i) {
    const a = i*2.4, height = .541+r()*.216, reach = .05+r()*.145
    const crown = point(a,reach,height)
    m.tube(point(a,.045,.355),crown,.0055,F.Paint,0x485d28,4)
    for (let j=0; j<5; ++j) {
      const b = j*1.25664+a, radius = .033+.035*r()
      const edge = (turn: number, length: number, lift: number): Point => [
        crown[0]+Math.cos(b+turn)*radius*length,crown[1]+lift,crown[2]+Math.sin(b+turn)*radius*length,
      ]
      m.quad(crown,edge(.71,.65,.017),edge(.27,1,.021),edge(-.36,.89,.01),F.Paint,shade(bloom,.78+r()*.31))
    }
  }
}

// Concentric superellipses give cloth a soft rolled edge. The small
// central indentation catches the shadow of the covered button.
function cushion(m: Joinery, x: number, y: number, z: number, color: number, lean: number) {
  const ring: Point[][] = []
  const shape = (n: number) => Math.sign(n)*Math.abs(n)**.46
  const point = (u: number, v: number, n: number): Point => lean
    ? [x+u-v*lean, y+v+u*lean+n*.21, z+n-.21*v]
    : [x+u, y+n, z-v]
  const w = lean ? .203 : .263, d = lean ? .194 : .246, pad = lean ? .091 : .057
  const slices = 16
  for (const [size,h] of [[.874,-.787],[1,-.077],[1.01,.045],[.897,.723],[.31,1]]) {
    const row: Point[] = []
    for (let i=0; i<slices; ++i) {
      const a = ((i+.5)/slices)*Math.PI*2
      row.push(point(w*size*shape(Math.cos(a)),d*size*shape(Math.sin(a)),pad*h))
    }
    ring.push(row)
  }
  const center = point(0,0,pad*.7), bottom = point(0,0,-pad*.84)
  for (let i=0; i<slices; ++i) {
    const k = (i+1)%slices
    for (let j=1; j<ring.length; ++j) {
      const prev = ring[j-1], next = ring[j]
      m.quad(prev[i],prev[k],next[k],next[i],F.Stucco,j === 2 ? shade(color,1.28) : color)
    }
    m.tri(ring[4][i],ring[4][k],center,F.Stucco,color)
    m.tri(ring[0][k],ring[0][i],bottom,F.Stucco,color)
  }
  m.tube(center,point(0,0,pad*.821),.016,F.Rubber,shade(color,.91),8,true)
}

/** Small bentwood armchair with splayed legs, an upholstered seat and
 * slender curved reeds that fan toward the outside of the back rail. */
function chair(m: Joinery, x: number, z: number) {
  const { floor: y, h } = m.plan
  const cane = 0x916b43, cord = 0x6c4a32
  const seat = [0x8d4635,0xcdc09b,0x6e8381,0xaaa285][h.seed%4]
  for (const s of sides) {
    for (const k of sides) {
      m.tube([x+s*.269,y,z+k*.246],[x+s*.226,y+.452,z+k*.201],.023,F.Wood,cane,7)
    }
    m.tube([x+s*.244,y+.412,z+.195],[x+s*.294,y+.656,z+.212],.019,F.Wood,cane,7)
    m.tube([x+s*.294,y+.65,z+.247],[x+s*.299,y+.708,z-.15],.026,F.Wood,cane,8,true)
    m.tube([x+s*.254,y+.41,z-.157],[x+s*.319,y+.95,z-.205],.024,F.Wood,cane,7)
    m.box(x+s*.231,y+.394,z,.06,.063,.447,F.Wood,cord)
  }
  m.box(x,y+.411,z,.535,.072,.498,F.Wood,cane)
  cushion(m,x,y+.483,z,seat,0)
  for (let j=0; j<13; ++j) {
    const t = j/6-1
    const curve = (t: number): Point => [x+.319*t,y+1.035-.083*t*t,z-.329+.127*t*t]
    m.tube([x+t*.226,y+.43,z-.193],curve(t),.012,F.Wood,j%2 ? cane : cord,5)
    if (j) m.tube(curve(t-1/6),curve(t),.023,F.Wood,cane,7)
  }
}

function swing(m: Joinery, x: number, z: number, w: number) {
  const { floor: y, spring, h } = m.plan
  const paint = h.seed & 1 ? h.trim : h.accent
  for (const s of sides) {
    const edge = x+s*w*.5
    m.box(edge,y+.417,z,.054,.078,.534,F.Paint,paint)
    m.box(edge,y+.543,z+.196,.048,.254,.052,F.Paint,paint)
    m.box(edge,y+.676,z,.091,.042,.552,F.Paint,shade(paint,1.05))
    const hanger: Point = [edge+s*.029,y+1.14,z]
    const top: Point = [edge+s*.029,spring-.083,z]
    m.tube(hanger,top,.009,F.Metal,0x3b3934,6)
    m.box(top[0],top[1]-.019,z,.097,.034,.144,F.Metal,0x443f34)
    m.tube([top[0],top[1]-.044,z],top,.026,F.Metal,0x554d41,7,true)
    m.tube(hanger,[hanger[0],hanger[1]+.064,z],.015,F.Shiny,0xb3955c,8,true)
    for (const k of sides) {
      m.tube([hanger[0],y+.438,z+k*.211],hanger,.008,F.Metal,0x5a5853,6)
      m.tube([edge,y+.438,z+k*.211],[edge+s*.043,y+.438,z+k*.211],.018,F.Shiny,0x9a8561,6,true)
    }
  }
  // Individual slats expose light between the seat and the seat rails.
  for (let i=0; i<7; ++i) m.box(x,y+.453,z+(i-3)*.069,w-.025,.032,.062,F.Paint,paint)
  for (const t of [.502,.945]) m.box(x,y+t,z-.233-(t-.45)*.254,w+.062,.066,.055,F.Paint,paint)
  const count = Math.ceil(w/.089)
  for (let i=0; i<count; ++i) {
    const u = x+((i+.5)/count-.5)*w
    const lift = .096*(1-(2*(u-x)/w)**2)
    m.beam([u,y+.447,z-.193],[u,y+.96+lift,z-.33],w/count-.011,.027,F.Paint,paint,true)
  }
  const color = [0xa25137,0xc39954,0x4e746e,0x3c5763,0x943b36][h.seed%5]
  cushion(m,x+.5*w-.305,y+.681,z-.139,color,-.14)
  if ((h.seed&2) && w > 1.355) cushion(m,x-.5*w+.295,y+.682,z-.123,0xd2bb95,.155)
}

export function furnishings(m: Joinery) {
  if (m.g.level !== 2) return
  const { half, axis, depth, h, canopy } = m.plan
  if (depth < .77 || half < 1.293) return
  const random = rng(h.seed ^ 0xe73dce9)
  const side = random() < .5 ? -1 : 1
  const space = axis-.97
  const seat = depth > 1.214 && space > .92 && random() < .72
  const middle = Math.min(2.64,.873+space*.5)
  if (seat) {
    const z = depth*.461
    if (canopy !== 'open' && depth > 1.43 && space > 1.68 && random() < .64) {
      swing(m,side*middle,z,Math.min(1.63,space-.366))
    } else {
      chair(m,side*middle,z)
    }
  }
  if (random() < .19) return
  const scale = Math.min(1.16,(axis-.854)*1.32,(depth-.285)*1.32,.83+random()*.33)
  if (scale < .542) return
  const x = Math.min(1.552,(axis+.812)*.5)
  planters(m,-side*x,Math.min(.738,depth*.48),scale)
  if (!seat && random() < .31) planters(m,side*x,Math.min(.738,depth*.48),.93*scale)
}
