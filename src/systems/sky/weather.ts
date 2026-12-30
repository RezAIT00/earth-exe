import { MathUtils, Vector3 } from 'three'
import type { Frame, SimEvent } from '../../core/types'

// Sun motion is deliberately expressed as a function of the time slider.
// Sun, sky, reflections, water glints and the shadow camera use this one vector.
export function solarDirection(day:number,out:Vector3){
  const t=MathUtils.smoothstep(day,.34,1)
  const bearing=-1.34+1.84*t
  const altitude=.055+.385*t*t+.37*(1-MathUtils.smoothstep(day,.087,.41))
  return out.set(-Math.cos(bearing),altitude,Math.sin(bearing)).normalize()
}

export class Weather {
  storm=0
  flash=0
  dust=0
  private lastStrike=-100
  private lastFireball=-100

  event(e:SimEvent,frame:Frame) {
    if(e.kind==='ui'&&e.action==='reset'){
      this.lastStrike=this.lastFireball=-100
      this.storm=this.flash=this.dust=0
    }
    if(e.kind==='hit'&&e.hit.energy>0) {
      if(e.hit.type==='lightning')this.lastStrike=frame.time
      if(e.hit.type==='meteor'||e.hit.type==='volcano'||(e.hit.type==='atomic'&&!e.hit.innerRadius))this.lastFireball=frame.time
    }
  }

  update(frame:Frame) {
    const since=Math.max(0,frame.time-this.lastStrike)
    const age=Math.max(0,frame.time-this.lastFireball)
    let cover=.93*(1-MathUtils.smoothstep(since,.16,5.9))
    for(const d of frame.disasters) {
      const life=d.duration-d.age
      if(d.type==='lightning')cover=Math.max(cover,(1-MathUtils.smoothstep(life,1.84,2))*.93)
      if(d.type==='tornado'||d.type==='wave'||d.type==='hail'){
        const phase=MathUtils.smoothstep(d.age,0,1.85)*(1-MathUtils.smoothstep(4.1-life,0,4.1))
        cover=Math.max(cover,phase*(d.type==='wave'?.59:1))
      }
    }
    this.storm=frame.storm=cover
    this.flash=frame.reducedMotion?0:Math.exp(-since*13.3)
    this.dust=MathUtils.smoothstep(age,.11,1.76)*(1-MathUtils.smoothstep(age,3,19))
  }
}
