import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Group, PerspectiveCamera, ShaderLib, Vector3,
  type InstancedBufferGeometry, type Material, type Mesh, type WebGLProgramParametersWithUniforms, type WebGLRenderer,
} from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, Tier, XZ } from '../../src/core/types'
import { bayCount, measured } from '../../src/systems/facades/layout'
import { buildBatches, moduleSize, panelFor } from '../../src/systems/facades/geometry'
import { facadeMaterials } from '../../src/systems/facades/material'
import { relief } from '../../src/systems/facades/relief'
import { sectionTable, STRIDE } from '../../src/systems/facades/sections'

const box=(x:number,z:number,w:number,d:number):XZ[]=>[[x,z],[x+w,z],[x+w,z+d],[x,z+d]]
function scene(style:number,seed:number,tier:Tier='high',copies=1){
  const city=prepareCity({
    id:'test',name:'Test',lat:0,lon:0,radius:2400,country:'',areas:[],roads:[],attribution:'',
    buildings:[
      ...Array.from({length:copies},(_,i)=>{
        const x=-28+(i%9)*64,z=35*Math.floor(i/9)
        return {height:222,outline:box(x,z,56,31),steps:[[101,box(x+8,z+6,40,19)]] as [number,XZ[]][]}
      }),
      {height:233,outline:box(-45,0,13,22),kind:'landmark:test'},
      {height:23,outline:box(-80,0,18,22)},
    ],
  })
  const b=city.buildings[0]
  for(let i=0;i<copies;i++){city.buildings[i].style=style;city.buildings[i].seed=seed}
  const camera=new PerspectiveCamera(48,1.8,.3,4500)
  camera.position.set(0,154,-335)
  camera.lookAt(0,120,0)
  const root=new Group()
  const batches=buildBatches(city.buildings,city.map.radius,tier)
  const table=sectionTable(batches,city.sections.length)
  const materials=facadeMaterials(table.texture,tier,city)
  const ctx={root,camera,city,mobile:tier==='low',tier} as Context
  const pass=relief(ctx,materials.uniforms)
  pass.update(true)
  const mesh=root.children.find(o=>o.name.startsWith('Tower ')) as Mesh<InstancedBufferGeometry>
  assert.ok(mesh?.visible && mesh.castShadow && mesh.receiveShadow)
  const dispose=()=>{
    pass.dispose()
    assert.equal(root.children.length,0)
    materials.dispose()
    table.texture.dispose()
    for(const batch of batches)batch.geometry.dispose()
  }
  return {city,b,mesh,g:mesh.geometry,camera,pass,table,dispose}
}

function program(m:Material,name:'standard'|'depth'|'distance'){
  const shader={...ShaderLib[name],uniforms:{}} as WebGLProgramParametersWithUniforms
  m.onBeforeCompile(shader,{} as WebGLRenderer)
  return shader
}

// Reconstruct the vertex shader's taper, corner miter and reflected wall
// basis independently. The CPU normal uses the inverse of the same shear.
function winding(g:InstancedBufferGeometry,i:number) {
  const {position:p,normal:n,iAxis:a,iJoint:j,aGuide:h}=g.attributes
  const depth=h.getX(i),t=h.getY(i),upright=depth<0
  const join=(k:number)=>p.getX(k)<0?j.getX(i):j.getY(i)
  const point=(k:number)=>{
    const front=p.getZ(k),z=front?Math.abs(depth):-.04
    return new Vector3(
      p.getX(k)*(a.getZ(i)-(upright?2*t*front:0))+join(k)*z,
      p.getY(k)*(a.getW(i)-(upright?0:2*t*front)),-z)
  }
  const index=g.index!.array
  for(let k=0;k<index.length;k+=3){
    const l=index[k],q=point(l)
    const normal=new Vector3(n.getX(l),n.getY(l),-n.getZ(l)+join(l)*n.getX(l)-
      Math.abs(upright?n.getX(l):n.getY(l))*t/(Math.abs(depth)+.04)).normalize()
    const cross=point(index[k+1]).sub(q).cross(point(index[k+2]).sub(q))
    assert.ok(cross.lengthSq()>1e-10)
    assert.ok(cross.normalize().dot(normal)>.99999,'inverted or unlit return')
  }
}

