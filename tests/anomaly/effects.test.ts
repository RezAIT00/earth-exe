import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Director, MAX_EFFECTS } from '../../src/core/disasters'
import type { Context, Frame, Tier } from '../../src/core/types'
import create from '../../src/systems/anomaly'

// Mirror only the read interface of a newly exposed shoulder. The source mesh
// stays outside the anomaly group and may not be edited or disposed by it.
function scene(tier: Tier) {
  const root=new T.Group(), pavement=new T.Group()
  pavement.name='Ruptured pavement'
  root.add(pavement)
  const geometry=new T.BufferGeometry()
  const positions:number[]=[], rupture:number[]=[]
  for (let j=0;j<78;j++) {
    for (const x of [-1,-.64,-.34,-.25,.22,.34,.59,1.15]) {
      positions.push(7*x,.17+(Math.abs(x)===.34 ? .9 : 0),4*j-53)
      rupture.push(Math.abs(x)*1.12,.5,4*j/280)
    }
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('rupture',new T.Float32BufferAttribute(rupture,3))
  const material=new T.MeshStandardMaterial({map:new T.Texture(),normalMap:new T.Texture()})
  pavement.add(new T.Mesh(geometry,material))
  const frame={time:0,daylight:1,disasters:[],wind:new T.Vector2(6,-2),sun:new T.Vector3(0,1,0)} as unknown as Frame
  const roads=Array.from({length:60},(_,i)=>({width:8,path:[[-70,6*i-50],[84,6*i-50]]}))
  const ctx={root,frame,tier,mobile:tier==='low',camera:new T.PerspectiveCamera(),
    city:{map:{id:'nyc',radius:1700,roads},waterAt:(_:number,z:number)=>z>142},
    shake(){},hit(){}} as unknown as Context
  const system=create(ctx), director=new Director(ctx)
  ctx.emit=event=>system.onEvent!(event)
  function run(n=1) {
    for(let i=0; i<n; i++) {
      frame.time+=1/60
      director.step()
      system.update!(frame)
    }
  }
  function visible(){
    const out:string[]=[]
    root.getObjectByName('Cosmic events')!.traverseVisible(o=>{if(o instanceof T.Mesh)out.push(o.name)})
    return out
  }
  function reset() {
    frame.disasters.length=0
    frame.time=0
    ctx.emit({kind:'ui',action:'reset'})
    system.update!(frame)
    assert.deepEqual(visible(),[])
  }
  return {ctx,root,frame,system,geometry,material,pavement,director,visible,run,reset}
}

for(const tier of ['high','low'] as const){
  test(tier+' keeps road dust without a matching fault and clears spall under later craters',()=>{
    const {ctx,root,geometry,director,visible,run,reset,system}=scene(tier)
    const action=director.plan('quake',0,0,0,0,1,1,0)
    const columns=geometry.attributes.rupture
    geometry.deleteAttribute('rupture')
    director.trigger(action)
    run(60)
    assert.deepEqual(visible(),['Ground rolling dust'])
    reset()
    geometry.setAttribute('rupture',columns)
    director.trigger(action)
    run(366)
    const pieces=root.getObjectByName('Seismic spall') as T.Mesh<T.InstancedBufferGeometry>
    const count=pieces.geometry.instanceCount
    const hit={type:'meteor',x:0,z:0,y:0,energy:2.4,radius:170,seed:311} as const
    ctx.groundDamage=(_x,z)=>z<20 ? -.85 : undefined
    ctx.emit({kind:'hit',hit})
    assert.ok(pieces.geometry.instanceCount>0 && pieces.geometry.instanceCount<count)
    for(let i=0;i<pieces.geometry.instanceCount;++i) {
      assert.ok(pieces.geometry.attributes.ejection.getZ(i)>=20)
    }
    ctx.groundDamage=()=>-.85
    ctx.emit({kind:'hit',hit})
    assert.deepEqual(visible(),[])
    reset()
    director.trigger(action)
    run(60)
    assert.deepEqual(visible(),['Ground rolling dust'])
    system.dispose()
  })

  test(tier+' quake follows existing shoulders and leaves their ownership intact',()=>{
    const {root,geometry,material,frame,system,director,visible,run,reset}=scene(tier)
    const saved=geometry.attributes.position.array.slice()
    const action=director.plan('quake',0,0,0,0,1,1,0)
    director.trigger(action)
    run(57)
    const pieces=root.getObjectByName('Seismic spall') as T.Mesh<T.InstancedBufferGeometry>
    const dust=root.getObjectByName('Ground rolling dust') as T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>
    assert.equal(visible().length,2)
    assert.ok(pieces.geometry.instanceCount>0)
    assert.ok(dust.geometry.instanceCount>0)
    assert.ok(dust.geometry.instanceCount<=(tier==='low' ? 260 : 565))
    const field=dust.material.uniforms.field.value as T.Data3DTexture
    assert.equal(field.image.width,tier==='low' ? 32 : 64)
    const offsets=pieces.geometry.attributes.ejection
    const sources=dust.geometry.attributes.source
    for(let i=0;i<pieces.geometry.instanceCount;i++) assert.ok(offsets.getZ(i)<=142)
    for(let i=0;i<dust.geometry.instanceCount;i++) assert.ok(sources.getY(i)<=142)
    assert.ok(sources.array.every(Number.isFinite))
    assert.ok(offsets.array.every(Number.isFinite))
    const snapshot=sources.array.slice()
    frame.daylight=.3
    frame.storm=.91
    frame.paused=true
    system.update!(frame)
    assert.equal(dust.material.uniforms.storm.value,.91)
    assert.deepEqual(snapshot,sources.array)
    frame.paused=false
    run(307)
    assert.deepEqual(visible(),['Seismic spall'])
    reset()
    director.trigger(action)
    run(57)
    assert.deepEqual(snapshot,sources.array)
    assert.deepEqual(saved,geometry.attributes.position.array)
    let shared=0,privateTextures=0
    for(const item of [geometry,material,material.map!,material.normalMap!])
      item.addEventListener('dispose',()=>shared++)
    field.addEventListener('dispose',()=>privateTextures++)
    system.dispose()
    assert.equal(shared,0)
    assert.equal(privateTextures,1)
    assert.equal(root.children.length,1)
  })

  test(tier+' entry, burst and reset use the director clock',()=>{
    const {root,director,frame,visible,run,reset,system}=scene(tier)
    for (const type of ['meteor','singularity'] as const)
      director.trigger(director.plan(type,0,0,0,1,0,1,0))
    run(92)
    assert.ok(visible().includes('Iron meteor'))
    const rock=root.getObjectByName('Iron meteor')!
    const before=rock.position.clone()
    frame.paused=true
    system.update!(frame)
    assert.ok(before.equals(rock.position))
    frame.paused=false
    run()
    assert.ok(!visible().includes('Iron meteor'))
    assert.ok(visible().includes('Condensation, embers and wake'))
    run(386)
    assert.ok(visible().includes('Event horizon'))
    run()
    assert.deepEqual(visible(),['Photon rings and burst'])
    run(120)
    assert.deepEqual(visible(),[])
    for(let i=0;i<MAX_EFFECTS;i++)
      director.trigger(director.plan('meteor',i,0,0,1,0,1,0))
    run(10)
    assert.equal(visible().length,tier==='low' ? 6 : 12)
    reset()
    system.dispose()
  })
}
