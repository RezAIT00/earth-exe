import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, InstancedMesh, Matrix4 } from 'three'
import type { Section } from '../../src/core/types'
import { createGirderBatch, separation, type Joint } from '../../src/systems/landmarks/framing'

function level(index:number):Section {
  return {id:index,buildingId:0,index,y0:24*index,y1:24*(index+1),phase:'intact',
    matrix:new Matrix4(),heat:0,integrity:1}
}

test('a joined tower exposes its interior only when adjacent levels separate',()=>{
  const b=level(0),t=level(1)
  const gap=()=>separation(b,t,0,24,0)
  assert.equal(gap(),0)
  assert.equal(separation(b,undefined,0,24,0),0)
  b.phase=t.phase='falling'
  b.matrix.makeTranslation(12,-3,0).multiply(new Matrix4().makeRotationZ(.4))
  t.matrix.copy(b.matrix)
  assert.equal(gap(),0)
  t.matrix.elements[13]+=.02
  assert.equal(gap(),0)
  t.matrix.elements[13]+=.91
  assert.ok(gap()>.36 && gap()<.62)
  b.matrix.identity()
  t.matrix.makeTranslation(0,24,0).multiply(new Matrix4().makeRotationX(.32))
    .multiply(new Matrix4().makeTranslation(0,-24,0))
  assert.equal(gap(),1)
  t.phase='gone'
  assert.equal(gap(),1)
  assert.equal(separation(t,b,0,24,0),0)
})

test('severed beams track each side separately and disappear on repair or removal',()=>{
  for(const low of [true,false]){
    const root=new Group(),batch=createGirderBatch(root,low)
    const bottom=level(0),top=level(1)
    const j:Joint={ring:[[-28,-20],[26,-20],[24,22],[6,29],[-29,24]],bottom,top,seed:122,open:0}
    const tick=()=>batch.update([{joints:[j]}])
    tick()
    assert.equal(root.children.length,0)
    j.open=1
    top.phase='falling'
    top.matrix.makeTranslation(110,0,0)
    tick()
    const mesh=root.children[0] as InstancedMesh
    const first=mesh.count
    const m=new Matrix4()
    assert.ok(first>8 && mesh.visible && mesh.castShadow && mesh.instanceColor)
    let moved=0
    for(let i=0;i<first;i++){
      mesh.getMatrixAt(i,m)
      assert.ok(m.elements.every(Number.isFinite))
      if(m.elements[12]>70)moved++
    }
    assert.ok(moved>0 && moved<first)
    top.phase='gone'
    tick()
    assert.equal(mesh.count,first-moved)
    j.open=0
    tick()
    assert.equal(mesh.count,0)
    assert.equal(mesh.visible,false)
    j.open=1
    for(let k=0;k<2;k++)batch.update([{joints:Array(350).fill(j)}])
    assert.equal(mesh.count,mesh.instanceMatrix.count)
    assert.equal(root.children.length,1)
    batch.dispose()
    assert.equal(root.children.length,0)
  }
})
