import { clamp, rng, saturate } from '../../../core/math'
import type { Context, Disaster, Frame } from '../../../core/types'
import { Drop, gravity, smooth } from '../../hydrants/flow'
import { discharge, shutoff } from './pulse'
import type { substrate } from './pavement'
import type { Batch } from './batch'

const tau=2*Math.PI
const SHEET=0, FAN=.4, DROP=1, BEADS=1.25, MIST=2, GRIT=3, CROWN=4, RING=5

export function streams(batch:Batch,d:Disaster,t:number,y:number,scale:number,low:boolean) {
  if (t<=0 || t>shutoff+1.85) return
  const random=rng(d.seed ^ 0x113d0)
  const base=random()*tau
  for (let i=0; i<(low ? 6 : 11); i++) {
    const main=i===0, lateral=i%3===2
    const angle=base+i*2.79+random()*.62
    const tilt=main ? .024 : lateral ? .69+.58*random() : .061+.109*random()
    const up=Math.sqrt(scale)*(main ? 35.5 : lateral ? 8.6+6*random() : 23+11*random())
    const span=Math.min(t,up*(lateral ? .068 : .045))
    const radius=scale*(main ? 1.12 : lateral ? .11+.17*random() : .34+.32*random())
    const gap=main ? 0 : (.42+random()*.58)*scale
    // Sample at the emission times along the stream, so pressure changes
    // travel upwards instead of moving the entire column in one frame.
    batch.write(d.x+gap*Math.cos(angle),y,d.z+gap*Math.sin(angle),radius,
      angle,tilt,t,span,up*discharge(t),up*discharge(t-span/3),
      up*discharge(t-2*span/3),up*discharge(t-span))
  }
}

export class Spray {
  private readonly drop=new Drop()
  private area=0
  private focal=0
  private projected=0
  constructor(private ctx:Context,private batch:Batch,private low:boolean) {}

  begin(height:number) {
    const m=this.ctx.camera.projectionMatrix.elements
    this.area=m[0]*m[5]
    this.focal=.5*height*m[5]
    this.projected=0
  }

  private put(x:number,y:number,z:number,r:number,vx:number,vy:number,vz:number,stretch:number,
              kind:number,seed:number,alpha:number,t:number) {
    if (alpha<.008) return
    const m=this.ctx.camera.matrixWorldInverse.elements
    const depth=-(m[2]*x+m[6]*y+m[10]*z+m[14])
    if (depth<=.12) return
    if (kind<=GRIT) {
      const pixels=r*this.focal/depth
      if (pixels<.38) return
      if (kind===DROP && pixels<1.22) {
        r*=1.22/pixels
        alpha*=pixels/1.22
      }
      // The camera can pass through the fountain. Limit transparent overdraw
      // near the lens, preserving the small beads and pavement splashes.
      const coverage=this.area*r*r*stretch/(depth*depth)
      alpha*=1-smooth((coverage-.033)/.15)
      if (kind!==DROP && kind!==BEADS) {
        const budget=this.low ? 2.8 : 6.8
        alpha*=1-smooth((this.projected/budget-.72)/.28)
        if (alpha<.008) return
        this.projected+=coverage
      }
    }
    if (alpha>=.008) this.batch.write(x,y,z,r,vx,vy,vz,stretch,kind,seed,alpha,t)
  }

