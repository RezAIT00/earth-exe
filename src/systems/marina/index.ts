import {DynamicDrawUsage, Group, InstancedMesh, Object3D, Vector3, type BufferGeometry} from 'three'
import type {Context,System} from '../../core/types'
import {clamp,saturate} from '../../core/math'
import {buildHull} from './shipyard'
import {maritime, post, railing} from './quay'
import {damageHull, impulse, moorings} from './berths'
import {waterfront} from './seawall'

export default function marina(ctx:Context):System {
  if(!['nyc','chicago','sf'].includes(ctx.city.map.id))return {dispose(){}}
  const low=ctx.tier==='low'||ctx.mobile
  const {boats,piles}=moorings(ctx.city)
  const edges=waterfront(ctx.city)
  for(const b of edges)if(!b.dock)ctx.props?.put(b.x,b.z,b.yaw,3.1*b.width,.29,1.245,()=>!b.broken)
  const light={value:1}
  const group=new Group(),material=maritime(light),temp=new Object3D(),last=new Vector3(Infinity,Infinity,Infinity)
  group.name='Harbor / moored vessels and seawalls'
  ctx.root.add(group)
  const batches:InstancedMesh[]=[]
  function batch(name:string,geometry:BufferGeometry,capacity:number,shadow:boolean){
    const m=new InstancedMesh(geometry,material,Math.max(1,capacity))
    m.name=name
    m.frustumCulled=false
    m.count=0
    m.visible=false
    m.castShadow=!low&&shadow
    m.receiveShadow=true
    m.instanceMatrix.setUsage(DynamicDrawUsage)
    group.add(m); batches.push(m)
    return m
  }
  const rails=[
    batch('Embankment',railing(false,false),edges.length,false),
    batch('Mooring cleats',railing(false,true),edges.length,false),
    batch('Embankment ironwork',railing(true,false),edges.length,true),
    batch('Slip fenders',railing(true,true),edges.length,true)
  ]
  if(piles.length)rails.push(batch('Piles',post(),piles.length,true))
  const fleet:InstancedMesh[]=[]
  if(boats.length)for(const fine of [false,true]) {
    for(const [i,paint] of [0xe8e7dd,0x192e43,0xf5f2e9,0x224059].entries()){
      const sail=i>=2
      fleet.push(batch((sail?'Sloop':'Cruiser')+(fine?' / rigged':''),buildHull(sail,fine,paint),boats.length,fine))
    }
  }
  function put(m:InstancedMesh){
    temp.updateMatrix()
    m.setMatrixAt(m.count++,temp.matrix)
  }
  function upload(list:InstancedMesh[]){
    for(const m of list){
      m.visible=m.count>0
      if(!m.visible)continue
      m.instanceMatrix.clearUpdateRanges()
      m.instanceMatrix.addUpdateRange(0,16*m.count)
      m.instanceMatrix.needsUpdate=true
    }
  }
  const range=(low?290:510)**2,detail=(low?47:94)**2
  function wall(){
    const c=ctx.camera.position
    if(last.distanceToSquared(c)<6.25)return
    last.copy(c)
    for(const m of rails)m.count=0
    temp.rotation.set(0,0,0,'YXZ')
    if(c.y**2<range)for(const b of edges){
      const d=(c.x-b.x)**2+(c.z-b.z)**2+c.y*c.y
      if(d>range||b.broken)continue
      temp.position.set(b.x,0,b.z)
      temp.rotation.y=b.yaw
      temp.scale.set(b.width,1,1)
      put(rails[Number(b.dock)+(d<detail?2:0)])
    }
    temp.scale.setScalar(1)
    for(const [x,z] of piles)if((x-c.x)**2+(z-c.z)**2+c.y*c.y<range){
      temp.position.set(x,0,z)
      put(rails[4])
    }
    upload(rails)
  }
  function float(time:number){
    const c=ctx.camera.position
    for(const m of fleet)m.count=0
    for(const b of boats){
      const age=b.breach<0?0:Math.max(0,time-b.breach)
      if(age>10.5)continue
      const distance=(c.x-b.x)**2+(c.z-b.z)**2+c.y*c.y
      if(distance>(low?1090:1700)**2)continue
      const phase=b.phase+time*.46,ship=b.size
      const near=distance<(low?120:252)**2
      const drift=1.28*(1-Math.exp(-age*.78))
      const x=b.x+.084*Math.sin(phase)+drift*b.vx
      const z=b.z+.116*Math.cos(phase)+drift*b.vz
      const yaw=b.yaw+.017*Math.sin(phase)+age*.23*b.roll
      const sink=age*.28+Math.max(0,age-2)**2*.34
      const y=ctx.waterHeight(x,z)-sink+.036*Math.sin(phase*3)
      let pitch=.008*Math.sin(phase*4),roll=.031*Math.cos(phase*2)
      if(near||age>0||ctx.frame.disasters.length){
        const dx=Math.sin(yaw),dz=Math.cos(yaw),u=ship*6.4,v=ship*2.22
        const f=ctx.waterHeight(x+dx*u,z+dz*u),a=ctx.waterHeight(x-dx*u,z-dz*u)
        const r=ctx.waterHeight(x+dz*v,z-dx*v),l=ctx.waterHeight(x-dz*v,z+dx*v)
        pitch+=clamp(Math.atan2(a-f,2*u),-.83,.83)
        roll+=clamp(Math.atan2(r-l,2*v),-.91,.91)
      }
      const capsize=saturate(age*.49)
      pitch-=capsize*.282
      roll+=b.roll*capsize*(2.36+.31*Math.sin(age*2.7))
      temp.position.set(x,y,z)
      temp.scale.setScalar(ship)
      temp.rotation.set(pitch,yaw,roll,'YXZ')
      put(fleet[b.variant+(near?4:0)])
    }
    upload(fleet)
  }
  return {
    update(f){light.value=.11+.89*f.daylight*(1-.57*(f.storm??0));wall();float(f.time)},
    onEvent(e){
      if(e.kind==='ui'&&e.action==='reset'){
        for(const b of boats){b.breach=-1;b.stress=b.roll=b.vx=b.vz=0}
        for(const b of edges)b.broken=false
        last.x=Infinity
      }
      if(e.kind!=='hit')return
      const h=e.hit
      for(const b of boats)damageHull(b,h,ctx.frame.time)
      if(h.energy<.35||h.type==='burn')return
      for(const b of edges)if(!b.broken&&impulse(b.x,b.z,h)>(h.type==='wave'?.31:.61)){
        b.broken=true;last.x=Infinity
      }
    },
    dispose(){
      group.removeFromParent()
      for(const m of batches){m.geometry.dispose();m.dispose()}
      material.dispose()
    }
  }
}
