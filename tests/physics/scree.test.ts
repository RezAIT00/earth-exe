import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {MeshStandardMaterial,PerspectiveCamera,IcosahedronGeometry,Vector4} from 'three'
import type {Context} from '../../src/core/types'
import {scree} from '../../src/systems/scars/scree'

for(const tier of ['low','high'])test(tier+' pavement fragments follow damaged ground and replay at fixed coordinates',()=>{
  const camera=new PerspectiveCamera(),active={value:1},cut=new Vector4(0,0,369,-1/281)
  camera.position.set(0,2.1,0)
  const ctx={tier,camera,pavingHeight:(x:number)=>x>0?-1.8:.16} as Context
  const geometry=new IcosahedronGeometry(1,0),material=new MeshStandardMaterial()
  const {mesh,invalidate,update}=scree(ctx,[cut],active,geometry,material)
  const data=()=>Array.from(mesh.instanceMatrix.array.slice(0,16*mesh.count))
  update()
  assert.ok(mesh.count>120&&mesh.count<=mesh.instanceMatrix.count)
  const saved=data()
  assert.ok(saved.every(Number.isFinite))
  for(let i=0;i<saved.length;i+=16){
    assert.ok(saved[i+12]<=0)
    assert.ok(saved[i+13]>=.159)
  }
  camera.position.y=101
  update()
  assert.equal(mesh.visible,false)
  camera.position.set(718,1.7,0)
  update()
  assert.equal(mesh.count,0)
  camera.position.set(0,2.1,0)
  update()
  assert.deepEqual(data(),saved)
  ctx.groundDamage=()=>-.47
  invalidate();update()
  for(let i=0;i<mesh.count;i++)assert.ok(Math.abs(mesh.instanceMatrix.array[i*16+13]+.47)<.05)
  active.value=0;update()
  assert.equal(mesh.count,0)
  mesh.dispose();geometry.dispose();material.dispose()
})
