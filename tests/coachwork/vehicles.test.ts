import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { InstancedMesh } from 'three'
import coachwork,{ decodeCoachwork, type CoachModel } from '../../src/systems/coachwork'
import { models } from '../../src/systems/coachwork/geometry'
import traffic from '../../src/systems/traffic'
import { fleet } from '../../src/systems/traffic/simulation'
import { fixture } from '../traffic/fixture'

const names=Object.keys(models) as CoachModel[]
const source=(name:CoachModel)=>new Uint8Array(readFileSync('public/coachwork/'+models[name]+'.bin')).buffer
for(const name of names)test(name+' has world-scale bodywork, rolling wheel pivots and appropriate lighting',()=>{
  const g=decodeCoachwork(source(name),name),size=fleet[name]
  const {position:p,livery:l,normal:n,axle:a}=g.attributes
  const pivots=new Set<string>(),codes=new Set<number>()
  const ids=g.getIndex()!
  assert.ok(ids.count/3>50000 && ids.count/3<120000)
  let glazing=false
  for(let i=0;i<ids.count;i+=3){
    const f=l.getW(ids.getX(i))
    assert.equal(l.getW(ids.getX(i+1)),f)
    assert.equal(l.getW(ids.getX(i+2)),f)
    const transparent=[11,17,18].includes(f)
    if(glazing)assert.ok(transparent,'opaque surfaces must precede glazing')
    glazing=transparent
    codes.add(f)
  }
  for(let i=0;i<p.count;i++){
    const len=Math.hypot(n.getX(i),n.getY(i),n.getZ(i))
    assert.ok(Math.abs(len-1)<.001)
    const f=l.getW(i)
    if(f===16){
      assert.ok(a.getX(i)>=0&&a.getX(i)<=1&&a.getY(i)>=0&&a.getY(i)<=1)
    }else if(a.getY(i)!==0){
      assert.ok(Math.abs(a.getX(i)+size.h/2-size.tire)<1e-5)
      assert.ok(Math.abs(a.getY(i))>1&&Math.abs(a.getY(i))<1.7)
      if(f===12)pivots.add(Math.sign(p.getX(i))+','+a.getY(i))
      const radius=Math.hypot(p.getY(i)-a.getX(i),p.getZ(i)-a.getY(i))
      assert.ok(radius<=size.tire+.001)
    }
  }
  assert.equal(pivots.size,4)
  for(const f of [1,3,4,5,8,11,12,13,14,16])assert.ok(codes.has(f))
  assert.equal(codes.has(6),name==='patrol')
  assert.equal(codes.has(7),name==='patrol')
  assert.equal(codes.has(9),name==='taxi')
  g.computeBoundingBox()
  const {min,max}=g.boundingBox!
  assert.ok(Math.abs(min.y+size.h/2)<.002)
  if(name===models[name])assert.ok(Math.abs(max.y-size.h/2)<.002)
  assert.ok(Math.abs(max.z-min.z-size.l)<.14)
  assert.ok(Math.abs(max.x+min.x)<.002)
  g.dispose()
})

test('Binds LOD 0 in place and restores traffic cleanly, including a cancelled load',async t=>{
  const {ctx}=fixture()
  const host=traffic(ctx)
  const requested:string[]=[]
  t.mock.method(globalThis,'fetch',async(url:string)=>{
    requested.push(url)
    return new Response(new Uint8Array(readFileSync(url.replace('./','public/'))))
  })
  const group=ctx.root.getObjectByName('Moving traffic')!
  const meshes=group.children.map(m=>m as InstancedMesh)
  const before=meshes.map(m=>({mesh:m,geo:m.geometry,mat:m.material,matrix:m.instanceMatrix}))
  const low=coachwork({...ctx,tier:'low'})
  await low.ready
  low.dispose()
  assert.equal(requested.length,0)
  const kit=coachwork(ctx)
  await kit.ready
  assert.equal(requested.length,3)
  assert.equal(meshes.length,group.children.length)
  let changed=0
  for(const {mesh,geo,mat,matrix} of before){
    assert.equal(mesh.instanceMatrix,matrix)
    if(names.some(name=>mesh.name==='Traffic '+name+' LOD 0')){
      assert.notEqual(mesh.geometry,geo)
      assert.notEqual(mesh.material,mat)
      for(const stream of ['coat','motion','ride'])assert.equal(mesh.geometry.attributes[stream],geo.attributes[stream])
      changed++
    }else{
      assert.equal(mesh.geometry,geo)
      assert.equal(mesh.material,mat)
    }
  }
  assert.equal(changed,5)
  kit.dispose()
  kit.dispose()
  const cancelled=coachwork(ctx)
  cancelled.dispose()
  await cancelled.ready
  for(const {mesh,geo,mat} of before){
    assert.equal(mesh.geometry,geo)
    assert.equal(mesh.material,mat)
  }
  host.dispose()
})

test('Reject truncated geometry before exposing it to the GPU',()=>{
  const data=source('compact')
  assert.throws(()=>decodeCoachwork(data.slice(0,-4),'compact'),/Invalid coachwork/)
  const broken=data.slice(0)
  const header=new Uint32Array(broken,0,6)
  new Int32Array(broken,24+header[1]*20)[0]=-1
  assert.throws(()=>decodeCoachwork(broken,'compact'),/Invalid coachwork index/)
})

test('A missing shell leaves just its two variants on stock geometry',async t=>{
  const {ctx}=fixture()
  const host=traffic(ctx)
  t.mock.method(globalThis,'fetch',async(url:string)=>url.endsWith('suv.bin')
    ?new Response(null,{status:404})
    :new Response(new Uint8Array(readFileSync(url.replace('./','public/')))))
  const warning=t.mock.method(console,'warn',()=>{})
  const kit=coachwork(ctx)
  await kit.ready
  for(const name of names){
    const mesh=ctx.root.getObjectByName('Traffic '+name+' LOD 0') as InstancedMesh
    assert.equal(mesh.geometry.name==='Coachwork '+name,models[name]!=='suv')
  }
  assert.equal(warning.mock.calls.length,2)
  kit.dispose()
  host.dispose()
})
