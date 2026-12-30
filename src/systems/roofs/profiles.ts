import { Tile } from './atlas'
import { bulkhead, plant, terrace } from './equipment'
import { Builder, Shape } from './parts'
import { mast } from './skyline'

const slate = 0x46515a, limestone = 0xc2bcae, seam = 0x959c9b

/** A fluted drum. Use the same 24-sided shell as a water tank, including
 * its shadow silhouette, and seal the opening with a shallow metal cap. */
function lantern(p: Builder, x: number, z: number, y: number, diameter: number, h: number) {
  p.part(0, Shape.Tank, 0xc3d3d6, x,y,z,diameter,h,diameter,Tile.Zinc,Tile.Curtain)
  p.part(0, Shape.Cap, 0x939d9b, x,y+h-.06,z,diameter+.21,.46,diameter+.21,Tile.Cap,Tile.Cap)
  const count=diameter>7 ? 24 : 12
  for(let j=0;j<count;j++) {
    const a=j*Math.PI*2/count, u=diameter*.5*Math.cos(a), v=diameter*.5*Math.sin(a)
    p.part(1, Shape.Mass, 0xd6d3c7, x+u,y,z+v,.137,h+.13,.137)
    if(j%3===0) p.part(2, Shape.Steel, 0xe7d59c, x+u,y+h-.77,z+v,.162,.63,.162, Tile.Light)
  }
  for(const t of [.04,.51,.96]) {
    // A narrow open hoop, without an internal cap crossing the drum.
    p.part(2, Shape.Hoop, seam, x,y+h*t,z,diameter+.14,.155,diameter+.14)
  }
}

/** Interpreted crowns for the named, rectangular towers left in the ordinary
 * building pass. Keep the same inset and section transform as the generic kit.
 * A changed survey or a small namesake falls through to the normal layout. */
