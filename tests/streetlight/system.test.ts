import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, Frame, Hit } from '../../src/core/types'
import create, { shopFronts, vehicleReflections } from '../../src/systems/streetlight'
import { Circuit, lampY, sources } from '../../src/systems/streetlight/circuit'
import { Batch, pool, sheen, uniforms } from '../../src/systems/streetlight/optics'
import { ground, impact, pose } from '../../src/systems/streets/fall'
import { layout, type Site } from '../../src/systems/streets/layout'
import { fixture } from '../../src/systems/streets/fixtures'
import { Surface } from '../../src/systems/shops/material'

function site(kind:Site['kind'],x:number,z:number,yaw=0):Site {
  return {kind,x,z,yaw,phase:0,seed:72,street:'Chambers St',curbYaw:yaw,park:false,width:1,height:1}
}
function context(sites?:Site[], low=false) {
  const root=new T.Group(), camera=new T.PerspectiveCamera()
  camera.position.set(0,1.7,0)
  const city=prepareCity({
    id:'light',name:'Light',country:'US',lat:0,lon:0,radius:320,attribution:'',
    roads:[
      {path:[[-310,0],[310,0]],width:12,kind:'primary',name:'Chambers St'},
      {path:[[0,-310],[0,310]],width:9,kind:'secondary',name:'Church St'},
    ],areas:[],buildings:[],
  })
  if (sites) {
    const group=new T.Group()
    group.name='streets'
    group.userData.sites=sites
    root.add(group)
  }
  const frame={daylight:0,time:0,mode:'street',paused:false,storm:0} as Frame
  return {root,camera,city,frame,mobile:low,tier:low?'low':'high'} as Context
}
type LightMesh=T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>
function batch(ctx:Context,name:string) {
  const mesh=ctx.root.getObjectByName('Streetlight / '+name) as LightMesh
  assert.ok(mesh)
  return mesh
}

test('each fitting follows the actual street layout and lens after rotation',()=>{
  const ctx=context(), expected=layout(ctx.city)
  const grid=new Circuit(sources(ctx))
  assert.ok(grid.lamps.length>15 && grid.signals.length>0)
  assert.equal(grid.lamps.length,expected.filter(s=>s.kind==='lamp').length)
  assert.equal(grid.signals.length,expected.filter(s=>s.kind==='signal').length)
  const geometry=fixture('lamp'), {position,tag}=geometry.attributes
  for (const lamp of grid.lamps) {
    const matrix=pose(new T.Matrix4(),lamp.site,undefined,0)
    const box=new T.Box3()
    for (let i=0;i<tag.count;i++) if (tag.getX(i)===1)
      box.expandByPoint(new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(matrix))
    const center=box.getCenter(new T.Vector3())
    assert.ok(Math.hypot(lamp.x-center.x,lamp.z-center.z)<.01)
    assert.ok(Math.abs(lampY-box.min.y)<.02)
    assert.ok(lamp.warmth>=0 && lamp.warmth<=1)
    let found=0
    grid.nearby(lamp.x,lamp.z,.2,l=>{if(l===lamp)found++})
    assert.equal(found,1)
  }
  geometry.dispose()
  assert.equal(lampY,ground+7.35)
  assert.deepEqual(grid.lamps,new Circuit(sources(ctx)).lamps)
})

test('damage matches pole resistance, cumulative strikes and removal by a crater',()=>{
  const sites=[site('lamp',-64,0),site('signal',-63,0),site('lamp',61,0)]
  const ctx=context(sites), grid=new Circuit(sources(ctx))
  const hit:Hit={type:'quake',x:-64,y:3,z:0,seed:9,energy:.17,radius:28}
  const off=new Set()
  for (let i=0;i<6;i++) {
    const l=grid.lamps[0], before=l.damage
    grid.strike(ctx,hit,l=>{assert.ok(!off.has(l));off.add(l)})
    assert.equal(l.damage,before>=1?before:impact(l.site,hit,before))
  }
  assert.equal(off.size,2)
  grid.reset(l=>off.delete(l))
  assert.equal(off.size,0)
  assert.equal(grid.lamps[0].damage,0)
  ctx.groundDamage=()=>-4
  grid.strike(ctx,{...hit,type:'meteor',y:600,energy:.77},l=>off.add(l))
  assert.equal(off.size,2)
  assert.equal(grid.lamps[1].damage,0)
})

