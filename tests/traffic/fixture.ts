import { readFileSync } from 'node:fs'
import { Group, PerspectiveCamera } from 'three'
import { prepareCity } from '../../src/core/city'
import { prepareLandmarks } from '../../src/systems/landmarks/sites'
import type { Context, MapData, Road, SimEvent } from '../../src/core/types'

export function fixture(key='grid') {
  const roads:Road[]=[]
  for (let d=-500;d<=500;d+=100) {
    roads.push({path:[[d,-550],[d,550]],width:10,kind:'primary'})
    roads.push({path:[[-550,d],[550,d]],width:8,kind:'secondary'})
  }
  const map:MapData = key==='grid'?{ id:'nyc',name:'Junction test',country:'US',attribution:'test',lat:40.71,lon:-74,buildings:[],roads,areas:[],radius:600 } :
    JSON.parse(readFileSync('public/geo/'+key+'.json','utf8'))
  if (key!=='grid') prepareLandmarks(map)
  const events:SimEvent[]=[]
  const ctx = {
    city:prepareCity(map),
    tier:'high',frame:{disasters:[],daylight:1,time:0,mode:'orbit'},camera:new PerspectiveCamera(48,1.6,.15,14000),root:new Group(),
    emit:(e:SimEvent)=>events.push(e),waterHeight:()=>-1.8,
  } as unknown as Context
  ctx.camera.position.set(120,310,430)
  ctx.camera.lookAt(0,0,0)
  ctx.camera.updateMatrixWorld()
  return {ctx,events}
}

