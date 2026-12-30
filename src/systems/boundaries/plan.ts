import RBush from 'rbush'
import { clamp, rng } from '../../core/math'
import type { City } from '../../core/types'
import { worldAt, type Home } from '../homes/contract'

export type Style='picket'|'scallop'|'round'|'cedar'|'wrought'
export type Kind=Style|'newel'|'pier'|'iron'|'gate'|'mail'|'standard'|'collect'|'marker'
export interface Piece {
  kind:Kind
  x:number; z:number; yaw:number
  length:number; depth:number; height:number
  tint:number; seed:number; number:number
}
export interface Yard { site:Home; pieces:Piece[] }
export const ground=.165
export const span=1.92
export const isPanel=(kind:Kind)=>kind==='picket'||kind==='scallop'||kind==='round'||kind==='cedar'||kind==='wrought'

// Use a broad-phase index and exact separating axes. A sidewalk on the
// perpendicular street of a corner lot is just as important as its frontage.
type Rect={
  x:number;z:number;u:number;v:number;a:number;b:number
  minX:number;maxX:number;minY:number;maxY:number
}
function rect(x:number,z:number,yaw:number,w:number,d:number):Rect {
  const u=Math.cos(yaw),v=Math.sin(yaw),a=w*.5,b=d*.5
  const rx=Math.abs(u)*a+Math.abs(v)*b,rz=Math.abs(u)*b+Math.abs(v)*a
  return {x,z,u,v,a,b,minX:x-rx,maxX:x+rx,minY:z-rz,maxY:z+rz}
}
function overlaps(a:Rect,b:Rect) {
  const dx=a.x-b.x,dz=a.z-b.z
  const co=Math.abs(a.u*b.u+a.v*b.v),si=Math.abs(a.u*b.v-a.v*b.u)
  return Math.abs(dx*a.u-dz*a.v)<a.a+b.a*co+b.b*si &&
    Math.abs(dx*a.v+dz*a.u)<a.b+b.b*co+b.a*si &&
    Math.abs(dx*b.u-dz*b.v)<b.a+a.a*co+a.b*si &&
    Math.abs(dx*b.v+dz*b.u)<b.b+a.b*co+a.a*si
}
function bounds(h:Home,x:number,z:number,w:number,d:number){
  const [u,v]=worldAt(h,x,z)
  return rect(u,v,h.yaw,w,d)
}
function obstacles(city:City,homes:Home[]){
  const reserved:Rect[]=[]
  for(const b of city.buildings)reserved.push(rect(b.x,b.z,b.yaw,b.w+.34,b.d+.34))
  for(const r of city.map.roads){
    const margin=r.kind==='service'?1.14:r.parkway?3.46:clamp(.8+.18*r.width,2.72,3.6)
    for(let i=1;i<r.path.length;i++){
      const [a,b]=r.path[i-1],[c,d]=r.path[i]
      reserved.push(rect((a+c)/2,(b+d)/2,Math.atan2(b-d,c-a),Math.hypot(a-c,b-d)+2,r.width+2*margin))
    }
  }
  for(const h of homes){
    if(h.garage){
      reserved.push(bounds(h,0,h.d/2+h.front/2,h.w+.25,h.front))
      continue
    }
    const z=h.d*.5
    reserved.push(bounds(h,h.doorX,z+.5*h.porchDepth,h.porchWidth+.46,h.porchDepth+.4))
    reserved.push(bounds(h,h.pathX,z+.5*h.front,1.79,h.front))
    if(h.drive){
      const start=-h.d*.26,end=z+h.front
      reserved.push(bounds(h,h.drive*(h.w/2+1.64),(start+end)/2,3.04,end-start))
    }
  }
  return new RBush<Rect>().load(reserved)
}

const pale=[0xf4f1e6,0xeeeadd,0xf7f6f1,0xe1ddd1,0xe9e8df,0xd3d6cd,0xb7c2ba]
const enamel=[0x343c3c,0x29302e,0x45504a,0x353739,0x43515b]
const timber=[0xae805c,0x966e51,0x80583e,0x9b8469,0x938475,0x8b6a54]
const mailColor=[0x232a30,0x343e45,0x214137,0x772f2f,0x405268,0xe9e0cc,0x2d3231]
const sides=[-1,1]

