// Keep the editable geographic database available independently of the program.
import {writeFileSync} from 'node:fs'
import {sites} from '../../src/systems/landmarks/sites'
import {crossings,towerCrossing} from '../../src/systems/bridges/sites'
import {skywayPath} from '../../src/systems/bridges/skyway'
import {baharAxis} from '../../src/systems/bridges/bahar'
import {rings,bows} from '../../src/systems/water/fountain-layout'
import {featured,skylineCities} from '../../src/core/catalog'
import type {MapData} from '../../src/core/types'

const frames=[...featured,skylineCities.find(c=>c.name==='London')!]
const bridges=frames.flatMap(c=>{
  const london=towerCrossing({...c,areas:[],buildings:[],roads:[],attribution:''} as MapData)
  return (london?[london]:crossings[c.id]??[]).map(({color,...axis})=>
    ({center:[c.lat,c.lon],...axis}))
})
const lake=skylineCities.find(c=>c.id==='g292223')!
const waterline=[lake.lat,lake.lon]
const data={
  attribution:'Adapted from © OpenStreetMap contributors, ODbL 1.0, via OpenFreeMap / OpenMapTiles. Measurements are approximate.',
  license:'https://opendatacommons.org/licenses/odbl/1-0/',
  coordinates:'WGS84 degrees, local x east, z south. Distances in metres. Angles clockwise from east about the indicated lat and lon. Tiers and supports start at the indicated elevation. Heights relative to street level. Bridge axes are relative to [latitude, longitude], starting at local [x,z] in the direction [dx,dz].',
  sites:sites.map(({id,name,lat,lon,angle,height,draft,plan,pieces,plaza,tiers,supports})=>
    ({id,name,lat,lon,angle,height,draft,plan,pieces,plaza,tiers,supports})),
  bridges:[...bridges,{center:waterline,style:'pedestrian',name:'Souk Al Bahar Bridge',...baharAxis,length:68.48,width:16.62}],
  skyway:{center:[1.284,103.857],name:'OCBC Skyway',height:22,width:2.52,path:skywayPath},
  fountain:{center:waterline,rings:rings.map(([x,z,radius])=>({x,z,radius})),bows:bows.map(a=>a.slice(0,6))}
}
writeFileSync('public/geo/landmarks.json',JSON.stringify(data,(_key,v)=>typeof v==='number'?+v.toFixed(10):v)+'\n')
console.log(data.sites.length,'landmark sites,',data.bridges.length,'bridge axes')
