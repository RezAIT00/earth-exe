import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  Color, FogExp2, Group, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Scene, Texture,
  Vector3, type BufferGeometry, type ShaderMaterial
} from 'three'
import { horizon } from '../../src/core/horizon'
import { featured } from '../../src/core/catalog'
import type { Context, CityInfo, Tier } from '../../src/core/types'
import { outskirts } from '../../src/systems/outskirts'

function context(map:CityInfo,tier:Tier){
  const scene=new Scene()
  scene.fog=new FogExp2(new Color(.47,.61,.76),.00032)
  const camera=new PerspectiveCamera(48,16/9,1,14000)
  camera.position.set(115,392,684)
  const frame={daylight:1,sun:new Vector3(-.88,.44,.48).normalize(),time:0,storm:0}
  return {scene,root:new Group(),camera,city:{map},tier,frame,mobile:false} as Context
}

function loadSurvey(ctx:Context){
  const id=ctx.city.map.id
  const data=readFileSync('public/outskirts/'+id+'.bin')
  const records=new DataView(data.buffer,data.byteOffset,data.byteLength)
  return outskirts(ctx,{id,records,count:records.getUint32(4,true)})
}

function checkDetail(plan:BufferGeometry,city:CityInfo){
  const pos=plan.getAttribute('position'),course=plan.getAttribute('aCourse')
  const finish=plan.getAttribute('aFinish'),idx=plan.getIndex()!
  assert.ok(pos.count>1500 && pos.count===course.count && pos.count===finish.count)
  assert.ok(pos.array.every(Number.isFinite) && course.array.every(Number.isFinite))
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  const styles=new Set<number>()
  let caps=0
  for(let i=0;i<idx.count;i+=3){
    const x=idx.getX(i),y=idx.getX(i+1),z=idx.getX(i+2)
    assert.ok(x<pos.count && y<pos.count && z<pos.count)
    a.fromBufferAttribute(pos,x)
    b.fromBufferAttribute(pos,y)
    c.fromBufferAttribute(pos,z)
    const face=b.sub(a).cross(c.sub(a))
    assert.ok(face.lengthSq()>1e-5)
    const style=finish.getX(x)
    assert.ok(style<=13 && course.getZ(x)>0 && course.getW(x)>0)
    if(style===9){
      assert.ok(face.y>0)
      caps++
    }else assert.ok(Math.abs(face.y)<.0001)
    styles.add(style)
    // A tower straddling the survey edge may have corners in the
    // playable square. No relief may appear over the central blocks.
    assert.ok(Math.max(Math.abs(a.x),Math.abs(a.z))>city.radius-190)
  }
  assert.ok(caps>0 && styles.size>5)
  // Check the height and location of the actual cladding, independently
  // of the unmodified shell, aerial and crown geometry.
  const towers=city.id==='nyc'
    ?[[2163,-4334,255,10],[3330,-5804,426,11],[2451,2109,324,12],[2771,-4843,397,13],[-1898,-391,238,5]]
    :city.id==='chicago'?[[247,2113,278,13],[378,2097,257,5]]:[]
  for(const [x,z,height,style] of towers){
    let found=false
    for(let i=0;i<pos.count;i++){
      if(finish.getX(i)===style && pos.getY(i)>=height && Math.hypot(pos.getX(i)-x,pos.getZ(i)-z)<50){
        found=true
        break
      }
    }
    assert.ok(found,city.id+' missing tower finish '+style+' near '+x+', '+z)
  }
}

