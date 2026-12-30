import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { DoubleSide, MeshStandardMaterial, Raycaster, Vector3 } from 'three'
import { contains, prepareCity, signedArea } from '../../src/core/city'
import type { MapData } from '../../src/core/types'
import { buildTower } from '../../src/systems/landmarks/chicago-models'
import { additionalSites } from '../../src/systems/landmarks/chicago-sites'
import { Model } from '../../src/systems/landmarks/model'
import { origin, prepareLandmarks } from '../../src/systems/landmarks/sites'

const map:MapData=JSON.parse(readFileSync(new URL('../../public/geo/chicago.json',import.meta.url),'utf8'))
const original=map.buildings.slice()
prepareLandmarks(map)
const city=prepareCity(map)

test('the Chicago additions occupy the five surveyed footprints without clipping adjoining properties',()=>{
  const registered=map.buildings
  prepareLandmarks(map)
  assert.deepEqual(map.buildings,registered)
  const ref:Record<string,[number,number,string]>={
    'st-regis':[685,-141.5,'St. Regis Chicago'],
    wrigley:[85,-384,'Wrigley Building'],
    'carbide-carbon':[82.1,-67.8,'Pendry Chicago'],
  }
  assert.equal(additionalSites.length,3)
  for(const site of additionalSites){
    const [east,south,name]=ref[site.id],[x,z]=origin(map,site)
    assert.ok(Math.hypot(x-east,z-south)<.02)
    assert.ok(original.some(f=>f.name===name&&contains(x,z,f.outline)))
    assert.equal(city.at(x,z)?.landmark,site.id)
    assert.ok(signedArea(site.plan)>0)
    for(const part of site.pieces??[site.plan]){
      for(let i=0;i<part.length;i++)assert.ok(signedArea([part[i],part[(i+1)%part.length],part[(i+2)%part.length]])>0)
    }
  }
  // These envelopes include the previous lots, the Regatta, the low hotel
  // wing and the small properties on both sides of the bridges.
  const remaining=new Set(registered)
  const removed=original.filter(f=>!remaining.has(f)&&f.outline.some(([x,z])=>
    (x>6&&x<155&&z<0&&z>-470)||(x>577&&x<840&&z<-65&&z>-188)))
  assert.deepEqual(removed.map(f=>f.name??f.height).sort(),[59,'Pendry Chicago','St. Regis Chicago','Wrigley Building','Wrigley Building'].sort())
})

for(const high of [true,false])test('Chicago additions on '+(high?'high':'low')+' preserve apertures, section cuts and the geometry budget',()=>{
  const material=new MeshStandardMaterial({side:DoubleSide})
  let total=0
  for(const site of additionalSites){
    const [x,z]=origin(map,site)
    const b=city.at(x,z)!
    const model=new Model(b,high,x,z,site.angle)
    assert.equal(buildTower(model,{...site,id:'unhandled'}),false)
    assert.equal(buildTower(model,site),true)
    const {mesh,joints,update}=model.build(material)
    const g=mesh.geometry,idx=g.index!.array
    const {position,normal,panels}=g.attributes
    g.computeBoundingBox()
    assert.equal(g.boundingBox!.min.y,0)
    assert.ok(Math.abs(g.boundingBox!.max.y-site.height)<.0001)
    assert.ok(joints.length>0)
    assert.ok(mesh.userData.shellCount>0&&mesh.userData.shellCount<idx.length)
    total+=idx.length/3
    for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite))
    const near=city.nearby(x,z,110).filter(o=>o!==b)
    const t=new Vector3(),p=new Vector3(),q=new Vector3(),n=new Vector3()
    const clockFaces=new Set<string>()
    for(let i=0;i<position.count;i++){
      t.fromBufferAttribute(position,i)
      assert.ok(!city.waterAt(t.x,t.z),site.id+' projects over water')
      assert.ok(!near.some(o=>o.height>=t.y&&contains(t.x,t.z,o.outline)),site.id+' overlaps another lot')
      if(site.id==='wrigley'&&panels.getZ(i)===7&&Math.abs(t.y-99.14)<3.1){
        n.fromBufferAttribute(normal,i)
        clockFaces.add(n.x.toFixed(2)+','+n.z.toFixed(2))
      }
    }
    for(let i=0;i<idx.length;i+=3){
      p.fromBufferAttribute(position,idx[i])
      q.fromBufferAttribute(position,idx[i+1])
      t.fromBufferAttribute(position,idx[i+2])
      n.fromBufferAttribute(normal,idx[i])
      const lo=Math.min(p.y,q.y,t.y),hi=Math.max(p.y,q.y,t.y)
      assert.ok(b.sections.some(s=>lo>=s.y0-.0002&&hi<=s.y1+.0002))
      assert.ok(q.sub(p).cross(t.sub(p)).dot(n)>1e-7,site.id+' invalid triangle '+i/3)
    }
    const a=site.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
    function hit(u:number,y:number,v:number,vertical:boolean){
      const ray=new Raycaster(new Vector3(x+c*u-s*v,y,z+s*u+c*v),
        vertical?new Vector3(0,1,0):new Vector3(-s,0,c))
      return ray.intersectObject(mesh,false)[0]?.point.y
    }
    if(site.id==='st-regis'){
      assert.equal(hit(6.3,317,-45,false),undefined)
      assert.ok(hit(6.3,309,-45,false))
      assert.ok(hit(6.3,325,-45,false))
    }else if(site.id==='wrigley'){
      assert.equal(clockFaces.size,4)
      assert.ok(Math.abs(hit(20,.6,-28,true)-9.21)<.01)
      assert.ok(Math.abs(hit(5.6,.6,-22,true)-51.18)<.01)
      assert.equal(city.at(105,-412),undefined)
    }else{
      assert.ok(hit(8.19,150,-33,false))
      assert.equal(hit(-8,150,-33,false),undefined)
    }
    update(new Vector3(x+1200,8,z))
    assert.equal(g.drawRange.count,mesh.userData.shellCount)
    update(new Vector3(x,4,z))
    assert.equal(g.drawRange.count,idx.length)
    g.dispose()
  }
  material.dispose()
  assert.ok(total<=(high?35000:12000),total+' triangles')
})
