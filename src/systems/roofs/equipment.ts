import { clamp } from '../../core/math'
import { Tile } from './atlas'
import { Builder, Shape } from './parts'
import { catwalk } from './access'

const charcoal = 0x454947, zinc = 0xa7aba8, aluminium = 0xcacbc2

/** Packaged heat recovery unit with two parallel louver banks feeding an
 * insulated supply duct. Used only where there is ample service clearance. */
export function airHouse(p: Builder, x: number, z: number, length: number, depth: number, color: number) {
  const w=Math.min(length-.85,22), d=Math.min(depth-.85,6.7)
  const h=d>4.4 ? 3.63 : 2.74
  const front=z+d*.5
  p.part(0, Shape.Mass, color, x,0,z,w,h,d,Tile.Zinc,Tile.Screen)
  p.part(0, Shape.Flat, 0x23221f, x,.021,z,w+1.37,1,d+1.53)
  p.part(1, Shape.Mass, 0x666965, x,0,z,w+.17,.49,d+.16,Tile.Coping)
  p.part(1, Shape.Steel, aluminium, x,h-.08,z,w+.23,.19,d+.22,Tile.Zinc)
  const n=Math.min(4,Math.floor(w/3.93)), step=w/n
  for(let i=0;i<n;i++) {
    const at=x+step*(i-(n-1)*.5)
    p.part(1, Shape.Mass, 0x707875, at,h,z,step*.72,1.32,d*.65,Tile.Zinc,Tile.Louver)
    p.part(2, Shape.Steel, zinc, at,h+1.27,z,step*.73,.18,d*.67,Tile.Coping)
    for(const side of [-1,1]) {
      const wall=z+side*d*.5
      p.part(2, Shape.Steel, 0x767f7e, at,h*.36,wall,step*.73,h*.47,.13,Tile.Zinc,Tile.Louver)
      p.part(2, Shape.Steel, zinc, at-step*.46,.43,wall,.14,h-.45,.26)
      p.part(3, Shape.Steel, aluminium, at,h*.83,wall+side*.16,step*.76,.13,.39)
    }
  }
  p.part(1, Shape.Mass, 0x969b96, x,0,front+.56,w*.71,.91,1.13,Tile.Zinc,Tile.Casing)
  p.part(1, Shape.Flat, 0x201f1b, x,.019,front+.63,w*.72+.89,1,1.78)
  for(const side of [-1,1]) {
    const at=x+side*w*.332
    p.part(1, Shape.Mass, zinc, at,0,front+.49,1.09,1.74,1.26,Tile.Zinc,Tile.Casing)
    p.part(2, Shape.Steel, 0x636965, at,1.32,front+.52,1.16,.12,1.36)
  }
  for(let j=2;j<w*.71-1;j+=2.13)
    p.part(2, Shape.Steel, 0x777b79, x-w*.355+j,0,front+.56,.091,.981,1.21)
}

