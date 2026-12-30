import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { MeshStandardMaterial, Vector3 } from 'three'
import { contains, orientedBox, prepareCity } from '../../src/core/city'
import type { MapData } from '../../src/core/types'
import { Model } from '../../src/systems/landmarks/model'
import { buildTower } from '../../src/systems/landmarks/nyc-models'
import { additionalSites } from '../../src/systems/landmarks/nyc-sites'
import { origin, prepareLandmarks } from '../../src/systems/landmarks/sites'

function district():MapData{
  return JSON.parse(readFileSync(new URL('../../public/geo/nyc.json',import.meta.url),'utf8'))
}

test('the three sites replace only their surveyed towers and attached podium pieces',()=>{
  const map=district(),raw=map.buildings
  const removed=raw.map(f=>({f,...orientedBox(f.outline)}))
  prepareLandmarks(map)
  // Reference identity also catches a neighbour trimmed by the lot clipper.
  const kept=new Set(map.buildings)
  const roofs=new Map([
    ['spruce-8',[29,32.5,271.6]],
    ['leonard-56',[250]],
    ['pine-70',[60,112,290.2]],
  ])
  assert.equal(additionalSites.length,roofs.size)
  for(const site of additionalSites){
    const [x,z]=origin(map,site)
    const local=removed.filter(b=>Math.hypot(b.x-x,b.z-z)<90&&!kept.has(b.f))
    assert.deepEqual(local.map(b=>b.f.height).sort((a,b)=>a-b),roofs.get(site.id))
    const tower=local.reduce((a,b)=>a.f.height>b.f.height?a:b)
    assert.ok(Math.hypot(tower.x-x,tower.z-z)<.05)
    assert.ok(contains(x,z,tower.f.outline))
    assert.equal(map.buildings.filter(f=>f.kind==='landmark:'+site.id).length,1)
  }
  const first=map.buildings
  prepareLandmarks(map)
  assert.deepEqual(map.buildings,first)
})

function roadEdges(map:MapData,x:number,z:number){
  const near:((a:number,b:number)=>number)[]=[]
  for(const road of map.roads)for(let j=1;j<road.path.length;j++){
    const [u,v]=road.path[j-1],dx=road.path[j][0]-u,dz=road.path[j][1]-v
    const length2=dx*dx+dz*dz
    if(!length2)continue
    const distance=(a:number,b:number)=>{
      const k=Math.max(0,Math.min(1,((a-u)*dx+(b-v)*dz)/length2))
      return Math.hypot(u+k*dx-a,v+k*dz-b)-road.width/2
    }
    if(distance(x,z)<60)near.push(distance)
  }
  return near
}

for(const high of [false,true])test('NYC towers '+(high?'high':'low')+' fit their lots and triangle budget through fracture and reset',()=>{
  const map=district(),material=new MeshStandardMaterial()
  prepareLandmarks(map)
  const city=prepareCity(map)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3()
  let count=0
  for(const site of additionalSites){
    const [x,z]=origin(map,site),building=city.at(x,z)!
    assert.equal(building.landmark,site.id)
    const model=new Model(building,high,x,z,site.angle)
    assert.ok(buildTower(model,site))
    const {mesh,joints,update}=model.build(material)
    const g=mesh.geometry,p=g.attributes.position,norm=g.attributes.normal,idx=g.index!.array
    const roads=roadEdges(map,x,z)
    assert.ok(roads.length)
    assert.ok(joints.length>=10)
    assert.ok(mesh.castShadow&&mesh.receiveShadow)
    for(const attr of Object.values(g.attributes))assert.ok(attr.array.every(Number.isFinite))
    let ground=Infinity,tip=0,gap=Infinity
    for(let i=0;i<p.count;i++){
      const u=p.getX(i),y=p.getY(i),v=p.getZ(i)
      const other=city.at(u,v,y)
      assert.ok(!other||other===building,site.name+' intrudes into a neighbouring building')
      for(const edge of roads)gap=Math.min(gap,edge(u,v))
      ground=Math.min(ground,y)
      if(y>p.getY(tip))tip=i
    }
    assert.ok(gap>1,site.name+' crosses the edge of a road')
    assert.equal(ground,0)
    assert.ok(Math.abs(p.getY(tip)-site.height)<.0002)
    count+=idx.length/3
    for(let i=0;i<idx.length;i+=3){
      a.fromBufferAttribute(p,idx[i])
      b.fromBufferAttribute(p,idx[i+1])
      c.fromBufferAttribute(p,idx[i+2])
      n.fromBufferAttribute(norm,idx[i])
      const lo=Math.min(a.y,b.y,c.y),hi=Math.max(a.y,b.y,c.y)
      assert.ok(building.sections.some(s=>lo>=s.y0-.0002&&hi<=s.y1+.0002))
      assert.ok(b.sub(a).cross(c.sub(a)).dot(n)>1e-7,site.name+' invalid triangle')
    }
    update(a.set(x+1600,2,z))
    assert.ok(g.drawRange.count<idx.length)
    update(a.set(x,4,z))
    assert.equal(g.drawRange.count,idx.length)

    const section=building.sections.at(-1)!,rest=b.fromBufferAttribute(p,tip)
    section.phase='falling'
    section.matrix.makeRotationZ(.43).setPosition(7,-11,5)
    section.heat=.8
    update()
    assert.ok(c.fromBufferAttribute(p,tip).distanceTo(rest.clone().applyMatrix4(section.matrix))<.0002)
    assert.ok(g.attributes.wear.getY(tip)>.79)
    section.phase='intact'
    section.matrix.identity()
    section.heat=0
    update()
    assert.ok(c.fromBufferAttribute(p,tip).equals(rest))
    assert.equal(g.attributes.wear.getY(tip),0)
    g.dispose()
  }
  assert.ok(count<(high?35000:12000))
  material.dispose()
})
