import * as T from 'three'
import type { Hit } from '../../core/types'
import { clamp, rng } from '../../core/math'
import type { Kind, Site } from './layout'

export const ground=.16
export interface Fall {
  start:number; duration:number; dx:number; dz:number
  travel:number; height:number; tilt:number; turns:number; support:number
}

const resistance:Record<Kind,number>={tree:.34,lamp:.28,signal:.36,sign:.16,rack:.23,
  hydrant:.42,bin:.11,mail:.21,shelter:.35,bench:.205}
export function impact(site:Site,h:Hit,damage:number) {
  const x=site.x-h.x,z=site.z-h.z
  const dy=Math.max(0,h.y-(site.kind==='tree'?8:4))*(h.type==='singularity' ? .18 : .64)
  const d2=x*x+z*z+dy*dy
  if(d2>=h.radius*h.radius||d2<(h.innerRadius??0)**2||h.energy<=0||h.type==='shatter') return damage
  const exposure=1-Math.sqrt(d2)/(h.reach??h.radius)
  const tough=resistance[site.kind]*(.85+.38*((site.seed>>>0)%113)/113)
  const gain=h.type==='quake' ? .57 : h.type==='burn' ? (site.kind==='tree' ? .44 : .075) : 1
  return damage+gain*h.energy*exposure/tough
}

const footprint:Record<Kind,[number,number]>={
  tree:[.17,.17], lamp:[.13,.13], signal:[.16,.16], sign:[.09,.26],
  mail:[.302,.29], hydrant:[.23,.19], bin:[.23,.23], bench:[.94,.282],
  rack:[.87,.391], shelter:[2.15,.82]
}
export function burned(site:Site,h:Hit){
  const distance=(site.x-h.x)**2+(site.z-h.z)**2
  if(h.type==='meteor')return h.energy>.42&&distance<h.radius*h.radius*.39
  if(h.type==='atomic')return h.energy>.42&&distance<h.radius*h.radius&&distance>=(h.innerRadius??0)**2&&distance<(h.reach??h.radius)**2*.45
  return false
}
export function fall(site:Site,h:Hit,now:number,reduced:boolean):Fall {
  const random=rng(h.seed^site.seed)
  const k=site.kind, root=k==='tree'||k==='lamp'||k==='signal'||k==='sign'
  const cyclone=h.type==='tornado', pull=h.type==='singularity'
  let angle=Math.atan2(site.z-h.z,site.x-h.x)
  if(pull) angle+=Math.PI
  else if(cyclone) angle+=1.95
  else if(h.type==='wave'&&h.dx!==undefined&&h.dz!==undefined) angle=Math.atan2(h.dz,h.dx)
  angle+=(random()-.5)*(h.type==='quake'?3:.44)
  // Large, rectangular props settle on a broad face.
  if(k==='shelter'||k==='bench') angle=Math.PI*.5-site.yaw+(Math.sin(angle+site.yaw)<0?Math.PI:0)
  const dx=Math.cos(angle),dz=Math.sin(angle)
  const along=Math.cos(angle+site.yaw), side=Math.sin(angle+site.yaw)
  const blast=clamp(h.energy,pull||cyclone ? .83 : .2,1.7)*(reduced ? .48 : 1)
  const fling=(!root&&(cyclone||pull||h.type==='meteor'||h.type==='atomic'||h.type==='wave'))||(pull&&k!=='tree')
  const speed=fling ? (6+random()*11)*blast : root ? .06 : 2*blast
  const height=fling?(.6+random()*2.9)*blast*(pull||cyclone?3:1):root?0:.18
  const duration=fling?Math.max(.61,Math.sqrt(height*8/9.81)):root?1.02+random()*.63:.67
  const dims=footprint[k]
  const support=root ? dims[0] : k==='bin' ? .314 : Math.abs(along)*dims[0]+Math.abs(side)*dims[1]
  const stripped=burned(site,h)
  const tilt=k==='tree'?Math.atan2(5.8*site.height,(stripped?1.21:2.12)*site.width):
    k==='lamp'?Math.atan2(7.46,Math.max(.05,3.4*side)):
    k==='signal'?Math.atan2(5.17,Math.max(.12,4.46*side)):Math.PI*.5
  return {dx,dz,start:now,duration,height,travel:Math.min(37,speed*duration),tilt,
    turns:fling&&height>1.6&&!root&&!reduced?1:0,support}
}

const spin=new T.Matrix4(), axis=new T.Vector3(), scale=new T.Vector3()
export function pose(out:T.Matrix4,s:Site,m:Fall|undefined,now:number,terrain?:(x:number,z:number)=>number|undefined) {
  out.makeRotationY(s.yaw).scale(scale.set(s.width,s.height,s.width))
  if(!m) return out.setPosition(s.x,terrain?.(s.x,s.z)??ground,s.z)
  const t=clamp((now-m.start)/m.duration,0,1.34)
  const u=Math.min(t,1), bounce=Math.max(0,(t-1)/.34)
  const rebound=4*bounce*(1-bounce), travel=m.travel*(u+.045*bounce)
  const rotation=m.tilt*(u*(.19+.81*u)-.058*rebound)+m.turns*2*Math.PI*u
  const lift=4*m.height*u*(1-u)+m.support*u+.1*rebound*m.height
  out.premultiply(spin.makeRotationAxis(axis.set(m.dz,0,-m.dx),rotation))
  const x=s.x+m.dx*travel,z=s.z+m.dz*travel
  return out.setPosition(x,(terrain?.(x,z)??ground)+lift,z)
}