for(const map of featured)for(const tier of ['high','low'] as const){
  test(map.id+' '+tier+' adds bounded, independently disposable detail over live survey strips',()=>{
    const ctx=context(map,tier)
    const ground=new Texture()
    const sys=horizon(ctx,{ground,blocks:new Int16Array([3321,-2200,42,42,260,0])},true)
    const terrain=ctx.root.getObjectByName('Distant districts')!
    assert.equal(terrain.children.length,1)
    // Match World initialization. Terrain is installed first, then
    // survey batches, followed by updates before the first frame.
    const survey=loadSurvey(ctx)
    const source=ctx.root.getObjectByName('Outer skyline')!
    const shells=source.children as Mesh<BufferGeometry,ShaderMaterial>[]
    const original=shells.map(o=>[o.geometry,o.material,o.geometry.drawRange.count])
    let external=0
    for(const mesh of shells)mesh.geometry.addEventListener('dispose',()=>external++)
    sys.update!(ctx.frame)
    assert.equal(terrain.getObjectByName('Regional tower blocks'),undefined)
    const added=terrain.getObjectByName('Distant architectural relief') as Mesh<BufferGeometry,ShaderMaterial>
    assert.ok(added && added.material.isShaderMaterial)
    checkDetail(added.geometry,map)
    const low=tier==='low'
    const shadow=terrain.getObjectByName('Grounding for distant towers') as Mesh<BufferGeometry,ShaderMaterial>|undefined
    assert.equal(Boolean(shadow),map.id==='nyc'||map.id==='chicago')
    if(shadow){
      assert.equal(shadow.material.uniforms.uLand.value,ground)
      assert.equal(shadow.material.depthWrite,false)
      assert.equal(shadow.material.uniforms.uSun,added.material.uniforms.uSun)
      assert.ok(shadow.geometry.index!.count/3<=(low?4960:10880))
    }
    assert.ok(terrain.children.length<=3)
    assert.ok(added.geometry.index!.count/3<=(low?12300:32400))
    assert.equal('DISTANT_LOW' in added.material.defines,low)
    const day=added.material.uniforms.uBeam.value.clone()
    ctx.frame.daylight=.31
    ctx.frame.storm=.86
    ctx.frame.sun.set(-.15,.08,-.932).normalize()
    const fog=ctx.scene.fog as FogExp2
    fog.density=.00061
    fog.color.setRGB(.21,.28,.33)
    for(let i=0;i<20;i++)sys.update!(ctx.frame)
    assert.equal(terrain.getObjectByName('Distant architectural relief'),added)
    const u=added.material.uniforms
    assert.equal(u.uDay.value,.31)
    assert.equal(u.uWeather.value,.86)
    assert.equal(u.uDensity.value,.00061)
    assert.ok(u.uAir.value.equals(fog.color) && !u.uBeam.value.equals(day))
    assert.ok(u.uSun.value.distanceTo(ctx.frame.sun)<1e-5)
    const resources=[ground,...(terrain.children as Mesh[]).flatMap(m=>[m.geometry,m.material].flat())]
    let disposed=0
    for(const resource of resources)resource.addEventListener('dispose',()=>disposed++)
    sys.dispose();sys.dispose()
    assert.equal(disposed,resources.length)
    assert.equal(external,0)
    assert.equal(terrain.parent,null)
    assert.equal(source.parent,ctx.root)
    shells.forEach((o,i)=>{
      assert.equal(o.geometry,original[i][0])
      assert.equal(o.material,original[i][1])
      assert.equal(o.geometry.drawRange.count,original[i][2])
    })
    survey.dispose()
    assert.equal(ctx.root.children.length,0)
  })
}

test('fallback block envelopes follow the original transform with at most one inset upper tier',()=>{
  const map=featured[0],ctx=context(map,'high')
  const blocks=new Int16Array([2250,300,36,21,162,642, 80,68,21,21,80,0, 2170,1381,20,32,113,370])
  const sys=horizon(ctx,{ground:new Texture(),blocks})
  sys.update!(ctx.frame)
  const group=ctx.root.getObjectByName('Distant districts')!
  const mesh=group.getObjectByName('Regional tower blocks') as InstancedMesh
  assert.ok(mesh && mesh.count>2 && mesh.count<=4)
  assert.equal(group.children.length,2)
  assert.ok(mesh.geometry.getAttribute('aFinish').count>=mesh.count)
  const matrix=new Matrix4(),tops=new Map<number,number>()
  for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix)
    const x=matrix.elements[12],y=matrix.elements[13],height=matrix.elements[5]
    assert.ok([2250,2170].includes(x))
    assert.ok(Math.abs((y-height*.5)-(tops.get(x)??-4))<.001)
    tops.set(x,y+height*.5)
  }
  assert.equal(tops.size,2)
  sys.dispose()
  assert.equal(ctx.root.children.length,0)
})

test('missing and incompatible sector geometries leave terrain in place',()=>{
  const ctx=context(featured[0],'high')
  const sys=horizon(ctx,{ground:new Texture(),blocks:new Int16Array()},true)
  sys.update!(ctx.frame)
  const foreign=new Group()
  foreign.name='Outer skyline'
  foreign.add(new Group(),new Mesh())
  ctx.root.add(foreign)
  sys.update!(ctx.frame)
  assert.equal(ctx.root.getObjectByName('Distant districts')!.children.length,1)
  sys.dispose()
  assert.equal(foreign.parent,ctx.root)
})

