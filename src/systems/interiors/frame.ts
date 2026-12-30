import type { Vector3 } from 'three'
import { clamp, rng } from '../../core/math'
import type { Home } from '../homes/contract'
import { Stock, X, Z, point } from './stock'

export interface Exposure {
  sx: number
  sz: number
  floor: number
  detached: boolean
  char: number
  close: boolean
}

const stud = .038, depth = .089, spacing = .4064
const pine = 0xd1ab7e, old = 0xaa805b, cut = 0xdfbf94, steel = 0x747576
const Y = point(0,1,0)
type Locate = (along: number, up: number, out?: number) => Vector3

// Tear through a thin backed sheet in short, irregular steps. The exposed
// chalk line and its back paper catch light from opposite sides of the wall.
function lining(g: Stock, at: Locate, length: number, height: number, paint: number, seed: number) {
  const random = rng(seed)
  const pieces = Math.ceil(length * (g.close ? 9 : 3))
  let x = 0, y = height * .92
  for (let i = 1; i <= pieces; i++) {
    const u = i === pieces ? length : length * (i + random() * .6 - .3) / pieces
    const v = Math.max(.09, height * (1 - .74 * (u / length) ** 2 - random() * .25))
    const a = at(x, .022, .044), b = at(x, y, .044)
    const c = at(u, v, .044), d = at(u, .022, .044)
    const e = at(x, y, .061), f = at(u, v, .061)
    g.face(at(x, .022, .061), e, f, at(u, .022, .061), paint, .62, .97)
    g.face(a, b, c, d, 0xb6a692, .6, .9)
    g.face(b, e, f, c, 0xeee1c9)
    if (i === pieces) g.face(d, c, f, at(u, .022, .061), 0xd9c6b4)
    if (g.close && i % 5 === 2) {
      // A loose fold of paper, curling away from the core.
      g.face(e, at(x, y - .081, .077), at(u - .018, v - .104, .075), f, 0xe2d5ba)
    }
    x = u
    y = v
  }
}

function services(g: Stock, at: Locate, axis: Vector3) {
  // Cable between two studs with its clips still fixed, outlet box and
  // chipped ivory faceplate. These dimensions are in metres.
  const start = spacing, span = spacing * 2
  const wire = (t: number) => at(start + t * span, 1.18 - .37 * t - 1.35 * t * (1 - t),
    .037 + .06 * Math.sin(t * Math.PI))
  for (let j = 0; j < 9; j++) g.member(wire(j/9), wire((j+1)/9), .012, .012, axis, 0x433b33, false, false)
  for (const t of [0, 1]) {
    const a = wire(t)
    g.member(a, a.clone().addScaledVector(axis, .02), .025, .026, Y, steel, false, false)
  }
  const x = start + span - .052
  g.member(wire(1), at(x,.45,.025), .012, .012, axis, 0x514638, false, false)
  g.member(at(x,.309), at(x,.452), .082, .089, axis, 0x555759, false, false)
  g.member(at(x,.32,.049), at(x,.447,.049), .078, .009, axis, 0xeee5cc, false, false)
  for (const y of [.35,.412]) for (const dx of [-.008,.008]) {
    g.member(at(x+dx,y,.054), at(x+dx,y+.011,.054), .004, .002, axis, 0x353433, false, false)
  }
}

function tornCable(g: Stock, at: Locate, axis: Vector3, height: number, bay: number) {
  const end = spacing * bay
  const sag = (t: number) => at(end - 2.5 * spacing * (1 - t),
    height - .045 - t * (1.95 - t * 1.61), .043 + Math.sin(Math.PI*t)*.12)
  let a = sag(0)
  for (let i = 1; i <= 10; i++) {
    const b = sag(i/10)
    g.member(a,b,.014,.013,axis,0x302d29,false,false)
    a = b
  }
  for (const b of [at(end+.02,height-.57,.096), at(end-.19,height-.97,.17),
    at(end-.24,height-1.32,.2), at(end-.223,height-1.43,.186)]) {
    g.member(a,b,.014,.013,axis,0x302d29,false,false)
    a = b
  }
  g.member(a,at(end-.202,height-1.47,.18),.008,.006,axis,0xb87b50,false,false)
}

