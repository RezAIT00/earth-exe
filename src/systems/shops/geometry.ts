import { Color } from 'three'
import { rng } from '../../core/math'
import { livery } from './atlas'
import type { Bay } from './frontage'
import { Surface as S } from './material'

export const stride = 19
const white = 0xffffff, brass = 0xb6955f, aluminum = 0x9a9991, charcoal = 0x292b2c
const masonry = [0x858c89, 0xc6b59e, 0x985d49, 0xb4aea1, 0x60615d, 0xb39879, 0x907566]
const stone = [0xc0bcae, 0xd3c6ac, 0xc0ac91, 0xc4beb2, 0x878887, 0xd1baa0, 0xaca294]
// Signed offset of the visible aisle in each room, as a fraction of its
// width. A mirrored interior needs the door on the opposite side too.
const aisles = [
  [-.012, .045, -.04, .02, .09, 0, .053, .21],
  [-.13, .127, .057, .015, .085, 0, .047, -.148],
]

// The walk controller stops the eye .43 m from the footprint, with .15 m
// near clip. Compress the joinery to keep the nearest pilaster inside .25 m.
// Free edges of awnings above head level can still extend to full depth.
const relief = (depth: number) => depth < .5 ? .01 + depth * .595 : depth

/** Write independent quads directly into a stable slice of the shared GPU buffer. */
export class Writer {
  private color = new Color()
  private lastColor = -1
  private at = 0
  private limit = 0
  private start = 0
  private bay!: Bay
  private near = false
  private opening = 0
  private slot = -1

  constructor(readonly array: Float32Array) {}

  // In the pool, the low five bits identify the surface and bit 5 selects
  // near-only trim. Slots and flags are exact integers in the existing float.
  private trimFrom(first: number) {
    if (this.slot < 0) return
    for (let i = first + 11; i < this.at; i += stride) this.array[i] |= 32
  }