/** Compact air handlers sharing an insulated plenum with a downturned end. */
export function plant(p: Builder, x: number, z: number, w: number, d: number, large: boolean, color: number,
                      middleAisle = false, skyline = false) {
  if (w < 1.15 || d < 1.15) return
  const count = clamp(Math.floor(w / 3.05), 1, large ? 4 : 2)
  const span = Math.min(w / count, 3.52)
  const ducts = d >= 3.6
  const unit = Math.min(span - .22, d - (ducts ? 1.49 : .12), large ? 2.66 : 1.74)
  const height = unit * (large ? .89 : .61), center = z - (ducts ? .7 : 0)
  const trunk = center + unit / 2 + 1
  const width = unit + (count-1)*span
  // The fan lids on a 10-14 metre bank still read from across the river.
  // Keep only the housings and their contact patch at skyline distances.
  const housing = skyline ? 0 : 1
  if (skyline)
    p.part(0, Shape.Flat, 0x201f1a, x, .015, center, width+1.16, 1, unit+1.25)
  if (large && count >= 3 && (d > 6.8 || middleAisle))
    catwalk(p,x,center-unit*.5-.65,width)
  if (large && count > 1) {
    // The fan cells belong to one long evaporative cooler. Connect their
    // water basins and support them on a continuous rolled steel channel.
    p.part(1, Shape.Mass, 0x747975, x, 0, center, width+.17, .39, unit+.19, Tile.Zinc, Tile.Casing)
    p.part(2, Shape.Mass, 0x687171, x, .37, center, width-.16, height-.52, unit-.16, Tile.Zinc, Tile.Casing)
    if (!skyline) p.part(2, Shape.Flat, 0x201f1a, x, .015, center, width+1.16, 1, unit+1.25)
    p.part(3, Shape.Steel, zinc, x, height*.78, center - unit/2, width+.1, .16, .13, Tile.Zinc)
  }
  for (let i = 0; i < count; i++) {
    const at = x + (i - (count - 1) / 2) * span
    p.part(housing, Shape.Mass, color, at, 0, center, unit, height, unit, Tile.Fan, Tile.Louver)
    if (!large || count === 1) {
      if (!skyline) p.part(2, Shape.Flat, 0x241f1c, at, .016, center, unit + 1.13, 1, unit + 1.13)
      p.part(2, Shape.Mass, charcoal, at, 0, center, unit + .11, .18, unit + .11, Tile.Zinc)
    }
    p.part(2, Shape.Mass, aluminium, at, height, center, unit + .056, .084, unit + .056, Tile.Fan)
    const lip = large ? .21 : .126
    p.part(3, Shape.Fan, 0x9a9e99, at, height+.079, center, unit, lip, unit)
    p.part(4, Shape.Rotor, i%2 ? 0xc8cfcd : 0xa4acab, at, height+.096, center, unit, lip*.71, unit, Tile.Rotor)
    p.part(3, Shape.Pipe, zinc, at, height+.083, center, unit*.142, lip*.68, unit*.142)
    p.part(3, Shape.Steel, zinc, at, height+lip*.61+.077, center, unit*.923, .053, .06)
    for (const s of [-1, 1]) {
      p.part(4, Shape.Steel, zinc, at + s*unit*.163, height+lip*.63+.074, center, .042, .046, unit*.854)
      p.part(3, Shape.Steel, aluminium, at + s*(unit*.5-.055), .115, center, .065, height-.063, unit+.044)
    }
    p.part(4, Shape.Steel, 0xbeb9aa, at+unit*.29, height*.39, center+unit*.5, .29, .41, .16, Tile.Casing)
    p.part(4, Shape.Steel, 0xce8d36, at+unit*.29, height*.39+.25, center+unit*.5+.08, .19, .087, .026)
    if (ducts) {
      p.part(2, Shape.Steel, zinc, at, .23, trunk - .58, .54, .49, 1.04, Tile.Zinc, Tile.Casing)
      p.part(3, Shape.Steel, charcoal, at, .19, trunk-.915, .65, .58, .11, Tile.Zinc, Tile.Louver)
    }
  }
  if (ducts) {
    const length = (count - 1) * span + Math.min(unit, 1.84)
    const duct = skyline ? 1 : 2
    p.part(duct, Shape.Steel, aluminium, x, .14, trunk, length, .6, .65, Tile.Zinc, Tile.Casing)
    p.part(duct, Shape.Flat, 0x24201e, x, .017, trunk, length+.68, 1, 1.42)
    p.part(duct, Shape.Mass, zinc, x - length/2 + .32, 0, trunk, .68, .75, .69, Tile.Zinc, Tile.Casing)
    if (count > 1)
      p.part(duct, Shape.Mass, charcoal, x + length/2 - .43, 0, trunk, .18, .17, .7)
    if (p.lastLevel >= 3) {
      // Parallel return and supply lines. Their elbows fall into flashed boots.
      for (const side of [-1,1]) {
        const line = trunk+side*.167, paint = side === 1 ? 0x787f7b : 0x978676
        const start = x-length/2+.43, end = x+length/2-.31
        p.tie(3, paint, start,.935,line,end,.935,line,.135, Shape.Pipe)
        p.part(3, Shape.Pipe, paint, start, .713, line, .145, .27, .145)
        p.part(3, Shape.Pipe, paint, end, .713, line, .145, .27, .145)
      }
      for (let j=1; j<length-1; j+=2.25) {
        const collar = x-length/2+j
        p.part(3, Shape.Steel, 0x777873, collar, .122, trunk, .078, .69, .71)
        p.part(4, Shape.Steel, charcoal, collar, .79, trunk, .085, .094, .56)
        for (const side of [-1,1]) p.tie(4, zinc, collar-.05,.94,trunk+side*.167,collar+.05,.94,trunk+side*.167,.195, Shape.Pipe)
      }
    }
  }
}

