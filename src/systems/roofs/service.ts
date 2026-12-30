import { orientedBox,contains,signedArea } from '../../core/city'
import type { Building, City, Section, XZ } from '../../core/types'
import type { Deck } from './footprint'
import { Shape, type Builder } from './parts'
import { Tile } from './atlas'
import { plant } from './equipment'
import { catwalk } from './access'
import { clearFront, davit } from './skyline'

// A service court is only a placement aid. Its rectangular boundary is never
// drawn. Follow the true outside face even on chamfered or L-shaped towers.
export function perimeter(p: Builder, ring: XZ[], height: number, color: number, upper?: XZ[], guard=false) {
  const sign = Math.sign(signedArea(ring))
  const n = ring.length
  if (!sign) return
  for (let i = 0; i < n; i++) {
    const [ax,az] = ring[i], [bx,bz] = ring[(i+1)%n]
    const length = Math.hypot(ax-bx,az-bz)
    if (length < .58) continue
    const x = (ax+bx)*.5 - sign*(bz-az)*.143/length, z = (az+bz)*.5 + sign*(bx-ax)*.143/length
    if (!contains(x,z,ring)) continue
    if (upper && (contains(x,z,upper) || crosses(upper,x,z,(bx-ax)/length,(az-bz)/length,length*.5,.24))) continue
    const protect=guard && length>=9
    p.edge(ax,az,bx,bz,height,color,sign,protect)
    if(protect) guard=false
  }
}

/** Some survey towers end with a small enclosed stair on an otherwise
 * expansive deck. Try service pads between the stair and each outer edge.
 * Descending size order keeps this search bounded on a district load. */
function servicePad(lower: XZ[], upper: XZ[]): Deck | undefined {
  if (lower.length > 96 || upper.length > 100 || !upper.length || !lower.length) return
  const area = Math.abs(signedArea(lower))
  if (area < 235 || Math.abs(signedArea(upper)) > area*.62) return
  const box = orientedBox(lower)
  const c = Math.cos(box.yaw), s = Math.sin(box.yaw)
  for (const [width, depth] of [[26,14], [21,12], [17,10], [14,8], [11,7]]) {
    const dx = (box.w-width)*.5-1.3, dz = (box.d-depth)*.5-1.3
    if (dx < 0 || dz < 0) continue
    for (const a of [-1,1,-.5,.5,0]) for (const k of [0,1,-1,.5,-.5]) {
      const x = box.x + c*dx*a+s*dz*k, z = box.z - s*dx*a+c*dz*k
      if (!contains(x,z,lower) || contains(x,z,upper)) continue
      if (crosses(upper,x,z,c,s,width/2+.33,depth/2+.33) || crosses(lower,x,z,c,s,width/2,depth/2)) continue
      return { x,z,width,depth,yaw:box.yaw,gap:2,court:true }
    }
  }
}

function penthousePlant(p: Builder, deck: Deck, paint: number) {
  const width = deck.width, depth = deck.depth
  const bank = width*.57, east = -width*.194
  const size = width*.31, west = width*.303
  const length = depth*.62
  plant(p, east, 0, bank, depth-.14, true, paint,false,true)
  // Stand-alone sound attenuator, screened motor housing and plenum.
  p.part(0, Shape.Mass, paint, west,0,0,size,2.63,length,Tile.Zinc,Tile.Screen)
  p.part(1, Shape.Mass, 0x808381, west,2.62,-.075*depth,size*.89,.97,length*.54,Tile.Zinc,Tile.Louver)
  p.part(1, Shape.Flat, 0x1e1b1b, west,.02,0,size+.94,1,length+1.29)
  p.part(2, Shape.Steel, 0xcdcabe, west,2.44,0,size+.18,.25,length+.16,Tile.Casing)
  p.part(2, Shape.Steel, 0x414b4f, west,.27,length*.5,1.2,2.13,.21,Tile.Paint,Tile.Door)
  p.part(2, Shape.Mass, 0x6f7270, west,0,0,size+.14,.29,length+.16)
  const count = Math.min(4, Math.floor(bank/3.05))
  const x1 = east + (count-1)*Math.min(3.52,bank/count)*.5 + 1.31, x2 = west-size*.5
  const run = x2-x1
  p.part(2, Shape.Mass, 0x969893, (x1+x2)*.5,0,-.38,run+.25,.86,1.07,Tile.Zinc,Tile.Casing)
  p.part(2, Shape.Flat, 0x1e201e, (x1+x2)*.5,.02,-.38,run+.64,1,1.82)
  for (const i of [-1,1]) {
    const x = west+i*size*.217
    p.part(2, Shape.Pipe, 0x7a8281, x,3.53,-.075*depth,.75,1.21,.75,Tile.Grate)
    p.part(3, Shape.Exhaust, paint, x,4.735,-.075*depth,1.32,1.05,1.32)
    p.part(3, Shape.Pipe, 0x494d4b, x,3.54,-.075*depth,.96,.22,.96)
  }
}

