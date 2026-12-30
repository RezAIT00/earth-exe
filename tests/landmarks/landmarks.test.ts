import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { contains, prepareCity } from '../../src/core/city'
import type { Context, MapData, Tier, XZ } from '../../src/core/types'
import create, { prepareLandmarks } from '../../src/systems/landmarks'
import { origin, sites } from '../../src/systems/landmarks/sites'
import { wtcSection } from '../../src/systems/landmarks/trade-center'
import { districtOptics } from '../../src/systems/landmarks/optics'

function district(id:string):MapData {
  return JSON.parse(readFileSync(new URL('../../public/geo/'+id+'.json',import.meta.url),'utf8'))
}
function model(id:string,tier:Tier) {
  const map=district(id)
  prepareLandmarks(map)
  const city=prepareCity(map),root=new THREE.Group(),camera=new THREE.PerspectiveCamera()
  const system=create({city,root,tier,camera} as Context)
  const meshes=root.children as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>[]
  return {city,system,meshes,camera}
}
function close(a:number,b:number,tolerance=.0002){
  assert.ok(Math.abs(a-b)<tolerance, 'Expected '+a+' close to '+b)
}

test('location depends on coordinates, works on arbitrary map ids and skips remote cities',()=>{
  const map=district('sf')
  map.id='custom'
  map.buildings=[]
  map.lat=40.7129992; map.lon=-74.0131892; map.radius=100
  prepareLandmarks(map)
  assert.equal(map.buildings.length,1)
  assert.equal(map.buildings[0].kind,'landmark:one-wtc')
  assert.ok(contains(0,0,map.buildings[0].outline))
  map.lon=0;map.buildings=[]
  prepareLandmarks(map)
  assert.equal(map.buildings.length,0)
})

test('One World Trade Center has eight flat triangular faces and square ends rotated by 45 degrees',()=>{
  const base=wtcSection(57), top=wtcSection(417), middle=wtcSection(237)
  const length=(a:XZ,b:XZ)=>Math.hypot(a[0]-b[0],a[1]-b[1])
  close(length(base[0],base[1]),60.96)
  close(length(top[1],top[2]),45.72)
  close(top[0][0],0)
  for(let i=0;i<8;i++){
    const j=(i+1)%8
    close(i%2===0?length(top[i],top[j]):length(base[i],base[j]),0)
    close(middle[i][0],(base[i][0]+top[i][0])/2)
    close(middle[i][1],(base[i][1]+top[i][1])/2)
  }
})

for(const [id,count] of [['nyc',8],['chicago',7],['sf',5]] as const){
  test(id+' landmark lots are unique and remain stable on re-registration',()=>{
    const map=district(id)
    prepareLandmarks(map)
    const registered=map.buildings
    prepareLandmarks(map)
    assert.deepEqual(map.buildings,registered)
    const city=prepareCity(map)
    const landmarks=city.buildings.filter(b=>b.landmark)
    assert.equal(landmarks.length,count)
    for(const b of landmarks){
      const site=sites.find(s=>s.id===b.landmark)!
      const [x,z]=origin(map,site)
      assert.equal(city.at(x,z)?.id,b.id,b.name)
      assert.equal(city.waterAt(x,z),false)
      close(b.height,site.height)
      const near=city.nearby(x,z,90).filter(o=>o!==b)
      // Probe points a little inside each edge to allow a shared lot line.
      for(let i=0;i<b.outline.length;i++){
        const p=b.outline[i], q=b.outline[(i+1)%b.outline.length]
        for(let j=0;j<5;j++) {
          const u=.998*(p[0]+(q[0]-p[0])*j/5)+.002*x
          const v=.998*(p[1]+(q[1]-p[1])*j/5)+.002*z
          if(!contains(u,v,b.outline))continue
          assert.ok(!near.some(o=>contains(u,v,o.outline)),b.name+' overlaps a neighbour')
        }
      }
    }
  })
  for(const tier of ['high','low'] as const) test(id+' '+tier+' merged geometry is finite, section-aligned, correctly wound, and meets its surveyed height',()=>{
    const {meshes,city,system}=model(id,tier)
    assert.equal(meshes.length,count)
    let total=0
    for(const mesh of meshes) {
      const b=city.buildings[mesh.userData.buildingId]
      assert.equal(mesh.material,meshes[0].material)
      assert.ok(mesh.castShadow&&mesh.receiveShadow)
      const g=mesh.geometry, pos=g.attributes.position, normals=g.attributes.normal
      g.computeBoundingBox()
      close(g.boundingBox!.min.y,0); close(g.boundingBox!.max.y,b.height)
      for(const attr of Object.values(g.attributes)) assert.ok(attr.array.every(Number.isFinite))
      const idx=g.index!.array, seen=new Set<number>()
      const p=new THREE.Vector3(),q=new THREE.Vector3(),r=new THREE.Vector3(),n=new THREE.Vector3()
      total+=idx.length/3
      for(let k=0;k<idx.length;k+=3){
        p.fromBufferAttribute(pos,idx[k]); q.fromBufferAttribute(pos,idx[k+1]); r.fromBufferAttribute(pos,idx[k+2])
        n.fromBufferAttribute(normals,idx[k])
        const min=Math.min(p.y,q.y,r.y),max=Math.max(p.y,q.y,r.y)
        const section=b.sections.find(s=>min>=s.y0-.0002 && max<=s.y1+.0002)
        assert.ok(section,b.name+' straddles a fracture plane')
        seen.add(section.index)
        assert.ok(q.sub(p).cross(r.sub(p)).dot(n)>1e-7,b.name+' has an inverted or degenerate triangle')
      }
      assert.equal(seen.size,b.sections.length)
    }
    assert.ok(total<(tier==='high'?165000:82000))
    system.dispose()
    assert.equal(meshes.length,0)
  })
}

