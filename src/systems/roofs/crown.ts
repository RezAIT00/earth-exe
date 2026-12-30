import { Tile } from './atlas'
import { Builder, Shape } from './parts'

const graphite = 0x414b4e, nickel = 0xbfc2bb, pewter = 0x7b8384

// The upper motor room is 73% as wide and 68% as deep as the lower one.
// Keep the back ledge clear for the ladder and guard. The rod or radio base
// lands on the center of the upper roof, between the two screens.
export function enclosure(p: Builder, x: number, z: number, width: number, depth: number,
                          h: number, wall: number, old: boolean, seed: number) {
  const w=width*.73, d=depth*.68, top=h*1.54
  const ribs = Math.min(9, Math.max(3, Math.round(w/1.68)))
  const tall = (seed&1) ? -1 : 1
  const stone = old ? wall : (seed&8) ? 0xb3b3aa : 0x94a4aa
  if (old) {
    // Stepped piers continue the shaft up through the cornice. Recessed
    // fluting and a slim folded coping cast different shadows on each face.
    for (const side of [-1,1]) {
      const end = x+side*w*.484
      p.part(0, Shape.Mass, stone, end,h,z, .56,h*.54+.81,d+.23, Tile.Coping, Tile.Masonry)
      p.part(1, Shape.Steel, pewter, end,top+.76,z,.68,.19,d+.35,Tile.Zinc)
      const front = z+side*d*.5
      for(let i=1;i<ribs;i++) {
        const u=i/ribs-.5, at=x+u*w
        const rise=Math.max(0,.97-2.36*Math.abs(u))
        p.part(1, Shape.Mass, stone, at,h,front,.27,h*.54+rise,.44, Tile.Coping, Tile.Masonry)
        p.part(2, Shape.Steel, 0x827d70, at,h+.28,front+side*.22,.086,h*.54-.32,.052)
      }
      p.part(1, Shape.Steel, graphite, x,h+.28,front,w-.49,.26,.17,Tile.Zinc)
    }
  } else if (seed&2) {
    // A stepped glass wind screen wraps one end of the cooling floor.
    // The top rail follows each bank, interrupted at the expansion joint.
    for (const side of [-1,1]) {
      const face = z+side*d*.5
      for (let i=0;i<2;i++) {
        const at = x+tall*(i-.5)*w*.5
        const rise = (i?.32:.105)*h
        p.part(0, Shape.Mass, i ? 0x8fa9b4 : 0x738891, at,h,face,w*.5,h*.54+rise,.32,Tile.Zinc,Tile.Curtain)
        p.part(1, Shape.Steel, nickel, at,top+rise-.051,face,w*.5,.113,.43,Tile.Zinc)
      }
      for(let j=0;j<=ribs;j++) {
        const u=j/ribs-.5, at=x+tall*w*u
        p.part(2, Shape.Steel, pewter, at,h+.113,face+side*.165,.079,h*(u<0?.645:.86)-.099,.117)
      }
    }
    p.part(1, Shape.Mass, stone, x+tall*w*.5,h,z,.22,h*.86,d-.32,Tile.Zinc,Tile.Screen)
  } else {
    // Twin slatted exhaust baffles with a slot of daylight between them.
    for (const side of [-1,1]) {
      const at=x+side*w*.442, rise=h*(side===tall?.37:.24)
      p.part(0, Shape.Mass, stone, at,top,z,.65,rise,d*.93,Tile.Coping,Tile.Louver)
      p.part(1, Shape.Steel, graphite, at,top+rise-.046,z,.78,.163,d*.94)
      for(const end of [-1,1]) {
        p.part(1, Shape.Steel, nickel, at,h+.11,z+end*d*.47,.29,h*.54+rise,.23)
        p.tie(2, pewter, at,top+rise*.78,z+end*d*.31,at-side*.67,top+.05,z+end*d*.31,.094)
      }
    }
  }
}

/** Acoustical barrier on the far side of an exposed bank. Intake louvers
 * face outwards. A break in the lining leaves room for the access stairs. */
export function baffle(p: Builder, x: number, back: number, width: number, height: number,
                       color: number, seed: number) {
  const length=Math.min(width-.8,21.8)
  const at=x+(width-length)*((seed&16) ? .31 : -.31)
  const z=back+.43
  const n=Math.ceil(length/2.86)
  p.part(1, Shape.Mass, color, at,0,z,length,height,.43,Tile.Coping,Tile.Screen)
  p.part(1, Shape.Flat, 0x262626, at,.024,z,length+.72,1,1.32)
  p.part(2, Shape.Steel, nickel, at,height-.05,z,length+.17,.135,.54,Tile.Zinc)
  p.part(2, Shape.Mass, graphite, at,0,z,length+.13,.2,.55,Tile.Zinc)
  for(let i=0;i<=n;i++) {
    const u=at+length*(i/n-.5)
    p.part(2, Shape.Mass, pewter, u,0,z,.147,height+.04,.58)
    p.tie(3, graphite, u,.043,z+.93,u,height*.76,z+.24,.087)
    p.part(3, Shape.Mass, nickel, u,0,z+.9,.27,.163,.31)
    if(i<n)
      p.part(3, Shape.Steel, 0x525b5b, u+length*.5/n,height*.29,z+.218,
        length/n-.23,height*.51,.118,Tile.Zinc,Tile.Louver)
  }
}
