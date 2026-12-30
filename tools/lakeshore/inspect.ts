import * as T from 'three'
import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { prepareCity } from '../../src/core/city'
import { PropGrid } from '../../src/core/props'
import type { Context, Frame, MapData } from '../../src/core/types'
import create from '../../src/systems/lakeshore'
import { beachStrips } from '../../src/systems/lakeshore/sites'

const map=JSON.parse(readFileSync('public/geo/evanston.json','utf8')) as MapData
const city=prepareCity(map)
for(const tier of ['high','low'] as const) {
  const root=new T.Group(),camera=new T.PerspectiveCamera()
  const frame={mode:'street',sun:new T.Vector3(.3,.4,.5),wind:new T.Vector2(6,-2),daylight:1,time:0} as Frame
  camera.position.set(432,2,-152)
  const ctx:Context={city,root,frame,camera,tier,mobile:tier==='low',props:new PropGrid(),waterHeight(){return -1.8},
    scene:new T.Scene(),renderer:{} as T.WebGLRenderer,canvas:{} as HTMLCanvasElement,emit(){},hit(){},shake(){}}
  const start=performance.now()
  const system=create(ctx)
  console.log(tier,'init ms',Math.round(performance.now()-start))
  const rows=beachStrips(city,ctx.mobile)
  for(const s of rows)console.log(s.band,'columns',s.rows.length,'width',Math.min(...s.rows.map(r=>r.east-r.west)),Math.max(...s.rows.map(r=>r.east-r.west)))
  let bytes=0
  const meshes:T.Mesh[]=[]
  root.traverse(o=>{
    if(o instanceof T.Mesh){
      meshes.push(o)
      const geometry=o.geometry as T.BufferGeometry
      for(const a of Object.values(geometry.attributes))bytes+=a.array.byteLength
      bytes+=geometry.index?.array.byteLength??0
      if(o instanceof T.InstancedMesh)bytes+=o.instanceMatrix.array.byteLength+(o.instanceColor?.array.byteLength??0)
      console.log(o.name,'tri',(geometry.index?.count??geometry.attributes.position.count)/3)
    }
  })
  console.log('buffer MiB',Math.round(bytes/1048576*100)/100)
  for(const [x,y,z] of [[0,130,0],[430,2,-152],[465,3,256],[370,2,-718],[440,18,-33],[565,15,860],[1070,30,0]]){
    camera.position.set(x,y,z)
    camera.lookAt(437,0,-151)
    camera.updateMatrixWorld()
    system.update!(frame)
    let calls=0,triangles=0
    for(const o of meshes)if(o.visible&&o.parent?.visible){
      const g=o.geometry
      const count=Math.min(g.drawRange.count,g.index?.count??g.attributes.position.count)
      triangles+=count/3*(o instanceof T.InstancedMesh?o.count:1)
      calls++
    }
    console.log('view',x,y,z,calls,triangles)
  }
  system.dispose()
}
