import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  Texture, FogExp2, Group, InstancedBufferGeometry, Mesh, PerspectiveCamera, Points, Scene, ShaderMaterial, Vector3,
  type BufferGeometry
} from 'three'
import type { Context, Tier } from '../../src/core/types'
import { fetchOutskirts, outskirts, type OutskirtsData } from '../../src/systems/outskirts/index'

function context(id:string,tier:Tier){
  const scene=new Scene()
  scene.fog=new FogExp2(0x96aacc,.00032)
  const camera=new PerspectiveCamera(51,1.78,.4,15000)
  camera.position.set(160,385,718)
  const frame={daylight:1,sun:new Vector3(-1,.44,.54).normalize(),paused:true,time:0,storm:0}
  const radii:Record<string,number>={evanston:1110,sf:1600,chicago:1700,nyc:1650}
  return {scene,camera,tier,frame,mobile:false,root:new Group(),city:{map:{id,radius:radii[id]}}} as Context
}

const expected={
  nyc:[[2163,-4334,444],[2771,-4843,427],[3035,-4688,319],[2575,-6336,472],
       [2451,2109,324],[-1984,-651,274],[-1898,-391,238]],
  chicago:[[247,2113,278],[378,2097,257],[119,1789,240]],
  sf:[[-4746,4146,370],[-1652,1712,126],[-1785,1756,122]],
  evanston:[[-412,-1344,92],[1682,4727,158],[1666,6124,157]]
} as const

function checkBatches(ctx:Context,data:OutskirtsData,low:boolean){
  const system=outskirts(ctx,data)
  const group=ctx.root.getObjectByName('Outer skyline')
  assert.ok(group && group.children.length>1 && group.children.length<=8)
  const waterfront=ctx.root.getObjectByName('Outer waterfront')
  assert.ok(waterfront)
  assert.equal(!!waterfront.getObjectByName('Shoreline and retaining walls'),data.id==='nyc'||data.id==='evanston')
  let resources=0,freed=0
  {
    const canopy=waterfront.getObjectByName('Outer tree canopy') as Mesh
    assert.ok(canopy && data.shoreline)
    const geometry=canopy.geometry as InstancedBufferGeometry
    const count=geometry.instanceCount
    assert.equal(count,data.shoreline.trees*(low?.4:1))
    assert.equal(geometry.getAttribute('aStand').count,count)
    assert.equal(geometry.getAttribute('aVariety').count,count)
    assert.equal(geometry.getAttribute('aGround').count,count)
    const heights=geometry.getAttribute('aGround').array
    assert.ok(heights.every(Number.isFinite))
    assert.equal(heights.some(y=>y>5),data.id==='sf')
    assert.ok(count>1200 && count*geometry.index!.count/3<=(low?38400:96000))
    const atlas=(canopy.material as ShaderMaterial).uniforms.uCrown.value
    assert.ok(atlas instanceof Texture)
    assert.equal(atlas.flipY,false)
    resources++
    atlas.addEventListener('dispose',()=>freed++)
    const sprays=waterfront.getObjectByName('Outer illuminated shoots') as Points<BufferGeometry,ShaderMaterial>
    const n=sprays.geometry.attributes.position.count
    assert.ok(n>1000 && n<=(low?66000:240000))
    assert.equal(n,sprays.geometry.attributes.normal.count)
    assert.ok(sprays.geometry.attributes.position.array.every(Number.isFinite))
    const {camera}=ctx
    const p=sprays.geometry.attributes.position
    camera.position.set(p.getX(0)+30,p.getY(0)+40,p.getZ(0)+70)
    camera.lookAt(p.getX(0),p.getY(0),p.getZ(0))
    camera.updateMatrixWorld()
    system.update!(ctx.frame)
    assert.ok(sprays.geometry.drawRange.count>0 && sprays.geometry.drawRange.count<n)
    camera.position.set(0,4500,0)
    camera.updateMatrixWorld()
    system.update!(ctx.frame)
    assert.equal(sprays.geometry.drawRange.count,0)
    resources++
    sprays.material.uniforms.uTuft.value.addEventListener('dispose',()=>freed++)
    assert.equal(!!waterfront.getObjectByName('Residential ground beyond the district'),data.id==='evanston')
    for(const o of waterfront.children as Mesh<BufferGeometry,ShaderMaterial>[]){
      for(const resource of [o.geometry,o.material]){
        resources++
        resource.addEventListener('dispose',()=>freed++)
      }
    }
  }
  const meshes=group.children.slice() as Mesh<BufferGeometry,ShaderMaterial>[]
  const material=meshes[0].material
  assert.ok(material instanceof ShaderMaterial)
  assert.equal('COMPACT_SKYLINE' in material.defines,low)
  const targets=expected[data.id as keyof typeof expected]
  const seen=new Set<number>()
  let triangles=0,disposeCount=0,caps=0,ridges=0
  material.addEventListener('dispose',()=>disposeCount++)
  for(const mesh of meshes){
    assert.equal(mesh.material,material)
    const g=mesh.geometry
    g.addEventListener('dispose',()=>disposeCount++)
    const points=g.attributes.position,indices=g.index!.array
    assert.equal(g.attributes.aFace.count,points.count)
    assert.equal(g.attributes.aProfile.count,points.count)
    assert.ok(Number.isFinite(g.boundingSphere?.radius))
    triangles+=indices.length/3
    for(let i=0;i<points.count;i+=2){
      const x=points.getX(i),z=points.getZ(i),h=points.getY(i+1)
      const ridge=g.attributes.aProfile.getX(i)>=13 && g.attributes.aFace.getY(i)>1
      assert.ok(Number.isFinite(x+z+h))
      if(ridge){
        assert.equal(h,points.getY(i))
        assert.ok(h>points.getY(i-1))
        ridges++
      }else assert.ok(h>points.getY(i))
      if(h<80)continue
      for(let j=0;j<targets.length;j++){
        const [u,v,height]=targets[j]
        if(h>=height && (x-u)**2+(z-v)**2<45*45)seen.add(j)
      }
    }
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2]
      assert.ok(a<points.count && b<points.count && c<points.count)
      if(!(a%2&&b%2&&c%2))continue
      const ax=points.getX(a),az=points.getZ(a)
      const up=(points.getZ(b)-az)*(points.getX(c)-ax)-(points.getX(b)-ax)*(points.getZ(c)-az)
      assert.ok(up>0,'non-degenerate roof cap must face upward')
      caps++
    }
  }
  assert.ok(caps>5000 && triangles<=(low?104000:264000))
  if(data.id==='evanston')assert.ok(ridges>(low?2300:9100))
  assert.deepEqual([...seen].sort(),targets.map((_,i)=>i))
  const u=material.uniforms
  ctx.frame.daylight=.34
  ctx.frame.storm=.68
  system.update!(ctx.frame)
  const before=u.uBeam.value.clone()
  system.update!(ctx.frame)
  assert.ok(u.uBeam.value.equals(before))
  assert.equal(u.uWeather.value,.68)
  assert.equal(u.uDay.value,.34)
  ctx.camera.position.set(9700,400,9700)
  system.update!(ctx.frame)
  if(!low)assert.ok(meshes.some(m=>m.geometry.drawRange.count<m.geometry.index!.count))
  system.dispose()
  system.dispose()
  assert.equal(disposeCount,meshes.length+1)
  assert.equal(resources,freed)
  assert.equal(ctx.root.children.length,0)
  return triangles
}

