import {readFileSync, statSync} from 'node:fs'
import * as T from 'three'
import type {MapData,Context,Frame} from '../../src/core/types'
import {prepareCity} from '../../src/core/city'
import {PropGrid} from '../../src/core/props'
import {prepareHomes} from '../../src/systems/homes/layout'
import {layout} from '../../src/systems/streets/layout'
import create from '../../src/systems/canopy'
import type {Plant} from '../../src/systems/canopy/sites'

const map=JSON.parse(readFileSync('public/geo/evanston.json','utf8')) as MapData
prepareHomes(map)
const city=prepareCity(map),street=layout(city)
console.log('buildings',city.buildings.length,'street sites',street.length)
const files=['shoots','boughs','bark','relief','mulch','moss','blades'].map(x=>'public/canopy/'+x+'.webp')
files.push('src/systems/canopy/cover.json')
console.log('bytes',files.reduce((n,x)=>n+statSync(x).size,0))
for(const tier of ['high','low'] as const){
  const root=new T.Group(),streets=new T.Group(),camera=new T.PerspectiveCamera(64,16/9,.15,14000)
  streets.name='streets';streets.userData.sites=street;root.add(streets)
  const frame:Frame={time:1,dt:1/60,realTime:1,realDt:1/60,mode:'street',paused:false,speed:1,
    reducedMotion:false,muted:true,volume:0,shake:0,disasters:[],sun:new T.Vector3(),wind:new T.Vector2(6,-2),daylight:1}
  const context={root,city,camera,frame,tier,props:new PropGrid(),mobile:tier==='low'} as Context
  const started=performance.now()
  const tree=create(context)
  const group=root.getObjectByName('canopy')!
  const sites=group.userData.sites as Plant[]
  console.log(tier,sites.length,'sites',Math.round(performance.now()-started),'ms creation')
  const meshes=group.children as T.InstancedMesh[]
  const runs=[
    [1.7,-52.6,-442.1,-91,2,-435],
    [48.656,-832.006,527.687,-731,6,493],
    [93,-16,-316,-54,4,-437],
    [1350,0,762,0,0,0]
  ]
  for(const [y,x,z,u,h,v] of runs){
    frame.mode=y<3?'street':'orbit'
    camera.fov=y<3?64:48;camera.updateProjectionMatrix()
    const times=[]
    const step=Math.max(7,y*.03)
    for(let i=0;i<100;i++){
      camera.position.set(x+Math.sin(i)*step,y,z+Math.cos(i)*step)
      camera.lookAt(u,h,v)
      frame.time+=1/60
      const start=performance.now()
      tree.update!(frame)
      if(i>19)times.push(performance.now()-start)
    }
    camera.position.set(x,y,z);camera.lookAt(u,h,v);tree.update!(frame)
    times.sort((a,b)=>a-b)
    const active=meshes.filter(m=>m.visible)
    console.log(y,'m',active.length,'draws',active.reduce((s,m)=>s+m.count*m.geometry.index!.count/3,0),
      'triangles',times[40].toFixed(2),'ms median',times[76].toFixed(2),'ms p95')
  }
  tree.dispose()
}