test('transformed sections, charred windows, hiding and restoration do not affect the adjacent section',()=>{
  const {city,system,meshes}=model('nyc','high')
  const mesh=meshes.find(m=>city.buildings[m.userData.buildingId].landmark==='one-wtc')!
  const b=city.buildings[mesh.userData.buildingId],s=b.sections[6]
  const {position,normal,wear}=mesh.geometry.attributes
  const frame={daylight:.15,time:1} as Context['frame']
  let j=0
  while(j<position.count && !(position.getY(j)>s.y0+.05 && position.getY(j)<s.y1-.05))j++
  assert.ok(j<position.count)
  const rest=new THREE.Vector3().fromBufferAttribute(position,j)
  const outward=new THREE.Vector3().fromBufferAttribute(normal,j)
  const neighbor=new THREE.Vector3().fromBufferAttribute(position,0)
  s.phase='falling';s.heat=.73;s.integrity=.16
  s.matrix.makeRotationZ(.26).setPosition(6,1,-12)
  system.update!(frame)
  const xyz=()=>new THREE.Vector3().fromBufferAttribute(position,j)
  close(xyz().distanceTo(rest.clone().applyMatrix4(s.matrix)),0)
  close(new THREE.Vector3().fromBufferAttribute(normal,j).distanceTo(outward.clone().transformDirection(s.matrix)),0)
  close(wear.getX(j),.84,.003)
  close(wear.getY(j),.73,.003)
  close(new THREE.Vector3().fromBufferAttribute(position,0).distanceTo(neighbor),0)
  // Crushing uses a non-uniform world transform. Off-camera simulation may
  // run many updates before the next WebGL buffer upload.
  s.phase='settled'
  s.matrix.scale(new THREE.Vector3(.72,.27,.88))
  for(let i=0;i<5;i++) {
    s.matrix.elements[12]+=35
    system.update!(frame)
    assert.ok(mesh.geometry.boundingSphere!.containsPoint(xyz()))
  }
  const expected=outward.applyMatrix3(new THREE.Matrix3().getNormalMatrix(s.matrix))
  close(new THREE.Vector3().fromBufferAttribute(normal,j).distanceTo(expected),0)
  assert.equal((position as THREE.BufferAttribute).updateRanges.length,1)
  s.phase='gone';system.update!(frame)
  close(xyz().length(),0)
  s.phase='intact';s.integrity=1;s.heat=0;s.matrix.identity();system.update!(frame)
  close(xyz().distanceTo(rest),0)
  close(wear.getX(j)+wear.getY(j),0)
  b.sections.forEach(p=>p.phase='gone');system.update!(frame)
  assert.equal(mesh.visible,false)
  system.dispose()
})

test('a paused camera changes the detail range without allocating another mesh or moving the building',()=>{
  for(const tier of ['high','low'] as const) {
    const {city,system,meshes,camera}=model('nyc',tier)
    const mesh=meshes.find(m=>city.buildings[m.userData.buildingId].landmark==='one-wtc')!
    const b=city.buildings[mesh.userData.buildingId],g=mesh.geometry,all=g.index!.count
    const frame={daylight:.18,storm:.92,paused:true,dt:0,time:16,sun:new THREE.Vector3(.6,.8,0)} as Context['frame']
    const view=(x:number,y:number)=>{
      camera.position.set(b.x+x,y,b.z+39)
      system.update!(frame)
      return g.drawRange.count
    }
    const shell=mesh.userData.shellCount
    assert.ok(shell<all && shell>0 && shell%3===0)
    assert.equal(view(1000,0),shell)
    assert.equal(view(0,1.8),all)
    assert.equal(view(0,434),all)
    assert.equal(view(0,1250),shell)
    assert.equal(view(227,240),tier==='high'?all:shell)
    b.collapsed=true
    assert.equal(view(0,1.8),shell)
    b.collapsed=false
    assert.equal(view(0,1.8),all)
    assert.equal((g.attributes.position as THREE.BufferAttribute).version,0)
    assert.equal(meshes.length,8)
    system.dispose()
  }
})

test('the reflection grid follows actual lots, cuts off the antenna, responds to damage, resets and disposes',()=>{
  const map=district('nyc')
  prepareLandmarks(map)
  const city=prepareCity(map),b=city.buildings.find(b=>b.landmark==='one-wtc')!
  for(const tier of ['high','low'] as const){
    const optics=districtOptics(city,tier)
    const {landBoxes,landExtent,landGrid}=optics.uniforms
    const boxes=landBoxes.value,grid=landGrid.value
    const {x,z:scale,y}=landExtent.value
    const side=grid.image.width,ids=grid.image.data!
    const index=2*(Math.floor((b.x-x)*side*scale)+Math.floor((b.z-y)*side*scale)*side)
    const id=ids[index]+ids[index+1]*256
    assert.equal(id,b.id+1)
    const height=()=>boxes.image.data![id*8+6]
    close(height(),417)
    const section=b.sections[2]
    section.phase='falling'
    const version=boxes.version
    optics.mark(b);optics.mark(b);optics.update();optics.update()
    assert.equal(boxes.version,version+1)
    close(height(),section.y0)
    section.phase='intact'
    optics.reset()
    close(height(),417)
    let disposed=0
    for(const t of [boxes,grid])t.addEventListener('dispose',()=>disposed++)
    optics.dispose()
    assert.equal(disposed,2)
  }
})
