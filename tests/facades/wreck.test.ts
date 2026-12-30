import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Group, Mesh, PerspectiveCamera, ShaderLib, Vector3,
  type Material, type WebGLProgramParametersWithUniforms, type WebGLRenderer,
} from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, Frame, Tier, XZ } from '../../src/core/types'
import create from '../../src/systems/facades/index'
import { STRIDE } from '../../src/systems/facades/sections'
import { buildWreck, coreTriangles, distantTriangles, Finish } from '../../src/systems/facades/wreckGeometry'

function block(count:number){
  return prepareCity({
    name:'broken offices',id:'test',lat:0,lon:0,country:'',radius:1900,
    roads:[],areas:[],attribution:'',
    buildings:Array.from({length:count},(_,i)=>{
      const x=i*4
      return {height:14,outline:[[x,0],[x+39,0],[x+39,27],[x,27]] as XZ[]}
    }),
  })
}

test('cut slabs use each section plan, keep their contact plane and generate finite, deterministic triangles',()=>{
  const b=block(1).buildings[0],s=b.sections[0]
  const plans:XZ[][]=[
    [[1,1],[32,1],[32,20],[1,20]],
    [[3,6],[3,22],[12,22],[12,11],[34,11],[34,6],[3,6]],
    [[-102,-23],[-78,-41],[-66,-25],[-90,-7]],
  ]
  for(const plan of plans){
    s.plan=plan
    const snapshot=structuredClone(plan)
    for(let i=0;i<8;i++){
      b.style=i%7
      b.seed=i*313
      s.id=i===7?65535:i
      s.y0=7.4
      s.y1=s.y0+2.5+i*3.8
      for(const limit of [distantTriangles,coreTriangles,900,1260]){
        const data=new Float32Array(limit*12+32).fill(-1)
        const layer=limit===coreTriangles?'core':limit===distantTriangles?'distant':'detail'
        const written=buildWreck(data,16,limit,b,s,layer)
        assert.ok(written>0&&written<=limit*12)
        assert.equal(written%12,0)
        assert.ok(data.slice(0,16).every(v=>v===-1)&&data.slice(16+written).every(v=>v===-1))
        const copy=new Float32Array(limit*12)
        assert.equal(buildWreck(copy,0,limit,b,s,layer),written)
        assert.deepEqual(data.slice(16,16+written),copy.slice(0,written))
        const kinds=new Set<number>()
        let min=Infinity
        for(let j=16;j<16+written;j+=12){
          const a=new Vector3().fromArray(data,j),c=new Vector3().fromArray(data,j+4),d=new Vector3().fromArray(data,j+8)
          min=Math.min(min,a.y,c.y,d.y)
          assert.ok(c.sub(a).cross(d.sub(a)).lengthSq()>1e-16)
          const tag=data[j+3]
          assert.equal(tag,data[j+7])
          assert.equal(tag,data[j+11])
          assert.equal(tag>>8,s.id)
          kinds.add((tag>>4)&15)
        }
        if(layer!=='detail'){
          assert.equal(min,Math.fround(s.y0))
          assert.ok(kinds.has(Finish.slab)&&kinds.has(Finish.edge)&&kinds.has(Finish.cavity))
        }else assert.ok(kinds.has(Finish.steel)&&kinds.has(Finish.rust)&&kinds.has(Finish.glass))
      }
    }
    assert.deepEqual(plan,snapshot)
  }
})

test('invalid, excessive and unrepresentable plans fall back without writing partial geometry',()=>{
  const b=block(1).buildings[0],s=b.sections[0]
  const data=new Float32Array(12*coreTriangles)
  for(const plan of [[],[[1,1],[2,1],[3,1]],[[1,1],[NaN,2],[3,1]]] as XZ[][]){
    s.plan=plan
    assert.equal(buildWreck(data,0,coreTriangles,b,s),0)
  }
  s.plan=undefined
  s.id=65536
  assert.equal(buildWreck(data,0,coreTriangles,b,s),0)
  assert.ok(data.every(x=>x===0))
})

function fixture(tier:Tier,count:number){
  const city=block(count)
  const root=new Group(),camera=new PerspectiveCamera(61,1.8,.15,2000)
  camera.position.set(18,15,82)
  camera.lookAt(18,8,0)
  const frame={mode:'orbit',daylight:1,sun:new Vector3(0,1,0),time:0,realTime:0} as Frame
  const ctx={city,root,camera,frame,tier,renderer:{},mobile:tier==='low'} as Context
  return {system:create(ctx),root,city,camera,frame}
}
function patch(m:Material,kind:'standard'|'depth'|'distance'){
  const shader={...ShaderLib[kind],uniforms:{}} as WebGLProgramParametersWithUniforms
  m.onBeforeCompile(shader,{} as WebGLRenderer)
  return shader
}

