import type { Building, City, Tier } from '../../core/types'
import { clamp, rng } from '../../core/math'
import { Tile } from './atlas'
import { serviceRun } from './access'
import { baffle, enclosure } from './crown'
import { airHouse, bulkhead, flues, plant, skylights, terrace } from './equipment'
import { fitDeck } from './footprint'
import { annex, perimeter, serviceArea, setback } from './service'
import { Builder, Shape } from './parts'
import type { Plan } from './parts'
import { profile } from './profiles'
import { clearFront, davit, fireEscape, mast, waterTower } from './skyline'

const trim = [0x9dabb2, 0xc7bca8, 0xa2735b, 0xbdbab3, 0x656e72, 0xb5a897, 0x999993]
const housings = [0xc4c1b5, 0x9ca4a3, 0xbcb9ac, 0xa4acae, 0xd7d4c8]
const wood = [0xb09577, 0xae9273, 0x998576, 0xbaa68a]

function parapet(p: Builder, w: number, d: number, h: number, color: number) {
  const t = Math.min(.32, d * .106)
  for (const i of [-1, 1]) {
    const x = i * (w - t) / 2, z = i * (d - t) / 2
    p.part(1, Shape.Mass, color, 0, 0, z, w, h, t, Tile.Coping)
    p.part(1, Shape.Mass, color, x, 0, 0, t, h, d - t*2, Tile.Coping)
    if (t < .23) continue
    p.part(2, Shape.Steel, 0xbcbcb4, 0, h - .01, z, w + .07, .083, t + .07, Tile.Coping)
    p.part(2, Shape.Steel, 0xbcbcb4, x, h - .01, 0, t + .07, .083, d - t*2 - .07)
  }
}

/** Zoning follows the measured long axis. Services west, separate program east,
 * a clear route in front of the access door and an aisle inside the parapet. */
