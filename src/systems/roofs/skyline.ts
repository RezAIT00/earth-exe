import { Tile } from './atlas'
import { Builder, Shape } from './parts'
import type { City } from '../../core/types'

const iron = 0x484946, zinc = 0xa6aaa7, porcelain = 0xe1dfd3

/** New York stave tank, overhanging its four-column steel saddle. */
export function waterTower(p: Builder, x: number, z: number, diameter: number, cedar: number) {
  const leg = diameter * .273, base = diameter * .64, height = diameter * .99
  const top = base + height, roof = diameter * .277
  p.part(1, Shape.Flat, 0x282520, x, .022, z, diameter+.55, 1, diameter+.55, Tile.Stave)
  for (const i of [-1, 1]) {
    for (const j of [-1, 1]) {
      const a = x + i*leg, b = z + j*leg
      p.part(0, Shape.Mass, iron, a, 0, b, .18, base, .18)
      p.part(2, Shape.Mass, 0x99988c, a, 0, b, .54, .33, .54)
      p.part(3, Shape.Steel, iron, a, .325, b, .39, .074, .39)
      p.part(3, Shape.Flat, 0x171512, a, .018, b, 1, 1, 1)
      p.tie(2, iron, a, .36, b, x - i*leg, base - .27, b, .085)
      p.tie(2, iron, a, .36, b, a, base - .27, z - j*leg, .085)
      p.part(3, Shape.Steel, 0x656461, a, .36, b+.089, .275, base-.43, .047)
      p.part(3, Shape.Steel, 0x656461, a, .36, b-.089, .275, base-.43, .047)
    }
    p.part(1, Shape.Steel, iron, x, base - .24, z + i*leg, diameter * .95, .24, .24)
    p.part(2, Shape.Steel, 0x636360, x + i*leg, base-.41, z, .22, .19, diameter*.93)
    p.part(3, Shape.Steel, 0x696762, x, base-.12, z+i*diameter*.423, diameter*.69, .126, .18)
  }
  p.part(0, Shape.Tank, cedar, x, base, z, diameter, height, diameter, Tile.Paint, Tile.Stave)
  p.part(0, Shape.Cap, 0x837f79, x, top-.045, z, diameter+.32, roof+.045, diameter+.32, Tile.Cap, Tile.Cap)
  p.part(1, Shape.Pipe, 0x535452, x, 0, z, .34, base, .34)
  p.part(2, Shape.Pipe, iron, x, top + roof - .135, z, .24, .39, .24)
  p.part(3, Shape.Cap, zinc, x, top + roof + .225, z, .42, .105, .42, Tile.Cap, Tile.Cap)
  // Tension bands are closer together at the bottom of the tank. Their
  // centers coincide with the bands in the distant baked stave material.
  if (p.lastLevel >= 4) for (const v of [.039,.126,.237,.371,.527,.712,.927]) {
    const y = base + v*height
    p.part(4, Shape.Hoop, 0x545654, x, y-.025, z, diameter+.047, .05, diameter+.047)
    p.part(4, Shape.Steel, iron, x+diameter*.5, y-.05, z, .088, .1, .25)
  }
  p.part(3, Shape.Pipe, 0x6e7876, x-.48, 0, z+.38, .187, base, .187)
  p.part(3, Shape.Pipe, 0x727675, x, .22, z, .45, .17, .45)
  p.part(3, Shape.Pipe, 0x727675, x, base-.59, z, .45, .17, .45)
  const front = z + diameter * .5 + .2
  // Keep the rails and rungs together on the closest layer shared by both tiers.
  const ladder = 2
  for (const i of [-1, 1]) {
    p.part(ladder, Shape.Steel, iron, x + i * .26, 0, front, .065, top + .57, .065)
    p.part(ladder, Shape.Steel, iron, x + i * .26, base + .16, front - .19, .07, .07, .43)
    p.part(ladder, Shape.Steel, iron, x + i * .26, top - .34, front - .19, .07, .07, .43)
    p.tie(3, iron, x+i*.26,top+.54,front, x+i*.26,top+.54,front-.36,.057)
    p.tie(3, iron, x+i*.26,top+.54,front-.36, x+i*.26,top+.14,front-.46,.057)
  }
  for (let y = .32; y < top + .33; y += .335)
    p.part(ladder, Shape.Steel, zinc, x, y, front, .53, .041, .041)
}

