import { Tile } from './atlas'
import { Builder, Shape } from './parts'

const frame = 0x636763, galvanized = 0xb4b9b4, painted = 0xa18950

/** Longitudinal steps use the first bay at the end of the cooler, keeping
 * the aisle continuous. The open side has a kick plate and two guard rails. */
export function catwalk(p: Builder, x: number, z: number, width: number) {
  const left = x-width/2, right = x+width/2
  const start = left+1.75, center = (right+start)/2, span = right-start
  const back = z-.49
  p.part(2, Shape.Flat, 0x252320, x,.019,z,width+.64,1,1.61)
  p.part(2, Shape.Steel, frame, center,.929,z,span,.157,1.02,Tile.Grate,Tile.Zinc)
  p.part(2, Shape.Steel, 0x888679, center,1.07,back,span,.13,.067,Tile.Zinc)
  const bays = Math.ceil(span/2.8)
  for (let i=0; i<=bays; i++) {
    const at = start+.05+(span-.1)*i/bays
    p.part(2, Shape.Mass, frame, at,0,back+.032,.087,2.112,.089)
    p.part(3, Shape.Mass, frame, at,0,z+.445,.085,.941,.085)
    p.part(3, Shape.Mass, 0x83827b, at,0,back+.032,.292,.132,.298)
    if (i<bays) p.tie(3, frame, at,.11,back+.032,at+span/bays,.95,back+.032,.063)
  }
  for (const y of [1.59,2.084])
    p.part(2, Shape.Steel, y>2 ? painted : galvanized, center,y,back+.032,span,.059,.059)
  for (const side of [-1,1]) {
    const edge = z+side*.431
    p.tie(2,frame,left,.05,edge,start+.06,1.012,edge,.093)
  }
  // Keep the treads with the stringers even on low.
  for (let i=0; i<6; i++) {
    p.part(2, Shape.Steel, galvanized, left+.152+i*.29, .101+i*.18, z,.312,.074,.918,Tile.Grate)
  }
  p.part(3, Shape.Mass, frame, left+.086, 0,back+.032,.079,1.12,.079)
  p.tie(3,painted,left+.071,1.1,back+.032,start+.08,2.119,back+.032,.07)
  p.part(3, Shape.Mass, frame, right-.066,1.08,z+.425,.078,1.031,.078)
  p.part(3, Shape.Steel, galvanized, right-.066,2.084,z,.062,.062,.94)
}

// Insulated return and feed pipes share a ladder rack. Placing the supports
// first keeps the pipes grounded even when the near clamps disappear.
function rack(p: Builder, ax: number, az: number, bx: number, bz: number, finish: number) {
  const length = Math.hypot(bx-ax,bz-az)
  if (length < .23) return
  const alongX = ax !== bx
  const w = alongX ? length+.13 : .61, d = alongX ? .61 : length+.13
  const x=(ax+bx)*.5, z=(az+bz)*.5
  p.part(2, Shape.Flat, 0x1a1919, x,.026,z,w+.54,1,d+.54)
  p.part(2, Shape.Steel, frame, x,.284,z,w,.117,d,Tile.Grate,Tile.Casing)
  const bays = Math.max(1, Math.ceil(length/3.1))
  for (let i=0; i<=bays; i++) {
    const u = ax+(bx-ax)*i/bays, v = az+(bz-az)*i/bays
    p.part(2, Shape.Mass, 0x666866, u,0,v,alongX?.196:.62,.31,alongX?.62:.196)
    if (i>0 && i<bays) {
      p.part(4, Shape.Steel, frame, u,.39,v,alongX?.092:.595,.203,alongX?.595:.092)
    }
  }
  for (const side of [-1,1]) {
    const u = alongX ? 0 : .145*side, v = alongX ? .145*side : 0
    p.tie(3, side>0 ? finish : galvanized, ax+u,.498,az+v,bx+u,.498,bz+v,.211,Shape.Pipe)
  }
}

/** A compact offset is needed between the door path and the condenser bank.
 * The elbow and far terminal house the turns and valve manifolds. */
export function serviceRun(p: Builder, outlet: number, start: number, aisle: number,
                           end: number, terminal: number, tank: boolean) {
  if (terminal-aisle < .93 || aisle-outlet < .6) return
  const metal = tank ? 0x778276 : 0x9da4a2
  if (Math.abs(start-end)<.82) {
    rack(p,outlet,end,terminal,end,metal)
  } else {
    rack(p,outlet,start,aisle,start,metal)
    rack(p,aisle,start,aisle,end,metal)
    rack(p,aisle,end,terminal,end,metal)
    for (const bend of [start,end]) {
      p.part(2,Shape.Mass,0x777c79,aisle,0,bend,.668,.636,.668,Tile.Zinc,Tile.Casing)
      p.part(3,Shape.Mass,galvanized,aisle,.63,bend,.715,.088,.715,Tile.Casing)
    }
  }
  if (!tank) {
    p.part(2,Shape.Mass,0x797e7a,terminal,0,end,.574,1.22,.846,Tile.Zinc,Tile.Casing)
    p.part(3,Shape.Steel,galvanized,terminal,1.208,end,.606,.076,.927)
  }
}
