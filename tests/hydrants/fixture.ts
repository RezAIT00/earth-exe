import * as T from 'three'
import type { Context, Frame, Hit, MapData } from '../../src/core/types'
import { prepareCity } from '../../src/core/city'
import type { Site } from '../../src/systems/streets/layout'
import create from '../../src/systems/hydrants'

export const site:Site={kind:'hydrant',seed:1834964821,x:0,z:0,yaw:0,curbYaw:0,width:1,
  height:1,street:'Test Street',park:false,phase:0}
export const hit:Hit={type:'collapse',x:0,y:.1,z:0,seed:722,radius:3,energy:.83}
const map:MapData={id:'evanston',name:'Evanston',country:'US',lat:42,lon:-87,radius:100,
  buildings:[],areas:[],attribution:'fixture',
  roads:[{path:[[-40,4.91],[40,4.91]],width:8,kind:'residential',name:site.street}]}

export function fixture(low=false, sites=[site]) {
  const root=new T.Group(), streets=new T.Group(), scene=new T.Scene()
  scene.add(root)
  root.add(streets)
  streets.name='streets'
  streets.userData.sites=sites
  const camera=new T.PerspectiveCamera(64,16/9,.15,14000)
  function aim(x:number,y:number,z:number) {
    camera.position.set(x,y,z)
    camera.lookAt(0,2,0)
    camera.updateMatrixWorld()
  }
  aim(-6,1.69,8)
  const frame:Frame={dt:0,time:0,realDt:1/60,realTime:0,paused:false,speed:1,mode:'street',disasters:[],
    daylight:1,wind:new T.Vector2(6,-2),sun:new T.Vector3(-.56,.52,.65).normalize(),
    shake:0,reducedMotion:false,muted:true,volume:0}
  function forbidden(){throw new Error('visual effect emitted damage')}
  const ctx:Context={scene,root,frame,camera,city:prepareCity(map),mobile:low,tier:low?'low':'high',
    canvas:{} as HTMLCanvasElement,renderer:{} as T.WebGLRenderer,
    emit:forbidden,shake:forbidden,hit:forbidden,waterHeight:()=>-1.8}
  const system=create(ctx)
  const group=root.getObjectByName('hydrants') as T.Group
  type Layer=T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>
  const layer=(name:string)=>group.getObjectByName('Hydrants / '+name) as Layer
  const jet=layer('Core'), spray=layer('Spray'), film=layer('Runoff')
  const iron=group.getObjectByName('Hydrants / Broken standpipe') as T.InstancedMesh
  const read=(mesh:Layer,key:string)=>{
    const b=(mesh.geometry.getAttribute(key) as T.InterleavedBufferAttribute).data
    return Array.from({length:mesh.geometry.instanceCount},(_,i)=>
      Array.from(b.array.slice(i*b.stride,(i+1)*b.stride)))
  }
  const update=(time:number)=>{
    frame.dt=time-frame.time
    frame.paused=!frame.dt
    frame.time=time
    frame.realTime+=1/60
    system.update!(frame)
  }
  const strike=(h=hit)=>system.onEvent!({kind:'hit',hit:h})
  const reset=()=>{
    system.onEvent!({kind:'ui',action:'reset'})
    frame.time=0
  }
  return {ctx,frame,root,group,jet,film,spray,iron,aim,update,strike,reset,dispose:system.dispose,
    streams:()=>read(jet,'socket'),drops:()=>read(spray,'parcel')}
}