/** A separating-axis test against each segment catches deep cutouts and
 * upper walls entirely inside the proposed mechanical platform. */
function crosses(ring: XZ[], x: number, z: number, c: number, s: number, w: number, d: number) {
  let [px, pz] = ring[ring.length-1]
  let a = (px-x)*c-(pz-z)*s, b = (px-x)*s+(pz-z)*c
  for (let i = 0; i < ring.length; i++) {
    const dx = ring[i][0]-x, dz = ring[i][1]-z
    const u = dx*c-dz*s, v = dx*s+dz*c
    if (!(a < -w && u < -w || a > w && u > w || b < -d && v < -d || b > d && v > d)) {
      if (Math.abs((v-b)*a - (u-a)*b) <= Math.abs(v-b)*w+Math.abs(u-a)*d+.001) return true
    }
    a = u
    b = v
  }
  return false
}

// Search along the long walls of the measured lower section. A ledge must
// contain the whole strip, with a maintenance aisle outside the cooler row.
export function ledge(lower: XZ[], upper: XZ[], narrow=false): Deck | undefined {
  if (!upper.length || !lower.length || lower.length > 72 || upper.length > 100) return
  const area = signedArea(lower)
  if (Math.abs(area) - Math.abs(signedArea(upper)) < (narrow?36:73)) return
  const sign = Math.sign(area)
  const offset = narrow ? 1.78 : 3.32
  const depth = narrow ? 2.64 : 5.5
  let best: Deck | undefined
  for (let i=0; i<lower.length; i++) {
    const [a,b] = lower[i], [u,v] = lower[(i+1)%lower.length]
    const length = Math.hypot(u-a,v-b)
    if (length < 10.5 || length < (best?.width ?? 0) + 1) continue
    const c = (u-a)/length, s = (b-v)/length
    const w = Math.min(20,length-2)
    for (const fraction of [.5,.27,.73]) {
      const width = Math.min(w,2*Math.min(fraction,1-fraction)*length-2)
      if (width < 8 || width <= (best?.width ?? 0)) continue
      const x = a + (u-a)*fraction + sign*s*offset
      const z = b + (v-b)*fraction + sign*c*offset
      if (!contains(x,z,lower) || contains(x,z,upper)) continue
      if (crosses(upper,x,z,c,s,width/2,depth*.5+.04) || crosses(lower,x,z,c,s,width/2,depth*.5+.04)) continue
      best = {x,z,width,depth,yaw:Math.atan2(s,c),gap:2}
    }
  }
  return best
}

/** A narrow service gallery gets a safety rail and shallow intake boxes.
 * Its long outside edge is always at negative Z in the local basis. */
function gallery(p: Builder, deck: Deck, paint: number) {
  const length=deck.width-.31, z=.17-deck.depth*.5
  p.part(1, Shape.Mass, 0x686a66, 0,0,z,length,.41,.3,Tile.Coping)
  p.part(2, Shape.Steel, 0xbcbeb4, 0,.384,z,length+.08,.089,.32,Tile.Coping)
  const n=Math.ceil(length/2.48)
  for(let i=0;i<=n;i++)
    p.part(2, Shape.Steel, 0x717675, (i/n-.5)*(length-.093),.45,z,.073,.74,.072)
  for(const y of [.784,1.15])
    p.part(2, Shape.Steel, 0x989d99, 0,y,z,length,.066,.076)
  if (deck.depth>3) return
  const cells=Math.min(4,Math.floor(length/3.28))
  for(let j=0;j<cells;j++) {
    const x=(j-(cells-1)*.5)*3.26
    p.part(1, Shape.Mass, paint, x,0,.46,2.53,1.18,1.11,Tile.Zinc,Tile.Louver)
    p.part(1, Shape.Flat, 0x222428, x,.021,.46,3.08,1,1.7)
    p.part(2, Shape.Mass, 0x5a5c5a, x,0,.46,2.68,.24,1.24,Tile.Grate)
    p.part(2, Shape.Mass, 0x919690, x-.61,1.174,.46,.89,.23,.91,Tile.Fan)
  }
}