// The first complete bays retain a double top plate. Beyond that the
// continuous sill supports a tapering row of individually sheared studs.
function wall(g: Stock, at: Locate, axis: Vector3, run: number, full: number,
  height: number, seed: number, paint: number, opening: boolean, partition = false) {
  if (run < .25) return
  const random = rng(seed)
  const rail = (a: number, b: number, y: number, thick: number, color: number, broken = false) =>
    g.member(at(a, y), at(b, y), thick, depth, axis, color, broken)
  rail(0, run, stud / 2, stud, old, true)
  const head = height - stud * 2
  const window = opening && full > 2.25 && head > 2.32
  const left = spacing * 2, right = spacing * 5
  const upright = (x: number, bottom: number, top: number, broken = false) => {
    const lean = broken ? (random() - .5) * Math.min(top * .24, .26) : 0
    g.member(at(x,bottom), at(x + lean,top, -Math.abs(lean) * .4), stud, depth, axis, pine, broken)
  }
  const bays = Math.floor(full / spacing)
  const torn = bays >= (window ? 8 : 5) ? bays - 1 : -1
  if (full > 0) {
    rail(0, full + .1, head + stud * .5, stud, pine, true)
    rail(0, full + .04, head + stud * 1.5, stud, old, true)
    upright(.066, stud, head)
  }
  if (window) {
    for (const x of [left + stud, right - stud]) upright(x, stud, 2.12)
    rail(left + stud * .5, right - stud * .5, 2.214, .188, old)
    rail(left + stud * 1.5, right - stud * 1.5, .83, stud, pine)
    g.member(at(left, .864, .022), at(right, .864, .022), .03, .14, axis, paint)
  }
  for (let i = 0; i * spacing < run - .075; i++) {
    const x = i ? i * spacing : .02
    if (window && x > left && x < right) {
      upright(x, stud, .811)
      upright(x, 2.308, head)
      continue
    }
    if (i === torn) {
      upright(x, stud, .6 + random() * .39, true)
      g.member(at(x,head), at(x+.18,head-.38-random()*.53,.11), stud, depth, axis, old, true)
      continue
    }
    if (x <= full) {
      upright(x, stud, head)
      if (g.close) {
        if (!partition && i % 3 === 0) {
          // Galvanized tie crossing the stud / plate joint, nail heads
          // proud on the outside face of the strap.
          g.member(at(x,head-.142,-.046),at(x,head+.057,-.046),.032,.004,axis,steel,false,false)
          for (const dy of [-.125,-.078,.032]) {
            g.member(at(x,head+dy,-.048),at(x,head+dy,-.051),.009,.009,Y,0xc9c7ba,false,false)
          }
        }
        for (const y of [head - .034, head - .077]) {
          g.member(at(x,y,.043), at(x,y,.048), .009, .009, Y, steel, false, false)
        }
      }
    } else {
      const fraction = (run - x) / (run - full)
      const top = (.47 + .48 * random()) * fraction * (full ? height : height * .56)
      upright(x, stud, Math.min(head, .15 + top), true)
    }
  }
  if (full < .9) return
  // Fire blocks, damaged lining and the last fragment of base moulding.
  if (full > spacing * 2 && !window) {
    for (let i = 0; i < bays; i++) {
      if (i === torn || i+1 === torn) continue
      rail(i * spacing + .018, (i + 1) * spacing - .018, height * .51 + (i%2) * stud, stud, old)
    }
  }
  const len = Math.min(run - .08, full * (.6 + random() * .42))
  const plaster = partition ? paint : [0xd5c7b4,0xb9c0bd,0xd8ccba,0xc5c3b3][(seed>>4)&3]
  lining(g, at, len, window ? .79 : height * (.56 + .35 * random()), plaster, seed ^ 0xa318)
  g.member(at(0,.071,.071), at(len,.071,.071), .099, .02, axis, 0xd3cbb9, true)
  if (g.close && full > 1.31 && !window) {
    const back: Locate = (x,y,z = 0) => at(x,y,-z)
    services(g, back, axis.clone().negate())
  }
  if (partition) return
  if (bays >= 4) {
    // A strip still fixed at the top, with a torn diagonal mouth.
    const top: Locate = (x,y,z) => at(x,height-y,z)
    lining(g,top,Math.min(2.46,full*.78),window ? .51 : .68,plaster,seed ^ 0x343)
    if (g.close) tornCable(g,at,axis,height,bays)
  }
  // Several surviving weatherboards on the outer face, each with a
  // different break line. Only partly exposed walls retain this covering.
  for (let i = 0; i < 5; i++) {
    const y = .082 + i * .143
    const end = Math.min(full, (.43 + random() * .4) * len)
    g.member(at(0,y,-.058), at(end,y,-.058), .14, .028, axis, paint, true)
  }
  g.member(at(0,.803,-.065), at(Math.min(len,1.85),.49,-.133), .138, .025, axis, paint, true)
}

