import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Group,Mesh,BoxGeometry,MeshDepthMaterial,MeshBasicMaterial,Scene,Vector3,WebGLRenderTarget} from 'three'
import {districtSun} from '../../src/systems/sky/reach'
import type {Context,Frame,SimEvent} from '../../src/core/types'

function fixture(){
  const root=new Group()
  const material=new MeshBasicMaterial(),depth=new MeshDepthMaterial()
  const geom=new BoxGeometry()
  for(const name of ['Homes survey','Woodland / crown survey','Facades 11','Pavement','Facades 12']){
    const m=new Mesh(geom,material)
    m.name=name
    m.castShadow=name!=='Facades 12'
    m.customDepthMaterial=depth
    m.position.set(9,12,43)
    root.add(m)
  }
  root.updateMatrixWorld()
  const frame={time:0,realTime:0,paused:false,sun:new Vector3(2,1,-1).normalize()} as Frame
  const back=new WebGLRenderTarget(16,16)
  const log={target:back,face:4,level:2,frames:0,throw:false}
  const renderer={
    capabilities:{maxTextures:16,maxTextureSize:4096},
    shadowMap:{needsUpdate:true},
    getRenderTarget:()=>log.target,
    getActiveCubeFace:()=>log.face,
    getActiveMipmapLevel:()=>log.level,
    setRenderTarget(target:WebGLRenderTarget,face=0,level=0){Object.assign(log,{target,face,level})},
    render(scene:Scene){
      assert.notEqual(log.target,back)
      assert.equal(log.target.width,3072)
      assert.equal(log.target.height,2048)
      assert.equal(scene.children.length,3)
      for(const proxy of scene.children as Mesh[]){
        assert.equal(proxy.material,depth)
        assert.equal(proxy.geometry,geom)
        assert.equal(proxy.matrix.elements[12],9)
      }
      log.frames++
      renderer.shadowMap.needsUpdate=false
      if(log.throw)throw Error('interrupted render')
    }
  }
  const ctx={root,renderer,frame,city:{map:{id:'evanston',radius:1050}}} as unknown as Context
  function dispose(){back.dispose();depth.dispose();material.dispose();geom.dispose()}
  return {frame,renderer,ctx,back,log,dispose}
}
const hit={kind:'hit',hit:{type:'quake'}} as SimEvent
test('distant shadows reserve no atlas on reduced tiers or limited hardware',()=>{
  const {ctx,renderer,dispose}=fixture()
  assert.equal(districtSun(ctx,true),undefined)
  renderer.capabilities.maxTextures=12
  assert.equal(districtSun(ctx,false),undefined)
  dispose()
})
test('distant shadows reuse the same depth until sun motion, building damage, or reset',()=>{
  const {ctx,frame,renderer,log,dispose,back}=fixture()
  const reach=districtSun(ctx,false)!
  reach.update(frame)
  assert.equal(log.target,back)
  assert.equal(log.face,4)
  assert.equal(log.level,2)
  assert.equal(renderer.shadowMap.needsUpdate,true)
  assert.equal(reach.uniforms.cityReachShape.value.w,1)
  frame.realTime=frame.time=1
  reach.update(frame)
  reach.onEvent({kind:'hit',hit:{type:'burn'}} as SimEvent)
  reach.update(frame)
  assert.equal(log.frames,1)
  reach.onEvent(hit)
  reach.update(frame)
  assert.equal(log.frames,2)
  frame.realTime=2
  frame.paused=true
  reach.update(frame)
  assert.equal(log.frames,2)
  frame.sun.set(-.7,.4,.3).normalize()
  reach.update(frame)
  assert.equal(log.frames,3)
  frame.paused=false
  frame.time=frame.realTime=4
  reach.update(frame)
  assert.equal(log.frames,4)
  frame.time=frame.realTime=7
  reach.update(frame)
  assert.equal(log.frames,4)
  reach.onEvent({kind:'ui',action:'reset'})
  frame.time=0
  reach.update(frame)
  assert.equal(log.frames,5)
  reach.dispose()
  dispose()
})

test('an interrupted shadow draw restores target, cube face, mip and pending shadows',()=>{
  const {ctx,frame,renderer,log,back,dispose}=fixture()
  const reach=districtSun(ctx,false)!
  log.throw=true
  assert.throws(()=>reach.update(frame),/interrupted render/)
  assert.equal(log.target,back)
  assert.equal(log.face,4)
  assert.equal(log.level,2)
  assert.equal(renderer.shadowMap.needsUpdate,true)
  reach.dispose()
  dispose()
})
