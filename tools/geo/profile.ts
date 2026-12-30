// Local audit of vector-tile fixtures recorded by tools/photo.mjs with snapshot=1.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fetchMap} from '../../src/systems/geo/index'
import {skylineCities} from '../../src/core/catalog'
import {prepareCity} from '../../src/core/city'
import {prepareLandmarks} from '../../src/systems/landmarks/sites'
import {prepareBridges} from '../../src/systems/bridges/sites'

const folder='artifacts/catalog/'
globalThis.fetch=async url=>{
  const s=String(url)
  if(!s.startsWith('https://tiles.openfreemap.org/planet'))throw Error(s)
  const path=folder+'tiles/'+s.slice(s.indexOf('/planet')+1).replace(/[^a-zA-Z0-9_-]/g,'_')
  return new Response(new Uint8Array(readFileSync(path)))
}
mkdirSync(folder+'districts',{recursive:true})
for(const info of skylineCities){
  if(process.argv.length>2&&!process.argv.includes(info.name))continue
  const raw=await fetchMap(info,new AbortController().signal)
  const stats=raw.buildings.filter(b=>b.steps?.length)
  prepareBridges(raw)
  prepareLandmarks(raw)
  const city=prepareCity(raw)
  const named=city.buildings.filter(b=>b.landmark)
  const crossing=raw.roads.filter(r=>r.bridge)
  const water=raw.areas.filter(a=>a.kind==='water')
  const rooftops=city.buildings.filter(b=>b.height>100).map(b=>[b.height,Math.round(b.x),Math.round(b.z),b.landmark??'',Math.round(b.w),Math.round(b.d),b.style,b.steps?.length??0])
  const spurious=rooftops.filter(b=>!b[3]&&Math.hypot(+b[1],+b[2])<100)
  console.log(info.name,city.buildings.length,'buildings,',stats.length,'surveyed profiles,',named.length,'landmarks,',crossing.length,'bridge paths,',water.length,'water polygons,',spurious.length,'other towers near center')
  writeFileSync(folder+'districts/'+info.name.toLowerCase()+'.json',JSON.stringify({crossing,water,rooftops}))
}
