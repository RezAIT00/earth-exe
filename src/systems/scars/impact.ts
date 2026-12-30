import type { Context,Hit } from '../../core/types'
import { clamp } from '../../core/math'
import { ashRadius } from './ejecta'

const tau=Math.PI*2

// A tower may stand on a mapped masonry pier surrounded by water. There
// is no soil there to heave into a mound across an open river.
export function dryRadius(city:Pick<Context['city'],'waterAt'>,x:number,z:number,r:number){
  if(city.waterAt(x,z))return 0
  let nearest=1.24
  for(let band=1;band<=12;band++){
    let wet=0
    const radius=band*r*.101
    for(let index=0;index<32;index++){
      const t=index*tau/32
      if(city.waterAt(x+radius*Math.cos(t),z+radius*Math.sin(t)))wet++
    }
    if(wet>=16 && band<6)return 0
    if(wet>0)nearest=Math.min(nearest,Math.max(.05,(band-.86)*.101/1.165))
    if(nearest<1&&band>=6)break
  }
  return nearest*r<8 ? 0 : Math.min(r,nearest*r)
}

// One excavated bed per event. Subsequent pressure bands still knock down
// props, but never evict an older bed or seed another eruption of stones.
export function excavates(h:Hit){
  return (h.type==='meteor'||(h.type==='atomic'&&!(h.innerRadius??0)))&&h.energy>.42
}

// Every ground layer must choose the same ring slot even beside a harbour.
// A blast over water still deposits dust on dry land across the shoreline.
// The shader uses the sign of the inverse extent to select this deposit.
export function impactBed(city:Pick<Context['city'],'waterAt'>,h:Hit){
  if(!excavates(h))return
  const blast=h.type==='atomic',reach=h.reach??h.radius
  const proposed=blast?clamp(.153*reach,17,135):clamp(h.radius*(.37-Math.min(.20,h.y*.00069)),14,138)
  const size=dryRadius(city,h.x,h.z,proposed)
  if(!size&&!blast)return
  const inverse=blast?-1/Math.max(48,.79*reach):1/ashRadius(size,h.radius)
  return {size,hole:(size*.704)**2,inverse}
}
