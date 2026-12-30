import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { Director, MAX_EFFECTS } from '../../src/core/disasters'
import type { Context, Frame, Power } from '../../src/core/types'
import create from '../../src/systems/storms'

type Draw = THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>

function setup(mobile = false) {
  const root=new THREE.Group()
  const frame = {
    disasters:[], daylight:1, wind:new THREE.Vector2(6,-2),
    sun:new THREE.Vector3(-.56,.52,.65).normalize(), reducedMotion:false
  } as unknown as Frame
  let hits=0
  const ctx = {
    root, frame, camera:new THREE.PerspectiveCamera(), mobile, tier:mobile?'low':'high',
    city:{map:{id:'test'}}, canvas:{height:900},
    hit(){hits++}, emit(){}, shake(){}
  } as unknown as Context
  const director = new Director(ctx), system=create(ctx)
  function add(type: Power, i=1) {
    assert.ok(director.trigger(director.plan(type,i*75,77,-i*30,3,4,1,0)))
    return frame.disasters[frame.disasters.length-1]
  }
  function draw() {
    const before=hits
    system.update!(frame)
    assert.equal(hits,before,'the visual system must not issue hits')
    const meshes: Draw[]=[]
    root.traverseVisible(o=>{ if(o instanceof THREE.Mesh) meshes.push(o as Draw) })
    return meshes
  }
  return {root,frame,system,add,draw,director,camera:ctx.camera, hits:()=>hits}
}

test('the foot follows the director on all 1080 ticks, including its sideways sweep',()=>{
  const game=setup()
  const d=game.add('tornado')
  game.draw()
  const active=game.root.children[0].children.find(g=>g.visible)!
  for(let tick=1;tick<=1080;tick++) {
    game.director.step()
    const meshes=game.draw()
    if(tick===1080) {
      assert.equal(meshes.length,0)
      break
    }
    assert.equal(active.position.x,d.x)
    assert.equal(active.position.z,d.z)
    assert.equal(active.position.y,0)
    if(tick===233) {
      assert.equal(meshes.length,4)
      const funnel=meshes.find(m=>m.name==='FUNNEL')!
      assert.ok(funnel.scale.y*2>600)
      assert.equal(funnel.material.uniforms.uTime.value,d.age)
      game.frame.paused=true
      game.frame.realTime=1000
      game.draw()
      assert.equal(funnel.material.uniforms.uTime.value,d.age)
      game.frame.paused=false
    }
  }
  game.system.dispose()
})

test('one seeded channel terminates on the roof and fires on the simulation hit ticks',()=>{
  const game=setup()
  const d=game.add('lightning')
  const peaks:number[]=[]
  let cached: THREE.BufferAttribute|undefined, version=0
  for(let tick=1;tick<=120;tick++) {
    const hits=game.hits()
    game.director.step()
    const bolt=game.draw().find(m=>m.name==='Return stroke')
    if(game.hits()>hits) {
      assert.ok(bolt)
      assert.ok(bolt.material.uniforms.uPulse.value>.7)
      peaks.push(tick)
    } else if(bolt) assert.ok(bolt.material.uniforms.uPulse.value<.9)
    if(!bolt) continue
    assert.deepEqual(bolt.parent!.position.toArray(),[d.x,d.y,d.z])
    const end=bolt.geometry.getAttribute('endPoint') as THREE.BufferAttribute
    if(!cached) {
      cached=end
      version=end.version
      assert.ok(end.array.every(Number.isFinite))
      const channel=bolt.geometry.getAttribute('channel')
      let last=0
      while(channel.getW(last+1)===0) last++
      assert.deepEqual([end.getX(last),end.getY(last),end.getZ(last)],[0,0,0])
    }
    assert.equal(end,cached)
    assert.equal(end.version,version)
  }
  assert.deepEqual(peaks,[9,25,52])
  assert.equal(game.draw().length,0)
  game.system.dispose()
})

test('reduced motion keeps a single gentle discharge and no loose litter',()=>{
  const game=setup(true)
  game.frame.reducedMotion=true
  game.add('tornado').age=6
  const strike=game.add('lightning')
  let peak=0, decaying=false
  for(let tick=0;tick<120;tick++) {
    strike.age=tick/60
    const draws=game.draw()
    assert.ok(!draws.some(m=>m.name==='Airborne scraps'))
    assert.ok(draws.find(m=>m.name==='FUNNEL')!.material.uniforms.uTime.value<2)
    const u=draws.find(m=>m.name==='Return stroke')?.material.uniforms
    if(!u) continue
    assert.equal(u.uStroke.value,1)
    assert.equal(u.uTail.value,0)
    const current=u.uPulse.value
    if(current<peak) decaying=true
    if(decaying) assert.ok(current<=peak)
    peak=current
  }
  assert.ok(decaying)
  game.system.dispose()
})