for(const tier of ['high','low'] as const){
  test(tier+' shell, depth and shadow handoff follows displaced sections through rollover, eviction and reset',()=>{
    const {system,root,city,camera,frame}=fixture(tier,2)
    const [s,next]=city.sections
    system.update!(frame)
    assert.ok(!root.getObjectByName('Fractured floor plates'))
    s.phase='falling'
    s.integrity=.48
    next.phase='gone'
    system.update!(frame)
    assert.ok(!root.getObjectByName('Fractured floor plates'))
    s.matrix.makeTranslation(890,0,0)
    s.integrity=.16
    system.update!(frame)
    assert.ok(!root.getObjectByName('Fractured floor plates'))
    camera.position.x+=890
    system.update!(frame)
    const mesh=root.getObjectByName('Fractured floor plates') as Mesh
    const detail=root.getObjectByName('Torn cladding and rebar') as Mesh
    const shell=root.getObjectByName('Facades 0') as Mesh
    const z=root.getObjectByName('Z only 0') as Mesh
    const shellShader=patch(shell.material as Material,'standard')
    // The orthophoto system uses this literal to insert its roof layer.
    assert.ok(shellShader.fragmentShader.includes('  fBurn(fFinish,'))
    const table=shellShader.uniforms.fSections.value
    const data=table.image.data
    assert.equal(data[19]&16,16)
    assert.equal(data[STRIDE+19]&16,0)
    assert.equal(data[3],890)
    for(const shader of [patch(shell.material as Material,'standard'),patch(z.material as Material,'depth'),
                          patch(shell.customDepthMaterial!,'depth'),patch(shell.customDistanceMaterial!,'distance')]){
      assert.match(shader.vertexShader,/fFlags & 20/)
      assert.equal(shader.uniforms.fSections.value,table)
    }
    for(const m of [mesh,detail]){
      assert.ok(m.visible&&m.castShadow&&m.receiveShadow)
      for(const shader of [patch(m.material as Material,'standard'),patch(m.customDepthMaterial!,'depth'),
                            patch(m.customDistanceMaterial!,'distance')]){
        assert.equal(shader.uniforms.fSections.value,table)
        assert.match(shader.vertexShader,/vec3 transformed = rWorld;/)
      }
      const normal=m.geometry.getAttribute('normal')
      assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal,0).length()-1)<.01)
    }
    const position=mesh.geometry.attributes.position
    assert.ok('data' in position)
    const version=position.data.version
    s.matrix.makeScale(.44,.22,.71).setPosition(886,1,0)
    s.phase='settled'
    s.integrity=0
    s.heat=.53
    system.update!(frame)
    assert.equal(data[19],24)
    assert.equal(data[0],Math.fround(.44))
    assert.equal(data[13],Math.fround(.53))
    assert.equal(position.data.version,version)
    system.update!({...frame,mode:'globe'})
    assert.ok(!mesh.visible&&!detail.visible)
    system.update!(frame)
    assert.ok(mesh.visible&&detail.visible)
    s.phase='gone'
    system.update!(frame)
    assert.equal(data[19],4)
    assert.equal(mesh.geometry.drawRange.count,0)
    s.phase='intact'
    s.integrity=1
    s.heat=0
    s.matrix.identity()
    system.onEvent!({kind:'ui',action:'reset'})
    system.update!(frame)
    assert.equal(data[19],0)
    assert.ok(!mesh.visible&&!detail.visible)
    system.dispose()
    assert.equal(root.children.length,0)
  })

  test(tier+' bounded slots compact without stale seams, uniforms or landmark replacements',()=>{
    const coreCap=tier==='high'?108:36,farCap=tier==='high'?200:128
    const cap=coreCap+farCap
    const {system,root,city,frame}=fixture(tier,cap+8)
    city.buildings[1].landmark='reserved'
    for(const s of city.sections){
      s.matrix.makeTranslation(-s.id*4,0,0)
      s.phase='settled'
      s.integrity=0
    }
    for(let i=0;i<17;i++)system.update!(frame)
    const mesh=root.getObjectByName('Fractured floor plates') as Mesh
    const detail=root.getObjectByName('Torn cladding and rebar') as Mesh
    const distant=root.getObjectByName('Distant fractures') as Mesh
    assert.equal(mesh.geometry.drawRange.count,coreCap*3*coreTriangles)
    assert.equal(distant.geometry.drawRange.count,farCap*3*distantTriangles)
    const count=[mesh,detail,distant].reduce((n,m)=>n+m.geometry.attributes.position.count,0)
    assert.ok(count*19<=(tier==='high'?5600000:2300000))
    const table=patch(mesh.material as Material,'standard').uniforms.fSections.value.image.data
    const members=()=>city.sections.filter(s=>table[s.id*STRIDE+19]&16).map(s=>s.id)
    const before=members()
    assert.equal(before.length,cap)
    assert.ok(!before.includes(1))
    city.sections[before[0]].phase='gone'
    city.sections[before[8]].phase='gone'
    system.update!(frame)
    const after=members()
    assert.equal(after.length,cap)
    assert.ok(!after.includes(before[0])&&!after.includes(before[8]))
    const attr=mesh.geometry.attributes.rTag,ids=new Set<number>()
    for(let i=0;i<coreCap;i++)ids.add(attr.getX(i*coreTriangles*3)>>8)
    for(let i=0;i<farCap;i++)ids.add(distant.geometry.attributes.rTag.getX(i*distantTriangles*3)>>8)
    assert.deepEqual(ids,new Set(after))
    system.dispose()
  })
}