test('same simulation clock drives signal lens and wet-film colour across pause, hit and reset',()=>{
  const ctx=context([site('signal',-15,-4.29)])
  const system=create(ctx), f=ctx.frame
  const halo=batch(ctx,'lamp and signal halos'), pools=batch(ctx,'photometric pools')
  const reflector=batch(ctx,'road reflections'), wet=reflector.geometry.getAttribute('lamp')
  const phase=halo.material.uniforms.cityTime
  assert.ok(wet.getY(0)>wet.getX(0))
  f.time=9
  system.update!(f)
  assert.equal(phase.value,9)
  assert.ok(wet.getY(0)>.2 && wet.getY(0)<.5)
  f.time=13
  system.update!(f)
  assert.ok(wet.getX(0)>10*wet.getY(0))
  const old=wet.array.slice()
  f.paused=true;f.realTime=1e4
  system.update!(f)
  assert.deepEqual(wet.array,old)
  const brightness=halo.geometry.getAttribute('lamp').getX(0)
  system.onEvent!({kind:'hit',hit:{type:'collapse',x:-15,z:-4.29,y:0,seed:1,radius:5,energy:1}})
  system.update!(f)
  for (const mesh of [pools,halo]) assert.equal(mesh.geometry.getAttribute('lamp').getX(0),0)
  assert.equal(reflector.visible,false)
  system.onEvent!({kind:'ui',action:'reset'})
  system.update!(f)
  assert.equal(halo.geometry.getAttribute('lamp').getX(0),brightness)
  assert.deepEqual(wet.array,old)
  system.dispose()
})

test('live traffic drives headlights, brakes and strobes, respecting damage, occlusion and capacity',()=>{
  const ctx=context(), u=uniforms()
  const target=new Batch(ctx.root,'test',3,sheen,u,0)
  const cars=new T.InstancedMesh(new T.BufferGeometry(),new T.MeshBasicMaterial(),1)
  const spill=new T.InstancedBufferAttribute(new Float32Array([1,1,0,0]),4)
  cars.geometry.setAttribute('spill',spill)
  cars.setMatrixAt(0,new T.Matrix4().makeScale(2,1,4).setPosition(0,.043,-15))
  const draw=()=>{target.count=0;vehicleReflections(cars,target,ctx,1,63)}
  draw()
  assert.equal(target.count,2)
  assert.equal(target.source.getX(0),-target.source.getX(1))
  assert.ok(target.source.getY(0)>-15 && target.lamp.getY(0)>.8)
  ctx.camera.position.z=-30
  draw()
  const tail=target.lamp.getW(0)
  assert.ok(target.source.getY(0)<-15 && target.lamp.getY(0)<.1)
  spill.setXYZW(0,1,1,1,-1)
  draw()
  assert.ok(target.lamp.getW(0)>tail*2)
  assert.equal(target.count,3)
  assert.equal(target.lamp.getZ(2),1)
  spill.setY(0,0)
  draw()
  assert.equal(target.count,0)
  spill.setY(0,1)
  ctx.city.at=()=>({} as NonNullable<ReturnType<Context['city']['at']>>)
  draw()
  assert.equal(target.count,0)
  cars.geometry.dispose();cars.material.dispose();cars.dispose()
  target.dispose();u.grit.value.dispose()
})

test('live shop indices control which windows illuminate the sidewalk',()=>{
  const ctx=context(), u=uniforms()
  const target=new Batch(ctx.root,'test',4,pool,u,0)
  const mesh=new T.Mesh(new T.PlaneGeometry(4,2).translate(9,2,4),new T.MeshBasicMaterial())
  const tags=new T.Float32BufferAttribute(new Float32Array(16),4)
  for (let i=0;i<4;i++) tags.setXYZW(i,Surface.Display,1,4,2)
  mesh.geometry.setAttribute('shopFace',tags)
  mesh.geometry.setIndex([0,1,3,0,3,2])
  shopFronts(mesh,target)
  assert.equal(target.count,1)
  assert.deepEqual([...target.source.array.slice(0,4)],[9,4,0,1])
  mesh.geometry.setDrawRange(0,0)
  shopFronts(mesh,target)
  assert.equal(target.mesh.visible,false)
  mesh.geometry.dispose();mesh.material.dispose();target.dispose();u.grit.value.dispose()
})