export function setback(p: Builder, b: Building) {
  // Section plans include both surveyed and procedurally stepped massing.
  // Only the former has corresponding entries in the map's optional steps.
  if (b.landmark || b.height < 28) return
  const paint=b.style===2 ? 0x9c9889 : 0xabaeac
  let narrow: Deck | undefined, shelf: Section | undefined
  for (let i = b.sections.length-2; i >= 0; i--) {
    const lower = b.sections[i], upper = b.sections[i+1]
    if (!upper.plan || upper.plan === lower.plan || lower.y1 < 15) continue
    const ring = lower.plan ?? b.outline
    const pad = lower.y1 >= b.height*.67 && servicePad(ring,upper.plan)
    if (pad) {
      p.begin(pad, lower.y1, (b.seed & 1) === 1)
      perimeter(p,ring,.67,b.style===2 ? 0x845e4e : 0x949795,upper.plan)
      penthousePlant(p,pad, b.style===2 ? 0xa09b8e : 0xb0b4b4)
      return p.finish(b,lower,pad)
    }
    const deck = ledge(ring, upper.plan)
    if (!deck) {
      if (!narrow) {
        narrow=ledge(ring,upper.plan,true)
        shelf=lower
      }
      continue
    }
    p.begin(deck, lower.y1, signedArea(ring)<0)
    gallery(p,deck,paint)
    plant(p, 0, 0, deck.width-1, 4.3, deck.width>10, paint,false,lower.y1>61)
    return p.finish(b,lower,deck)
  }
  if(narrow && shelf) {
    p.begin(narrow,shelf.y1,signedArea(shelf.plan??b.outline)<0)
    gallery(p,narrow,paint)
    return p.finish(b,shelf,narrow)
  }
}

/** A wide return of an L-shaped tower can have room for its own intake and
 * exhaust plant. The full main court is excluded, including its clear aisles. */
export function annex(p: Builder, b: Building, court: Deck, city: City) {
  if (!court.court || court.width < 18 || b.height < 27) return
  const section = b.sections[b.sections.length-1]
  const c = Math.cos(court.yaw), s = Math.sin(court.yaw)
  const exclusion: XZ[] = []
  for (const [u,v] of [[1,1],[-1,1],[-1,-1],[1,-1]]) {
    const x = u*court.width*.5, z = v*court.depth*.5
    exclusion.push([court.x+x*c+z*s,court.z-x*s+z*c])
  }
  const deck = ledge(section.plan??b.outline, exclusion)
  if (!deck) return
  const paint = b.style===4 ? 0x7c8687 : 0xb6b9b5
  // A long, clear outside wall on a chamfered tower can take the same
  // maintenance carriage as a rectangular deck. Align to the real facade.
  if (b.height>68 && section.y1-section.y0>6 && (b.seed&7)<5) {
    const drop=Math.min(section.y1-section.y0-1.2,11.6)
    p.begin(deck,section.y1,signedArea(section.plan??b.outline)>0)
    if(clearFront(p,city,0,3.32,section.y1-drop,1.78)) {
      davit(p,0,3.32,drop,(b.seed&32) ? 0xae8a45 : paint,deck.width)
      return p.finish(b,section,deck)
    }
  }
  p.begin(deck,section.y1,b.seed%2 === 0)
  const length = Math.min(14,deck.width-1.2)
  const zinc = 0x929993
  const n = Math.min(4, Math.floor(length/2.8))
  p.part(1, Shape.Mass, paint, 0,0,.53, length,2.1,2.43,Tile.Zinc,Tile.Casing)
  p.part(1, Shape.Flat, 0x1e2021, 0,.02,.53,length+1.16,1,3.59)
  p.part(2, Shape.Mass, 0x4e524f, 0,0,.53,length+.17,.27,2.5)
  p.part(2, Shape.Steel, zinc, 0,2.055,.53,length+.15,.193,2.53,Tile.Zinc)
  p.part(2, Shape.Steel, 0xa7a69e, -length*.21,.66,-.73,length*.47,1.24,.174,Tile.Zinc,Tile.Louver)
  p.part(2, Shape.Steel, 0x989e99, length*.195,.32,-.73,1.17,1.66,.156,Tile.Zinc,Tile.Door)
  p.part(2, Shape.Steel, zinc, length*.5+.068,.47,.53,.185,1.3,1.97,Tile.Zinc,Tile.Louver)
  for(let i = 0; i < n; i++) {
    const x = (i-(n-1)/2)*2.19-length*.107
    p.part(1, Shape.Mass, 0x747b7b, x,2.08,.53,1.4,.46,1.43,Tile.Fan,Tile.Louver)
    p.part(3, Shape.Exhaust, paint, x,2.536,.53,1.52,1.25,1.52)
  }
  for (const side of [-1,1]) {
    const x = length*.38
    const z = .52+side*.39
    p.part(2, Shape.Pipe, zinc, x,2.155,z,.42,1.83,.42)
    p.part(3, Shape.Pipe, 0x656968, x,3.79,z,.5,.25,.5,Tile.Grate)
    p.part(3, Shape.Pipe, 0x565b58, x,2.2,z,.64,.28,.64)
  }
  if (length > 8) catwalk(p,0,-1.38,length-.3)
  return p.finish(b,section,deck)
}

