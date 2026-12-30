import { readFileSync } from 'node:fs'
import RBush, { type BBox } from 'rbush'
import { prepareCity, bounds, containsArea } from '../../src/core/city'
import { groundLayers } from '../../src/systems/ground/roads'
import { layout } from '../../src/systems/streets/layout'
import type { MapData, Area } from '../../src/core/types'

// Optional integration check using the current ground agent's ribbon generator.
for(const id of ['nyc','chicago','sf']) {
  const map=JSON.parse(readFileSync('public/geo/'+id+'.json','utf8')) as MapData
  const city=prepareCity(map)
  const index=new RBush<BBox & {layer:ReturnType<typeof groundLayers>[number]}>()
  index.load(groundLayers(map.areas,map.roads).map(layer=>{
    const b=bounds(layer.outline)
    return {layer,minX:b.x1,maxX:b.x2,minY:b.z1,maxY:b.z2}
  }))
  const start=performance.now()
  const sites=layout(city)
  const ms=performance.now()-start
  const counts:Record<string,number>={}, invalid:Record<string,number>={}
  for(const s of sites) {
    const {x,z}=s
    const top=index.search({minX:x,maxX:x,minY:z,maxY:z}).map(hit=>hit.layer)
      .filter(a=>containsArea(x,z,a as Area)).sort((a,b)=>b.priority-a.priority)[0]?.kind
    counts[s.kind]=(counts[s.kind]||0)+1
    if(top!=='walk'&&top!=='park'&&top!=='plaza'||city.waterAt(x,z)||city.at(x,z)) {
      const why=s.kind+' '+(city.at(x,z)?'building':city.waterAt(x,z)?'water':top)
      invalid[why]=(invalid[why]||0)+1
    }
  }
  console.log(id,sites.length,Math.round(ms)+'ms',counts,invalid)
  if(Object.keys(invalid).length)process.exitCode=1
}
