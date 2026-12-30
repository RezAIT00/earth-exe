import RBush, {type BBox} from 'rbush'
import type {Context} from '../../core/types'
import {clamp} from '../../core/math'
import {worldAt, type Home} from './contract'
import {porchPlan} from '../porches/plan'

interface Landing extends BBox {
  x:number;z:number;cs:number;sn:number;half:number;depth:number;run:number
  floor:number;present:()=>boolean
}
// The collision surface follows a line across the tread nosings. Stepping
// 16 cm at a time would shake the view and can trap a capsule at a riser.
export function porches(ctx:Context,homes:Home[]){
  const previous=ctx.walkSurface
  const pads:Landing[]=[]
  let active=true
  for(const h of homes){
    const p=porchPlan(h)
    if(!p||p.depth<.44)continue
    const [x,z]=worldAt(h,h.doorX,h.d*.5)
    const {depth,half,floor,run,guard,canopy,posts,inner,axis,postStep,head,spring}=p
    const cs=Math.cos(h.yaw),sn=Math.sin(h.yaw),d=depth+run+.24
    const rx=Math.abs(half*cs)+Math.abs(d*sn),rz=Math.abs(half*sn)+Math.abs(d*cs)
    const present=()=>active&&h.b.sections[0].phase==='intact'
    pads.push({x,z,cs,sn,half,depth,run,floor,present,minX:x-rx,maxX:x+rx,minY:z-rz,maxY:z+rz})
    const solid=(u:number,v:number,w:number,l:number,top:number,bottom=0)=>
      ctx.props?.put(x+u*cs+v*sn,z+v*cs-u*sn,h.yaw,w,l,top,present,bottom)
    const covered=canopy!=='open'
    const corner=covered?axis:half-.057,line=covered?p.line:depth-.068
    if(covered)solid(0,p.reach*.5,p.roofHalf*2,p.reach,spring+p.rise,head)
    for(const side of [-1,1]){
      if(covered)for(let i=0;i<posts;i++){
        solid(side*(axis-i*postStep),line,p.masonry?.313:.147,p.masonry?.313:.147,head)
      }
      if(guard) {
        solid(side*corner,line*.5,.076,line,floor+.93)
        const gap=posts>1?inner:.854
        if(corner>1.259)solid(side*(corner+gap)*.5,line,corner-gap,.076,floor+.93)
        if(run>.306&&p.treads>=2)solid(side*.854,depth+run*.5-.055,.074,run,floor+.76)
      }
    }
  }
  const tree=new RBush<Landing>().load(pads)
  const box: BBox={minX:0,minY:0,maxX:0,maxY:0}
  function surface(x:number,z:number){
    box.minX=box.maxX=x;box.minY=box.maxY=z
    for(const p of tree.search(box)){
      if(!p.present())continue
      const dx=x-p.x,dz=z-p.z
      const u=Math.abs(dx*p.cs-dz*p.sn),v=dx*p.sn+dz*p.cs
      if(v<0||u>p.half)continue
      if(v<=p.depth)return p.floor
      if(u>.778||v>p.depth+p.run+.18)continue
      return p.floor-(p.floor-.174)*clamp((v-p.depth+.038)/(p.run+.218),0,1)
    }
    return previous?.(x,z)
  }
  ctx.walkSurface=surface
  return ()=>{active=false;tree.clear();if(ctx.walkSurface===surface)ctx.walkSurface=previous}
}
