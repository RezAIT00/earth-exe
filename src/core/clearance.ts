import { clamp, saturate } from './math'
import type { City } from './types'
import { contact, supportContact } from '../systems/fracture/load'

// Orbit over the highest supported deck under the eye, including its solid
// rooftop structures. The physics outline stays independent of decoration.
// Distance to the true footprint matters at long slabs and stepped corners.
export function roofLift(city:City,x:number,y:number,z:number,distance:number){
  if(y>1024)return 0
  const footprint={x,z,radius:0}
  const margin=clamp(distance*.012,.3,3.5)
  const safety=clamp(distance*.006,.15,3)
  const approach=clamp(distance*.31,1.2,26)
  let lift=0
  for(const b of city.nearby(x,z,safety+approach)){
    if(b.collapsed||y<(b.minHeight??0)-margin)continue
    // Entering an open arch must not teleport the eye above a skybridge.
    // Keep testing the floor underneath it in case that floor has a parapet.
    let top=b.sections.length-1
    if(b.supports){
      const level=b.sections.find(s=>y>=s.y0&&y<s.y1)
      if(level?.members&&level.phase==='intact'&&supportContact(b,level,footprint,false).distance>safety+margin)
        top=level.index-1
    }
    let last:typeof b.outline|typeof b.outline[]|undefined
    for(let i=top;i>=0;i--){
      const s=b.sections[i]
      if(s.phase!=='intact')continue
      const roof=city.cameraRoofs?.[s.id]||s.y1
      if(roof+margin<=y+lift){
        if(s.y1+32+margin<=y+lift)break
        continue
      }
      const outline=s.plan??b.outline
      const support=s.members??outline
      if(support===last&&!city.cameraRoofs?.[s.id])continue
      last=support
      const d=s.members?supportContact(b,s,footprint,false).distance:contact(b,footprint,false,outline).distance
      if(d>=approach+safety||distance<12&&d>safety)continue
      const u=1-saturate((d-safety)/approach)
      lift=Math.max(lift,(roof+margin-y)*u*u*(3-2*u))
      if(d<=safety)break
    }
  }
  return lift
}