for(const id of ['nyc','chicago','sf','evanston'] as const)test(id+' local skyline, high and low',async t=>{
  const file=readFileSync('public/outskirts/'+id+'.bin')
  assert.ok(file.length<720000)
  t.mock.method(globalThis,'fetch',async(url:string)=>{
    if(url==='/outskirts/'+id+'.coast'){
      return new Response(new Uint8Array(readFileSync('public'+url)))
    }
    assert.equal(url,'/outskirts/'+id+'.bin')
    return new Response(new Uint8Array(file))
  })
  const data=await fetchOutskirts(id,new AbortController().signal)
  assert.ok(data && data.count>6000)
  const high=checkBatches(context(id,'high'),data,false)
  const low=checkBatches(context(id,'low'),data,true)
  assert.ok(low<high)
})

test('unsupported, aborted, truncated and malformed skyline data',async t=>{
  const signal=new AbortController().signal
  const raw=readFileSync('public/outskirts/sf.bin')
  let value=raw
  const mock=t.mock.method(globalThis,'fetch',async()=>new Response(new Uint8Array(value)))
  assert.equal(await fetchOutskirts('elsewhere',signal),undefined)
  assert.equal(await fetchOutskirts('nyc',AbortSignal.abort()),undefined)
  assert.equal(mock.mock.callCount(),0)
  const data=await fetchOutskirts('sf',signal)
  assert.ok(data)
  const ctx=context('nyc','high')
  outskirts(ctx,data).dispose()
  assert.equal(ctx.root.children.length,0)
  value=raw.subarray(0,raw.length-4)
  assert.equal(await fetchOutskirts('sf',signal),undefined)
  value=raw
  value[8]=0
  assert.equal(await fetchOutskirts('sf',signal),undefined)
})