/** Radio head on a tapered monopole. The safety light is self-lit, with no point light. */
export function mast(p: Builder, x: number, y: number, z: number, height: number) {
  const tall = height > 11, width = tall ? .44 : .23
  // The two steel box sections are narrow enough to be subpixel in the
  // skyline. Reserve the round geometry for their close-up collars.
  p.part(0, Shape.Mass, 0x737674, x, y, z, width, height * .64, width)
  p.part(0, Shape.Mass, zinc, x, y + height * .63, z, width * .55, height * .37, width * .55)
  p.part(0, Shape.Lamp, 0xff301a, x, y + height - .075, z, .41, .49, .41)
  p.part(1, Shape.Mass, iron, x, y, z, .95, .66, .95)
  if (tall) {
    for (const i of [-1, 1]) {
      p.tie(1, iron, x + i * 1.07, y, z - .65, x, y + height * .48, z, .14)
      p.tie(1, iron, x + i * 1.07, y, z + .65, x, y + height * .48, z, .14)
    }
    for (let j = 0; j < 3; j++)
      p.part(2, Shape.Pipe, 0xa13e2d, x, y + height * (.68 + j * .11), z, width * .83, height * .05, width * .83)
  }
  for (let i = 0; i < (tall ? 2 : 1); i++) {
    const arm = y + height * (.57 - i * .235), span = tall ? 2.7 : 1.94
    p.part(2, Shape.Steel, iron, x, arm, z, span, .105, .14)
    for (const j of [-1, 1]) {
      p.part(2, Shape.Steel, porcelain, x + j * span * .49, arm - .72, z, .24, 1.55, .3)
      p.part(2, Shape.Steel, zinc, x + j * span * .32, arm, z, .075, 1, .075)
      // Feeders droop below their mounting brackets and strap to the mast.
      const panel = x + j * span * .49
      p.tie(3, iron, panel, arm-.68, z, panel-j*.14, arm-.95, z+.12,.045)
      p.tie(3, iron, panel-j*.14, arm-.95, z+.12, x+j*.24, arm-1.02, z+.15,.045)
      p.tie(3, iron, x+j*.24, arm-1.02, z+.15, x+j*width*.36, arm-.64, z+.05,.045)
    }
  }
  p.part(2, Shape.Steel, 0x353839, x, y+.23, z+width*.5, .11, height*.58, .083)
  if (tall) for (let k = 0; k < 5; k++) {
    const a = y + height*(.018+k*.083), b = a+height*.083
    const side = k%2 ? 1 : -1, u = 1.07*(1-(a-y)/(.48*height)), v = 1.07*(1-(b-y)/(.48*height))
    for (const j of [-1,1])
      p.tie(3, zinc, x+u*side,a,z+u*j*.608, x-v*side,b,z+v*j*.608,.073)
  }
}

// Sample both ends and the middle at the lowest occupied elevation.
export function clearFront(p: Builder, city: City, x: number, z: number, y: number, half: number) {
  for (let i = -1; i <= 1; i++) {
    for (const projection of [.44,1.28,2.13]) {
      const point = p.point(x + i * half, z + projection)
      if (city.at(point.x, point.z, y)) return false
    }
  }
  return true
}

/** Rail-mounted building maintenance unit. The nacelle rides the two rails,
 * with a short counterweight tail inboard and a cable bridle over the lip. */