// Same fallback used by the shell's cast-metal door plaque. Keep the mailbox
// on the same address without asking for the much larger facade design.
function address(h:Home){
  return Number(h.b.name?.match(/^\s*(\d{1,5})\b/)?.[1]??100+(h.seed>>>4)%2070)
}
export function planBoundaries(city:City,homes:Home[]):Yard[]{
  const occupied=obstacles(city,homes),yards:Yard[]=[]
  const sideRuns=new RBush<Rect>()
  for(const h of homes){
    if(h.garage||h.front>28||h.front<3.1)continue
    const rand=rng(h.seed^0x7682a07),pieces:Piece[]=[]
    const pick=<T>(a:T[])=>a[Math.floor(rand()*a.length)]
    const houseNo=address(h)
    const safe=(r:Rect)=>!occupied.search(r).some(b=>overlaps(r,b))&&!city.waterAt(r.x,r.z)
      &&Math.max(r.maxX,r.maxY,-r.minX,-r.minY)<city.map.radius
    const claim=(r:Rect)=>{
      if(!safe(r))return false
      occupied.insert(r)
      return true
    }
    const add=(kind:Kind,x:number,z:number,length:number,depth:number,height:number,tint:number,angle=0)=>{
      const [u,v]=worldAt(h,x,z)
      pieces.push({kind,x:u,z:v,yaw:h.yaw+angle,length,depth,height,tint,number:houseNo,
        seed:(h.seed^Math.imul(pieces.length+17,410897))>>>0})
    }
    const half=h.w*.5,wall=h.d*.5,street=wall+h.front
    const fz=street-3.66-rand()*.21
    const eligible=fz>wall+h.porchDepth+1.73
    // Wide lawns occupy much longer stretches of sidewalk. Increase their
    // odds gently so a block of broad houses still has a mix of open gardens
    // and fenced frontages, while keeping the smaller infill lots airy.
    const front=eligible&&rand()<.34+clamp((h.w-10)*.017,0,.22)
    const code=rand(),style:Style=code<.32?'picket':code<.62?'scallop':code<.81?'round':'wrought'
    const paint=style==='wrought'?pick(enamel):rand()<.21?h.trim:pick(pale)
    const high=.84+rand()*.19
    const brick=style==='wrought'?rand()<.72:rand()<.115
    const margin=(side:number)=>side<0?h.left:h.right
    const edge=(side:number)=>side*(half+(side===h.drive?-.19:Math.min(3.8,margin(side))-.29))
    const run=(x:number,z:number,length:number,sideways:boolean,profile:Style,height:number,tint:number,
      pier=false,skipLast=false)=>{
      if(length<1.11)return false
      const width=pier?.49:.22
      const trim=skipLast?.24:0
      const r=bounds(h,x,z-trim*.5,sideways?width:length+width,sideways?length+width-trim:width)
      // Adjacent homes occasionally share an approximate property line.
      // Leave only one run of boards between the two gardens.
      if(sideways&&sideRuns.search(r).some(b=>overlaps(r,b)))return false
      if(!claim(r))return false
      if(sideways)sideRuns.insert(bounds(h,x,z,2.72,length))
      const n=Math.max(1,Math.round(length/span))
      const along=(k:number)=>(k/n-.5)*length
      const angle=sideways?-Math.PI*.5:0
      for(let j=0;j<=n;j++){
        const at=along(j)
        const px=x+(sideways?0:at),pz=z+(sideways?at:0)
        const pillar=pier&&(j===0||j===n)
        const post=pillar?'pier':profile==='wrought'?'iron':'newel'
        const size=pillar?.389:post==='iron'?.078:.129
        if(j<n||!skipLast)add(post,px,pz,size,size,height*(pillar?1.31:profile==='cedar'?1.05:1.15),tint,angle)
        if(j===n)break
        // Rails bury into the post. Allow for deeper masonry at the ends.
        const cutL=pier&&j===0?.135:0,cutR=pier&&j===n-1?.135:0
        const mid=along(j+.5)+(cutL-cutR)*.5
        add(profile,x+(sideways?0:mid),z+(sideways?mid:0),length/n-cutL-cutR,.094,height,tint,angle)
      }
      return true
    }

    // A freestanding mail or parcel box by the public end of a path.
    // Keep the full sidewalk clear, including the protruding door and handle.
    const pathSide=rand()<.5?-1:1
    let mailSide=0,markerSide=0
    if(eligible&&rand()<.48){
      const kind=rand()<.58?'mail':'standard'
      const z=fz-(front?.19:rand()*.42)
      for(const side of [pathSide,-pathSide]){
        const x=h.pathX+side*(1.22+.22*rand())
        if(Math.abs(x)>Math.abs(edge(side))-.4||!claim(bounds(h,x,z,.47,.89)))continue
        add(kind,x,z,.267,.695,1.43,pick(mailColor))
        mailSide=side;break
      }
    }
    if(h.drive&&eligible&&rand()<.46){
      const x=h.drive*(half-.19),z=fz-(front?.1:.67)
      if(claim(bounds(h,x,z,.44,.51))){
        add('marker',x,z,.285,.214,.782,pick(enamel))
        markerSide=h.drive
      }
    }
    if(eligible&&!front&&rand()<.043){
      const s=h.drive?-h.drive:pick(sides),x=edge(s)-s*.84
      if(claim(bounds(h,x,fz,.91,.98)))add('collect',x,fz,.622,.694,1.33,0x25476c)
    }
    const gate=front&&!brick&&style!=='wrought'&&rand()<.42&&fz>wall+h.porchDepth+3.21
    const gateSide=mailSide?-mailSide:-pathSide
    for(const side of sides){
      // Stop short of a letterbox or numbered drive post. A box tucked
      // behind a masonry pier cannot be read or opened from the sidewalk.
      const bound=edge(side)-(side===markerSide?side*.55:0)
      const inner=h.pathX+side*(side===mailSide?(brick?1.96:1.82):brick?1.23:1.083)
      const built=front&&run((inner+bound)/2,fz,(bound-inner)*side,false,style,high,paint,brick)
      if(built&&gate&&side===gateSide){
        const x=inner+side*.061,z=fz-.98
        if(claim(bounds(h,x,z,.23,1.69)))add('gate',x,z,1.79,.094,high,paint,-Math.PI*.5)
      }
      if(side===h.drive||margin(side)<1.02)continue
      const returns=built&&!brick&&rand()<.64&&fz-wall>2.6
      if(returns){
        // The last post is common to the two perpendicular runs.
        const length=fz-wall+.28
        run(bound,fz-length*.5,length,true,style,high,paint,false,true)
      }
      if(rand()<(built?.29:.16)){
        const end=wall-1.05-rand()*2.12
        const start=-h.d*.43
        run(bound,(end+start)/2,end-start,true,'cedar',1.48+.28*rand(),pick(timber))
      }
    }
    if(pieces.length)yards.push({site:h,pieces})
  }
  return yards
}