function deck(g: Stock, y: number, w: number, d: number, upper: boolean, garage: boolean, seed: number) {
  const random = rng(seed)
  const foot = upper ? y - .23 : -.13
  // Pressure-treated sill and rim boards meet over the bearing wall. The
  // slab under a garage goes straight to the grade, without a crawl space.
  const slab = garage || y < .36
  const concrete = slab ? y : y - .205
  const center = (foot + concrete) * .5
  const base = upper ? old : 0xa39d90
  const plinth = (a: Vector3, b: Vector3, axis: Vector3) => {
    const pieces = g.close && !upper && !slab ? Math.ceil(a.distanceTo(b)/1.25) : 1
    for (let i = 0; i < pieces; i++) {
      const start = a.clone().lerp(b,i/pieces), end = a.clone().lerp(b,(i+1)/pieces)
      g.member(start, end, concrete - foot, .236 - (i%2) * .007, axis, base, false, false)
    }
  }
  plinth(point(-.118,center,0),point(w,center,0),Z)
  plinth(point(0,center,.118),point(0,center,d),X)
  const landing = Math.min(2.48, d - .19)
  if (slab) {
    const middle = (w + .118) * .5
    g.member(point(middle,center,.118),point(middle,center,landing),w - .118,concrete-foot,
      Y, 0x938e82, false, false)
    return
  }
  const mid = y - .116
  g.member(point(-.03,mid,0),point(w,mid,0),.178,.057,Z,old,true)
  g.member(point(0,mid,.03),point(0,mid,d),.178,.057,X,old,true)
  // The wall plates sit on the subfloor. These edge strips bridge the
  // 27 mm from each rim joist to finished floor level.
  g.member(point(-.06,y-.014,0),point(w,y-.014,0),.028,.114,Z,old)
  g.member(point(0,y-.014,.057),point(0,y-.014,d),.028,.114,X,old)
  const width = Math.min(3.9, w - .23)
  if (!upper) {
    // End of a short interior bearing line, tied down to the footing.
    g.member(point(width-.08,foot,landing),point(width-.08,concrete,landing),.25,.25,Z,base,false,false)
  }
  g.member(point(0,mid,landing),point(width,mid,landing),.178,.095,Z,old)
  g.member(point(.057,y-.014,landing),point(width,y-.014,landing),.028,.104,Z,old)
  for (let i = 1; i * spacing < width; i++) {
    const x = i * spacing
    g.member(point(x,mid,0), point(x,mid,landing - .047), .178, .043, X, pine)
    const over = Math.min(d - landing, .28 + random() * 1.28)
    g.member(point(x,mid,landing+.047),point(x,mid,landing+over),.178,.043,X,old,true)
  }
  // A ragged edge of parquet/subfloor still fixed to the joists.
  const strips = g.close ? 12 : 4
  const step = Math.min(1.49, landing - .04) / strips
  for (let i = 0; i < strips; i++) {
    const z = (i+.5) * step, len = width * (.68 + .31 * random())
    g.member(point(.058,y-.014,z+.057),point(len,y-.014,z+.057),.028,step-.003,Z,i%3 ? old : pine,true)
  }
}