test('daylight, storm cover and lightning reach all parts of a neighbouring vortex on the same tick',()=>{
  const game=setup()
  const storm=game.add('tornado')
  storm.age=3.2
  const a=game.add('lightning',2), b=game.add('lightning',3)
  a.age=8/60
  b.age=4/60
  game.frame.daylight=.56
  game.frame.storm=.88
  const vortex=game.draw().filter(m=>m.parent!.name==='Tornado')
  assert.equal(vortex.length,4)
  const flash=vortex[0].material.uniforms.uStrike.value as THREE.Vector4
  for(const m of vortex) {
    const u=m.material.uniforms
    assert.equal(u.uDay.value,.56)
    assert.equal(u.uStorm.value,.88)
    assert.equal(u.uStrike.value,flash)
  }
  assert.equal(flash.w,0)
  game.director.step()
  game.draw()
  assert.deepEqual(flash.toArray(),[a.x,a.y,a.z,a.strength])
  for(let i=0;i<4;i++) game.director.step()
  game.draw()
  assert.deepEqual(flash.toArray(),[b.x,b.y,b.z,b.strength])
  game.frame.paused=true
  game.frame.realTime=600
  game.frame.disasters.reverse()
  game.draw()
  assert.deepEqual(flash.toArray(),[b.x,b.y,b.z,b.strength])
  game.frame.reducedMotion=true
  game.draw()
  assert.equal(flash.w,0)
  game.frame.reducedMotion=false
  game.frame.disasters.length=0
  assert.equal(game.draw().length,0)
  assert.equal(flash.w,0)
  game.system.dispose()
})

test('desktop and mobile share the seeded primary channel even after replaying a different event',()=>{
  const paths: number[][]=[]
  for(const mobile of [false,true]) {
    const game=setup(mobile)
    const d=game.add('lightning')
    d.age=.15
    const seed=d.seed
    function capture() {
      const mesh=game.draw().find(m=>m.name==='Return stroke')!
      const from=mesh.geometry.getAttribute('startPoint')
      const channels=mesh.geometry.getAttribute('channel')
      const path:number[]=[]
      for(let i=0;channels.getW(i)===0;i+=mobile ? 1 : 4) {
        path.push(from.getX(i),from.getY(i),from.getZ(i))
      }
      return path
    }
    const primary=capture()
    assert.equal(primary.length,64*3)
    d.seed=seed^0xdefa
    assert.notDeepEqual(capture(),primary)
    d.seed=seed
    assert.deepEqual(capture(),primary)
    paths.push(primary)
    game.system.dispose()
  }
  assert.deepEqual(paths[0],paths[1])
})

test('distance filters fine turbulence and sample counts without changing the simulated vortex',()=>{
  for(const mobile of [true,false]) {
    const game=setup(mobile)
    const d=game.add('tornado')
    d.age=4.16
    game.camera.position.set(d.x,240,d.z+400)
    const mesh=game.draw().find(m=>m.name==='FUNNEL')!
    const u=mesh.material.uniforms
    const near=u.uSamples.value
    assert.equal(near,mobile?14:28)
    assert.equal(u.uDetail.value,1)
    game.camera.position.z+=4500
    assert.ok(game.draw().includes(mesh))
    assert.equal(u.uDetail.value,0)
    assert.ok(u.uSamples.value<near && u.uSamples.value>=8)
    assert.equal(u.uTime.value,d.age)
    game.system.dispose()
  }
})

for(const mobile of [true,false]) test(`all concurrent storm combinations fit the pool, mobile=${mobile}`,()=>{
  const game=setup(mobile)
  const all=new Set<THREE.BufferGeometry|THREE.Material|THREE.Texture>()
  game.root.traverse(o=>{
    if(!(o instanceof THREE.Mesh)) return
    all.add(o.geometry)
    all.add(o.material)
    if(o.material.uniforms.uNoise) all.add(o.material.uniforms.uNoise.value)
  })
  const disposals:number[]=[]
  for(const obj of all) {
    const i=disposals.push(0)-1
    obj.addEventListener('dispose',()=>disposals[i]++)
  }
  for(let count=1;count<=MAX_EFFECTS;count++) for(let n=0;n<=count;n++) {
    game.frame.disasters.length=0
    for(let i=0;i<count;i++) game.add(i<n?'lightning':'tornado',i).age=i<n ? .15 : 2
    const meshes=game.draw()
    assert.ok(meshes.length<=16)
    assert.equal(meshes.filter(m=>m.name==='FUNNEL').length,count-n)
    assert.equal(meshes.filter(m=>m.name==='Return stroke').length,n)
    assert.equal(meshes.filter(m=>m.name==='CROWN').length,count)
    for(const m of meshes) {
      assert.ok(all.has(m.geometry) && all.has(m.material))
      const steps=m.material.uniforms.uSamples?.value
      if(steps) assert.ok(steps>=8 && steps<=(mobile?14:28))
    }
    game.frame.disasters.reverse()
    assert.deepEqual(game.draw().map(m=>m.id),meshes.map(m=>m.id))
  }
  game.frame.disasters.length=0
  assert.equal(game.draw().length,0)
  game.system.dispose()
  assert.equal(game.root.children.length,0)
  assert.ok(disposals.every(n=>n===1))
})
