import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MeshStandardMaterial, Vector3 } from 'three'
import { contains, prepareCity } from '../../src/core/city'
import type { MapData, XZ } from '../../src/core/types'
import { Model } from '../../src/systems/landmarks/model'
import { origin, prepareLandmarks } from '../../src/systems/landmarks/sites'
import { additionalSites } from '../../src/systems/landmarks/sf-sites'
import { buildTower } from '../../src/systems/landmarks/sf-models'

function survey():MapData {
  return JSON.parse(readFileSync(new URL('../../public/geo/sf.json',import.meta.url),'utf8'))
}

function area(p:XZ[]) {
  return p.reduce((sum,[x,z],i)=>{
    const [a,b]=p[(i+1)%p.length]
    return sum+x*b-z*a
  },0)/2
}

test('SF sites track the named survey lots and preserve every other non-landmark footprint',()=>{
  const map=survey(), original=prepareCity(map), before=map.buildings
  prepareLandmarks(map)
  const city=prepareCity(map), retained=new Set(map.buildings)
  const replaced=new Set(city.buildings.filter(b=>b.landmark).map(b=>b.name))
  for(const f of before)if(!replaced.has(f.name))assert.ok(retained.has(f),f.name??'Unnamed neighbour changed')
  assert.equal(map.buildings.length,before.length)
  assert.equal(additionalSites.length,3)
  for(const site of additionalSites){
    const [x,z]=origin(map,site), b=city.at(x,z)!, old=original.at(x,z)!
    assert.equal(old.name,site.name)
    assert.equal(b.landmark,site.id)
    assert.ok(Math.hypot(x-old.x,z-old.z)<.015)
    assert.ok(Math.abs(old.w-b.w)<.5 && Math.abs(old.d-b.d)<.5)
    assert.ok(Math.abs(Math.sin(old.yaw-b.yaw))<.001)
    const pieces=site.pieces??[site.plan]
    for(const piece of pieces)for(let j=0;j<piece.length;j++){
      const a=piece[j],q=piece[(j+1)%piece.length],r=piece[(j+2)%piece.length]
      assert.ok(area([a,q,r])>0,site.name+' clipping piece has a reflex turn')
    }
    assert.ok(Math.abs(pieces.reduce((total,p)=>total+area(p),0)-area(site.plan))<1e-6)
  }
})

for(const high of [false,true])test('SF '+(high?'high':'low')+' towers fit the lots, move by section and meet the triangle budget',()=>{
  const map=survey()
  prepareLandmarks(map)
  const city=prepareCity(map), material=new MeshStandardMaterial()
  let total=0
  for(const site of additionalSites){
    const [x,z]=origin(map,site), b=city.at(x,z)!
    const m=new Model(b,high,x,z,site.angle)
    assert.equal(buildTower(m,{...site,id:'unhandled'}),false)
    assert.equal(buildTower(m,site),true)
    const {mesh,joints,update}=m.build(material)
    const g=mesh.geometry, idx=g.index!.array, pos=g.attributes.position
    total+=idx.length/3
    const near=city.nearby(x,z,80).filter(o=>o!==b)
    const kinds=new Set<number>()
    for(let i=0;i<pos.count;i++){
      const u=pos.getX(i), y=pos.getY(i), v=pos.getZ(i)
      // Above its transfer truss the Fremont curtain bridges the service recess.
      if(site.id!=='181-fremont'||y<6.3)assert.ok(contains(u,v,b.outline),site.name+' crossed its lot')
      assert.ok(!near.some(o=>o.height>=y && contains(u,v,o.outline)),site.name+' touches a neighbour')
      kinds.add(g.attributes.panels.getZ(i))
    }
    assert.ok(kinds.has(6)&&kinds.has(16),site.name+' needs obstruction lights and a glazed entrance')
    if(high)assert.ok(kinds.has(7),site.name+' needs canopy lighting')

    const a=new Vector3(), q=new Vector3(), r=new Vector3(), n=new Vector3()
    for(let i=0;i<idx.length;i+=3){
      a.fromBufferAttribute(pos,idx[i])
      q.fromBufferAttribute(pos,idx[i+1])
      r.fromBufferAttribute(pos,idx[i+2])
      n.fromBufferAttribute(g.attributes.normal,idx[i])
      const cross=q.sub(a).cross(r.sub(a))
      assert.ok(cross.length()>1e-7 && cross.normalize().dot(n)>.999,site.name+' invalid face or normal')
    }

    update(new Vector3(x+1000,0,z))
    assert.equal(g.drawRange.count,mesh.userData.shellCount)
    assert.ok(g.drawRange.count<idx.length)
    update(new Vector3(x,1.6,z))
    assert.equal(g.drawRange.count,idx.length)
    const data=pos.array.slice(), section=b.sections[5]
    section.phase='falling'
    section.matrix.makeTranslation(4,-5,3)
    update()
    assert.ok(joints.some(j=>j.open>.98&&(j.bottom===section||j.top===section)))
    let moved=0
    for(let j=0;j<pos.count;j++)if(pos.getX(j)!==data[3*j]){
      const y=data[3*j+1]
      assert.ok(y>=section.y0-.0002&&y<=section.y1+.0002)
      assert.ok(Math.abs(pos.getY(j)-(y-5))<.0002)
      moved++
    }
    assert.ok(moved>0)
    section.phase='intact'
    section.matrix.identity()
    update()
    assert.deepEqual(pos.array,data)
    assert.ok(joints.every(j=>j.open===0))
    g.dispose()
  }
  material.dispose()
  assert.ok(total<(high?35000:12000),'SF extension used '+total+' triangles')
})