// Rafters only survive where the top storey is supported. In a lower
// storey break, the same top plates carry torn floor joists instead.
function overhead(g: Stock, h: Home, floor: number, y: number, along: number, across: number,
  side: boolean, seed: number) {
  const random = rng(seed)
  const at: Locate = side ? (u,v,w=0) => point(w,y+v,u) : (u,v,w=0) => point(u,y+v,w)
  const axis = side ? Z : X
  const roof = floor + 1 === h.floors
  const slope = roof ? (h.ridge-h.eave) * 2 / (h.roof === 'hip' ? Math.min(h.w,h.d) : side ? h.w : h.d) : 0
  // Sink a pitched heel into the plate so the short hip jacks also bear
  // on the wall even when their horizontal ties have been torn away.
  const heel = roof ? .06 : .086
  const max = Math.min(across * .48, 3.4)
  let last = 0, previousRows = 0
  for (let i = 0; i * spacing * 1.5 < along - .24; i++) {
    const x = .16 + i * spacing * 1.5
    const length = Math.min(max, roof && h.roof === 'hip' ? x + .1 : max) * (.29 + .7 * random())
    const rise = slope * length
    g.member(at(x,heel),at(x,heel+rise,length),.172,.043,axis,cut,true)
    if (roof && length > .85) {
      g.member(at(x,.047),at(x,.047,length * .92),.094,.041,axis,old,true)
      g.member(at(x,.06,length*.68),at(x,heel+rise*.68,length*.68),.05,.041,axis,pine)
    }
    if (last && (i < 3 || i === 4)) {
      // Broken strips of sheathing tie adjacent members together. Short
      // staggered courses follow the actual pitch, including hip setbacks.
      const normal = side ? point(-slope,1,0) : point(0,1,-slope)
      const lift = heel + .089 * normal.length()
      const interval = .177 / normal.length()
      const rows = Math.min(i === 1 ? 5 : 3,Math.floor(Math.min(last,length) / interval))
      for (let j = 0; j < rows; j++) {
        const t = interval * (j + .5), v = slope * t + lift
        const start = x - spacing * 1.5 + (j < previousRows ? .006 : 0)
        const end = i === 1 ? x + .004 : x + .15 + random() * .11
        g.member(at(start,v,t),at(end,v,t),.171,.017,normal,
          roof ? h.shingles : old,i !== 1)
      }
      previousRows = rows
    } else previousRows = 0
    last = length
  }
}

export function framing(h: Home, exposure: Exposure) {
  const { floor, detached, close, char, sx, sz } = exposure
  const seed = h.seed ^ (floor * 1177), random = rng(seed)
  const g = new Stock(seed, close, char)
  const y = h.foundation + h.floorHeight * floor
  const short = detached && random() < .22
  const frontDoor = sz > 0 && !floor
  const w = Math.min(h.w - .55, 3.7 + random() * 3.6)
  const d = Math.min(h.d - .55, 4.2 + random() * 3.5)
  const end = frontDoor ? h.garage ? .26 : Math.max(.26, h.w * .5 - sx * h.doorX - .88) : w
  const u = Math.min(w, end)
  const v = d
  const solid = (run: number) => short || run < 1.32 ? 0 :
    Math.floor((run - .18) * (detached ? .45 + random() * .45 : .94) / spacing) * spacing + .04
  const a = solid(u), b = solid(v)
  const top = floor + 1 === h.floors
  const height = h.floorHeight - (top ? .21 : .23)
  const front: Locate = (x,t,z=0) => point(x,y+t,z)
  const side: Locate = (x,t,z=0) => point(z,y+t,x+.047)

  deck(g, y, w, d, floor > 0, h.garage, seed)
  wall(g, front, Z, u, a, height, seed, h.paint, !frontDoor && !h.garage)
  wall(g, side, X, v, b, height, seed ^ 0xb7c, h.paint, true)
  if (!short && !h.garage) {
    const z = Math.min(2.48, d - .19)
    const len = Math.min(w - .46, 2.3 + random() * 1.37)
    const partition: Locate = (x,t,o=0) => point(x,y+t,z+o)
    const paint = [0xb6c3b5, 0xd4c5ab, 0x9faeb4, 0xcabcb4][seed & 3]
    wall(g, partition, Z, len, Math.min(len - .3, 1.7 + random()), height * (.68 + .26 * random()),
      seed ^ 0xcaf, paint, false, true)
  }
  if (!short) {
    const alongSide = h.roof === 'gable' || (h.roof === 'hip' && b >= a)
    overhead(g,h,floor,y+height,alongSide ? b : a,alongSide ? h.w : h.d,alongSide,seed ^ 0x572)
  }
  const geometry = g.geometry()
  // Mirror from the retained corner. The mesh itself supplies the house's
  // yaw and world offset. All three axes stay in metres.
  geometry.translate(-h.w*.5+.24,0,-h.d*.5+.24)
  return geometry
}
