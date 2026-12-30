import { DataTexture, FloatType, RGBAFormat } from 'three'
import { Finish, type Builder, type Home } from '../homes/contract'
import roof from '../cap'
import { design } from '../shell/design'
import { porchPlan } from '../porches/plan'

// Ask the existing roof builder where it placed the coping. Its level zero
// service slope has just one concrete box. Leave zero radii on clear roofs.
function chimney(h:Home, data:Float32Array, offset:number) {
  if (h.garage) return
  const probe:Builder={
    level:0,
    quad(){},tri(){},tube(){},
    box(x,_y,z,w,_height,d,kind,_color,yaw=0) {
      if (kind!==Finish.Concrete) return
      // Sign of the X radius identifies the slope draining along X.
      const across=Math.abs(Math.sin(yaw))>.5
      data.set([x,z,((across?d:w)-.189)*(across?-.5:.5),((across?w:d)-.189)*.5],offset)
    },
  }
  roof(probe,h)
}

// A single compact RGBA32F table on both tiers. Four 16-bit seed keys per
// texel. Each key points to a five-texel site and its floor and opening
// records. A negative pointer leads to a short list of colliding lots.
export function lotTexture(sites:readonly Home[]) {
  const counts=new Uint8Array(65536)
  let texels=16384
  for (const h of sites) {
    if (++counts[h.seed&65535]===2) texels++
    texels+=5+h.floors
    for (const e of design(h).elevations)
      for (const s of e.floors) texels+=s.openings.length
  }
  const rows=Math.ceil(texels/256)
  const data=new Float32Array(256*rows*4)
  let slot=16384
  for (const h of sites) {
    const key=h.seed&65535
    if (data[key]>0) {
      data[4*slot]=data[key]
      data[key]=-slot++
    }
    if (data[key]<0) {
      const list=-4*data[key]
      let k=list+1
      while (k<list+4 && data[k]!==0) k++
      if (k===list+4) continue
      data[k]=slot
    } else data[key]=slot
    data.set([h.x,h.foundation,h.z,h.eave],4*slot)
    data.set([Math.cos(h.yaw),Math.sin(h.yaw),h.w*.5,h.d*.5],4*(slot+1))
    const porch=porchPlan(h)
    if (porch) {
      const lock=h.doorX>0?-1:1
      data.set([h.doorX,porch.half,porch.canopy==='open'?0:porch.reach,
        lock*(h.seed%3===0?2:1)],4*(slot+2))
    }
    chimney(h,data,4*(slot+3))
    const house=design(h)
    const flags=Number(house.prairie) | (Number(house.belt)<<1) |
      (Number(house.grille<0x808080)<<2) | (house.panes<<3)
    data.set([h.floorHeight,h.ridge,flags,house.age],4*(slot+4))
    const plan=slot+5
    slot=plan+h.floors
    for (const e of house.elevations) {
      for (let i=0;i<e.floors.length;i++) {
        const openings=e.floors[i].openings
        // The bottom four bits hold the count. Openings are ordered
        // left to right as seen from outside each facade.
        data[4*(plan+i)+e.side]=16*slot+openings.length
        for (const o of openings) {
          data.set([o.l,o.b,o.r,o.t],4*slot++)
        }
      }
    }
  }
  const tex=new DataTexture(data,256,rows,RGBAFormat,FloatType)
  tex.name='Homes / lots, openings and chimney footprints'
  tex.needsUpdate=true
  return tex
}

