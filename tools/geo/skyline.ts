// Inspect exactly the zoom-14 tile snapshots used in a developer tour.
// All output is relative to the supplied view center in metres, east and south.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {classifyRings} from '@mapbox/vector-tile'
import {decodeTile,districtGrid} from '../../src/systems/geo/tiles'
import {area} from '../../src/systems/geo/clip'
import {orientedBox} from '../../src/core/city'
import type {XZ} from '../../src/core/types'
const [name,lat,lon,limit='40',radius='1170']=process.argv.slice(2)
if(!/^[a-z0-9-]+$/.test(name))throw Error('Bad district')
const folder='artifacts/catalog/tiles/'
const info=JSON.parse(readFileSync(folder+'planet','utf8'))
const grid=districtGrid({lat:+lat,lon:+lon,id:name,name,country:'',radius:+radius},info.tiles[0])
const out:{id?:number;height:number;base:number;owner:boolean;area:number;center:number[];size:number[];theta:number;outline:XZ[]}[]=[]
const round=(x:number)=>Math.round(x*10)/10
for(const tile of grid.tiles){
  let buffer:Uint8Array
  try{buffer=readFileSync(folder+tile.url.slice(tile.url.indexOf('/planet')+1).replace(/[^a-zA-Z0-9_-]/g,'_'))}
  catch{console.log('tile unavailable',tile.x,tile.y);continue}
  const layer=decodeTile(buffer).building
  for(let i=0;layer&&i<layer.length;i++){
    const f=layer.feature(i),attr=f.properties
    if(f.type!==3||+String(attr.render_height)<+limit)continue
    for(const [p] of classifyRings(f.loadGeometry())){
      const outline:XZ[]=p.map(pt=>[round((pt.x/f.extent+tile.x-grid.cx)*grid.size),round((pt.y/f.extent+tile.y-grid.cy)*grid.size)])
      if(outline.length<3)continue
      const {x,z,w,d,yaw}=orientedBox(outline)
      if(Math.max(Math.abs(x),Math.abs(z))>+radius)continue
      out.push({id:f.id,height:+String(attr.render_height)||8,base:+String(attr.render_min_height)||0,owner:!!attr.hide_3d,
        area:round(area(outline)),center:[round(x),round(z)],size:[round(w),round(d)],theta:round(-yaw*180/Math.PI),outline})
    }
  }
}
out.sort((a,b)=>b.height-a.height)
mkdirSync('artifacts/catalog/plans',{recursive:true})
writeFileSync('artifacts/catalog/plans/'+name+'.json',JSON.stringify(out))
console.log(out.slice(0,16).map(({height,base,center,size,theta,owner},idx)=>[idx,height,base,...center,...size,theta,owner?'P':'-'].join(' ')).join('\n'))
