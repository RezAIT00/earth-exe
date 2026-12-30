import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Group, Mesh, PerspectiveCamera, ShaderLib, Vector3,
  type InstancedBufferGeometry, type Material, type WebGLRenderer, type WebGLProgramParametersWithUniforms,
} from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, Frame, Tier } from '../../src/core/types'
import create from '../../src/systems/facades/index'
import { bayCount, measured, packLayer } from '../../src/systems/facades/layout'
import { moduleSize, panelFor, styleKey } from '../../src/systems/facades/geometry'
import { beltKit, condenserKit, corniceKit, landingKit, pierKit, stairKit, windowKit } from '../../src/systems/facades/profiles'

const templates: [string,InstancedBufferGeometry,number,number][]=[
  ['balcony',landingKit(true),4.6,3.2],['fire escape',landingKit(false),4.6,3.45],
  ['stair',stairKit(true),4.6,3.15],['reverse',stairKit(false),4.6,3.77],
  ['crown',corniceKit(false),33,1],['coping',corniceKit(true),12,1],
  ['pilaster',pierKit(),.54,3.5],['condenser',condenserKit(),.84,.545],['band',beltKit(),46,1],
]
for(let layer=0;layer<=8;layer++)templates.push(['surround '+layer,windowKit(layer),1.39,2.73])

test('every fitted triangle is finite, non-degenerate and faces outward after wall-basis reflection',()=>{
  for(const [name,g,width,height] of templates){
    const {position,normal,aGuide}=g.attributes
    const indices=g.index!.array
    const v=(i:number)=>new Vector3(position.getX(i)+aGuide.getX(i)*width,
      position.getY(i)+aGuide.getY(i)*height,-position.getZ(i))
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2]
      const n=new Vector3(normal.getX(a),normal.getY(a),-normal.getZ(a))
      const cross=v(b).sub(v(a)).cross(v(c).sub(v(a)))
      assert.ok(cross.dot(n)>1e-7,name+' triangle '+(i/3)+' has invalid winding or collapsed dimensions')
      assert.ok(Math.abs(n.lengthSq()-1)<.00001)
    }
    g.dispose()
  }
})

function fixture(tier:Tier){
  const city=prepareCity({
    name:'facade layout',id:'test',lat:0,lon:0,country:'',radius:800,
    roads:[],areas:[],attribution:'',
    buildings:[
      {outline:[[0,0],[30,0],[30,18],[0,18]],height:31,
       steps:[[19,[[3,3],[27,3],[27,15],[3,15]]]]},
      {outline:[[-31,0],[-3,0],[-3,18],[-31,18]],height:21,kind:'landmark:test'},
    ],
  })
  const b=city.buildings[0]
  b.style=2
  b.seed=1
  assert.equal(Math.floor(packLayer(styleKey(b))/16),1)
  const root=new Group(),camera=new PerspectiveCamera(62,1.8,.15,1800)
  camera.position.set(15,10,-18)
  camera.lookAt(15,12,0)
  const frame={mode:'street',paused:true,daylight:1,time:0,realTime:0,sun:new Vector3(0,1,0)} as Frame
  const ctx={root,camera,frame,city,tier,mobile:tier==='low',renderer:{}} as Context
  const system=create(ctx)
  system.update!(frame)
  const meshes=root.children.filter(o=>o.name.startsWith('Facade detail ')) as Mesh<InstancedBufferGeometry>[]
  return {city,b,camera,frame,root,meshes,system}
}

function program(material:Material,name:'standard'|'depth'|'distance'){
  const shader={...ShaderLib[name],uniforms:{}} as WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader,{} as WebGLRenderer)
  return shader
}