test('phone budgets, aerial culling, wetness and teardown stay bounded',()=>{
  const sites=Array.from({length:120},(_,i)=>site('lamp',(i%12)*3-18,Math.floor(i/12)*3-15))
  const ctx=context(sites,true), system=create(ctx)
  const group=ctx.root.getObjectByName('Streetlight')!
  assert.equal(group.children.length,5)
  group.traverse(o=>assert.ok(!(o instanceof T.Light)))
  const haze=batch(ctx,'air scattering'), road=batch(ctx,'road reflections')
  assert.equal(haze.geometry.instanceCount,18)
  assert.equal(road.geometry.instanceCount,46)
  const nearest=haze.geometry.getAttribute('source')
  assert.ok(Math.hypot(nearest.getX(0),nearest.getY(0))<.1)
  const before=road.material.uniforms.lighting.value.y
  ctx.frame.storm=1;system.update!(ctx.frame)
  assert.ok(road.material.uniforms.lighting.value.y>before)
  ctx.camera.position.y=500;system.update!(ctx.frame)
  assert.equal(group.children.filter(o=>o.visible).length,2)
  ctx.frame.mode='globe';system.update!(ctx.frame)
  assert.equal(group.visible,false)
  ctx.frame.mode='street';ctx.frame.daylight=1;ctx.frame.storm=0
  ctx.camera.position.y=1.7;system.update!(ctx.frame)
  assert.equal(group.visible,false)
  let released=0
  const grit:T.Texture=road.material.uniforms.grit.value
  grit.addEventListener('dispose',()=>released++)
  for (const obj of group.children as LightMesh[]) {
    assert.ok(obj.material.depthTest && !obj.material.depthWrite && obj.material.forceSinglePass)
    obj.geometry.addEventListener('dispose',()=>released++)
    obj.material.addEventListener('dispose',()=>released++)
  }
  system.dispose();system.dispose()
  assert.equal(released,11)
  assert.equal(ctx.root.getObjectByName('Streetlight'),undefined)
})

test('near relighting reads the current pose and leaves shared materials and buffers intact',()=>{
  const ctx=context([site('lamp',1,1)])
  const actor=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),2)
  actor.name='Passers-by / test'
  const crowd=new T.Group()
  crowd.name='Pedestrians'
  ctx.root.add(crowd)
  const sys=create(ctx)
  crowd.add(actor);sys.update!(ctx.frame)
  const overlay=ctx.root.getObjectByName('Streetlight / people / '+actor.name) as T.InstancedMesh<T.BoxGeometry,T.Material>
  assert.ok(overlay)
  assert.equal(overlay.material.depthFunc,T.EqualDepth)
  assert.notEqual(overlay.material,actor.material)
  const matrix=actor.instanceMatrix
  assert.equal(overlay.instanceMatrix,matrix)
  actor.setMatrixAt(1,new T.Matrix4().makeTranslation(99,0,0))
  const draw=()=>overlay.onBeforeRender({} as T.WebGLRenderer,new T.Scene(),ctx.camera,overlay.geometry,overlay.material,new T.Group())
  draw();assert.equal(overlay.count,1)
  actor.count=0;draw()
  assert.equal(overlay.count,0)
  let released=0
  actor.geometry.addEventListener('dispose',()=>released++)
  actor.material.addEventListener('dispose',()=>released++)
  sys.dispose()
  assert.equal(released,0)
  assert.equal(actor.instanceMatrix,matrix)
  assert.notEqual(overlay.instanceMatrix,matrix)
  actor.geometry.dispose();actor.material.dispose();actor.dispose()
})
