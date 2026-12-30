import { clamp, rng, saturate } from '../../core/math'
import type { Context, Frame } from '../../core/types'
import { Drop, gravity, smooth, type Main } from './flow'

export const maxPackets = 768
export const lowPackets = 302
const tau = 2*Math.PI

// Each packet represents either a torn sheet, a group of drops, suspended
// mist, or an individual impact ring on a horizontal surface.
const SHEET = 0, BEADS = 1, MIST = 2, RING = 3, CROWN = 4
export class Spray {
  private readonly parcel = new Drop()
  private projected = 0
  private area = 0
  private view!: Context['camera']['matrixWorldInverse']['elements']
  count = 0
  constructor(readonly data: Float32Array, readonly low: boolean) {}
  begin(camera: Context['camera']) {
    this.view=camera.matrixWorldInverse.elements
    const p=camera.projectionMatrix.elements
    this.area=p[0]*p[5]
    this.count=this.projected=0
  }
  private put(x:number,y:number,z:number,r:number,vx:number,vy:number,vz:number,
              stretch:number,kind:number,seed:number,alpha:number,phase:number) {
    if (alpha<.006 || this.count>=this.data.length/12) return
    const m=this.view
    const depth=-(m[2]*x+m[6]*y+m[10]*z+m[14])
    if (depth<.15 && kind<RING) return
    if (kind===MIST || kind===SHEET) {
      // Use an upper estimate of each motion-stretched quad's screen area.
      // Skip giant transparent cards at the lens. Always preserve individual
      // droplets and the small wet crowns that anchor the effect to the road.
      const coverage=this.area*r*r*(stretch+Math.min(2,Math.hypot(vx,vy,vz)*(kind===MIST?.013:.006)/r))/(depth*depth)
      const max=kind===MIST ? .135 : .23
      const limit=this.low ? 2.3 : 4.6
      alpha*=1-smooth((coverage/max-.44)/.56)
      alpha*=1-smooth(((this.projected+coverage)/limit-.69)/.31)
      if (alpha<.006) return
      this.projected+=coverage
    }
    const a = this.data, i = 12*this.count++
    a[i] = x; a[i+1] = y; a[i+2] = z; a[i+3] = r
    a[i+4] = vx; a[i+5] = vy; a[i+6] = vz; a[i+7] = stretch
    a[i+8] = kind; a[i+9] = seed; a[i+10] = alpha; a[i+11] = phase
  }

