import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Group,MeshStandardMaterial,PerspectiveCamera,Vector3} from 'three'
import type {Context,MapData} from '../../src/core/types'
import {prepareCity} from '../../src/core/city'
import {PropGrid} from '../../src/core/props'
import {homeSites,prepareHomes} from '../../src/systems/homes/layout'
import {DetailKit} from '../../src/systems/homes/builder'
import {porches} from '../../src/systems/homes/steps'
import {porchPlan} from '../../src/systems/porches/plan'
import {ruins,wreckage} from '../../src/systems/homes/ruins'
import {worldAt} from '../../src/systems/homes/contract'
const map=JSON.parse(readFileSync('public/geo/evanston.json','utf8')) as MapData
prepareHomes(map)
const city=prepareCity(map),all=homeSites(city)
function context(){
  return {city,props:new PropGrid(),root:new Group(),camera:new PerspectiveCamera(),tier:'high',mobile:false} as Context
}

test('front steps follow the landing, release on collapse and come back after reset',()=>{
  const ctx=context()
  const h=all.find(h=>h.b.id===2917)!,p=porchPlan(h)!
  const release=porches(ctx,[h])
  const sample=(v:number)=>ctx.walkSurface?.(...worldAt(h,h.doorX,h.d*.5+v))
  assert.equal(sample(p.depth*.5),p.floor)
  assert.equal(sample(p.depth+p.run+.21),undefined)
  let last=0
  for(let i=0;i<=18;i++){
    const y=sample(p.depth+p.run*(1-i/18))!
    assert.ok(y>=last)
    last=y
  }
  const rails=ctx.props!.at(...worldAt(h,h.doorX,h.d*.5+p.depth)).filter(c=>c.present())
  assert.ok(rails.length>=2)
  const s=h.b.sections[0]
  s.phase='falling'
  assert.ok(rails.every(c=>!c.present()))
  assert.equal(sample(p.depth*.5),undefined)
  s.phase='intact'
  assert.equal(sample(p.depth*.5),p.floor)
  release()
  assert.equal(ctx.walkSurface,undefined)
  assert.ok(rails.every(c=>!c.present()))
})
test('wreckage is deterministic, built in the final pose and carries a tagged floor ID',()=>{
  const kit=new DetailKit()
  for(const h of all.filter((_,i)=>i%227===0)){
    const s=h.b.sections.at(-1)!
    s.matrix.makeScale(.67,.24,.57).setPosition(413-h.x*.67,.12,-32-h.z*.57)
    for(const low of [true,false]) {
      const g=wreckage(kit,h,s,low),b=wreckage(kit,h,s,low)
      const points=g.getAttribute('position')
      assert.ok(points.count>12&&Array.from(points.array).every(Number.isFinite))
      assert.ok(g.boundingSphere!.center.distanceTo(new Vector3(413,1,-32))<10)
      assert.deepEqual(points.array,b.getAttribute('position').array)
      assert.ok(g.getAttribute('partIndex').array.every(code=>code===32768+s.id))
      assert.ok(g.index!.count/3<(low?1600:10800))
      g.dispose();b.dispose()
    }
    s.matrix.identity()
  }
})
test('a moving bearing clears settled geometry and a second landing uses a new pose',()=>{
  const ctx=context(),h=all.find(h=>h.b.id===2917)!,s=h.b.sections[0],mat=new MeshStandardMaterial()
  const flags=new Uint8Array(city.sections.length)
  const draw=ruins(ctx,ctx.root,[h],mat,mat,flags)
  ctx.camera.position.set(h.x,2,h.z)
  draw.update()
  assert.equal(flags[s.id],0)
  s.phase='settled'
  draw.update()
  const source=ctx.root.children[0]
  assert.ok(source)
  assert.equal(flags[s.id],1)
  s.phase='falling';draw.update()
  assert.equal(flags[s.id],0)
  assert.equal(source.parent,null)
  s.matrix.makeTranslation(7,.22,0)
  s.phase='settled';draw.update()
  assert.notEqual(ctx.root.children[0],source)
  draw.reset()
  assert.ok(flags.every(v=>!v));assert.equal(ctx.root.children.length,0)
  s.matrix.identity();s.phase='intact'
  draw.dispose();mat.dispose()
})
