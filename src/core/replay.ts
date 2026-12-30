import { Ray, Vector3, type Vector3Like } from 'three'
import {scenePose,lastTick,type SkylineShot} from './scenes'
import { roofLift } from './clearance'
import { aimAt } from './city'
import { effectRadius, FIXED, type Action } from './disasters'
import { clamp, lerp, saturate } from './math'
import type { CameraPose } from './orbit'
import type { City } from './types'
import { target as wreckingAim, type Target } from '../systems/powers/wrecking/swing'
import { trajectory } from '../systems/powers/boulder/pulse'
import { FIRST, INTERVAL, LAST } from '../systems/powers/laser/pulse'
import type { Surface } from '../systems/powers/shatter/surface'

// The eye never affects simulation input. A shot can be abandoned, rejoined,
// slowed or paused without changing the seed, original aim or event time.
export type Recording = Action & { scene?:SkylineShot; yaw:number; pitch:number; range:number }
export function record(action:Action,eye:Vector3Like):Recording {
  const x=eye.x-action.x,z=eye.z-action.z,d=Math.hypot(x,z)
  return {...action,range:Math.hypot(d,eye.y-action.y),yaw:d>.01?Math.atan2(x,z):Math.atan2(-action.dx,-action.dz),
    pitch:clamp(Math.atan2(eye.y-action.y,d),.06,1.46)}
}
type Adjustment={turn:number;rise:number}
const ease=(x:number)=>{const u=saturate(x);return u*u*(3-2*u)}

export function compose(a:Recording,ticks:number,still:boolean,roof:number,site?:Surface,ball?:Target,plunge?:number):CameraPose {
  const r=effectRadius(a.type,a.strength),t=ticks*FIXED
  const u=still?.4:ease(t/7),drift=still?0:u-.35,heading=Math.atan2(-a.dx,-a.dz)
  let {x,z,yaw}=a, height=0,distance=r*2,pitch=.3,move=0
  switch(a.type){
    case 'shatter': {
      const wall=site?.kind==='wall'
      if(site){x=site.center.x;z=site.center.z;height=site.center.y}
      else height=a.y
      if(wall){
        yaw=Math.atan2(site.normal.x,site.normal.z)+.23+drift*.14
        pitch=.098
        distance=clamp(2.1*Math.max(site.height,site.width*.56),3.3,7.6)+.9*u
        height-=.12
      }else{
        distance=5.6+.9*u
        pitch=.86+u*.2
        yaw+=drift*.18
      }
      break
    }
    case 'ignite':
      height=a.y+.16*r;distance=clamp(a.range*.89,r*.81,r*1.48)+r*.42*u
      pitch=clamp(a.pitch,.085,.7);yaw+=drift*.12
      break
    case 'geyser':
      height=r*(.28+.41*u);distance=r*(1.85+.42*u);pitch=.658-u*.43;yaw+=drift*.31
      break
    case 'wrecking':
      height=a.y+r*1.04;distance=r*(4.96-.47*u);pitch=clamp(a.pitch,.3,.61)
      if(ball){
        const normal=ball.heading+Math.PI*.5
        yaw=normal+(Math.cos(heading-normal)<0?Math.PI:0)+.115*drift
        x-=ball.dx*r*1.02;z-=ball.dz*r*1.02
      }else yaw=heading+1.31
      break
    case 'boulder': {
      const path=trajectory(still?172:ticks,still?undefined:plunge)
      move=r*(path.advance+.58);height=r*(1.15+Math.min(3.6,.67*path.lift))
      yaw=heading+1.02+drift*.22;pitch=.29
      distance=r*(5.82+(still?0:3.9*(1-ease(t/1.38))))
      if(still){move=r*6.3;distance=r*12.4}
      else if(plunge!==undefined){
        const spray=ease((ticks-plunge)/100)
        height+=r*spray*1.57
        distance+=r*spray*6.1
        pitch-=.08*spray
      }
      break
    }
    case 'laser':
      move=(clamp(still?(LAST+FIRST)/2:ticks,FIRST,LAST)-FIRST)/INTERVAL*.48*r
      height=Math.max(r*.85,roof*.56,a.y*.71);distance=Math.max(r*(still?10.4:5.55),roof*1.36)
      yaw=heading+.81+drift*.16;pitch=.44
      break
    case 'lightning':
      height=a.y+r*.39;distance=r*(2.76-.72*u);pitch=clamp(a.pitch,.21,.66);yaw+=drift*.2
      break
    case 'sinkhole':
      height=Math.min(42,roof*.32);distance=Math.max(roof*1.16,r*(3.88-.69*u))
      pitch=.64+.31*u;yaw+=drift*.32
      break
    case 'hail':
      height=Math.max(roof*.44,26);distance=Math.max(roof*1.49,r*(2.45-.63*u))
      pitch=.29+.05*u;yaw+=drift*.23
      break
    case 'meteor': {
      const fall=still?.23:1-ease(t/1.6)
      height=a.y+r*(.22+fall*.65);distance=Math.max(r*(2.62+.51*u),roof*1.56)
      pitch=.255+.11*u;yaw+=drift*.24
      break
    }
    case 'quake':
      height=Math.max(17,roof*.33);distance=Math.max(roof*1.65,r*(1.06-.24*u))
      pitch=.23+.15*u;yaw+=drift*.2
      break
    case 'tornado':
      height=Math.max(roof*.43,r*.78);distance=Math.max(roof*1.68,r*(4.12-.56*u))
      move=still?194:25*Math.min(17.6,t);pitch=.21;yaw=heading+1.07+.18*drift
      break
    case 'wave': {
      const d=95*t-(a.upstream??r*.8)
      move=still?0:clamp(d,-r*.69,r*.57)
      distance=Math.max(roof*1.3,r*(1.12-.23*u));height=Math.max(roof*.27,r*.112)
      yaw=heading+Math.PI+.29+drift*.16;pitch=.27+.14*u
      break
    }
    case 'singularity':
      height=Math.max(120,a.y+65);distance=Math.max(roof*1.62,r*(2.36-.51*u))
      pitch=.28+.21*u;yaw+=drift*.4
      break
    case 'volcano':
      height=r*(.31+.29*u);distance=r*(3.62+.52*u);pitch=.26-.05*u;yaw+=drift*.26
      break
    case 'atomic':
      height=r*(.16+.28*u);distance=r*(1.74+.56*u);pitch=.19-.055*u;yaw+=drift*.2
      break
  }
  return {x:x+move*a.dx,z:z+move*a.dz,height,distance,yaw,pitch}
}

