import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {BufferAttribute,BufferGeometry,Group,Mesh,MeshStandardMaterial,PerspectiveCamera} from 'three'
import {hash} from '../../src/core/math'
import type {Context} from '../../src/core/types'
import {featured,skylineCities} from '../../src/core/catalog'
import {district} from '../../tools/landmarks/district'
import create from '../../src/systems/landmarks'
import {applySkylight,decodeSkylight,meshSignature} from '../../src/systems/landmarks/skylight'
import {promenade,promenadeLot} from '../../src/systems/landmarks/promenade'
import {Model} from '../../src/systems/landmarks/model'

for(const {id} of [...featured,...skylineCities])if(id!=='evanston'){
  test(id+' sky visibility matches both cuts of every shipped architectural mesh',()=>{
    const city=district(id)
    for(const tier of ['high','low'] as const){
      const data=decodeSkylight(readFileSync('public/landmarks/'+id+'-'+tier+'.bin'))
      assert.ok(data)
      const root=new Group()
      const scene=create({root,city,tier,camera:new PerspectiveCamera(),mobile:tier==='low'} as Context,data)
      const seen=new Set<number>()
      for(const mesh of root.children){
        if(!(mesh instanceof Mesh)||mesh.userData.buildingId===undefined)continue
        const key=mesh.userData.skylightId
        const a=mesh.geometry.attributes.skyAccess
        assert.ok(mesh.userData.traced&&a.normalized,tier+' '+key+' needs a new lighting bake')
        assert.equal(a.count,mesh.geometry.attributes.position.count)
        assert.equal(a.array,data.get(hash(key))!.values)
        assert.ok(a.array.some((n:number)=>n<210)&&a.array.some((n:number)=>n>222),key)
        seen.add(hash(key))
      }
      assert.deepEqual(seen,new Set(data.keys()))
      scene.dispose()
      assert.equal(root.children.length,0)
    }
  })
}

test('a bad, incomplete or stale lighting file cannot darken the wrong façade',()=>{
  const bytes=readFileSync('public/landmarks/nyc-low.bin')
  assert.equal(decodeSkylight(bytes.subarray(0,21)),undefined)
  assert.equal(decodeSkylight(bytes.subarray(0,-1)),undefined)
  assert.equal(decodeSkylight(Buffer.concat([bytes,Buffer.from([0])])),undefined)
  assert.equal(decodeSkylight(bytes.subarray(1)),undefined)
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(new Float32Array(9),3))
  g.setAttribute('fixture',new BufferAttribute(new Int16Array(12),4))
  const values=new Uint8Array([113,188,222]),id='probe'
  const light=new Map([[hash(id),{signature:meshSignature(g),values}]])
  assert.ok(applySkylight(g,id,light))
  assert.equal(g.attributes.skyAccess.array,values)
  g.attributes.fixture.setY(1,32)
  assert.ok(!applySkylight(g,id,light))
  assert.deepEqual([...g.attributes.skyAccess.array],[255,255,255])
  assert.ok(!applySkylight(g,'unknown',light))
  g.dispose()
})

for(const high of [true,false])test('folding sun shades open, lose power, follow their own cuts and reset at '+(high?'high':'low')+' detail',()=>{
  const city=district('g292223')
  const lots=city.buildings.filter(b=>promenadeLot(b)>=0)
  assert.deepEqual(lots.map(promenadeLot),[0,1,2,3])
  const owner=lots[1],m=new Model(owner,high,0,0,0)
  assert.ok(!owner.landmark&&owner.sections.length===2)
  assert.equal(promenadeLot({...owner,x:owner.x+1.5}),-1)
  promenade(m,1)
  const mat=new MeshStandardMaterial(),{mesh,update}=m.build(mat)
  const {panels,position}=mesh.geometry.attributes
  const woven=Array.from({length:panels.count},(_,i)=>i).filter(i=>panels.getZ(i)===43)
  assert.equal(woven.length,18*2*2*4)
  const closed=position.array.slice()
  const snapshot=()=>woven.map(i=>[position.getX(i),position.getY(i),position.getZ(i)])
  const day=snapshot()
  update(undefined,0)
  const night=snapshot()
  const shift=night.map(([x,,z],i)=>Math.hypot(x-day[i][0],z-day[i][2]))
  assert.ok(Math.max(...shift)>3&&Math.max(...shift)<4.1)
  assert.ok(shift.filter(s=>s<.001).length===shift.length/2)
  const [bottom,top]=owner.sections
  bottom.phase='falling'
  update(undefined,1)
  assert.deepEqual(snapshot(),night)
  top.matrix.makeTranslation(2,6,-3)
  update(undefined,1)
  const split=snapshot()
  assert.ok(split.some((p,i)=>p[1]>night[i][1]+5.9))
  assert.ok(split.some((p,i)=>p[1]===night[i][1]))
  top.phase=bottom.phase='gone'
  update(undefined,1)
  assert.ok(!mesh.visible)
  top.matrix.identity()
  top.phase=bottom.phase='intact'
  update(undefined,1)
  assert.ok(mesh.visible)
  assert.deepEqual(position.array,closed)
  mesh.geometry.dispose()
  mat.dispose()
})
