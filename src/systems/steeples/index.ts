import { orientedBox, signedArea } from '../../core/city'
import type { Context, Footprint, MapData, System } from '../../core/types'
import { Model } from '../landmarks/model'
import { congregational, hemenway, lake, luke, nicholas, presbyterian } from './churches'
import { masonry } from './material'

// Positions and rotations refer to the original Evanston OSM survey, in
// metres east and south of the map origin. Heights are architectural estimates.
// Nothing is added if a later extract moves, splits or renames a building.
const sites=[
  {name:"Saint Luke's Episcopal Church",label:"St. Luke's Episcopal Church",x:-217,z:-15.3,area:1275.86,angle:82.41,h:24.39,build:luke},
  {name:'Hemenway United Methodist Church',label:'Hemenway United Methodist',x:-365.23,z:28.89,area:1109.37,angle:81.33,h:22.95,build:hemenway},
  {name:'Saint Nicholas Roman Catholic Church',label:'Saint Nicholas Church',x:-1002.74,z:289.06,area:1022.24,angle:-90,h:46.82,build:nicholas},
  {name:'First Congregational Church',label:'First Congregational Church',x:-273.96,z:-1008.74,area:923.21,angle:109.87,h:42.07,build:congregational},
  {name:'First Presbyterian Church',label:'First Presbyterian Church of Evanston',x:-429.82,z:-962.69,area:1284.88,angle:90.42,h:32.47,build:presbyterian},
  {name:'Lake Street Church of Evanston',label:'Lake Street Church',x:-507.78,z:-1015.15,area:885.99,angle:-88.61,h:44.14,build:lake},
]
const byName=new Map(sites.map(site=>[site.name,site]))
const marker='landmark:steeple'

function match(f:Footprint){
  if(!f.name||f.outline.length<6||f.outline.length>40||f.minHeight)return
  const site=byName.get(f.name)
  if(!site)return
  const box=orientedBox(f.outline)
  if(Math.hypot(box.x-site.x,box.z-site.z)<.3&&Math.abs(Math.abs(signedArea(f.outline))-site.area)<1)return site
}

export function prepareSteeples(map:MapData):void {
  if(map.id!=='evanston')return
  const seen=new Set<string>()
  for(const f of map.buildings){
    if(f.kind!=='church'&&f.kind!==marker)continue
    const site=match(f)
    if(!site||seen.has(site.name))continue
    seen.add(site.name)
    f.kind=marker
    f.height=site.h
  }
}

export default function create(ctx:Context):System {
  if(ctx.city.map.id!=='evanston')return {dispose(){}}
  const churches=ctx.city.buildings.filter(b=>b.landmark==='steeple'&&match(b))
  if(!churches.length)return {dispose(){}}
  const high=ctx.tier==='high'
  const kit=masonry(sites.map(site=>site.label),high)
  // Reuse the project's section-clipping geometry writer. All geometry,
  // textures and material lifetime here belong to this district alone.
  const structures=churches.map(b=>{
    const site=byName.get(b.name!)!
    const m=new Model(b,high,b.x,b.z,site.angle)
    site.build(m)
    const tower=m.build(kit.material)
    tower.mesh.name='Steeple / '+site.name
    tower.update(ctx.camera?.position)
    ctx.root.add(tower.mesh)
    return tower
  })
  return {
    update(frame) {
      kit.day.value=frame.daylight
      kit.rain.value=frame.storm??0
      kit.time.value=frame.time
      for(const tower of structures)tower.update(ctx.camera?.position)
    },
    dispose(){
      for(const {mesh} of structures){
        mesh.removeFromParent()
        mesh.geometry.dispose()
      }
      structures.length=0
      kit.dispose()
    }
  }
}