/** Side ladder with a hooked return, standoffs and a guarded service landing. */
function roofAccess(p: Builder, x: number, z: number, w: number, d: number, h: number) {
  const steel = 0x7b7c77, post = 0xa09e8e, back = z-d*.5, side = x-w*.5
  const ladder = x-w*.29
  for (const k of [-1,1]) {
    const rail = ladder+k*.29
    p.part(3, Shape.Steel, steel, rail, .01, back-.32, .067,h+1.12,.064)
    p.tie(3, post, rail,h+1.11,back-.32,rail,h+1.11,back+.246,.065)
    p.part(3, Shape.Steel, post, rail, h+.096, back+.25, .064,1.046,.064)
    for (let a=.51; a<h; a+=1.73)
      p.part(4, Shape.Steel, charcoal, rail,a,back-.155,.076,.072,.39)
  }
  for (let y=.34; y<h+.34; y+=.32)
    p.part(3, Shape.Steel, steel, ladder,y,back-.32,.61,.044,.044)

  // Guard the working edge with a toe board, intermediate rail and end posts.
  const run = Math.min(w*.49, 6.7), center = x+w*.185
  p.part(2, Shape.Steel, 0x696e6c, center,h+.093,back+.22,run,.21,.115)
  for (const k of [-.49,0,.49])
    p.part(2, Shape.Steel, steel, center+k*run,h+.24,back+.22,.069,1.04,.069)
  for (const a of [.77,1.24])
    p.part(2, Shape.Steel, post, center,h+a,back+.22,run,.067,.067)

  // Twin feed conduits, clamps, disconnect box and sealed penetration.
  const port = z-d*.195
  p.part(2, Shape.Mass, 0x757775, side-.18,0,port,.54,.31,.82,Tile.Zinc)
  for (const k of [-1,1]) {
    p.part(2, Shape.Pipe, k===1 ? 0xa6a9a1 : 0x828580, side-.19,.28,port+k*.158,.151,h-.63,.151)
    p.tie(3, zinc,side-.19,h-.39,port+k*.158,side+.014,h-.39,port+k*.158,.165,Shape.Pipe)
  }
  p.part(3, Shape.Steel, 0x8b8f88, side-.15,1.1,port,.356,.85,.74,Tile.Zinc,Tile.Casing)
  p.part(4, Shape.Steel, 0xb67f2d, side-.335,1.66,port,.018,.13,.29)
  for (let y = .7; y<h-.57; y+=1.26)
    p.part(3, Shape.Steel, charcoal,side-.148,y,port,.291,.058,.58)
}

/** Elevator machinery room, access door, roof hatch and perimeter drip edge. */
export function bulkhead(p: Builder, x: number, z: number, w: number, d: number, h: number,
                         color: number, old: boolean, glazed: boolean, crown: boolean) {
  const side = old ? Tile.Masonry : glazed || h > 3.7 ? Tile.Screen : Tile.Casing
  p.part(0, Shape.Mass, color, x, 0, z, w, h, d, Tile.Zinc, side)
  p.part(h>=3.5 ? 0 : 1, Shape.Flat, 0x201f1e, x, .018, z, w + 1.73, 1, d + 1.73)
  p.part(1, Shape.Mass, charcoal, x, 0, z, w + .17, .21, d + .17, Tile.Zinc)
  p.part(1, Shape.Steel, zinc, x, h - .08, z, w + .22, .21, d + .22, Tile.Membrane)
  const front = z + d / 2
  const door = x - w / 2 + .95
  p.part(2, Shape.Mass, 0x5c6566, door, .09, front + .04, 1.05, 2.23, .12, Tile.Zinc, Tile.Door)
  p.part(2, Shape.Mass, 0x8b8a83, door, 0, front + .21, 1.24, .13, .46, Tile.Grate)
  p.part(2, Shape.Steel, aluminium, door, 2.41, front + .24, 1.43, .078, .58, Tile.Zinc)
  p.part(2, Shape.Steel, 0xd7c596, door,2.306,front+.252,.47,.11,.106,Tile.Light)
  if (!old && h>3.7) {
    // Recessed intake on the side of a screened machine floor.
    p.part(2, Shape.Steel, 0x757c7c, x+w*.5,h*.23,z,.162,h*.54,d*.67,Tile.Zinc,Tile.Louver)
    p.part(2, Shape.Steel, 0xb6b7ad, x+w*.5+.043,h*.76,z,.319,.135,d*.71)
    for (const s of [-1,1])
      p.part(3, Shape.Mass, 0x818988, x+w*.5-.036,0,z+s*d*.478,.17,h-.06,.16)
  }
  if (w > 3.8 && d > 2.8) roofAccess(p,x,z,w,d,h)
  else if (w > 2.6)
    p.part(3, Shape.Steel, zinc, x+.33, h+.11, z, .88,.26,.82, Tile.Casing)
  if (w >= 4.1)
    p.part(1, Shape.Steel, zinc, x + w*.22, h*.38, front + .04, w*.37, h*.39, .11, Tile.Paint, Tile.Louver)
  if (crown) {
    p.part(0, Shape.Mass, glazed ? 0x899da4 : 0xb4ada2, x, h, z, w*.73, h*.54, d*.68,
      Tile.Zinc, glazed ? Tile.Curtain : Tile.Screen)
    p.part(1, Shape.Steel, charcoal, x, h*1.54 - .09, z, w*.74, .17, d*.69, Tile.Membrane)
    p.part(2, Shape.Steel, aluminium, x, h*1.54 - .25, z, w*.745, .095, d*.7)
  } else if (w > 4.2 && d > 3) {
    // Keep the raised, louvred fan curbs in the aerial pass. The hood
    // takes over the dark grille when the observer is close enough.
    const bank=w>7.5 && d>5.4
    const size=bank?Math.min(2.13,w*.25,d*.32):1.13
    const rise=bank?size*.58:.25
    const at=x+w*.31
    p.part(bank?1:2, Shape.Mass, zinc, at,h+.1,z-d*.22,size,rise,size,Tile.Fan,Tile.Louver)
    p.part(3, Shape.Exhaust, 0xb4b6ae, at,h+rise+.095,z-d*.22,size*.89,.89,size*.89)
    if (d>4.7) {
      const height=rise+.14
      p.part(bank?1:2, Shape.Mass, charcoal, at,h+.105,z+d*.21,size*.91,height,size*.91,Tile.Fan,Tile.Casing)
      p.part(3, Shape.Exhaust, 0x969a92, at,h+height+.1,z+d*.21,size*.81,.81,size*.81)
    }
  }
}