for(const tier of ['high','low'] as const){
  test(tier+' projected openings align with the measured sill, setback and section owner',()=>{
    const {city,b,meshes,system}=fixture(tier)
    assert.ok(meshes.length<=18)
    const sash=meshes.find(o=>o.name.endsWith('surround 1'))!
    assert.ok(sash.visible)
    const g=sash.geometry, {iOrigin,iAxis}=g.attributes
    const [xs,ys]=measured[1]
    const {level}=moduleSize(b)
    const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<.00005,a+' not aligned with '+b)
    let checked=0, setBack=0
    for(let n=0;n<g.instanceCount;n++){
      const s=city.sections[iOrigin.getW(n)]
      assert.equal(s.buildingId,b.id)
      const x=iOrigin.getX(n),y=iOrigin.getY(n),z=iOrigin.getZ(n)
      assert.ok(y>=6 && y+.5*iAxis.getW(n)>=s.y0 && y+.5*iAxis.getW(n)<=s.y1)
      if(iAxis.getX(n)!==1)continue
      const [left,width]=s.plan?[3,24]:[0,30]
      close(z,s.plan?3:0)
      if(s.plan)setBack++
      const step=width/bayCount(width,packLayer(styleKey(b)))
      const col=Math.floor((x-left)/step),row=Math.floor(y/level)
      close(x,left+(col+xs[col%xs.length].center)*step)
      close(y,(row+ys[row%ys.length].start)*level)
      close(iAxis.getZ(n),xs[col%xs.length].size*step)
      close(iAxis.getW(n),ys[row%ys.length].size*level)
      checked++
    }
    assert.ok(checked>10&&setBack>0)
    assert.ok(meshes.find(o=>o.name.endsWith('landing'))?.visible)
    assert.ok(meshes.find(o=>o.name.endsWith('condenser'))?.visible)
    const crown=meshes.find(o=>o.name.endsWith('crown'))!.geometry
    assert.ok(crown.instanceCount>0)
    for(let i=0;i<crown.instanceCount;i++){
      close(crown.attributes.iJoint.getX(i),-1)
      close(crown.attributes.iJoint.getY(i),1)
    }
    system.dispose()
  })

  test(tier+' static camera, globe, shadow linkage, fracture, reset and disposal',()=>{
    const {b,camera,frame,root,meshes,system}=fixture(tier)
    const mesh=meshes.find(o=>o.visible)!
    const standard=program(mesh.material as Material,'standard')
    const depth=program(mesh.customDepthMaterial!,'depth')
    const distance=program(mesh.customDistanceMaterial!,'distance')
    const sectionMap=standard.uniforms.fSections.value
    for(const s of [standard,depth,distance]){
      assert.equal(s.uniforms.fSections.value,sectionMap)
      assert.match(s.vertexShader,/attached=building.w<.5 && state.x>/)
      assert.match(s.vertexShader,/vec3 transformed = tPosition;/)
    }
    const a=mesh.geometry.attributes.iOrigin
    const version=()=>('version' in a?a.version:-1)
    const old=version()
    system.update!(frame)
    assert.equal(version(),old)
    const shell=root.children.find(o=>o.name.startsWith('Facades ')) as Mesh
    const compact=shell.geometry
    const s=b.sections[0]
    s.phase='gone'
    system.update!(frame)
    assert.notEqual(shell.geometry,compact)
    assert.equal(sectionMap.image.data[19]&4,4)
    s.phase='intact'
    system.onEvent!({kind:'ui',action:'reset'})
    system.update!(frame)
    assert.equal(shell.geometry,compact)
    assert.equal(sectionMap.image.data[19],0)
    system.update!({...frame,mode:'globe'})
    assert.ok(meshes.every(m=>!m.visible))
    system.update!(frame)
    assert.ok(meshes.some(m=>m.visible))
    camera.position.set(150,250,-800)
    system.update!(frame)
    assert.ok(meshes.every(m=>!m.visible))
    let disposed=0
    for(const m of meshes)m.geometry.addEventListener('dispose',()=>disposed++)
    system.dispose()
    assert.equal(root.children.length,0)
    assert.equal(disposed,meshes.length)
  })
}

test('painted shutters are confined to small residential footprints',()=>{
  const {b,system}=fixture('low')
  const small={...b,style:5,w:15,d:11,height:10}
  assert.ok(panelFor(small)>=128)
  assert.ok(panelFor({...small,kind:'commercial'})<128)
  assert.ok(panelFor({...small,w:43,kind:'house'})<128)
  assert.ok(panelFor({...small,height:16,kind:'apartments'})<128)
  system.dispose()
})
