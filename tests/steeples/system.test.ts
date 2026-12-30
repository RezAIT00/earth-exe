import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, Frame, MapData, Tier } from '../../src/core/types'
import { prepareHomes } from '../../src/systems/homes/layout'
import create, { prepareSteeples } from '../../src/systems/steeples'

function district():MapData{
  return JSON.parse(readFileSync(new URL('../../public/geo/evanston.json',import.meta.url),'utf8'))
}

test('only the six surveyed church sites are claimed, preserving OSM outlines',()=>{
  const map=district(),old=structuredClone(map)
  prepareSteeples(map)
  const after=JSON.stringify(map)
  prepareSteeples(map)
  assert.equal(JSON.stringify(map),after)
  assert.equal(map.buildings.length,old.buildings.length)
  let count=0
  map.buildings.forEach((f,i)=>{
    const source=old.buildings[i]
    if(f.kind==='landmark:steeple'){
      count++
      assert.equal(source.kind,'church')
      assert.deepEqual(f,{...source,height:f.height,kind:f.kind})
    }else assert.deepEqual(f,source)
  })
  assert.equal(count,6)
  const church=old.buildings.find(b=>b.name==="Saint Luke's Episcopal Church")!
  const other={...old,id:'chicago',buildings:[structuredClone(church)]}
  prepareSteeples(other)
  assert.deepEqual(other.buildings,[church])
  const shifted=structuredClone(church),modified=structuredClone(church)
  shifted.outline.forEach(p=>p[0]+=10)
  modified.outline[1][0]+=3
  modified.outline[1][1]+=7
  old.buildings=[shifted,modified,{...church,minHeight:4},{...church,kind:'school'}]
  prepareSteeples(old)
  assert.ok(old.buildings.every(b=>b.kind!=='landmark:steeple'))
})

function assemble(tier:Tier){
  const map=district()
  prepareSteeples(map)
  prepareHomes(map)
  const city=prepareCity(map)
  const root=new Group(),camera=new PerspectiveCamera()
  const system=create({root,camera,city,tier} as Context)
  const frame={daylight:1,time:0} as Frame
  const update=()=>system.update!(frame)
  return {city,root,camera,system,update}
}

for(const tier of ['high','low'] as const)test(tier+' churches fit the simulation, street edges and shared material budget',()=>{
  const {city,root,camera,system,update}=assemble(tier)
  assert.equal(root.children.length,6)
  const shared=(root.children[0] as Mesh).material
  assert.ok(shared instanceof MeshStandardMaterial)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),normal=new Vector3()
  let count=0,far=0
  for(const obj of root.children){
    assert.ok(obj instanceof Mesh&&obj.material===shared&&obj.castShadow&&obj.receiveShadow)
    const site=city.buildings[obj.userData.buildingId]
    assert.equal(site.landmark,'steeple')
    assert.ok(site.sections.length>=2)
    const g=obj.geometry,idx=g.getIndex()!,p=g.getAttribute('position'),n=g.getAttribute('normal')
    g.computeBoundingBox()
    assert.ok(Math.abs(g.boundingBox!.max.y-site.height)<.0001)
    assert.ok(g.boundingBox!.min.y>0)
    for(const name in g.attributes)assert.ok(g.getAttribute(name).array.every(Number.isFinite))
    // Every triangle has the expected winding and belongs to one rigid section.
    for(let i=0;i<idx.count;i+=3){
      a.fromBufferAttribute(p,idx.getX(i))
      b.fromBufferAttribute(p,idx.getX(i+1))
      c.fromBufferAttribute(p,idx.getX(i+2))
      const lo=Math.min(a.y,b.y,c.y),hi=Math.max(a.y,b.y,c.y)
      assert.ok(site.sections.some(s=>lo>=s.y0-.0001&&hi<=s.y1+.0001))
      normal.fromBufferAttribute(n,idx.getX(i))
      assert.ok(b.sub(a).cross(c.sub(a)).dot(normal)>.0000001)
    }
    const edges=[]
    for(const r of city.map.roads)for(let j=1;j<r.path.length;j++){
      const [x,z]=r.path[j-1],u=r.path[j][0]-x,v=r.path[j][1]-z,l2=u*u+v*v
      if(l2===0)continue
      const clearance=(px:number,pz:number)=>{
        const k=Math.max(0,Math.min(1,((px-x)*u+(pz-z)*v)/l2))
        return Math.hypot(px-x-u*k,pz-z-v*k)-r.width*.5
      }
      if(clearance(site.x,site.z)<50)edges.push(clearance)
    }
    let min=Infinity
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i)
      if(p.getY(i)<4){
        const other=city.at(x,z)
        assert.ok(!other||other===site)
      }
      for(const dist of edges)min=Math.min(min,dist(x,z))
    }
    assert.ok(min>1,site.name+' clearance '+min)
    camera.position.set(site.x,2,site.z)
    update()
    assert.equal(g.drawRange.count,idx.count)
    count+=idx.count/3
    camera.position.set(0,1000,0)
    update()
    assert.ok(g.drawRange.count<idx.count)
    far+=g.drawRange.count/3
  }
  assert.ok(count<(tier==='high'?150000:75000))
  assert.ok(far<(tier==='high'?56000:42000))
  let disposed=0
  shared.addEventListener('dispose',()=>disposed++)
  for(const obj of root.children)(obj as Mesh).geometry.addEventListener('dispose',()=>disposed++)
  system.dispose()
  assert.equal(root.children.length,0)
  assert.equal(disposed,7)
})

test('a moving spire follows its damaged section, disappears and resets exactly',()=>{
  const {city,root,system,update}=assemble('low')
  const mesh=root.children.find(o=>o.name.includes('Saint Nicholas')) as Mesh
  const b=city.buildings[mesh.userData.buildingId],top=b.sections.at(-1)!
  const pos=mesh.geometry.getAttribute('position'),norm=mesh.geometry.getAttribute('normal')
  const wear=mesh.geometry.getAttribute('wear')
  const tip=pos.array.findIndex((y,i)=>i%3===1&&Math.abs(y-b.height)<.0001)
  assert.ok(tip>0)
  const k=(tip-1)/3,rest=pos.array.slice(),restN=norm.array.slice()
  top.matrix.makeRotationX(.7).setPosition(3,-4,8)
  top.phase='falling'
  top.integrity=.6
  top.heat=.8
  update()
  const expected=new Vector3().fromArray(rest,k*3).applyMatrix4(top.matrix)
  assert.ok(expected.distanceTo(new Vector3().fromBufferAttribute(pos,k))<.0001)
  assert.ok(new Vector3().fromArray(restN,k*3).transformDirection(top.matrix).distanceTo(new Vector3().fromBufferAttribute(norm,k))<.0001)
  assert.equal(wear.getX(k),.4)
  assert.equal(wear.getY(k),.8)
  assert.equal(wear.getX(0),0)
  assert.equal(pos.getY(0),rest[1])
  for(const s of b.sections)s.phase='gone'
  update()
  assert.ok(!mesh.visible&&pos.array.every(v=>v===0))
  for(const s of b.sections){
    s.matrix.identity();s.integrity=1;s.heat=0;s.phase='intact'
  }
  update()
  assert.ok(mesh.visible)
  assert.deepEqual(pos.array,rest)
  assert.deepEqual(norm.array,restN)
  assert.ok(wear.array.every(v=>v===0))
  system.dispose()
})