  emit(ctx: Context, frame: Frame, main: Main, age: number, bed: number, fade: number) {
    const {x:ox,z:oz,seed} = main.site
    const range = this.low ? 98 : 151
    const detail = 1-smooth((main.distance-12)/(range*.57))
    const reduced = frame.reducedMotion
    const density = (.2+.8*detail)*(reduced ? .66 : 1)
    const count = Math.ceil((this.low ? 234 : 594)*density)
    const opacity = fade*Math.min(1.77,1/Math.sqrt(density))*(this.low ? 1.38 : 1)
    const wind = frame.wind
    const source = bed+.099
    const random = rng(seed ^ 0x31420)
    for (let i=0; i<count; ++i) {
      // Stratify birth times within a 3.8s window. Random state is consumed
      // before culling, keeping the same parcels across camera LOD changes.
      const offset = (i*.61803399+main.seed)%1
      const t = (age+offset*3.8)%3.8
      const launch = age-t
      const u = random(), v = random(), w = random(), a = random()*tau, phase = random()
      if (launch<0 || launch>=main.lifetime) continue
      const speed = main.speed(launch)
      if (speed < .45) continue
      const kind = i%11===0 ? MIST : i%3===1 ? SHEET : BEADS
      const sheet = kind===SHEET, mist = kind===MIST
      const near = i%9===2
      const pressure = speed/main.head
      const spread = near ? .24+.5*u : .017+(sheet ? .107 : .212)*u*u
      const angle = a+.37*Math.sin(1.73*launch+phase*18.)
      const branch = near && u>.37 ? (v>.5 ? .192 : -.261) : 0
      const push = main.pitch+(branch ? Math.abs(branch)*(.33+main.seed) : 0)+Math.cos(angle)*spread*(branch ? .29 : 1)
      const side = main.skew+branch+Math.sin(angle)*spread*(branch ? .31 : 1)
      const dx = main.sin*push+main.cos*side, dz = main.cos*push-main.sin*side
      const up = branch ? .41+.21*main.seed+w*.23 : near ? .18+.51*v : (sheet ? .91 : .77)+v*(sheet ? .19 : .39)
      const drag = mist ? .64+.73*w : sheet ? .095+.083*w : .11+.41*w
      const p = this.parcel.fly(t,dx*speed,up*speed,dz*speed,drag,wind)
      let x = ox+p.x, y = source+p.y, z = oz+p.z
      const alpha = opacity*smooth(pressure*3.4)*(.67+.33*w)
      const surface = Math.max(main.floor(ctx,x,z),ctx.waterHeight(x,z))
      if (y<=surface) {
        if (p.vy>=0 || mist) continue
        // Rewind along the descending branch to contact. One shallow,
        // outward ballistic bounce plus a crown or a travelling capillary wave.
        const s = (surface-y)/-p.vy
        if (s>.56) continue
        x -= p.vx*s
        z -= p.vz*s
        const floor = Math.max(main.floor(ctx,x,z),ctx.waterHeight(x,z))
        const vertical = Math.min(2.42,-p.vy*(.086+.14*u))
        const rad = (.052+w*.123)*Math.min(1.12,pressure+.3)
        const across = (x-ox)*main.sin+(z-oz)*main.cos
        const gutter = smooth((across-main.curb)*4)*(1-smooth((across-main.curb-4.7)/2.1))
        if (gutter>.04 && (sheet || v<.32)) {
          this.put(x,floor+.009,z,.042+s*(.29+.36*v),0,0,0,1,RING,phase,
            alpha*gutter*.58*(1-smooth(s/.38)),s)
        }
        if (s<.34) {
          this.put(x,floor+.008,z,rad+.95*s,0,0,0,(.92+phase*.72)*(1.-1.6*s),CROWN,phase,
            alpha*(.57+.63*gutter)*(1-smooth(s/.36)),s)
        }
        if (sheet) {
          this.put(x+wind.x*s*.11,floor+.073+s*.39,z+wind.y*s*.11,rad+1.3*s,
            0,1,0,.75,MIST,phase,alpha*.22*(1-smooth(s/.53)),s+.33)
        }
        const vx = p.vx*.19+Math.sin(a)*vertical, vz = p.vz*.19+Math.cos(a)*vertical
        x += vx*s; z += vz*s
        y = floor+s*(vertical-.5*gravity*s)
        if (y<floor || y<main.floor(ctx,x,z) || y<ctx.waterHeight(x,z)) continue
        this.put(x,y,z,rad*(sheet ? .95 : .61),vx,vertical-gravity*s,vz,1.34,
          BEADS,phase,alpha*.99*(1-smooth(s/.48)),s+.51)
        continue
      }

      const birth = smooth((t-(near ? 0 : sheet ? .041 : .09))/.17)
      const stretch = sheet ? 1.41+.85*v : 1.08+.49*u
      if (mist) {
        const r = (.27+.69*t)*(.49+.51*pressure)
        this.put(x,y,z,r,p.vx,p.vy,p.vz,1.48,MIST,phase,
          alpha*.178*birth*(1-smooth((t-1)/1.76)),t)
      } else {
        const scale = (.5+.66*w)*(.6+.4*pressure)
        const r = sheet ? (.081+.29*Math.min(t,1.4))*scale : (.026+.136*Math.min(1,t))*scale
        const breakup = sheet ? 1-.77*smooth((t-.57)/1.1) : 1
        this.put(x,y,z,r,p.vx,p.vy,p.vz,stretch,kind,phase,
          alpha*birth*breakup*(sheet ? 1.12 : 1),t)
      }
    }
    // A shallow, continually replenished skirt against the fractured rim.
    const n = Math.ceil((this.low ? 16 : 38)*density)
    for (let i=0; i<n; i++) {
      const a = i*2.39996+main.seed*42
      const t = (age+.613*i)%.68
      const head = main.speed(age-t)
      const phase = random(), v = head*(.056+.181*phase), speed = head*(.041+.148*random())
      const vx = Math.cos(a)*speed, vz = Math.sin(a)*speed
      const x = ox+vx*t, z = oz+vz*t, y = source+t*(v-.5*gravity*t)
      if (head<.8 || y<main.floor(ctx,x,z) || y<ctx.waterHeight(x,z)) continue
      this.put(x,y,z,.056+t*.21,vx,v-gravity*t,vz,1.52,i%3===0 ? SHEET : BEADS,
        phase,opacity*clamp(head/9,0,1)*saturate(1-t/.68),t)
    }
  }
}