export function profile(p: Builder, city: string, name: string, w: number, d: number) {
  if (city==='nyc' && name==='14 Wall Street' && Math.min(w,d)>13) {
    const span=Math.min(w,d)*.97
    // Seven diminishing terraces, with a shadow reveal below each lip.
    for(let i=0;i<7;i++) {
      const breadth=span*(1-i*.136)
      p.part(0, Shape.Mass, limestone, 0,i*1.42,0,breadth,1.42,breadth,Tile.Membrane,Tile.Masonry)
      p.part(1, Shape.Steel, 0xd0c6ae, 0,i*1.42+1.21,0,breadth+.24,.226,breadth+.24,Tile.Coping)
      p.part(2, Shape.Steel, 0x786e60, 0,i*1.42+1.1,0,breadth+.09,.115,breadth+.09)
    }
    p.part(0, Shape.Pyramid, 0x887c68, 0,9.94,0,span*.182,1.32,span*.182,Tile.Cap,Tile.Cap)
    return true
  }
  if (city==='nyc' && name==='70 Pine Street' && w>12 && d>9) {
    const width=Math.min(15,w*.89), depth=Math.min(10,d*.74)
    p.part(0, Shape.Mass, limestone, 0,0,0,width,3.68,depth,Tile.Coping,Tile.Masonry)
    p.part(0, Shape.Mass, 0x847b6e, 0,3.68,0,width*.55,4.8,depth*.67,Tile.Zinc,Tile.Screen)
    for(const side of [-1,1]) {
      for(const j of [-2,-1,0,1,2]) {
        const x=j*width*.109, h=10.2-Math.abs(j)*1.95
        p.part(0, Shape.Mass, 0xd0c6b3, x,0,side*depth*.348,width*.071,h,depth*.157,Tile.Coping,Tile.Masonry)
        p.part(1, Shape.Steel, seam, x,h-.28,side*depth*.348,width*.078,.34,depth*.179,Tile.Zinc)
      }
    }
    p.part(0, Shape.Mass, 0xbeb49b, 0,8.48,0,4,2.53,4,Tile.Coping,Tile.Curtain)
    p.part(0, Shape.Pyramid, seam, 0,11,0,4.3,3.52,4.3,Tile.Cap,Tile.Cap)
    p.part(0, Shape.Mass, 0xc2c1b6, 0,13.83,0,.42,6.88,.42)
    p.part(0, Shape.Lamp, 0xff341f, 0,20.64,0,.41,.43,.41)
    return true
  }
  if (city==='chicago' && name==='311 South Wacker Drive' && w>20 && d>15) {
    const width=Math.min(w*.89,29), depth=Math.min(d*.84,20)
    p.part(0, Shape.Mass, 0x8b7269, 0,0,0,width,3.7,depth,Tile.Membrane,Tile.Screen)
    lantern(p,0,0,3.7,Math.min(11,depth*.57),9.9)
    for (const i of [-1,1]) for(const j of [-1,1])
      lantern(p,i*width*.349,j*depth*.315,3.7,depth*.25,4.36)
    for(const side of [-1,1]) for(let i=-1;i<=1;i++) {
      const at=i*2.33, z=side*depth*.391
      p.part(1, Shape.Mass, seam, at,3.7,z,1.96,1.38,1.96,Tile.Fan,Tile.Louver)
      p.part(3, Shape.Fan, limestone, at,5.07,z,1.97,.168,1.97)
    }
    return true
  }
  if (city==='chicago' && name==='900 North Michigan' && w>25 && d>17) {
    const width=w*.78, depth=d*.81
    p.part(0, Shape.Mass, 0xc9bcab, 0,0,0,width,4.6,depth,Tile.Membrane,Tile.Screen)
    p.part(0, Shape.Mass, 0x686b69, 0,4.6,0,width*.14,2.28,depth*.67,Tile.Zinc,Tile.Louver)
    for(const i of [-1,1]) for(const j of [-1,1]) {
      p.part(1, Shape.Mass, seam, i*width*.14,4.6,j*1.56,2.56,1.72,2.58,Tile.Fan,Tile.Louver)
      const size=Math.min(6.3,depth*.33), x=i*(width-size)*.5,z=j*(depth-size)*.5
      p.part(0, Shape.Mass, 0xa3bdc6, x,4.6,z,size,5.26,size,Tile.Zinc,Tile.Curtain)
      p.part(0, Shape.Pyramid, 0x6c8185, x,9.86,z,size+.13,3.86,size+.13,Tile.Cap,Tile.Cap)
      for(const a of [-1,1]) for(const b of [-1,1])
        p.part(1, Shape.Mass, limestone, x+a*size*.49,4.6,z+b*size*.49,.49,5.42,.49)
    }
    return true
  }
  if(city==='sf' && name==='181 Fremont Tower' && w>12 && d>8) {
    const x=w*.24
    p.part(0, Shape.Mass, slate, 0,0,0,w*.89,4.59,d*.69,Tile.Zinc,Tile.Screen)
    p.part(0, Shape.Mass, 0x8ca1ac, -w*.134,4.59,0,w*.51,2.19,d*.52,Tile.Zinc,Tile.Curtain)
    p.part(0, Shape.Mass, seam, x,4.59,0,.39,13.9,.39)
    for(const side of [-1,1]) {
      p.tie(0, limestone, x,4.59,side*d*.31,x,14.31,0,.224)
      p.tie(0, seam, -w*.39,4.59,side*d*.31,x,10.7,0,.19)
      p.tie(1, limestone, x,4.59,side*d*.31,-w*.39,6.83,side*d*.29,.178)
    }
    p.part(0, Shape.Lamp, 0xff341f, x,18.42,0,.41,.43,.41)
    return true
  }
  if (city === 'chicago' && name === '875 N Michigan' && w > 42 && d > 27) {
    const width = w*.69, depth = d*.44
    p.part(0, Shape.Mass, 0x34393c, 0, 0, 0, width, 5.9, depth, Tile.Zinc, Tile.Screen)
    p.part(0, Shape.Mass, slate, 0, 5.9, 0, width*.86, 3.7, depth*.73, Tile.Membrane, Tile.Louver)
    for (const side of [-1, 1]) {
      const x = side * w * .187
      p.part(0, Shape.Mass, slate, x, 9.6, 0, 4.2, 1.6, 4.2, Tile.Zinc, Tile.Casing)
      const height = side === 1 ? 59 : 56
      mast(p, x, 11.2, 0, height)
      // Four-sided lattice under each aerial, with alternating diagonal braces.
      for (const j of [-1, 1]) {
        p.tie(0, seam, x + j*1.72, 11.1, -1.5, x, 47, 0, .29)
        p.tie(0, seam, x + j*1.72, 11.1, 1.5, x, 47, 0, .29)
        for (let k = 0; k < 6; k++) {
          const a = 1-k/6, b = 1-(k+1)/6, flip = k%2 ? -1 : 1
          p.tie(1, seam, x + flip*1.72*a, 11.1 + k*5.98, j*1.5*a,
            x - flip*1.72*b, 11.1 + (k+1)*5.98, j*1.5*b, .124)
        }
      }
      plant(p, 0, side*d*.36, w*.52, 5.2, true, seam)
    }
    return true
  }
  const glass = city === 'chicago' && name === 'Two Prudential Plaza'
  const copper = city === 'nyc' && (name === '200 Liberty Street' || name === '225 Liberty Street')
  if ((glass || copper) && w > 30 && d > 26) {
    const height = glass ? 16.3 : 9.1
    const width = Math.min(w*.65, 37), depth = d*.62
    const band = glass ? 0x91a7b4 : 0x689083
    p.part(0, Shape.Mass, glass ? slate : limestone, 0, 0, 0, width+1, 5.4, depth+1, Tile.Zinc, Tile.Screen)
    p.part(0, Shape.Pyramid, band, 0, 5.4, 0, width, height, depth, Tile.Cap, Tile.Cap)
    p.part(1, Shape.Steel, seam, 0, 5.13, 0, width+1.3, .3, depth+1.3, Tile.Zinc)
    for (const i of [-1, 1]) {
      plant(p, 0, i*d*.416, width, 3.12, true, seam)
      for (const j of [-1, 1])
        p.tie(1, band, i*width*.5, 5.4, j*depth*.5, 0, 5.4+height, 0, .23)
    }
    if (glass) {
      p.part(0, Shape.Mass, seam, 0, 4.8+height, 0, .64, 12.2, .64)
      p.part(0, Shape.Lamp, 0xff331c, 0, 16.9+height, 0, .53, .62, .53)
    }
    return true
  }
  const liberty = city === 'nyc' && (name === 'One Liberty Plaza' || name==='28 Liberty')
  const water = city === 'nyc' && name === '55 Water Street'
  const california = city === 'sf' && (name === 'California Center' || name==='555 California Street')
  if ((water || california || liberty) && w > 46 && d > 22) {
    const bronze = 0x846858, paint = california ? bronze : liberty ? 0x404546 : 0xb6b1a7
    const width = w*.69, depth = d*.33, z = -d*.115
    const h = california ? 7.1 : 5.3
    p.part(0, Shape.Mass, paint, 0, 0, z, width, h, depth, Tile.Membrane, Tile.Screen)
    p.part(0, Shape.Mass, slate, 0, h, z, width*.81, 2.4, depth*.67, Tile.Zinc, Tile.Louver)
    for (const side of [-1, 1]) {
      const wall = z + side * depth * .5
      p.part(1, Shape.Mass, paint, 0, h - .41, wall, width, .43, .43)
      for (let i = -7; i <= 7; i++) {
        const height = california ? h + 1.55 - Math.abs(i)*.19 : h
        p.part(1, Shape.Mass, paint, i*width/14.2, 0, wall, .41, height, .82)
      }
      plant(p, side*w*.25, d*.295, w*.32, 5.4, true, seam)
      if (water) plant(p, side*w*.25, -d*.392, w*.32, 4.4, true, seam)
    }
    mast(p, -w*.195, h+2.4, z, california ? 8 : 13)
    bulkhead(p, 0, d*.23, 5.5, 4.3, 3.2, paint, false, true, false)
    return true
  }
  if (city === 'sf' && name === 'Park Tower at Transbay' && w > 29 && d > 14) {
    const x = -w*.21
    bulkhead(p, x, 0, w*.36, d*.49, 5.6, 0x96acb7, false, true, true)
    for (let i = -3; i <= 3; i++) {
      p.part(0, Shape.Mass, 0x7a9ca7, x + i*w*.065, 0, -d*.291, w*.063, 8.4 + i*.67,
        .57, Tile.Zinc, Tile.Curtain)
    }
    terrace(p, w*.23, 0, w*.43, d*.87, false)
    return true
  }
  return false
}