// Search an inscribed service court on irregular roofs. Test all four edges,
// including return vertices inside the court, so machines cannot bridge a notch.
export function serviceArea(b:Building,ring:XZ[]):Deck|undefined{
  if(!ring||ring.length<3||ring.length>160||b.height<9)return
  const {x,z,w,d,yaw}=orientedBox(ring)
  if(d<5||w<8)return
  const c=Math.cos(yaw),s=Math.sin(yaw)
  const corners=ring.map(([a,k]):XZ=>[(a-x)*c-(k-z)*s,(a-x)*s+(k-z)*c])
  function fits(a:number,k:number,u:number,v:number) {
    for(const [xx,zz] of corners)if(Math.abs(xx-a)<u+.07 && Math.abs(zz-k)<v+.07)return false
    if(!contains(a,k,corners))return false
    for(let i=0,j=corners.length-1;i<corners.length;j=i++) {
      const [ax,az]=corners[i], [bx,bz]=corners[j]
      if((ax<a-u&&bx<a-u)||(ax>a+u&&bx>a+u)||(az<k-v&&bz<k-v)||(az>k+v&&bz>k+v))continue
      // Separating axis parallel to the edge normal.
      const nx=bz-az,nz=ax-bx
      if(Math.abs(nx*(a-ax)+nz*(k-az))<=Math.abs(nx)*u+Math.abs(nz)*v+.06)return false
    }
    return true
  }
  // Long gallery wings and asymmetric stair cores rarely have the same
  // proportions as their bounding box. On towers grow each axis separately,
  // checking the full swept rectangle at every step. Keep the cheap search
  // for small lots, which make up most of a district.
  const centers=[[0,0],[-w*.22,0],[w*.22,0],[0,-d*.23],[0,d*.23]]
  if(b.height<42) {
    for(const scale of [.78,.61,.49,.36,.25,.16]) {
      const u=w*scale*.5,v=d*scale*.5
      if(u<2.8||v<2.1)return
      for(const [a,k] of centers)
        if(fits(a,k,u,v))return{x:x+c*a+s*k,z:z-s*a+c*k,width:u*2,depth:v*2,yaw,gap:2,court:true}
    }
    return
  }
  let area=0, court:Deck|undefined
  for(const a of [-w*.24,w*.24]) centers.push([a,d*.24],[a,-d*.24])
  for(const [a,k] of centers) {
    if ((w-2*Math.abs(a))*(d-2*Math.abs(k))<=area) continue
    for(const scale of [.78,.61,.49,.36,.25,.16,.09]) {
      let u=Math.max(2.8,w*scale*.5),v=Math.max(2.1,d*scale*.5)
      if(!fits(a,k,u,v))continue
      for(let step=Math.max(w,d)*.12;step>.15;step*=.5) {
        if(fits(a,k,u,v+step))v+=step
        if(fits(a,k,u+step,v))u+=step
      }
      if (4*u*v>area) {
        area=4*u*v
        const swap=u<v
        court={x:x+c*a+s*k,z:z-s*a+c*k,width:2*Math.max(u,v),depth:2*Math.min(u,v),
          yaw:swap?yaw+Math.PI*.5:yaw,gap:2,court:true}
      }
      break
    }
    if(area>w*d*.76)break
  }
  // A U-shaped top can have an empty center and several deep wings. Try
  // strips parallel to actual outer walls when the box search missed them.
  const outlineArea=signedArea(ring)
  if (area<Math.abs(outlineArea)*.48) {
    const sign=Math.sign(outlineArea)
    for(let i=0;i<ring.length;i++) {
      const [a,k]=ring[i], [u,v]=ring[(i+1)%ring.length]
      const l=Math.hypot(u-a,v-k)
      if(l<8 || (l-1.7)*Math.min(22,l-1.7)<=area) continue
      const c=(u-a)/l, s=(k-v)/l
      for(const depth of [22,15,10,7,4.4]) {
        if(depth>l-1.7 || depth*(l-1.7)<=area) continue
        const x=(a+u)*.5+sign*s*(depth*.5+.63)
        const z=(k+v)*.5+sign*c*(depth*.5+.63)
        if(!contains(x,z,ring))continue
        for(const fraction of [1,.67,.45]) {
          const width=(l-1.7)*fraction
          if(width<depth || width*depth<=area)break
          if(crosses(ring,x,z,c,s,width*.5+.07,depth*.5+.07))continue
          court={x,z,width,depth,yaw:Math.atan2(s,c),gap:2,court:true}
          area=width*depth
          break
        }
      }
    }
  }
  return court
}
