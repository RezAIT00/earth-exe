import type {City} from './types'
import {clamp} from './math'

// Determine the launch point once. The normalised bearing and distance are
// saved in the action log, so replay and camera motion never steer the crest.
// A single wet pixel could be a pond or a canal. Probe the fetch and the
// open breadth of the wavefront before accepting a source.
export function incomingWave(city:Pick<City,'waterAt'|'map'>, x:number,z:number,
  dx:number,dz:number,radius:number) {
  const nominal=.8*radius,span=city.map.radius-.5
  const near=Math.max(150,nominal*.41)
  const far=Math.min(1050,span*1.5)
  const stride=clamp(nominal*.11,29,56)
  const width=radius*.73
  const wet=(u:number,v:number)=>Math.abs(u)<span&&Math.abs(v)<span&&city.waterAt(u,v)
  const afloat=wet(x,z)
  const rays=36
  const turn=Math.PI*2/rays
  const heading=Math.atan2(dz,dx)
  let best=-Infinity,course:{dx:number;dz:number;upstream:number}|undefined
  for(let i=0;i<rays;i++){
    const angle=heading+turn*i
    const nx=Math.cos(angle),nz=Math.sin(angle)
    let run=0,start=0,longest=0,edge=0
    for(let d=near;d<far;d+=stride){
      if(!wet(x-nx*d,z-nz*d)){run=0;continue}
      if(run===0)start=d
      run++
      if(run>longest){longest=run;edge=start}
    }
    if(longest<2)continue
    const depth=(longest-1)*stride
    const margin=Math.min(depth*.38,nominal*.41)
    const dist=clamp(nominal,edge+margin,edge+depth-margin*.65)
    const u=x-nx*dist,v=z-nz*dist
    if(!wet(u,v))continue
    let open=0,land=0
    for(const j of [-1,-.58,-.247,.247,.58,1]){
      const du=nz*j*width,dv=-nx*j*width
      if(wet(u+du,v+dv))open++
    }
    if(open<2)continue
    if(afloat){
      for(const t of [100,246,430]){
        const ax=x+nx*t,az=z+nz*t
        if(Math.abs(ax)<span&&Math.abs(az)<span&&!wet(ax,az))land++
      }
    }
    const straight=nx*dx+nz*dz
    const score=.8*open+Math.min(1,depth/(radius*.76))*1.68+
      land*.93+.292*straight-1.73*Math.abs(dist-nominal)/Math.max(410,nominal)
    if(score>best){best=score;course={dx:nx,dz:nz,upstream:dist}}
  }
  return course
}
