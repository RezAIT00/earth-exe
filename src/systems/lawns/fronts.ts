import RBush from 'rbush'
import {orientedBox} from '../../core/city'
import type {MapData,XZ} from '../../core/types'
import type {Plan} from '../homes/contract'

type Bounds={minX:number;minY:number;maxX:number;maxY:number}
interface Street extends Bounds { x:number;z:number;dx:number;dz:number;length:number;half:number }
interface Box {x:number;z:number;w:number;d:number;yaw:number}
function box(b:Box,left:number,right:number,back:number,front:number){
  const c=Math.cos(b.yaw),s=Math.sin(b.yaw)
  const point=(u:number,v:number):XZ=>[b.x+c*u+s*v,b.z-s*u+c*v]
  return [point(-left,-back),point(-left,front),point(right,front),point(right,-back)]
}
function bounds(ring:XZ[]){
  const x=ring.map(p=>p[0]),z=ring.map(p=>p[1])
  return {minX:Math.min(...x),minY:Math.min(...z),maxX:Math.max(...x),maxY:Math.max(...z)}
}

// Mixed-use buildings often have only an apartment tag. Use the same 19 m
// catchment as shop doors. A single aligned court includes recessed entrances
// and the narrow passages between adjoining storefronts.
export function frontage(map:Pick<MapData,'buildings'|'roads'>,sites:Plan[]){
  const roads=new RBush<Street>()
  for(const r of map.roads)if(!r.bridge)for(let i=1;i<r.path.length;i++){
    const [x,z]=r.path[i-1],[u,v]=r.path[i],length=Math.hypot(u-x,v-z)
    if(length<.05)continue
    roads.insert({x,z,dx:(u-x)/length,dz:(v-z)/length,length,half:r.width*.5,
      minX:Math.min(x,u),minY:Math.min(z,v),maxX:Math.max(x,u),maxY:Math.max(z,v)})
  }
  const courts:{outline:XZ[];b:Box}[]=[],gardens:XZ[][]=[]
  const blocks=new RBush<Bounds>()
  for(const f of map.buildings){
    if((f.minHeight??0)>.25||f.height<4.15||f.outline.length<3||
      /^(landmark:residence|shed|garage|parking|roof)$/.test(f.kind??''))continue
    const b=orientedBox(f.outline)
    if(b.w<5||b.d<2)continue
    const c=Math.cos(b.yaw),s=Math.sin(b.yaw)
    const large=/apartment|commercial|retail|hotel|station|public/.test(f.kind??'')
    const campus=/school|church|temple|steeple/.test(f.kind??'')
    const trim=large?1.78:1.14
    function extend(nx:number,nz:number,half:number,width:number){
      const x=b.x+nx*half,z=b.z+nz*half
      let best=Infinity,gap=trim
      for(const r of roads.search({minX:x-29,maxX:x+29,minY:z-29,maxY:z+29})){
        const dot=nx*r.dx+nz*r.dz,sin=nz*r.dx-nx*r.dz
        if(Math.abs(sin)<.74)continue
        const a=x-r.x,u=z-r.z
        const t=(a*nz-u*nx)/sin
        if(t< -width*.42-1||t>r.length+width*.42+1)continue
        const depth=(a*r.dz-u*r.dx)/sin-r.half/Math.abs(sin)
        if(depth< -2||depth>(campus?7:19.5)||depth>=best)continue
        best=depth
        gap=Math.max(trim,depth-.47+Math.min(3.1,Math.abs(dot/sin)*width*.5))
      }
      return half+gap
    }
    const outline=box(b,extend(-c,s,b.w*.5,b.d),extend(c,-s,b.w*.5,b.d),
      extend(-s,-c,b.d*.5,b.w),extend(s,c,b.d*.5,b.w))
    blocks.insert(bounds(outline))
    courts.push({outline,b})
  }
  // Give neighboring houses their own strips of soil right up to the sidewalk.
  // A wide commercial setback can otherwise consume a narrow adjacent front yard.
  for(const h of sites){
    if(h.garage)continue
    const outline=box(h,h.w*.5+Math.min(h.left*.61,1.53),h.w*.5+Math.min(h.right*.61,1.53),
      h.d*.5+.68,h.d*.5+h.front-.92)
    if(blocks.collides(bounds(outline)))gardens.push(outline)
  }
  return {courts,gardens}
}