function planRoof(p: Builder, b: Building, city: City): Plan | undefined {
  const section = b.sections[b.sections.length - 1]
  if(!section||b.landmark)return
  const outline=section.plan??b.outline
  const deck = fitDeck(b,outline)??serviceArea(b,outline)
  if (!deck) return
  const y = section.y1, thickness = y - section.y0
  const ny = city.map.id === 'nyc', chi = city.map.id === 'chicago', sf = city.map.id === 'sf'
  const random = rng(b.seed ^ 0x33d4d161)
  const industrial = b.style === 6
  const old = b.style === 2 || b.style === 1
  const glazed = b.style === 0 || b.style === 4
  const tall = y > 85
  const tower = y >= 42 && !industrial
  const wall = trim[b.style] ?? 0xb6b5ad
  const metal = housings[Math.floor(random() * housings.length)]
  p.begin(deck, y, random() < .5)
  const margin = clamp(deck.depth * .071, .86, 2.4)
  const w = deck.width - 2*margin, d = deck.depth - 2*margin
  const edge = deck.depth * .5
  const rail = y < 8 ? .34 : (old ? .61 : .77) + random() * .29
  const guard=tower && deck.width>10 && (b.seed&3)!==1
  if (deck.court) perimeter(p, outline, rail, wall, undefined,guard)
  else {
    parapet(p, deck.width, deck.depth, rail, wall)
    if(guard) p.guard(0,-edge+.16,rail,deck.width)
  }
  if (b.name && y > 125 && profile(p, city.map.id, b.name, w, d))
    return p.finish(b, section, deck)
  if (w < 3.5 || d < 2.7 || y < 5.4) {
    if (tower && w>9 && d>1.87) {
      const length=Math.min(w*.78,16), height=d*.81
      p.part(0,Shape.Mass,metal,0,0,0,length,height,d-.16,Tile.Zinc,Tile.Louver)
      p.part(0,Shape.Flat,0x211e1b,0,.017,0,length+1.27,1,d+1.08)
      for(const side of [-1,1])
        p.part(1,Shape.Mass,0x797f7e,side*length*.31,height,0,1.41,.71,1.41,Tile.Fan,Tile.Casing)
    } else if (w > 2.3 && d > 1.7)
      p.part(1, Shape.Mass, metal, 0, 0, 0, 1.22, .78, 1.22, Tile.Fan, Tile.Louver)
    return p.finish(b, section, deck)
  }

  // A small surveyed last floor already represents the stair/elevator
  // enclosure. Give it an exhaust and radio mount instead of stacking another.
  if (b.steps?.length && w*d < 118 && thickness < 10 && y > 22) {
    const shaft = Math.min(1.12,d*.32)
    p.part(0, Shape.Mass, 0x737776, -w*.25,0,0,shaft,.53,shaft,Tile.Grate,Tile.Casing)
    p.part(2, Shape.Exhaust, metal, -w*.25,.522,0,shaft*1.09,.95,shaft*1.09)
    p.part(1, Shape.Flat, 0x282523, -w*.25,.021,0,shaft+.81,1,shaft+.81)
    if (y > 122 || (w>5 && random()<.21)) mast(p,w*.183,0,0,5.2+random()*3.3)
    else p.part(1,Shape.Mass,metal,w*.215,0,0,1.1,.32,1.04,Tile.Zinc)
    return p.finish(b, section, deck)
  }

  const split = w > 9
  const serviceWidth = split ? w * .48 : w
  const west = (serviceWidth - w) / 2
  // On full-block towers a single 14 m condenser bank leaves an entire
  // wing bare. Reserve a separate mechanical lane beyond the main plant.
  const wing=tower && w>=53 && d>13 ? Math.min(24,w*.21) : 0
  const eastWidth = w - serviceWidth - .79 - (wing ? wing+1.57 : 0)
  const east = serviceWidth-w*.5+.79+eastWidth*.5
  if (wing) {
    const end=(w-wing)*.5
    airHouse(p,end,-d*.226,wing,Math.min(7.6,d*.39),metal)
    plant(p,end,d*.24,wing,d*.42,true,metal,false,true)
  }
  const cw = Math.min(serviceWidth - .32, clamp(w * ((tower?.31:.18) + random()*.17), 2.77, tall?25:tower?16:10.2))
  const cd = Math.min(d - .65, clamp(d * ((tower?.415:.32) + random()*.18), 2.3, tall?16:tower?10:6.4))
  const h = (tall ? 5.16 : tower ? 3.67 : 2.65) + random() * (tall ? 2.67 : tower ? 1.37 : .72)
  const cz = -(d - cd) * .31
  const crown = y>62 && cw>5.2 && cd>3.7 && random() < (tall ? (chi?.77:.64) : .37)
  const antenna = cw > 3.6 && cd > 2.8 && y > 39 &&
    random() < (tall ? (chi ? .65 : .41) : .097)
  bulkhead(p, west, cz, cw, cd, h, old ? wall : metal, old, glazed, crown)
  if (crown) enclosure(p,west,cz,cw,cd,h,wall,old,b.seed>>>6)
  if (antenna) {
    const height = tall ? (chi ? 13 : 8) + random()*15 : 5 + random()*3
    mast(p, west, h * (crown ? 1.54 : 1), cz, height)
  } else if (y > 144) {
    const beaconX = west + cw * .24
    const base = h * (crown ? 1.54 : 1)
    p.part(0, Shape.Mass, 0x494a47, beaconX, base, cz, .23, 1, .23)
    p.part(0, Shape.Lamp, 0xff341f, beaconX, base + .94, cz, .42, .51, .42)
  }

  let front = cz + cd/2 + 1.4
  if(tower && d*.5-front>13.2 && serviceWidth>11) {
    airHouse(p, west, front+2.93, serviceWidth, 5.6,metal)
    front+=7.96
  }
  const free = d/2 - front
  if (free >= 1.68 && (tower || industrial || random() < .62))
    plant(p, west, front + free/2, serviceWidth, free, tower || industrial, metal, false, tall && free>2.38)
  else if (free >= 1.22 && old)
    flues(p, west, front + free/2, serviceWidth > 4.2 ? 2 : 1, wall)

  if (split) {
    const outlet = west + cw/2, aisle = serviceWidth - w/2 + .38
    const drop = Math.min(10, thickness - 1.2)
    const crane = y>58 && d > 9 && eastWidth > 6.6 && thickness > 7 && deck.gap < .39 &&
      random() < (glazed ? .81 : tall ? .56 : .32) && clearFront(p, city, east, edge, y - drop, 1.78)
    if (crane) davit(p, east, edge, drop, random() < .24 ? 0xb38a42 : metal,eastWidth)
    const reserve = crane ? 3.6 : 0
    const depth = d - reserve, center = -reserve/2
    const tank = eastWidth > 4.86 && depth > 5 && y > 18 && y < 116 &&
      random() < (ny ? (old || b.style === 5 ? .52 : .24) : chi ? .088 : sf ? .018 : .052)
    if (industrial && eastWidth > 5 && depth > 4.4) {
      skylights(p, east, center, eastWidth, depth)
    } else if (tank) {
      const diameter = Math.min(eastWidth - .7, depth - .85, 3.58 + random() * 1.83)
      const tankZ = center - Math.min((depth - diameter - .85) * .34, 5)
      waterTower(p, east, tankZ, diameter, wood[Math.floor(random() * wood.length)])
      if (eastWidth>6.3)
        serviceRun(p,outlet,cz,aisle,tankZ,east,true)
      const clearance = tankZ + diameter/2 + 1.25, remaining = center + depth/2 - clearance
      if (remaining > 2.2) plant(p, east, clearance + remaining/2, eastWidth, remaining, false, metal)
    } else if (eastWidth > 6.8 && depth > 6.6 && y > 11 &&
               random() < (sf ? .43 : b.style === 5 ? .34 : .14)) {
      terrace(p, east, center, eastWidth, depth, random() > .4)
    } else {
      const double = depth >= 11 && (tower || chi || random() < .24)
      // Leave the service aisle and the intake side of each bank open.
      const spread = tower ? clamp(depth*.207,2.87,7.3) : 2.87
      if (tower && eastWidth>=6.5 && depth*.5-(double?spread:0)>5.36) {
        baffle(p,east,center-depth*.5,eastWidth,tall?3.74:2.57,metal,b.seed)
      }
      if (double) {
        for (const i of [-1, 1]) plant(p, east, center + i*spread, eastWidth, 4.6,
          true, metal, i === 1, tower && i === -1)
      } else plant(p, east, center, eastWidth, depth, tower, metal, false, tower)
      const count = clamp(Math.floor(eastWidth/3.05), 1, tall || double ? 4 : 2)
      const row = Math.min(eastWidth,count*3.52)
      if (eastWidth-row > 2.5 && depth>5.2)
        serviceRun(p,outlet,cz,aisle,center+(double?spread:0)-.7,east-row*.5-.36,false)
    }
  }
  if ((b.style === 2 || b.style === 5) && y > 11 && y < 59 && w > 7.2 && deck.gap < .29 &&
      random() < (ny ? .43 : sf ? .26 : .19)) {
    const floors = clamp(Math.floor((thickness - .9) / 3.16), 0, 3)
    const at = split ? east : 0
    if (floors && clearFront(p, city, at, edge, y - 3.16 * floors, 2.12))
      fireEscape(p, at, edge, floors, rail)
  }
  return p.finish(b, section, deck)
}

export function plansFor(city: City, tier: Tier) {
  const builder = new Builder(tier === 'high' ? 4 : 2)
  const plans: Plan[] = []
  for (const b of city.buildings) {
    const plan = planRoof(builder, b, city)
    if (plan) {
      plans.push(plan)
      const extra = annex(builder,b,plan.deck,city)
      if (extra) plans.push(extra)
    }
    const ledge = setback(builder, b)
    if (ledge) plans.push(ledge)
  }
  return plans
}