test('setback profiles are section-owned, outward-facing and registered to surveyed bay gaps',()=>{
  const families=new Set<string>()
  for(const [style,seed] of [[0,3],[0,4],[0,5],[1,17],[2,1],[4,2],[6,18]]){
    const {city,b,g,dispose}=scene(style,seed)
    const packed=panelFor(b),layer=Math.floor(packed/16),[xs]=measured[layer]
    const {level}=moduleSize(b)
    const {iOrigin:p,iAxis:a,iJoint:j,aGuide:h,iFade:f}=g.attributes
    let piers=0,belts=0,vents=0,shoulder=0,lower=0,upper=0
    for(let i=0;i<g.instanceCount;i++){
      winding(g,i)
      const owner=city.sections[p.getW(i)]
      assert.equal(owner.buildingId,b.id)
      const y=p.getY(i),height=a.getW(i)
      assert.ok(y>=owner.y0-.0001 && y+height<=owner.y1+.0001)
      if(a.getX(i)!==1)continue
      assert.equal(p.getZ(i),owner.plan?6:0)
      if(owner.plan)upper++;else lower++
      const width=owner.plan?40:56
      const pitch=width/bayCount(width,packed)
      const depth=h.getX(i)
      if(depth<0){
        piers++
        const u=p.getX(i)+width*.5
        const col=Math.round(u/pitch)
        assert.ok(col>0 && col<Math.round(width/pitch))
        if(layer===4||layer===6||layer===7)assert.ok(Math.abs(u-pitch*col)<.0001)
        else {
          const prev=xs[(col-1)%xs.length],next=xs[col%xs.length]
          assert.ok(u-a.getZ(i)/2>=(col-1+prev.end)*pitch-.0001)
          assert.ok(u+a.getZ(i)/2<=(col+next.start)*pitch+.0001)
        }
        assert.equal(j.getX(i),0)
        assert.ok(y>=2*level-.0001)
      }else{
        assert.equal(a.getZ(i),width)
        assert.equal(j.getX(i),-1)
        assert.equal(j.getY(i),1)
        if(f.getZ(i)===3){vents++;assert.ok(y>205)}
        else if(y>99&&y<101)shoulder++
        else belts++
      }
    }
    assert.ok(lower && upper && shoulder)
    if(style===4)assert.ok(vents && piers)
    if(style===0 && seed===4)assert.ok(!piers && belts>6)
    families.add([piers,belts,vents,shoulder].join('/'))
    dispose()
  }
  assert.ok(families.size>=6)
})

test('one section table owns motion, damage, disappearance and both shadow passes with no restaging',()=>{
  const {b,mesh,g,pass,table,camera,dispose}=scene(4,17)
  const standard=program(mesh.material as Material,'standard')
  for(const shader of [standard,program(mesh.customDepthMaterial!,'depth'),program(mesh.customDistanceMaterial!,'distance')]){
    assert.equal(shader.uniforms.fSections.value,table.texture)
    assert.equal(shader.uniforms.tObserver,standard.uniforms.tObserver)
    assert.match(shader.vertexShader,/building.w<.5 && state.x>/)
    assert.match(shader.vertexShader,/tPosition=attached\?vec3\(dot\(r0,rest\)/)
    assert.match(shader.vertexShader,/join=position.x<.0\?iJoint.x:iJoint.y/)
    assert.match(shader.fragmentShader,/tCoverage<=threshold/)
  }
  assert.match(standard.fragmentShader,/fwidth\(course\)/)
  assert.match(standard.vertexShader,/#include <shadowmap_vertex>/)
  const attr=g.attributes.iOrigin
  assert.ok('version' in attr)
  const version=attr.version
  const s=b.sections[2],offset=s.id*STRIDE,storage=table.texture.image.data
  assert.ok(storage)
  s.matrix.makeTranslation(2,-3,7)
  s.heat=.75;s.integrity=.5
  camera.position.x+=.5
  pass.update(true);table.update()
  assert.equal(attr.version,version)
  assert.equal(storage[offset+3],2)
  assert.equal(storage[offset+12],.5)
  assert.equal(storage[offset+13],.75)
  assert.equal(storage[offset+19]&3,3)
  s.phase='gone'
  table.update()
  assert.ok(storage[offset+19]&4)
  pass.update(false)
  assert.equal(mesh.visible,false)
  s.phase='intact';s.integrity=1;s.heat=0;s.matrix.identity()
  pass.update(true);table.update()
  assert.equal(storage[offset+19],0)
  assert.equal(mesh.visible,true)
  dispose()
})

for(const tier of ['high','low'] as const){
  test(tier+' dense skyline stays bounded and fades before the last admitted radius',()=>{
    const {g,pass,mesh,camera,dispose}=scene(1,17,tier,108)
    const {iOrigin,iFade}=g.attributes
    assert.equal(iOrigin.count,tier==='high'?3968:1088)
    assert.ok(g.instanceCount>iOrigin.count*.8 && g.instanceCount<=iOrigin.count)
    assert.equal(g.index!.count,30)
    assert.ok(iFade.getX(0)>0 && iFade.getX(0)<(tier==='high'?1430:860))
    camera.position.set(0,230,-2400)
    pass.update(true)
    assert.equal(mesh.visible,false)
    assert.equal(g.instanceCount,0)
    dispose()
  })
}
