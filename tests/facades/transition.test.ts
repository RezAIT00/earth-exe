import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DataTexture, Group, MathUtils, PerspectiveCamera, ShaderLib,
  type InstancedBufferGeometry, type Material, type Mesh, type Vector4,
  type WebGLProgramParametersWithUniforms, type WebGLRenderer,
} from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, Footprint, Tier } from '../../src/core/types'
import { facadeMaterials } from '../../src/systems/facades/material'
import { relief } from '../../src/systems/facades/relief'

function fixture(tier:Tier,buildings:Footprint[]){
  const city=prepareCity({
    id:'evanston',name:'detail',lat:0,lon:0,country:'',radius:1900,
    areas:[],roads:[],attribution:'',buildings,
  })
  const root=new Group()
  const camera=new PerspectiveCamera(48,16/9,.18,14000)
  const ctx={city,camera,root,tier,mobile:tier==='low'} as Context
  const table=new DataTexture()
  const materials=facadeMaterials(table,tier,city)
  const pass=relief(ctx,materials.uniforms)
  const meshes=root.children as Mesh<InstancedBufferGeometry>[]
  const mesh=(label:string)=>meshes.find(m=>m.name==='Facade detail '+label)!
  const destroy=()=>{pass.dispose();materials.dispose();table.dispose()}
  return {camera,city,pass,mesh,meshes,destroy}
}
function program(material:Material,name:'standard'|'depth'|'distance'){
  const shader={...ShaderLib[name],uniforms:{}} as WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader,{} as WebGLRenderer)
  assert.match(shader.vertexShader,/uniform vec4 tObserver/)
  assert.match(shader.fragmentShader,/tCoverage/)
  assert.match(shader.fragmentShader,/tCoverage<=threshold/)
  return shader
}

// Evaluate the material's wall-plane coverage at the nearest point along
// each run. The entrance frame of a whole template must have zero coverage.
function nearest(g:InstancedBufferGeometry,observer:Vector4){
  const {iOrigin:p,iAxis:a,iFade:f}=g.attributes
  let coverage=0
  for(let i=0;i<g.instanceCount;i++){
    const dx=observer.x-p.getX(i),dz=observer.z-p.getZ(i)
    const facing=dx*a.getY(i)-dz*a.getX(i)
    const over=Math.max(0,Math.abs(dx*a.getX(i)+dz*a.getY(i))-a.getZ(i)/2)
    const d=Math.hypot(facing,over,observer.y-p.getY(i))
    const weight=1-MathUtils.smoothstep(d/(f.getX(0)*observer.w),f.getY(0),1)
    coverage=Math.max(coverage,weight*MathUtils.smoothstep(facing,-1.15,.25))
  }
  return coverage
}

test('Evanston canopy approach and retreat resolve the cornice and window kits continuously',()=>{
  const {camera,mesh,pass,destroy}=fixture('high',[{
    kind:'apartments',height:10.5,outline:[[-683.9,474],[-683.8,451.1],[-676.5,451.1],
      [-676.4,441.6],[-669.4,441.7],[-669.6,474]],
  }])
  const crown=mesh('crown')
  const standard=program(crown.material as Material,'standard')
  const observer=standard.uniforms.tObserver.value as Vector4
  assert.match(standard.fragmentShader,/diffuseColor.a=tCoverage/)
  for(const shader of [program(crown.customDepthMaterial!,'depth'),program(crown.customDistanceMaterial!,'distance')])
    assert.equal(shader.uniforms.tObserver.value,observer)

  const fittings=[crown,mesh('band'),mesh('surround 3')]
  const pose=(i:number)=>{
    const u=i/210
    const x=-787+112*u,y=7-2*u,z=511-36*u,d=159-88*u,p=.453-.146*u,yaw=-1.325+.17*u
    camera.position.set(x+Math.sin(yaw)*Math.cos(p)*d,y+Math.sin(p)*d,z+Math.cos(yaw)*Math.cos(p)*d)
    camera.lookAt(x,y,z)
    pass.update(true)
    assert.equal(observer.x,camera.position.x)
    assert.equal(observer.z,camera.position.z)
    return fittings.map(m=>nearest(m.geometry,observer))
  }
  const samples=Array.from({length:210},(_,i)=>pose(i))
  assert.deepEqual(samples[179],[0,0,0])
  assert.deepEqual(samples[180],[0,0,0])
  assert.ok(samples[195][0]>samples[195][2])
  assert.ok(samples[209].every(v=>v>.83))
  const reverse=Array.from({length:40},(_,i)=>pose(209-i))
  for(let i=0;i<reverse.length;i++)for(let j=0;j<fittings.length;j++){
    const v=samples[209-i][j]
    assert.ok(Math.abs(v-reverse[i][j])<.002)
    if(i)assert.ok(Math.abs(v-reverse[i-1][j])<.08)
  }
  pose(195)
  const unchanged=crown.geometry.attributes.iOrigin
  assert.ok('version' in unchanged)
  const version=unchanged.version
  const before=nearest(crown.geometry,observer)
  camera.position.x+=.27
  pass.update(true)
  assert.equal(unchanged.version,version)
  assert.ok(nearest(crown.geometry,observer)>before)
  camera.fov=65
  camera.updateProjectionMatrix()
  pass.update(true)
  assert.ok(observer.w<1&&nearest(crown.geometry,observer)<before)
  destroy()
})

for(const tier of ['high','low'] as const){
  test(tier+' budget pressure preserves near windows, caps triangles and fades the last admitted ring',()=>{
    const {camera,city,meshes,mesh,pass,destroy}=fixture(tier,Array.from({length:5},(_,i)=>{
      const z=i*4
      return {height:135,outline:[[-110,z],[110,z],[110,z+3],[-110,z+3]]}
    }))
    // Deliberately saturate the limestone template with overlapping street fronts.
    for(const b of city.buildings){b.style=1;b.seed=17}
    camera.position.set(0,57,-12)
    camera.lookAt(0,57,0)
    pass.update(true)
    const active=meshes.filter(m=>m.visible)
    assert.ok(active.length<=18)
    const frames=active.filter(m=>/surround|pilaster|condenser|shutters/.test(m.name))
    assert.ok(frames.length>0)
    const triangles=frames.reduce((n,m)=>n+m.geometry.instanceCount*m.geometry.index!.count/3,0)
    const budget=tier==='high'?104000:26000
    assert.ok(triangles<=budget&&triangles>budget*.8)
    const observer=program(mesh('crown').material as Material,'standard').uniforms.tObserver.value
    const g=frames[0].geometry
    const {iFade,iOrigin}=g.attributes
    assert.ok(iFade.getX(0)<(tier==='high'?90:47))
    assert.ok(nearest(g,observer)>.99)
    let lowest=0
    for(let i=0;i<g.instanceCount;i++){
      const d=Math.hypot(iOrigin.getX(i),iOrigin.getY(i)-57,iOrigin.getZ(i)+12)
      assert.ok(d+6>=lowest)
      lowest=Math.max(lowest,d)
    }
    assert.ok(lowest>iFade.getX(0))
    destroy()
  })
}
