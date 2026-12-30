import assert from 'node:assert/strict'
import test from 'node:test'
import {BoxGeometry,Group,Mesh,MeshBasicMaterial,Scene} from 'three'
import {skylineCapture,windowLight} from '../../src/systems/sky/glass'
import type {Context} from '../../src/core/types'

test('skyline glass waits for a complete cube after daylight or weather changes, even mid-capture',()=>{
  const scene=new Scene(),root=new Group(),light=windowLight(),wall=new Mesh(new BoxGeometry(),new MeshBasicMaterial())
  wall.material.name='District facades'
  root.add(wall);scene.add(root)
  const previous={},faces:number[]=[]
  let target=previous,side=3,level=1
  const renderer={
    extensions:{has:()=>true},shadowMap:{autoUpdate:true,needsUpdate:true},
    getRenderTarget:()=>target,getActiveCubeFace:()=>side,getActiveMipmapLevel:()=>level,
    setRenderTarget:(t:object,f=0,l=0)=>{target=t;side=f;level=l},
    render(){
      assert.equal(light.distantWeight.value,0)
      assert.equal(renderer.shadowMap.needsUpdate,false)
      faces.push(side)
    }
  }
  const frame={mode:'orbit',realTime:0,daylight:1,storm:0}
  const ctx={renderer,root,scene,frame,windowLight:light,tier:'high',mobile:false,city:{buildings:[{height:304}]}} as unknown as Context
  const probe=skylineCapture(ctx)
  function step(t=.08){
    frame.realTime+=t
    probe.update!(ctx.frame)
    probe.capture()
    assert.equal(target,previous);assert.equal(side,3);assert.equal(level,1)
    assert.ok(renderer.shadowMap.autoUpdate&&renderer.shadowMap.needsUpdate)
  }
  for(let i=0;i<6;i++)step()
  const daylight=light.distantLight.value
  assert.ok(daylight&&wall.layers.isEnabled(22))
  assert.equal(light.distantOrigin.value.y,152)
  step(1.5)
  assert.equal(light.distantWeight.value,1)
  frame.daylight=.45
  step();step()
  assert.equal(light.distantWeight.value,0)
  frame.daylight=0
  for(let i=0;i<5;i++){
    step()
    assert.equal(light.distantLight.value,daylight)
    assert.equal(light.distantWeight.value,0)
  }
  step()
  assert.notEqual(light.distantLight.value,daylight)
  assert.deepEqual(faces,[0,1,2,3,4,5,0,1,0,1,2,3,4,5])
  step(.4)
  assert.equal(light.distantWeight.value,1)
  frame.storm=1
  step(.1)
  assert.equal(light.distantWeight.value,0)
  probe.dispose()
  assert.equal(light.distantLight.value,null)
  assert.ok(!wall.layers.isEnabled(22))
  wall.material.dispose();wall.geometry.dispose()
})
