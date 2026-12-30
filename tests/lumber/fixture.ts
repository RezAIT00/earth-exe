import { Group, Matrix4, PerspectiveCamera, Vector2, Vector3, type InstancedMesh } from 'three'
import { prepareCity } from '../../src/core/city'
import { prepareHomes, homeSites } from '../../src/systems/homes/layout'
import create from '../../src/systems/lumber'
import type { Context, Frame, MapData, SimEvent, Tier, XZ } from '../../src/core/types'

export function setup(tier:Tier='high',id='evanston',count=1,garage=false) {
  const buildings=Array.from({length:count},(_,i)=>{
    const x=(i%20)*16,z=Math.floor(i/20)*32,w=garage?3:5
    const outline:XZ[]=[[x-w,z-7],[x+w,z-7],[x+w,z+7],[x-w,z+7]]
    return {outline,kind:garage?'garage':'house',height:garage?5:6}
  })
  const map:MapData={id,lat:42,lon:-87,name:'Test',attribution:'',radius:1100,country:'US',
    areas:[],roads:Array.from({length:Math.ceil(count/20)},(_,i)=>{
      const z=i*32+22
      return {width:7,kind:garage?'service':'residential',path:[[-60,z],[360,z]]}
    }),buildings}
  prepareHomes(map)
  const city=prepareCity(map)
  const frame={time:0,dt:1/60,wind:new Vector2(2,0),daylight:1,paused:false,
    mode:'street',disasters:[],reducedMotion:false} as unknown as Frame
  const ctx={frame,tier,city,root:new Group(),camera:new PerspectiveCamera(),
    waterHeight:()=>-1.8,mobile:false,emit(){throw Error('unexpected event')},
    hit(){throw Error('unexpected damage')}} as unknown as Context
  ctx.camera.position.set(.8,1.62,18)
  ctx.camera.lookAt(0,2,5)
  const system=create(ctx)
  const homes=homeSites(city), h=homes[0]
  const group=ctx.root.getObjectByName('Lumber') as Group
  const mesh=(k:string)=>group.getObjectByName('lumber/'+k) as InstancedMesh
  const matrix=(k:string,i=0)=>{const m=new Matrix4();mesh(k).getMatrixAt(i,m);return m}
  const pos=(k:string,i=0)=>new Vector3().setFromMatrixPosition(matrix(k,i))
  const send=(e:SimEvent)=>system.onEvent?.(e)
  const draw=()=>system.update?.(frame)
  const event=(kind:'break'|'settle'|'glass',i=0):SimEvent=>{
    const {b,x,z}=homes[i],s=b.sections[0]
    return {kind,b,s,x,y:kind==='settle'?.12:1.2,z:z+7,force:1.1,seed:124+i}
  }
  const advance=(n:number)=>{
    for(let i=0;i<n;i++){
      if(!frame.paused)frame.time+=frame.dt
      system.step?.(frame.dt)
      draw()
    }
  }
  const settle=(i=0)=>{
    const a=homes[i]
    a.b.collapsed=true
    const s=a.b.sections[0]
    s.phase='settled'
    s.matrix.makeScale(1,.28,1).setPosition(0,.12,0)
    send(event('settle',i))
  }
  return {system,ctx,group,mesh,matrix,pos,advance,draw,event,settle,send,h,homes,frame}
}