export function davit(p: Builder, x: number, edge: number, drop: number, color: number, width: number) {
  const z = edge - 1.99, nose = edge + 1.65
  const rail = Math.min(13.4,width-.48)
  const tail=z-1.71, length=nose-tail
  p.part(1, Shape.Mass, iron, x, 0, z, 1.82, .51, 1.85, Tile.Grate, Tile.Casing)
  p.part(1, Shape.Mass, color, x, .51, z, .89, 2.45, .97, Tile.Zinc, Tile.Casing)
  p.part(1, Shape.Steel, color, x, 2.92, (nose+tail)*.5, .59, .42, length+.22, Tile.Zinc, Tile.Casing)
  p.part(1, Shape.Steel, iron, x, 2.14, tail+.45, 1.17, .88, .97, Tile.Zinc, Tile.Louver)
  p.part(1, Shape.Steel, color, x, 3.3, z, .19, 1.19, .22)
  p.tie(1, iron, x, 4.44, z, x, 3.29, nose, .085)
  p.tie(1, iron, x, 4.44, z, x, 3.29, tail, .085)
  p.part(1, Shape.Flat, 0x201e1c, x,.02,z,2.83,1,2.81)
  p.part(2, Shape.Steel, color, x, 2.85, nose, 2.98, .22, .34)
  p.part(2, Shape.Steel, zinc, x, -drop, nose, 3.28, .27, .87, Tile.Grate, Tile.Casing)
  p.part(2, Shape.Pipe, zinc, x,.465,z,1.46,.248,1.46,Tile.Coping)
  p.part(2, Shape.Steel, 0x797b75, x,2.07,z-.48,1.14,.53,.78,Tile.Zinc,Tile.Louver)
  for (const i of [-1, 1]) {
    const u=x+i*1.37, track=z+i*.746
    p.part(1, Shape.Mass, 0x747674, x,0,track,rail,.218,.212,Tile.Zinc)
    p.part(2, Shape.Steel, zinc, x,.207,track,rail,.063,.28)
    p.part(2, Shape.Steel, iron, u, -drop + .23, nose, .053, drop + 2.69, .053)
    for (const j of [-1, 1])
      p.part(2, Shape.Steel, zinc, x + i*1.54, -drop + .21, nose + j*.385, .08, .94, .08)
    p.part(2, Shape.Steel, color, x, -drop + 1.1, nose + i*.385, 3.2, .08, .08)
    p.part(3, Shape.Steel, zinc, x, -drop+.68, nose+i*.385, 3.12,.048,.046)
    p.part(3, Shape.Steel, color, x+i*1.54,-drop+1.1,nose,.085,.076,.79)
    p.part(3, Shape.Steel, iron, u,-drop+.26,nose,.38,.57,.53,Tile.Zinc,Tile.Casing)
    p.part(3, Shape.Steel, zinc, u,2.74,nose,.24,.44,.41,Tile.Zinc)
    p.tie(3, iron, x+i*.29,2.73,z, x+i*.23,2.93,nose-.4,.092)
    for(const j of [-1,1]) {
      p.part(3, Shape.Mass, iron, x+j*(rail*.5-.082),0,track,.166,.39,.31)
      p.part(3, Shape.Steel, zinc, x+j*.92,.19,track,.19,.34,.46,Tile.Zinc,Tile.Casing)
    }
  }
}

/** Bracketed landings only span floors belonging to the top fracture section. */
export function fireEscape(p: Builder, x: number, edge: number, floors: number, parapet: number) {
  const z = edge + .56, outer = edge + 1.19
  for (let i = 0; i < floors; i++) {
    const y = -3.16 * (i + 1)
    p.part(2, Shape.Steel, iron, x, y, z - .18, 4.2, .14, 1.74, Tile.Grate)
    for (const k of [-1, 1]) {
      const end = x + k * 2.02
      p.tie(2, iron, end, y - .76, edge - .46, end, y, outer, .083)
      p.part(2, Shape.Steel, iron, end, y + .14, z, .066, .92, .066)
      p.part(2, Shape.Steel, iron, end, y + 1.03, z, .075, .073, 1.32)
    }
    p.part(2, Shape.Steel, iron, x, y + 1.03, outer, 4.17, .07, .067)
    p.part(2, Shape.Steel, iron, x, y + .52, outer, 4.17, .054, .054)
    for (let k = -2; k <= 2; k++)
      p.part(2, Shape.Steel, iron, x + k * 1.01, y + .14, outer, .066, .93, .066)
    for (let k = -7; k <= 7; k++) if (k % 4)
      p.part(3, Shape.Steel, iron, x + k * .2525, y + .14, outer, .032, .92, .032)
    if (i > 0) {
      const start = i % 2 ? 1 : -1
      for (const side of [-.37, .37])
        p.tie(2, iron, x - start * 1.34, y + .11, z + side, x + start * 1.34, y + 3.3, z + side, .1)
      for (let step = 1; step < 13; step++)
        p.part(3, Shape.Steel, iron, x + start * (step/13 - .5) * 2.68, y + .1 + step * 3.16/13, z, .24, .043, .76)
    }
  }
  // Hooks bend over the coping. The first landing anchors the ladder.
  const ladder = x + 1.55
  for (const k of [-1, 1]) {
    p.part(2, Shape.Steel, iron, ladder + k * .27, -3.09, edge + .35, .065, 3.16 + parapet + .8, .065)
    p.part(2, Shape.Steel, iron, ladder + k * .27, parapet + .78, edge - .13, .065, .066, 1.02)
    p.part(2, Shape.Steel, iron, ladder + k * .27, 0, edge - .61, .065, parapet + .82, .065)
  }
  for (let h = -2.86; h < parapet + .5; h += .34)
    p.part(2, Shape.Steel, iron, ladder, h, edge + .35, .58, .044, .044)
}