  private face(x: number, y: number, z: number, ux: number, uy: number, uz: number,
    vx: number, vy: number, vz: number, hex: number, kind = S.Plain, index = 0) {
    if (this.at + stride * 4 > this.limit) throw new Error('Shops: quad budget exceeded')
    const back = relief(z)
    uz = relief(z + uz) - back
    vz = relief(z + vz) - back
    z = back
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const len = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz)
    const w = Math.sqrt(ux * ux + uy * uy + uz * uz), h = Math.sqrt(vx * vx + vy * vy + vz * vz)
    const b = this.bay, dst = this.array
    if (this.lastColor !== hex) {
      this.color.setHex(hex)
      this.lastColor = hex
    }
    for (let i = 0; i < 4; ++i) {
      const u = i === 1 || i === 2 ? 1 : 0, v = i > 1 ? 1 : 0
      const a = x + u * ux + v * vx, d = z + u * uz + v * vz
      dst[this.at++] = b.x + a * b.nz + d * b.nx
      dst[this.at++] = y + u * uy + v * vy
      dst[this.at++] = b.z - a * b.nx + d * b.nz
      dst[this.at++] = (nx * b.nz + nz * b.nx) * len
      dst[this.at++] = ny * len
      dst[this.at++] = (nz * b.nz - nx * b.nx) * len
      dst[this.at++] = u
      dst[this.at++] = v
      dst[this.at++] = this.color.r
      dst[this.at++] = this.color.g
      dst[this.at++] = this.color.b
      dst[this.at++] = this.slot < 0 ? kind : this.slot * 64 + kind
      dst[this.at++] = index
      dst[this.at++] = w
      dst[this.at++] = h
      // Shared coordinates across all glass, including the recessed entrance.
      dst[this.at++] = a
      dst[this.at++] = this.opening
      dst[this.at++] = b.seed % 4096
      dst[this.at++] = b.sign
    }
  }

  private panel(x: number, y: number, z: number, w: number, h: number, color: number, kind = S.Plain, id = 0) {
    this.face(x, y, z, w, 0, 0, 0, h, 0, color, kind, id)
  }

  // Unseen rear faces are omitted. Receding LOD flattens only the small mouldings.
  private box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, kind = S.Plain) {
    this.panel(x, y, z + d, w, h, color, kind)
    if (!this.near && d < .17) return
    const sides = this.at
    this.face(x, y, z, 0, 0, d, 0, h, 0, color, kind)
    this.face(x + w, y, z + d, 0, 0, -d, 0, h, 0, color, kind)
    this.face(x, y + h, z + d, w, 0, 0, 0, 0, -d, color, kind)
    this.face(x, y, z, w, 0, 0, 0, 0, d, color, kind)
    if (d < .17) this.trimFrom(sides)
  }

  private shopWindow(x: number, w: number, trade: number, trim: number, paint: number, variant: number, notices: boolean, stocked: boolean) {
    if (w < .15) return
    const formal = trade === 3 || trade === 5
    const bottom = formal ? .338 : [ .44, .645, .74, .35, .63, .35, .39, .585 ][trade]
    const apron = trade === 2 || trade === 4 ? S.Timber : trade === 1 || trade === 7 ? S.GlazedTile : S.Metal
    const apronPaint = trade === 7 ? 0x3c5046 : trade === 1 ? 0x80634e : paint
    this.box(x, .04, .058, w, bottom - .04, .226, formal ? trim : apronPaint, apron)
    this.box(x, bottom - .035, .232, w, .08, .133, trim, S.Metal)
    const panes = Math.max(1, Math.round(w / (trade === 3 ? 2.15 : 1.82)))
    const pitch = w / panes
    const transom = formal ? 2.687 : trade === 2 ? 2.303 : 2.52
    this.panel(x, bottom, .246, w, 3.16 - bottom, white, S.Display, trade + (stocked ? 8 : 0))
    this.box(x, transom, .247, w, .061, .085, trim, S.Metal)
    for (let i = 1; i < panes; ++i) {
      this.box(x + i * pitch - .029, bottom, .244, .058, 3.14 - bottom, .103, trim, S.Metal)
      if (this.near) {
        const accents = this.at
        this.panel(x + i * pitch - .043, bottom, .256, .086, 3.1 - bottom, 0x121615)
        this.panel(x + i * pitch - .022, bottom, .361, .011, 3.1 - bottom, formal ? brass : 0x656866, S.Metal)
        this.trimFrom(accents)
      }
    }
    if (!this.near) return
    const details = this.at
    this.box(x, .16, .241, w, .087, .088, 0x322f29, S.Stone)
    this.panel(x, bottom - .018, .379, w, .015, formal || trade === 2 ? brass : aluminum, S.Brass)
    for (let i = 0; i < panes; ++i) {
      const left = x + pitch * i
      if ((trade === 0 || trade === 7) && i === 0) this.panel(left + .082, .26, .299, Math.min(1.16,pitch - .16), bottom - .33, trim, S.Grille)
      if (apron === S.Timber) {
        this.panel(left + .047, .263, .298, pitch - .094, bottom - .36, 0x191917)
        this.panel(left + .07, .283, .321, pitch - .14, bottom - .4, paint, S.Timber)
      }
      if (!formal && (variant % 2 === 1 || trade === 2)) {
        this.box(left + pitch * .5 - .014, transom + .063, .249, .028, 3.032 - transom, .062, trim, S.Metal)
      }
    }
    // Posters mounted just inside, glass seals outside.
    const print = trade === 4 ? 4 : trade === 1 ? 5 : trade === 2 || trade === 7 ? 2 : -1
    if (notices && print >= 0 && w > 1) {
      const u = x + .108, y = 1.12
      this.box(u, y, .25, .387, .507, .034, trade === 2 ? brass : charcoal, S.Metal)
      this.panel(u + .018, y + .018, .299, .351, .471, white, S.Paper, print)
    }
    if (notices && (trade === 0 || trade === 1 || trade === 2 || trade === 7)) {
      this.panel(x + .155, 1.858, .263, .198, .241, white, S.Paper, 3)
    }
    this.panel(x, bottom + .045, .258, w, .018, 0x141612)
    this.trimFrom(details)
  }

  private pull(x: number, brassware: number, tall: boolean) {
    const y = tall ? .677 : .935, h = tall ? 1.27 : .607
    this.panel(x - .015, y, .212, .031, h, brassware, S.Brass)
    if (!this.near) return
    const details = this.at
    // Elliptical cross-section before relief compression, circular after it.
    for (let i = 0; i < 10; ++i) {
      const a = i * Math.PI / 5, b = (i + 1) * Math.PI / 5
      const r = tall ? .021 : .016
      this.face(x + r * Math.sin(a), y, .212 + (r / .595) * Math.cos(a),
        r * (Math.sin(b) - Math.sin(a)), 0, r / .595 * (Math.cos(b) - Math.cos(a)),
        0, h, 0, brassware, S.Brass)
    }
    for (const t of [y + .038, y + h - .064]) this.box(x - .017, t, .081, .034, .031, .13, brassware, S.Metal)
    if (!tall) this.panel(x - .048, y + h + .053, .118, .096, .069, white, S.Plaque, 15)
    this.trimFrom(details)
  }

  private entrance(x: number, w: number, trade: number, trim: number, metal: number) {
    // Set the doors back from the display surround. The original city
    // shell stays intact and is hidden behind the new threshold and door.
    this.box(x, .065, .042, w, .132, .416, 0x948e80, S.Stone)
    this.panel(x, .197, .086, w, 2.966, white, S.Door, trade)
    this.box(x - .092, .12, .063, .108, 3.07, .31, trim, S.Metal)
    this.box(x + w - .016, .12, .063, .108, 3.07, .31, trim, S.Metal)
    this.box(x, 2.48, .077, w, .113, .28, trim, S.Metal)
    this.box(x, .195, .086, w, .17, .046, metal, S.Metal)
    const count = w >= 1.65 ? 2 : 1
    const formal = trade === 3 || trade === 5
    if (count === 2) this.box(x + w * .5 - .049, .36, .084, .098, 2.125, .066, trim, S.Metal)
    if (trade !== 5) this.panel(x + .127, 1.665, .102, .224, .286, white, S.Paper, trade === 3 ? 1 : 0)
    for (let i = 0; i < count; ++i) {
      const a = x + (i === 1 ? w / 2 + .111 : w / count - .15)
      this.pull(a, metal, formal)
      if (this.near) {
        const fittings = this.at
        const left = x + i * w / count
        this.box(left + .052, 2.372, .086, .296, .079, .095, trim, S.Metal)
        this.panel(left + .135, 2.416, .198, .341, .022, aluminum, S.Metal)
        this.box(left + .017, .351, .106, w / count - .034, .044, .056, trim, S.Metal)
        for (const y of [.62, 1.15, 2.13]) this.panel(i ? x + w - .045 : x + .016, y, .17, .03, .084, metal, S.Metal)
        this.trimFrom(fittings)
      }
    }
    if (!this.near) return
    const details = this.at
    for (const a of [x - .068, x + w + .023]) {
      this.panel(a, .193, .39, .036, 2.927, formal ? brass : 0x343331, S.Brass)
    }
    this.box(x, .189, .105, w, .024, .098, metal, S.Metal)
    this.face(x + .02, .201, .38, w - .04, 0, 0, 0, 0, -.157, charcoal, S.Grille)
    this.panel(x + w - .026, .365, .111, .026, 2.12, metal, S.Metal)
    this.panel(x, .365, .111, .026, 2.12, metal, S.Metal)
    this.face(x + .06, 2.467, .114, w - .12, 0, 0, 0, 0, .044, 0xffdfa6, S.Bulb)
    this.panel(x + w - .008, 1.298, .401, .091, .163, white, S.Paper, 6)
    this.panel(x + w / 2 - .126, 2.733, .116, .252, .188, white, S.Plaque, this.bay.seed % 15)
    this.trimFrom(details)
  }

  private canopy(x: number, w: number, cloth: number, trade: number, variant: number) {
    const formal = trade === 3 || trade === 5
    const rigid = formal || variant === 2
    // Keep the fascia readable from across a narrow sidewalk at eye height.
    const stacked = variant === 1 || variant === 4
    const depth = Math.min(this.bay.depth - .03, rigid ? .96 : stacked ? 1.17 : 1.42)
    if (depth < .83 || (!formal && (variant === 3 || (trade === 4 && variant === 0)))) return
    const mount = rigid ? 3.01 : 3.104
    const rise = rigid ? .055 : .36 + .036 * (this.bay.seed % 5)
    const fall = rigid ? .128 : .182
    const y = mount - rise, reach = depth - .363
    const kind = rigid ? S.Metal : S.Cloth
    const stripe = !rigid && (variant === 1 || variant === 5 || trade === 0) ? 1 : 0
    // Curved bonnet awnings are built of shallow sections with continuous
    // seam placement. A hard canopy gets a recessed wooden soffit instead.
    const rounded = !rigid && (trade === 1 || trade === 2 || trade === 6)
    const segments = rounded ? 5 : 1
    let h = mount, d = .363
    for (let i = 1; i <= segments; ++i) {
      const arc = i / segments * Math.PI * .5
      const z = .363 + reach * Math.sin(arc)
      const top = y + rise * Math.cos(arc), lip = rigid ? fall : .032
      this.face(x, top, z, w, 0, 0, 0, h - top, d - z, cloth, kind, stripe)
      this.face(x, h - lip, d, w, 0, 0, 0, top - h, z - d, rigid ? 0x7e604a : cloth, rigid ? S.Slat : kind, stripe)
      this.face(x + w, top - lip, z, 0, h - top, d - z, 0, lip, 0, cloth, kind)
      this.face(x, h - lip, d, 0, top - h, z - d, 0, lip, 0, cloth, kind)
      h = top
      d = z
    }
    this.panel(x, y - fall, depth, w, fall, cloth, rigid ? S.Metal : S.Valance, stripe)
    if (!rigid) this.panel(x + w, y - fall, depth - .017, -w, fall - .012, cloth, S.Valance, stripe)
    if (!this.near) return
    const details = this.at
    this.box(x, y - fall - .009, depth - .03, w, .017, .038, rigid ? aluminum : cloth, kind)
    for (const t of [.075, w - .075]) {
      // The suspension arms run back to the sign box at either end.
      this.face(x + t, y - fall - .004, depth - .04, .028, 0, 0, 0, rise + fall, .412 - depth, charcoal, S.Metal)
      this.face(x + t, mount - .017, .385, .028, 0, 0, 0, -rise - fall, depth - .42, charcoal, S.Metal)
      this.box(x + t, mount - .119, .364, .042, .19, .082, charcoal, S.Metal)
    }
    if (rigid) {
      const lamps = Math.max(1, Math.round(w / 1.74))
      for (let i = 0; i < lamps; ++i) {
        const a = x + (i + .5) * w / lamps
        this.face(a - .081, y - fall - .005, .692, .162, 0, 0, 0, 0, .125, charcoal, S.Metal)
        this.face(a - .063, y - fall - .013, .713, .126, 0, 0, 0, 0, .083, 0xffdba0, S.Bulb)
      }
    }
    this.trimFrom(details)
  }

  private fascia(x: number, w: number, trade: number, variant: number, paint: number, trim: number, metal: number) {
    const formal = trade === 3 || trade === 5
    const historic = trade === 2 || trade === 4 || variant === 0
    const surround = stone[this.bay.building.style]
    const width = Math.min(w - .24, formal ? 4.69 : historic ? 5.12 : 5.86)
    const h = formal ? .503 : historic ? .61 : .667
    const edge = formal ? surround : historic ? paint : trim
    this.box(x, 3.107, .057, w, .833, .275, edge, formal ? S.Stone : historic ? S.Timber : S.Metal)
    const inset = formal || historic ? .04 : .015
    const a = -width / 2, y = (formal ? 3.575 : 3.528) - h / 2
    this.box(a - inset, y - inset, .325, width + inset * 2, h + inset * 2, .092, formal ? metal : trim, S.Metal)
    this.panel(a, y, .436, width, h, paint, S.Sign, this.bay.sign)
    if (this.near) {
      const details = this.at
      this.box(x, 3.887, .325, w, .041, .124, metal, S.Metal)
      this.box(x, 3.107, .324, w, .046, .091, trim, S.Metal)
      if (historic || formal) {
        for (const b of [a - .016, a + width]) this.panel(b, y, .442, .016, h, metal, S.Brass)
        for (const c of [y - .018, y + h]) this.panel(a - .015, c, .443, width + .03, .018, metal, S.Brass)
      }
      this.trimFrom(details)
    }
    if (this.near && w > width + 1.04) {
      const lamps = this.at
      for (const mid of [x + .247, x + w - .247]) {
        if (formal) {
          this.box(mid - .076, 3.253, .331, .152, .531, .115, trim, S.Brass)
          this.panel(mid - .056, 3.321, .46, .112, .394, 0xffdaa0, S.Bulb)
          for (const h of [3.294,3.712]) this.panel(mid - .067, h, .477, .134, .026, metal, S.Brass)
        } else if (variant !== 3) {
          this.box(mid - .057, 3.32, .336, .114, .393, .103, trim, S.Metal)
          this.panel(mid - .034, 3.374, .453, .068, .283, 0xffdcad, S.Bulb)
        }
      }
      this.trimFrom(lamps)
    }
  }

  private blade(x: number, trade: number, trim: number) {
    // A small double-faced lightbox remains legible when walking along the block.
    if (!this.near || this.bay.depth < 1.18 || trade === 5 || trade === 6 || this.bay.seed % 4 !== 0) return
    const sign = this.at
    const print = [0, 5, 2, 1, 4, 0, 0, 0][trade]
    for (const y of [2.665, 3.06]) this.box(x - .021, y, .36, .042, .035, .3, trim, S.Metal)
    this.box(x - .047, 2.57, .584, .094, .594, .566, trim, S.Metal)
    this.panel(x + .047, 2.57, .584, -.094, .594, trim, S.Metal)
    this.face(x - .054, 2.61, .617, 0, 0, .50, 0, .515, 0, white, S.Paper, print)
    this.face(x + .054, 2.61, 1.117, 0, 0, -.50, 0, .515, 0, white, S.Paper, print)
    this.trimFrom(sign)
  }

  /** A residential vestibule occupies the centre bays of a walk-up. Use a
   * low cut-stone lintel and bronze marquee beneath the second-storey sills. */
  private lobby(w: number, variant: number) {
    const stonework = [0x977754,0x947d66,0x927758,0x927c68,0x796659,0x947a63][variant]
    const frame = [0x2e3029,0x383a36,0x443426,0x263830,0x3d302a,0x302c29][variant]
    const metal = variant === 1 ? aluminum : 0xb78f54
    const pier = .375, door = 1.88
    const open = this.opening = w - 2 * pier
    const side = (open - door) * .5 - .092
    this.box(-w/2,.035,.019,w,3.489,.031,stonework,S.Stone)
    for (const s of [-1,1]) {
      const x = s < 0 ? -w/2 : open/2
      this.box(x,.055,.056,pier,3.369,.32,stonework,S.Stone)
      this.box(x,.055,.06,pier,.441,.37,0x6a5946,S.Stone)
      this.box(x,3.033,.091,pier,.118,.341,stonework,S.Stone)
      this.panel(x+.052,.532,.382,pier-.104,2.451,stonework,S.Flute)
      // Ribbed glass sleeves with a dark metal backplate.
      this.box(x+.096,1.78,.386,.183,.61,.051,frame,S.Metal)
      this.panel(x+.129,1.838,.45,.117,.494,0xf2cc92,S.Bulb)
      if (this.near) {
        const details = this.at
        for (const y of [1.799,2.325]) this.box(x+.11,y,.441,.155,.036,.041,metal,S.Brass)
        for (let k=0;k<3;k++) this.panel(x+.147+k*.037,1.835,.461,.007,.493,metal,S.Brass)
        for (const y of [.496,2.977]) this.box(x+.018,y,.371,pier-.036,.055,.074,metal,S.Brass)
        this.trimFrom(details)
      }
    }
    this.shopWindow(-open/2,side,5,frame,frame,variant,false,true)
    this.shopWindow(door/2+.092,side,5,frame,frame,variant,false,false)
    this.entrance(-door/2,door,5,frame,metal)
    this.box(-open/2,3.096,.053,open,.392,.316,stonework,S.Stone)
    this.box(-w/2,3.472,.039,w,.092,.412,stonework,S.Stone)
    const plaque = Math.min(2.67,open-.14)
    this.box(-plaque/2,3.116,.371,plaque,.331,.046,metal,S.Brass)
    this.panel(-plaque/2+.018,3.134,.428,plaque-.036,.295,frame,S.Sign,this.bay.sign)
    const span = Math.min(open,door+1.09)
    this.canopy(-span/2,span,frame,5,variant)
    if (this.bay.depth >= .86) {
      const reach = Math.min(this.bay.depth-.03,.96)
      this.panel(-span/2,2.922,reach+.003,span,.026,metal,S.Brass)
      for (const s of [-1,1]) {
        const x = s * (span/2-.068) - .011
        this.face(x,2.95,reach-.093,.022,0,0,0,.47,.38-reach,metal,S.Brass)
        this.face(x,3.42,.287,.022,0,0,0,-.47,reach-.38,metal,S.Brass)
      }
    }
  }

  // Deep framed transoms belong to the shop. The floors above use the same
  // continuous facade shader as the rest of the building so no seams appear.
  private upper(w:number,trim:number) {
    if(this.bay.building.sections[0].y1<4.99)return
    const cols=Math.max(2,Math.min(6,Math.round(w/1.84)))
    const step=(w-.42)/cols
    this.box(-w/2,4.04,.024,w,.77,.13,trim,S.Metal)
    for(let col=0;col<cols;col++){
      const x=-w*.5+.21+col*step
      this.panel(x+.027,4.13,.177,step-.054,.53,white,S.Upstairs,(this.bay.seed+col*7)%73)
      if (this.near) {
        const bar = this.at
        this.box(x-.03,4.064,.154,.059,.711,.082,trim,S.Metal)
        this.trimFrom(bar)
      }
    }
    this.box(-w/2,4.76,.034,w,.105,.4,trim,S.Metal)
  }

  write(bay: Bay, near: boolean, firstQuad: number, maxQuads: number, slot = -1) {
    this.start = this.at = firstQuad * 4 * stride
    this.limit = Math.min(this.array.length, this.at + maxQuads * 4 * stride)
    this.bay = bay
    this.near = near
    this.slot = slot
    const random = rng(bay.seed)
    const { trade, variant, paint, cloth } = livery(bay.sign)
    if (bay.portal) {
      this.lobby(bay.portal,variant)
      return (this.at - this.start) / (stride * 4)
    }
    const style = bay.building.style
    const formal = trade === 3 || trade === 5
    const trim = trade === 5 ? 0x493924 : variant === 2 || trade === 3 ? 0x737471 : variant === 0 ? paint : charcoal
    const metal = trade === 2 || trade === 5 || variant === 4 ? brass : aluminum
    const finish = style === 2 || style === 5 || style === 6 ? S.Brick : S.Stone
    const wall = masonry[style], surround = stone[style]
    const w = bay.width, left = -w / 2, right = w / 2
    const pier = (formal ? .367 : .235) + random() * .18
    const opening = this.opening = w - 2 * pier
    const double = opening > 5.2 && (trade === 3 || trade === 5 || random() < .32)
    const door = double ? 1.88 : 1.09
    const aisle = aisles[variant < 3 ? 0 : 1][trade] * (variant % 3 === 1 ? -1 : 1)
    const available = opening - door - .184
    const inset = Math.max(1.06, Math.min(available - 1.06, available * .5 + aisle * opening))
    const flank = available < 2.24 || (random() < .27 && (trade === 3 || Math.abs(aisle) > .07))
    const leftEntry = aisle < 0 || (aisle === 0 && random() < .5)
    const position = flank ? leftEntry ? 0 : available : inset
    const start = left + pier + .092 + position
    this.box(left, .035, .019, w, 4.01, .031, wall, finish)
    for (const x of [left, right - pier]) {
      this.box(x, .037, .056, pier, 3.931, .34, formal ? surround : wall, formal ? S.Stone : finish)
      this.box(x, .037, .06, pier, .386, .372, surround, S.Stone)
      if (formal) {
        this.panel(x + .049, .49, .402, pier - .098, 3.188, surround, S.Flute)
      }
      if (near) {
        const caps = this.at
        this.box(x - .004, 3.823, .284, pier + .008, .109, .165, surround, S.Stone)
        if (formal) for (const y of [.423, 3.69]) this.box(x + .026, y, .343, pier - .052, .062, .092, metal, S.Brass)
        this.trimFrom(caps)
      }
    }
    const stockLeft = position >= available / 2
    this.shopWindow(left + pier, position, trade, trim, paint, variant, position === available, stockLeft)
    this.shopWindow(start + door + .092, available - position, trade, trim, paint, variant, position !== available, !stockLeft)
    this.entrance(start, door, trade, trim, metal)
    this.fascia(left + pier, opening, trade, variant, paint, trim, metal)
    this.box(left, 3.94, .034, w, .136, .442, surround, S.Stone)
    if (formal) {
      const span = Math.min(opening, door + .695)
      const anchor = Math.max(left + pier, Math.min(start + .5 * (door - span), right - pier - span))
      this.canopy(anchor, span, cloth, trade, variant)
    } else this.canopy(left + pier - .038, opening + .076, cloth, trade, variant)
    this.blade(left + pier * .5, trade, trim)
    this.upper(w,trim)
    return (this.at - this.start) / (stride * 4)
  }
}
