import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DataTexture, Group, InstancedMesh, Matrix4, MeshBasicMaterial, ShaderLib, Vector3, type WebGLRenderer } from 'three'
import create from '../../src/systems/debris'
import { Batch, Shadows, limits } from '../../src/systems/debris/batch'
import { Body } from '../../src/systems/debris/physics'
import { finishes, Timber } from '../../src/systems/debris/finish'
import { setup } from './fixture'

test('late landings in one block keep the first street and its matching contact shadow',()=>{
  const group=new Group(),mat=new MeshBasicMaterial()
  const count=limits.girder[1]/4,shadows=new Shadows(group,mat,count)
  const batch=new Batch('girder',true,group,mat,shadows)
  const body=new Body()
  body.size.set(5,.43,.26)
  for(let i=0;i<5*count;i++){
    body.p.set(i===0?-35:70+i%3,.22,.1)
    batch.park(body,0)
  }
  batch.flush()
  shadows.flush()
  for(const mesh of [batch.mesh,shadows.mesh]){
    assert.equal(mesh.count,count)
    const matrix=new Matrix4()
    mesh.getMatrixAt(0,matrix)
    assert.equal(matrix.elements[12],-35)
    mesh.geometry.dispose()
    mesh.dispose()
  }
  mat.dispose()
})

test('street scatter follows sloping terrain beyond the outer wall and resets with its support',()=>{
  for(const tier of ['high','low'] as const){
    const {ctx,b,s,system,send,draw,event,mesh,pos,matrix}=setup(tier)
    b.collapsed=true
    s.phase='settled'
    s.matrix.makeScale(1,.14,1).setPosition(0,.16-.14*s.y0,0)
    ctx.groundDamage=(x,z)=>.035*x-.052*z-.3
    send(event('settle'))
    draw()
    const loose=mesh('spall')
    assert.ok(loose.count>mesh('cascade').count)
    assert.ok(Array.from({length:loose.count},(_,i)=>pos('spall',i))
      .some(p=>Math.abs(p.x)>17||Math.abs(p.z)>12))
    for(let i=0;i<loose.count;i++){
      const p=pos('spall',i)
      assert.ok(Math.abs(p.y-ctx.groundDamage(p.x,p.z)!+.026)<1e-5)
      const n=new Vector3().setFromMatrixColumn(matrix('spall',i),1).normalize()
      assert.ok(n.distanceTo(new Vector3(-.035,1,.052).normalize())<1e-5)
    }
    send(event('break'))
    draw()
    assert.equal(loose.count,0)
    system.dispose()
  }
})

test('Evanston houses leave charred joists instead of tower floors, with bounded draws and replay',()=>{
  for(const tier of ['low','high'] as const){
    const {ctx,system,b,s,event}=setup(tier)
    system.dispose()
    ctx.city.map.id='evanston'
    b.landmark='residence'
    b.collapsed=true
    s.phase='settled'
    s.heat=.91
    s.matrix.makeScale(1,.14,1).setPosition(0,.16-.14*s.y0,0)
    const debris=create(ctx)
    const group=ctx.root.getObjectByName('Debris')!
    const mesh=(name:string)=>group.getObjectByName('debris/'+name) as InstancedMesh
    const land=()=>{
      debris.onEvent!(event('settle'))
      debris.update!(ctx.frame)
      assert.equal(mesh('strata').count+mesh('apron').count+mesh('cascade').count,0)
      const joists=[mesh('salvage-2'),mesh('salvage-3')]
      assert.ok(joists.some(m=>m.count>0))
      return joists.map(m=>{
        assert.ok(m.geometry.attributes.salvage.array.includes(Timber))
        return Array.from({length:m.count},(_,i)=>{
          const matrix=new Matrix4()
          m.getMatrixAt(i,matrix)
          assert.ok(matrix.elements.every(Number.isFinite))
          return matrix.elements
        })
      })
    }
    const first=land()
    debris.onEvent!({kind:'ui',action:'reset'})
    assert.ok(group.children.every(m=>(m as InstancedMesh).count===0))
    assert.deepEqual(land(),first)
    assert.equal(group.children.length,16)
    let total=0,shadows=0
    for(const m of group.children as InstancedMesh[]){
      const tris=m.instanceMatrix.count*(m.geometry.index?.count??m.geometry.attributes.position.count)/3
      total+=tris
      if(m.castShadow)shadows+=tris
    }
    assert.ok(total<=(tier==='low'?82570:417790))
    assert.ok(shadows<=(tier==='low'?27508:141936))
    debris.dispose()
  }
})

test('fracture map is sparse, reused across shader variants and released with the surface',()=>{
  const material=finishes(false)
  const compile=()=>{
    const shader={...ShaderLib.standard,uniforms:{...ShaderLib.standard.uniforms}} as Parameters<typeof material.stone.onBeforeCompile>[0]
    material.stone.onBeforeCompile(shader,{} as WebGLRenderer)
    return shader.uniforms.dCracks.value as DataTexture
  }
  const a=compile()
  assert.equal(compile(),a)
  const pixels=a.image.data!
  let broken=0
  for(let i=0;i<pixels.length;i+=4)if(pixels[i]>64)broken++
  assert.ok(broken>100&&broken<pixels.length/16)
  let disposed=0
  a.addEventListener('dispose',()=>disposed++)
  material.dispose()
  assert.equal(disposed,1)
})
