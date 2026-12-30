import assert from 'node:assert/strict'
import {test} from 'node:test'
import {BufferGeometry,PerspectiveCamera,Vector2,Vector3} from 'three'
import type {Context} from '../../src/core/types'
import type {Home} from '../../src/systems/homes/contract'
import {DetailView,parcel,trimVisibility} from '../../src/systems/homes/visibility'

test('distant fittings respond to lens magnification, damage and resets without changing batch order',()=>{
  const camera=new PerspectiveCamera(64,1.6,.12,4500)
  camera.position.set(0,1.6,0)
  const renderer={getDrawingBufferSize:(p:Vector2)=>p.set(1120,700)}
  const frame={sun:new Vector3(-.83,.49,.2)}
  const context={camera,renderer,frame} as unknown as Context
  const g=new BufferGeometry()
  const lots=[-7,-65,67,6].map((z,i)=>parcel({
    x:0,z,w:8,d:8,ridge:9,yaw:.19,porchDepth:1.7,b:{integrity:1,collapsed:false}
  } as Home,i*3,i*3+3))
  g.setIndex(lots.flatMap((_,i)=>[i*3,i*3+1,i*3+2]))
  const view=new DetailView(),cull=trimVisibility(g,lots,2)
  const snapshot=()=>{
    view.update(context);cull(view,camera)
    return Array.from(g.index!.array.slice(0,g.drawRange.count))
  }
  assert.deepEqual(snapshot(),[0,1,2,9,10,11])
  const version=g.index!.version
  snapshot()
  assert.equal(g.index!.version,version)
  camera.fov=21;camera.updateProjectionMatrix()
  assert.deepEqual(snapshot(),[0,1,2,3,4,5,9,10,11])
  lots[2].home.b.integrity=.75
  assert.deepEqual(snapshot(),Array.from({length:12},(_,i)=>i))
  lots[2].home.b.integrity=1
  assert.deepEqual(snapshot(),[0,1,2,3,4,5,9,10,11])
  camera.rotation.y=Math.PI
  assert.deepEqual(snapshot(),[0,1,2,6,7,8,9,10,11])
  g.dispose()
})
