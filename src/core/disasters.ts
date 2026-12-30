import type { Context, Disaster, Power } from './types'
import { expansion } from '../systems/powers/pulses'
import { clamp, hash } from './math'
// Keep the original six shortcuts stable across updates and replays.
const catalog = {
  meteor: {label:'Meteor',radius:210,duration:4.5,picked:true,
    help:'A burning impactor punches through the point you mark.'},
  quake: {label:'Earthquake',radius:510,duration:6,picked:false,
    help:'Send a seismic shock through the foundations.'},
  tornado: {label:'Tornado',radius:150,duration:18,picked:false,
    help:'Send a moving funnel along your line of sight.'},
  wave: {label:'Tsunami',radius:530,duration:18,picked:false,
    help:'Drive a surge from open water across your target. Inland, aim along your view.'},
  singularity: {label:'Black hole',radius:345,duration:10,picked:false,
    help:'Pull the district into a collapsing gravity well.'},
  lightning: {label:'Lightning',radius:85,duration:2,picked:true,
    help:'Flash through one roof with three electrical strikes.'},
  shatter: {label:'Shatter',radius:4.2,duration:2.75,picked:true,
    help:'Break a window or chip the surface of a roof or street.'},
  ignite: {label:'Ignite',radius:19,duration:8,picked:true,
    help:'Start a fire on the selected floor or patch of ground.'},
  geyser: {label:'Water main',radius:29,duration:11,picked:false,
    help:'Rupture a pipe and blast vehicles and debris upward.'},
  wrecking: {label:'Wrecking ball',radius:21,duration:7,picked:true,
    help:'Swing a steel ball through the point you mark.'},
  boulder: {label:'Boulder',radius:37,duration:10,picked:false,
    help:'Roll a tumbling rock along your line of sight.'},
  sinkhole: {label:'Sinkhole',radius:79,duration:10,picked:false,
    help:'Open the ground under the foundations.'},
  laser: {label:'Orbital beam',radius:29,duration:7,picked:true,
    help:'Cut a glowing path away from the camera.'},
  hail: {label:'Hailstorm',radius:163,duration:11,picked:false,
    help:'Hammer rooftops and streets with falling ice.'},
  volcano: {label:'Volcano',radius:260,duration:19,picked:false,
    help:'Raise a volcanic vent and flood the streets with lava.'},
  atomic: {label:'Atomic blast',radius:665,duration:16,picked:false,
    help:'Unleash a thermal flash, expanding shock wave and rising cloud.'},
} satisfies Record<Power,{label:string;radius:number;duration:number;picked:boolean;help:string}>
export const powers = Object.keys(catalog) as Power[]
export const labels = Object.fromEntries(powers.map(key=>[key,catalog[key].label])) as Record<Power,string>
export const help = Object.fromEntries(powers.map(key=>[key,catalog[key].help])) as Record<Power,string>
export function effectRadius(power:Power,strength:number){return catalog[power].radius*(.24+.76*strength)}
export interface Action {
  tick:number; type:Power; x:number;y:number;z:number; dx:number;dz:number; strength:number; seed:number; upstream?:number
}
export const FIXED=1/60,MAX_EFFECTS=8
export class Director {
  private serial=0
  private sequence=0
  constructor(private ctx:Context) {}
  get active(){return this.ctx.frame.disasters}
  plan(type:Power,x:number,y:number,z:number,dx:number,dz:number,strength:number,tick:number):Action {
    const len=Math.hypot(dx,dz)
    if(len<.00001){dx=0;dz=-1}else{dx/=len;dz/=len}
    const seed=hash(this.ctx.city.map.id+'/'+type+'/'+this.sequence+++'/'+tick)
    return {type,x,y,z,dx,dz,strength:clamp(strength,.5,1.6),seed,tick}
  }
  trigger(a:Action){
    if(this.active.length>=MAX_EFFECTS) return false
    const {type,x,y,z,dx,dz,strength,seed}=a
    const radius=effectRadius(type,strength)
    const upstream=type==='wave'?a.upstream??radius*.8:0
    const d:Disaster={id:++this.serial,type,x:x-dx*upstream,y:type==='singularity'?Math.max(120,y+65):catalog[type].picked?Math.max(0,y):0,
      z:z-dz*upstream,radius,strength,age:0,duration:catalog[type].duration,dx,dz,seed,ox:x,oz:z,upstream}
    this.active.push(d)
    this.ctx.emit({kind:'start',disaster:d})
    return true
  }
  step(){
    for(let i=this.active.length-1;i>=0;i--) {
      const d=this.active[i]
      // Timings are integer ticks. A paused frame or slow-motion replay can never duplicate a pulse.
      const step=Math.round(d.age*60)+1
      d.age=step*FIXED
      const {type,radius,strength,dx,dz,age}=d
      const pulse=(energy:number,r=radius,y=d.y)=>{
        this.ctx.hit({x:d.x,y,z:d.z,radius:r,type,energy:energy*strength,dx,dz,seed:(d.seed^Math.imul(step,991))>>>0})
      }
      switch(type) {
        case 'meteor':
          if(step===93){pulse(2.42+.32*Math.max(0,strength-1));this.shudder(d,.93)}
          // Energy reaching the foundations is delayed by the impact height.
          // This is a structural wave and must not ignite a duplicate fireball.
          if(step===97+Math.round(Math.max(0,d.y)*60/343)&&d.y>=0&&!this.ctx.city.waterAt(d.x,d.z)){
            const energy=(.55+Math.min(1.23,d.y/125))*(.66+.34*strength)*strength
            this.ctx.hit({x:d.x,y:.1,z:d.z,radius:radius*(.76+.21*strength),type:'collapse',energy,
              dx,dz,seed:(d.seed^196739)>>>0})
            this.shudder(d,.55)
          }
          break
        case 'lightning':
          if(step===9||step===25||step===52){pulse(step===9?.84:step===25?.48:.38);this.shudder(d,.24)}
          break
        case 'quake':
          if(step>=9&&step<=189&&(step-9)%36===0){pulse(.264,radius*(.35+.65*(step-9)/180));this.shudder(d,.4)}
          break
        case 'tornado': {
          const advance=25*age
          const sweep=28*Math.sin(age*.89)*Math.min(1,age*.6)
          d.x=d.ox+dx*advance-dz*sweep
          d.z=d.oz+dz*advance+dx*sweep
          if(step%6===0&&age<17.45)pulse(.115*Math.min(1,age*1.3))
          break
        }
        case 'singularity':
          if(step%6===0&&step<480)pulse(.028+.02*age/8,radius*(.42+.58*Math.min(1,age*.3)))
          if(step===480){pulse(1.1);this.shudder(d,.72)}
          break
        case 'wave': {
          const advance=age*95-(d.upstream??radius*.8)
          d.x=d.ox+advance*dx; d.z=d.oz+advance*dz
          if(step%12===0&&age<17.5)pulse(.445)
          break
        }
        default:
          expansion[type](this.ctx,d,step)
          break
      }
      if(step>=Math.round(d.duration*60))this.active.splice(i,1)
    }
  }
  private shudder(d:Disaster,amount:number) {
    const c=this.ctx.camera.position
    const distance=Math.hypot(d.x-c.x,d.y-c.y,d.z-c.z)
    this.ctx.shake(clamp(amount*Math.sqrt(d.strength)*1200/(700+distance),.03,1))
  }
}
