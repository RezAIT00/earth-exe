import assert from 'node:assert/strict'
import {test} from 'node:test'
import { BufferGeometry,Float32BufferAttribute,PerspectiveCamera } from 'three'
import {surfaceCulling} from '../../src/core/surfaceCulling'

test('ground tiles keep the reflection neighbourhood and repack only on view changes',()=>{
  const tiles=new BufferGeometry(),indices:number[]=[],positions:number[]=[]
  for(const [x,z] of [[0,-310],[0,320],[11,29],[205,-220]]){
    const i=positions.length/3
    positions.push(x,0,z,x+1,0,z,x,0,z+1)
    for(let t=0;t<3100;t++)indices.push(i,i+2,i+1)
  }
  tiles.setIndex(indices)
  tiles.setAttribute('position',new Float32BufferAttribute(positions,3))
  const camera=new PerspectiveCamera(54,1,.1,1200)
  camera.position.set(0,1,0)
  const cull=surfaceCulling(camera,[tiles],48)
  const visible=()=>[...new Set(Array.from(tiles.index!.array.slice(0,tiles.drawRange.count)).map(i=>Math.floor(i/3)))]
  cull()
  assert.deepEqual(visible(),[0,2])
  const mark=tiles.index!.version
  camera.position.y+=.25
  cull()
  assert.equal(tiles.index!.version,mark)
  camera.aspect=2.6
  camera.updateProjectionMatrix()
  cull()
  assert.deepEqual(visible(),[0,2,3])
  camera.fov=21
  camera.updateProjectionMatrix()
  cull()
  assert.deepEqual(visible(),[0,2])
  camera.lookAt(0,1,312)
  cull()
  assert.deepEqual(visible(),[1,2])
  camera.position.y=400
  camera.lookAt(0,600,-3)
  cull()
  assert.equal(tiles.drawRange.count,0)
  camera.position.set(0,1,0)
  camera.lookAt(0,1,-310)
  cull()
  assert.deepEqual(visible(),[0,2])
  tiles.dispose()
})