export function skylights(p: Builder, x: number, z: number, w: number, d: number) {
  const count = clamp(Math.floor(d / 4.2), 1, 5)
  const step = Math.min(6, d / count)
  const span = Math.min(w - .34, 23), depth = Math.min(step * .55, 2.6)
  for (let i = 0; i < count; i++) {
    const center = z + (i - (count-1) / 2) * step
    p.part(1, Shape.Mass, 0x686966, x, 0, center, span + .26, .34, depth + .19, Tile.Zinc, Tile.Casing)
    p.part(1, Shape.Ridge, 0x98adb6, x, .33, center, span, .81, depth, Tile.Skylight, Tile.Skylight)
    p.part(2, Shape.Steel, aluminium, x, 1.09, center, span + .06, .118, .14)
    for (let j = 0; j <= 7; j++) {
      const rib = x + span * (j/7 - .5)
      for (const s of [-1, 1])
        p.tie(3, zinc, rib, .34, center + s * depth / 2, rib, 1.14, center, .064)
    }
  }
}

export function flues(p: Builder, x: number, z: number, count: number, color: number) {
  for (let i = 0; i < count; i++) {
    const center = x + (i - (count - 1) / 2) * 1.35
    const height = i ? 1.58 : 2.09
    p.part(1, Shape.Mass, color, center, 0, z, .88, height, .88, Tile.Paint, Tile.Masonry)
    p.part(2, Shape.Mass, zinc, center, height - .04, z, 1, .17, 1, Tile.Zinc)
    p.part(2, Shape.Mass, 0x575751, center, height + .12, z, .59, .28, .59, Tile.Grate, Tile.Louver)
    p.part(2, Shape.Steel, charcoal, center, height + .38, z, .78, .078, .78, Tile.Zinc)
  }
}

/** Raised timber deck with planter windbreak, slatted seats and a shade arbor. */
export function terrace(p: Builder, x: number, z: number, w: number, d: number, warm: boolean) {
  const width = Math.min(18, w - .3), depth = Math.min(15, d - .3)
  const wood = warm ? 0xb78b62 : 0xa18a70
  p.part(1, Shape.Mass, wood, x, 0, z, width, .23, depth, Tile.Deck, Tile.Casing)
  const length = width - .68
  for (const side of [-1, 1]) {
    const row = z + side * (depth/2 - .71)
    p.part(1, Shape.Mass, 0xb0aa9c, x, .22, row, length, .63, .88, Tile.Paint, Tile.Casing)
    p.part(1, Shape.Mass, 0x59643b, x, .84, row, length - .18, .46, .71)
    const shrubs = Math.floor(length / 1.24)
    for (let i = 0; i < shrubs; i++) {
      const at = x + ((i + .5) / shrubs - .5) * length
      p.part(2, Shape.Plant, i % 3 ? 0x667849 : 0x7e8648, at, .89, row, 1.46, i%2 ? 1.15 : .98, 1.1)
    }
    const bench = row - side * .92
    p.part(2, Shape.Steel, wood, x, .65, bench, 3.1, .11, .52, Tile.Deck)
    for (const i of [-1, 1])
      p.part(2, Shape.Mass, charcoal, x + i*1.19, .22, bench, .12, .45, .49)
  }
  if (depth >= 10 && width >= 9) {
    const middle = x + width * .19
    for (const i of [-1, 1]) {
      for (const j of [-1, 1])
        p.part(2, Shape.Mass, charcoal, middle + i*2.1, .22, z + j*1.66, .12, 2.56, .12)
      p.part(2, Shape.Steel, charcoal, middle, 2.72, z + i*1.66, 4.62, .16, .154)
    }
    for (let i = -5; i <= 5; i++)
      p.part(2, Shape.Steel, wood, middle + i*.42, 2.87, z, .29, .13, 3.94)
  }
}