function blocked(city:City,p:CameraPose,adj:Adjustment){
  const yaw=p.yaw+adj.turn,pitch=Math.min(1.49,p.pitch+adj.rise)
  const dir=new Vector3(-Math.sin(yaw)*Math.cos(pitch),-Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
  const eye=new Vector3(p.x,p.height,p.z).addScaledVector(dir,-p.distance)
  const building=city.at(eye.x,eye.z,eye.y)
  if(building&&!building.collapsed||roofLift(city,eye.x,eye.y,eye.z,p.distance)>.36)return true
  // The subject can occupy the last part of the sightline.
  return !!aimAt(city,new Ray(eye,dir),p.distance*.82)?.building
}

// Pick one clear approach for the whole shot. Searching every frame could
// abruptly switch sides as a tower comes down, even with the clock paused.
function approach(city:City,frames:CameraPose[]):Adjustment {
  const options=[[0,0],[.39,.02],[-.39,.02],[0,.24],[.76,.13],[-.76,.13],[0,.53],[1.59,.23],[-1.59,.23],[0,.98]]
  let result={turn:0,rise:0},best=Infinity
  for(const [turn,rise] of options){
    const adj={turn,rise}
    let cost=0
    for(let i=0;i<frames.length&&cost<best;i++)if(blocked(city,frames[i],adj))cost+=i===0?2:1
    if(cost<best){best=cost;result=adj}
    if(!cost)break
  }
  return result
}

export class Playback {
  readonly scene?:SkylineShot
  readonly actions:Recording[]
  readonly end:number
  index=0
  private shot=-1
  private since=-Infinity
  private roof=0
  private adjust?:Adjustment
  private still=false
  private surfaces=new Map<number,Surface>()
  private ball?:Target
  private splashes=new Map<number,number>()
  plunge(seed:number,tick:number){this.splashes.set(seed,tick)}
  constructor(log:Recording[],public follow=false) {
    this.scene=log.length===1?log[0].scene:undefined
    const start=this.scene?0:log[0]?.tick??0
    this.actions=log.map(a=>({...a,tick:a.tick-start}))
    this.end=this.scene?lastTick(this.scene):(this.actions.at(-1)?.tick??0)+20*60
  }
  get current(){return this.follow&&this.shot>=0?this.shot:Math.max(0,this.index-1)}
  surface(seed:number,s:Surface){
    this.surfaces.set(seed,s)
    if(this.actions[this.shot]?.seed===seed)this.adjust=undefined
  }
  pose(city:City,tick:number,still:boolean) {
    if(!this.follow||!this.actions.length){this.shot=-1;return}
    if(this.scene)return scenePose(this.scene,tick,still)
    const latest=Math.max(0,this.index-1)
    if(this.shot<0||this.shot!==latest&&tick-this.since>=(still?156:66)){
      this.shot=latest
      this.since=tick
      this.adjust=undefined
    }
    const a=this.actions[this.shot],elapsed=Math.max(0,tick-a.tick)
    const frame=(at:number)=>compose(a,at,still,this.roof,this.surfaces.get(a.seed),this.ball,this.splashes.get(a.seed))
    if(!this.adjust||still!==this.still){
      this.still=still
      this.ball=a.type==='wrecking'?wreckingAim({...a,ox:a.x,oz:a.z,radius:effectRadius(a.type,a.strength)},city):undefined
      this.roof=0
      for(const b of city.nearby(a.x,a.z,Math.min(175,effectRadius(a.type,a.strength)*1.6)))if(!b.collapsed)
        this.roof=Math.max(this.roof,b.height)
      this.adjust=approach(city,still?[frame(elapsed)]:[frame(elapsed),frame(elapsed+108),frame(elapsed+310)])
    }
    const p=frame(elapsed)
    p.yaw+=this.adjust.turn
    p.pitch=Math.min(1.49,p.pitch+this.adjust.rise)
    return p
  }
}
