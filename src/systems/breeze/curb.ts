import RBush, {type BBox} from 'rbush'
import {clamp, hash, rng} from '../../core/math'
import type {City} from '../../core/types'

interface Run extends BBox {
  x:number; z:number; dx:number; dz:number; length:number; station:number
  half:number; margin:number; seed:number; service:boolean
}
export interface Fall {
  id:number; x:number; z:number; bed:number; tile:number
  size:number; phase:number; yaw:number; vent:number
}

// Same metre coordinates as Ground's storm-water inlets. The leaves snag
// against the upstream end of the frame and the next section of kerb.
const pitch=31.9
const drain=(side:number)=>side>0 ? 10.15 : -5.25
const sq=(v:number)=>v*v

// Match the expansion-joint spacing evaluated by the concrete shader. Use
// float32 here as in GLSL so the joint coordinates agree far along a road.
function slabPitch(half:number) {
  const f=Math.fround
  const fract=(x:number)=>x-Math.floor(x)
  const width=f(Math.round(half*100)*f(.01))
  const x=Math.floor(f(width*19)),y=Math.floor(f(width*15))
  const a=fract(f(x*f(.1031))), b=fract(f(y*f(.103))), c=fract(f(x*f(.0973)))
  const add=(n:number)=>f(n+f(33.33))
  const dot=f(f(f(a*add(b))+f(b*add(c)))+f(c*add(a)))
  const pour=fract(f(f(f(a+dot)+f(b+dot))*f(c+dot)))
  return 1.18+.49*pour
}

/**
 * Index just the centreline segments. Resolve the actual gutter and pavement
 * only inside the walking radius, including where a cross street removes the
 * sidewalk. A long road keeps a continuous station across its control points.
 */
export class Curbs {
  private tree=new RBush<Run>()
  private runs:Run[]=[]
  constructor(private city:City, private low:boolean) {
    const runs:Run[]=[], id=hash(city.map.id)
    city.map.roads.forEach((road,i)=>{
      if(road.bridge || road.width<3.4 ||
        /^(motorway|trunk|motorway_link|trunk_link|steps|path|cycleway|footway|pedestrian|sidewalk|walkway|trail)$/.test(road.kind))return
      const half=road.width*.5, service=road.kind==='service'||road.kind==='living_street'
      const margin=service ? 1.05 : clamp(.8+road.width*.18,1.8,3.6), pad=margin+half
      let station=0
      for(let j=1;j<road.path.length;j++) {
        const [x,z]=road.path[j-1],[u,v]=road.path[j]
        const length=Math.hypot(u-x,v-z)
        if(!Number.isFinite(length) || length<.005) continue
        runs.push({x,z,dx:(u-x)/length,dz:(v-z)/length,length,station,
          half,margin,service,seed:id^Math.imul(i+1,0x4f837291),
          minX:Math.min(x,u)-pad,maxX:Math.max(x,u)+pad,
          minY:Math.min(z,v)-pad,maxY:Math.max(z,v)+pad})
        station+=length
      }
    })
    this.tree.load(runs)
  }

  // Advances use this same local set for collision and the projected shadow.
  // An unknown surface (e.g. private lot) ends a wind-blown piece's journey.
  bed(x:number,z:number) {
    let level=-1
    for(const p of this.runs){
      if(x<p.minX||x>p.maxX||z<p.minY||z>p.maxY)continue
      const u=x-p.x,v=z-p.z
      const s=u*p.dx+v*p.dz
      if(s<-.12 || s>p.length+.12)continue
      const side=v*p.dx-u*p.dz
      const curb=p.half-Math.abs(side)
      if(curb>=0) {
        if(!this.low && Math.abs(curb-.302)<.236) {
          const along=s+p.station-drain(side)
          if(Math.abs(along-Math.round(along/pitch)*pitch)<.45)return .042
        }
        return .025
      }
      if(-curb<=p.margin)level=.16
    }
    return level
  }