  emit(frame:Frame,d:Disaster,t:number,source:number,scale:number,
       ground:ReturnType<typeof substrate>,range:number,n:number,land:boolean) {
    if (t<=0 || t>11.9) return
    const random=rng(d.seed ^ 0x9ab73)
    const wind=frame.wind
    const speed=35.5*Math.sqrt(scale)
    const density=Math.min(1.68,Math.sqrt(1750/n))
    const fade=1-smooth((t-10.5)/1.4)
    const calm=frame.reducedMotion
    const seed=random()
    for (let i=0; i<n; i++) {
      // Interleave all species and stratify launch time. A change of LOD
      // only trims the tail of the same seeded population.
      const j=i%19
      const skim=j===1 || j===9 || j===14
      const side=j===3 || j===10 || j===17
      const kind=j%6===0 ? MIST : j%2===0 || j===3 ? SHEET : DROP
      const sheet=kind===SHEET, mist=kind===MIST
      const period=skim ? 1.45 : side ? 3.57 : 7.65
      const age=(t+period*((seed+i*.618033989)%1))%period
      const launch=t-age
      const u=random(), v=random(), w=random(), theta=random()*tau, phase=random()
      const head=discharge(launch)
      if (head<=.027) continue
      const a=theta+.29*Math.sin(4*launch+phase*11)
      const c=Math.cos(a), s=Math.sin(a)
      const offset=(.17+.96*w)*scale
      const push=skim ? .16+.33*u : side ? .14+.28*u : .027+u*u*(sheet ? .139 : .206)
      const up=skim ? .046+.131*v : side ? .22+.25*v : .77+.324*v
      const force=speed*head
      const vx=c*push*force, vy=up*force, vz=s*push*force
      const drag=mist ? .59+.51*w : sheet ? .17+.126*w : .24+.45*w
      const p=this.drop.fly(age,vx,vy,vz,drag,wind)
      let x=d.x+c*offset+p.x, y=source+p.y, z=d.z+s*offset+p.z
      const alpha=fade*density*(.73+.36*w)*smooth(head*3.9)
      if (p.vy<0 && y<Math.max(2,source+.7)) {
        if (mist) continue
        const level=Math.max(ground(x,z),this.ctx.waterHeight(x,z))
        if (y<level) {
          const after=(level-y)/-p.vy
          if (after>.42 || range>254) continue
          // Retrace the incoming drops to their intersection with the
          // actual free surface. Each impact opens a crown and a ripple.
          x-=p.vx*after
          z-=p.vz*after
          const bed=Math.max(ground(x,z),this.ctx.waterHeight(x,z))+.026
          const size=(.042+after*.77+phase*.108)*clamp(-p.vy*.082,.51,1.27)
          const life=1-smooth(after/.42)
          this.put(x,bed,z,size,0,0,0,1.07+1.57*w,CROWN,phase,alpha*life*.90,after)
          if (range<94 && w<.38) this.put(x,bed,z,size*1.82,0,0,0,1,RING,phase,alpha*life*.43,after)
          continue
        }
      }
      const birth=smooth(age/(skim ? .047 : .18))
      const end=1-smooth((age/period-.82)/.18)
      const vis=alpha*birth*end
      if (mist) {
        const r=scale*(skim ? .48+age*1.7 : .53+Math.min(2.3,age)*(1.23+u*.74))
        this.put(x,y,z,r,p.vx,p.vy,p.vz,1.23,MIST,phase,vis*.17,age)
      } else if (sheet) {
        const r=scale*(.37+.78*w)*(skim ? .155+.34*age : side ? .27+.36*age : .35+.87*Math.min(age,2.1))
        // Coherent slugs turn into irregular white plumes at the apex,
        // then thin into falling, wind-sheared curtains.
        const breakup=1-.8*smooth((age-2.16)/2.66)
        const stretch=1.1+smooth((Math.abs(p.vy)-3)/19)*(.86+1.03*u)
        this.put(x,y,z,r,p.vx,p.vy,p.vz,stretch,side || skim ? FAN : SHEET,phase,vis*breakup,age)
      } else if (!this.low && !calm && range<214 && i%3!==0) {
        const r=scale*(.37+.64*w+.56*Math.min(1.6,age))*(skim ? .51 : 1)
        this.put(x,y,z,r,p.vx,p.vy,p.vz,1.4,BEADS,phase,vis*.93,age)
      } else {
        const r=scale*(.036+.183*w+.29*Math.min(1,age))*(skim ? .54 : 1)
        this.put(x,y,z,r,p.vx,p.vy,p.vz,1.65+1.3*v,DROP,phase,vis,age)
      }
    }
    // Independent streams keep existing dust and mist at their world
    // locations when the camera changes the particle budget.
    if (land && t<1.85 && !calm) {
      const dustRandom=rng(d.seed ^ 0xf976)
      const dust=1-smooth((t-.15)/1.7)
      for (let i=0; i<(this.low ? 12 : 25); i++) {
        const a=i*2.4+seed, r=(1.12+dustRandom())*scale+(2.8+dustRandom()*6.4)*(1-Math.exp(-2.61*t))
        const x=d.x+Math.cos(a)*r, z=d.z+Math.sin(a)*r
        const y=ground(x,z)+.11+(1.16+dustRandom()*.72)*t
        this.put(x+wind.x*t*.21,y,z,.61+1.58*t,0,2,0,1.03,GRIT,dustRandom(),dust*.69*saturate(t*17),t)
      }
    }
    // Fine spray stripped from the apex travels with the air after breakup.
    // It should still be drifting away when the supply valve has closed.
    const count=clamp(Math.round(n/19),14,88)
    const mistRandom=rng(d.seed ^ 0x991e21)
    for (let i=0; i<count; i++) {
      const age=(t+7*((i*.75487766+seed)%1))%7
      const u=mistRandom(), v=mistRandom(), a=mistRandom()*tau
      const launch=t-age, head=discharge(launch)
      if (head<.13) continue
      const depart=(1.16+u*1.21)*head
      if (age<=depart) continue
      const f=age-depart
      const p=this.drop.fly(depart,Math.cos(a)*4.4*head,(.83+v*.18)*speed*head,Math.sin(a)*4.4*head,.22,wind)
      const k=(1-Math.exp(-1.65*f))/1.65
      const x=d.x+p.x+p.vx*k+wind.x*(f-k), z=d.z+p.z+p.vz*k+wind.y*(f-k)
      const y=source+p.y+p.vy*k-gravity*(f-k)/1.65
      if (y<=source) continue
      const opacity=.19*density*fade*smooth(f/.51)*(1-smooth(f/3.68))*smooth((y-source)/4)
      this.put(x,y,z,scale*(1.57+1.6*f),wind.x,-3,wind.y,1.36,MIST,v,opacity,f)
    }
  }
}
