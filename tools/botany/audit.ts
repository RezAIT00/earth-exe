/** Offline cross-check against the exact road ribbons, including corner returns. */
import fs from 'node:fs'
import RBush from 'rbush'
import { bounds, contains, prepareCity } from '../../src/core/city'
import { Garden, CELL } from '../../src/systems/botany/layout'
import { groundLayers } from '../../src/systems/ground/roads'
import { layout } from '../../src/systems/streets/layout'
import type { MapData } from '../../src/core/types'
for(const id of ['nyc','chicago','sf']) {
  const map=JSON.parse(fs.readFileSync('public/geo/'+id+'.json','utf8')) as MapData
  const city=prepareCity(map)
  const layers=groundLayers(map.areas,map.roads).filter(l=>l.kind==='asphalt')
  const asphalt=new RBush<{minX:number;minY:number;maxX:number;maxY:number;p:typeof layers[number]['outline']}>()
  asphalt.load(layers.map(l=>{
    const {x1,x2,z1,z2}=bounds(l.outline)
    return {minX:x1,minY:z1,maxX:x2,maxY:z2,p:l.outline}
  }))
  const sites=new Garden(city)
  const limit=Math.ceil(map.radius/CELL)
  let count=0,covered=0,pots=0,invalid=0
  const incidents=[],kinds:Record<string,number>={}
  for(let i=-limit;i<limit;i++)for(let j=-limit;j<limit;j++){
    for(const p of sites.tile(i,j)){
      count++
      if(p.kind==='planter'||p.kind==='island')pots++
      if(city.at(p.x,p.z,.3)||city.waterAt(p.x,p.z))invalid++
      const r=p.kind==='rail'?p.radius*.5:p.radius
      const roads=asphalt.search({minX:p.x-r,minY:p.z-r,maxX:p.x+r,maxY:p.z+r})
      if(!roads.length)continue
      let overlap=false
      for(let s=-1;s<16 && !overlap;s++) {
        const u=s<0?0:r*Math.cos(s*Math.PI/8),v=s<0?0:(p.kind==='rail'?.054:r)*Math.sin(s*Math.PI/8)
        const x=p.x+u*Math.cos(p.yaw)+v*Math.sin(p.yaw), z=p.z-u*Math.sin(p.yaw)+v*Math.cos(p.yaw)
        overlap=roads.some(l=>contains(x,z,l.p))
      }
      if(overlap){
        covered++
        kinds[p.kind]=(kinds[p.kind]??0)+1
        if(incidents.length<3)incidents.push([p.kind,p.x,p.z])
      }
    }
  }
  let guards=0,guardOverlap=0
  for(const s of layout(city)){
    if(s.kind!=='tree'||s.park||!sites.guardFits(s.x,s.z,s.curbYaw))continue
    guards++
    const nearby=asphalt.search({minX:s.x-1,minY:s.z-1,maxX:s.x+1,maxY:s.z+1})
    const c=Math.cos(s.curbYaw),d=Math.sin(s.curbYaw)
    let overlap=false
    for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
      const x=s.x+.23*(i*c+j*d),z=s.z+.23*(j*c-i*d)
      if(nearby.some(l=>contains(x,z,l.p)))overlap=true
    }
    if(overlap)guardOverlap++
  }
  sites.dispose()
  console.log({id,count,invalid,pots,covered,kinds,incidents,guards,guardOverlap})
  if(invalid || covered || guardOverlap)process.exitCode=1
}