  collect(x:number,z:number,range:number) {
    const r=range+9
    this.runs=this.tree.search({minX:x-r,minY:z-r,maxX:x+r,maxY:z+r})
    const sites:Fall[]=[]
    for(const p of this.runs) {
      const near=(x-p.x)*p.dx+(z-p.z)*p.dz
      const lo=p.station+Math.max(0,near-r), hi=p.station+Math.min(p.length,near+r)
      const packet=(side:number,s:number,key:number,inlet:boolean)=>{
        const seed=p.seed^Math.imul(key,0x931d6f75)^(side<0?0x71a6e:0)^(inlet?0x41e710:0)
        const rand=rng(seed)
        if(rand()<(p.service?.59:inlet?.16:.24))return
        const sidewalk=!inlet && rand()<.27
        const along=s-p.station
        const count=inlet?3+Math.floor(5*rand()):1+Math.floor(6*rand()**1.8)
        const spread=.21+rand()**2*1.78, end=rand()<.5?-1:1
        const inset=sidewalk ? -.32-rand()*(p.margin-.56) : .12+rand()**2*.71
        for(let j=0;j<count;j++) {
          const alongJitter=inlet?end*(.38+rand()**2*.54):(rand()-.5)*spread
          const across=inlet?.096+rand()*.43:inset+(rand()-.5)*.21
          // A single outlier can be carried across the traffic lane.
          const cross=side*(p.half-(j===1&&!inlet&&rand()<.37 ? .73+rand()*p.half : Math.max(sidewalk?-p.margin+.1:.088,across)))
          const u=p.x+p.dx*(along+alongJitter)-p.dz*cross
          const v=p.z+p.dz*(along+alongJitter)+p.dx*cross
          const id=seed^Math.imul(j+1,0x7f4a7c15)
          const paper=j===0 && rand()<(inlet?.19:.037)
          const tile=paper?(rand()<.42?5:6):rand()<.59?3+Math.floor(rand()*2):Math.floor(rand()*3)
          const size=(.72+.64*rand())*(paper?.143:tile>=3?.104:.136)
          const yaw=rand()*Math.PI*2, phase=rand(), vent=rand()
          // Generate all random choices before clipping so an existing leaf
          // never changes shape or orientation as the viewer crosses a cell.
          if(sq(u-x)+sq(v-z)>range*range || Math.max(Math.abs(u),Math.abs(v))>this.city.map.radius-.15)continue
          const bed=this.bed(u,v)
          if(bed<0 || (sidewalk && bed<.15) || this.city.waterAt(u,v) || this.city.at(u,v,.45))continue
          sites.push({x:u,z:v,id,bed,tile,size,phase,yaw,vent})
        }
      }
      // The inlet lattice is fixed. Between the drains, vary each ordinary
      // accumulation's position within a six-metre section of gutter.
      for(const side of [-1,1]){
        const first=drain(side)
        for(let j=Math.ceil((lo-first)/pitch);first+j*pitch<hi;j++)packet(side,first+j*pitch,j,true)
        for(let j=Math.floor(lo/6);j*6<hi;j++){
          const s=(j+.12+.76*rng(p.seed^Math.imul(j,74197)^side)())*6
          if(s>=lo && s<hi)packet(side,s,j,false)
        }
        if(p.service)continue
        // Tiny brittle remnants collect in pairs along a few slab seams.
        // The central walking strip stays clear.
        const slab=slabPitch(p.half)
        for(let j=Math.ceil(lo/slab);j*slab<hi;j++){
          const seed=p.seed^Math.imul(j,0x73319419)^(side<0?0x3ed612:0x575753)
          const random=rng(seed)
          if(random()>.138)continue
          const t=side*(p.half+(random()<.6?.37:p.margin-.19))
          const n=2+Math.floor(random()*3)
          for(let k=0;k<n;k++){
            const s=j*slab-p.station+(random()-.5)*.068
            const offset=t+(random()-.5)*.21
            const u=p.x+s*p.dx-offset*p.dz, v=p.z+s*p.dz+offset*p.dx
            const tile=random()>.5?3:4, size=.039+.043*random(), yaw=random()*6.28, phase=random()
            if(sq(u-x)+sq(v-z)>range*range || Math.max(Math.abs(u),Math.abs(v))>this.city.map.radius-.15)continue
            if(this.bed(u,v)<.15 || this.city.waterAt(u,v) || this.city.at(u,v,.45))continue
            sites.push({x:u,z:v,id:seed^Math.imul(k+1,0x71207abf),bed:.16,tile,size,yaw,phase,vent:.27})
          }
        }
      }
    }
    return sites.sort((a,b)=>sq(a.x-x)+sq(a.z-z)-sq(b.x-x)-sq(b.z-z))
  }
}
