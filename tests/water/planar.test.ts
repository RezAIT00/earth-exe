import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import type {Context} from '../../src/core/types'
import {reflectCamera,waterfront} from '../../src/systems/water/planar'
import {SEA} from '../../src/systems/water/surface'

test('the under-bridge view preserves the waterline and clips the submerged hull in rotated views',()=>{
  const source=new T.PerspectiveCamera(53,1.56,.2,6200),eye=new T.PerspectiveCamera()
  for(const bearing of [0,.78,-1.37,Math.PI]){
    source.position.set(116*Math.sin(bearing),28,116*Math.cos(bearing))
    source.lookAt(0,18,0)
    assert.ok(reflectCamera(source,eye,new T.Plane(),new T.Vector4(),new T.Vector4(),new T.Vector3()))
    assert.equal(eye.position.y,SEA*2-source.position.y)
    const point=new T.Vector3(2,SEA,-6)
    assert.ok(Math.abs(point.clone().project(eye).z+1)<1e-6)
    assert.ok(point.clone().setY(SEA-2).project(eye).z< -1)
    const lamp=point.clone().setY(23)
    const projected=lamp.clone().project(eye)
    assert.ok(projected.z> -1&&projected.z<1)
    const ray=lamp.sub(eye.position)
    const hit=eye.position.clone().addScaledVector(ray,(SEA-eye.position.y)/ray.y).project(eye)
    assert.ok(Math.abs(hit.x-projected.x)+Math.abs(hit.y-projected.y)<1e-6)
  }
})

function fixture(low=false){
  const root=new T.Group(),scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1.7,.4,5000)
  camera.position.set(0,22,148)
  camera.lookAt(0,13,0)
  const bridge=new T.Mesh(new T.BoxGeometry(135,20,12),new T.MeshStandardMaterial())
  bridge.position.y=11
  bridge.userData.harborReflection=true
  const street=new T.Mesh(bridge.geometry,bridge.material)
  scene.add(root)
  const sun=new T.DirectionalLight(),flash=new T.PointLight(0xff5500,5,18,1)
  flash.position.set(21,45,32)
  let shadowFreed=false
  sun.castShadow=true
  sun.shadow.map=new T.WebGLRenderTarget(8,8)
  sun.shadow.map.addEventListener('dispose',()=>{shadowFreed=true})
  bridge.receiveShadow=true
  root.add(bridge,street,sun,sun.target,flash)
  scene.updateMatrixWorld()
  const frame={sun:new T.Vector3(.32,.44,.82),daylight:1,realTime:4,time:3}
  const color=new T.Color(0x452501),saved=color.clone()
  const outside=new T.WebGLRenderTarget(24,24)
  let target=outside,alpha=.35,draws=0,wet=true,fail=false,released=false
  const renderer={
    capabilities:{isWebGL2:true},extensions:{has:()=>true},
    shadowMap:{needsUpdate:true,autoUpdate:true},autoClear:true,
    getRenderTarget:()=>target,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
    setRenderTarget:(next:T.WebGLRenderTarget)=>{target=next},
    getClearColor:(c:T.Color)=>c.copy(color),getClearAlpha:()=>alpha,
    setClearColor:(c:T.Color|number,a:number)=>{color.set(c);alpha=a},clear:()=>{},
    render:(copy:T.Scene,eye:T.PerspectiveCamera)=>{
      // The mirror inherits the city program layout and reads its shadow.
      // It must not launch a second shadow pass or own the original lights.
      assert.equal(renderer.shadowMap.autoUpdate,false)
      assert.equal(renderer.shadowMap.needsUpdate,false)
      const key=copy.children.find(o=>o instanceof T.DirectionalLight)
      const lamp=copy.children.find(o=>o instanceof T.PointLight)
      assert.ok(key?.castShadow)
      assert.equal(key.shadow,sun.shadow)
      assert.equal(copy.children.find(o=>o instanceof T.Mesh)?.receiveShadow,true)
      assert.ok(lamp&&lamp!==flash)
      assert.equal(lamp.intensity,flash.intensity)
      assert.ok(lamp.position.equals(flash.position))
      assert.equal(flash.parent,root)
      assert.notEqual(target,outside)
      if(!draws)target.addEventListener('dispose',()=>{released=true})
      assert.equal(alpha,0)
      assert.equal(color.getHex(),0)
      assert.ok(eye.position.y<SEA)
      assert.equal(copy.children.filter(o=>o instanceof T.Mesh).length,1)
      assert.ok(copy.children.some(o=>o instanceof T.Mesh&&o!==bridge&&o.geometry===bridge.geometry))
      if(fail)throw Error('Interrupted mirror')
      draws++
    }
  }
  const ctx={root,scene,camera,renderer,frame,impactLights:[flash],canvas:{width:1440}} as unknown as Context
  const view=waterfront(ctx,low,()=>wet)
  function restored(){
    assert.ok(color.equals(saved))
    assert.equal(target,outside)
    assert.equal(alpha,.35)
    assert.equal(renderer.autoClear,true)
    assert.ok(renderer.shadowMap.needsUpdate&&renderer.shadowMap.autoUpdate)
  }
  return {view,frame,bridge,camera,sun,released:()=>released,draws:()=>draws,restored,wet:(w:boolean)=>{wet=w},fail:()=>{fail=true},
    dispose(){
      view.dispose()
      assert.equal(shadowFreed,false)
      sun.dispose()
      flash.dispose()
      outside.dispose()
      bridge.geometry.dispose()
      bridge.material.dispose()
    }}
}

test('mirror excludes dry and low-tier views, reuses a still scene, and tracks broken bridge members and camera cuts immediately',()=>{
  const small=fixture(true)
  small.view.render()
  assert.equal(small.draws(),0)
  assert.equal(small.view.uniforms.harborPlate.value,null)
  small.dispose()
  const f=fixture()
  const depth=f.sun.shadow.map
  f.sun.shadow.map=null
  f.view.render()
  assert.equal(f.draws(),0,'wait for a valid depth texture before the first reflection')
  f.sun.shadow.map=depth
  f.wet(false)
  f.view.render()
  assert.equal(f.draws(),0)
  f.wet(true)
  f.view.render()
  f.restored()
  assert.equal(f.draws(),1)
  const first=f.view.uniforms.harborPlate.value!
  f.view.render()
  assert.equal(f.draws(),1)
  f.bridge.geometry.attributes.position.needsUpdate=true
  f.view.render()
  assert.equal(f.draws(),2)
  f.camera.position.x+=22
  f.view.render()
  assert.equal(f.draws(),3)
  f.frame.daylight=.1
  f.view.render()
  assert.equal(f.draws(),4)
  assert.equal(first,f.view.uniforms.harborPlate.value)
  f.fail()
  f.frame.realTime+=1
  assert.throws(()=>f.view.render(),/Interrupted mirror/)
  f.restored()
  f.dispose()
  assert.ok(f.released())
  assert.equal(f.view.uniforms.harborPlate.value,null)
  assert.equal(f.view.uniforms.harborReady.value,0)
})
