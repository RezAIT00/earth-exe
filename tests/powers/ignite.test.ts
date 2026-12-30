import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import * as T from 'three'
import { prepareCity, contains } from '../../src/core/city'
import { Director, FIXED } from '../../src/core/disasters'
import { PropGrid } from '../../src/core/props'
import type { Context, Disaster, Frame, Hit, MapData } from '../../src/core/types'
import fracture from '../../src/systems/fracture'
import create from '../../src/systems/powers/ignite'
import { pulse, trail } from '../../src/systems/powers/ignite/pulse'

function event(x=0,y=0,z=0,strength=1,seed=9373):Disaster {
  return {type:'ignite',id:1,seed,x,y,z,ox:x,oz:z,dx:0,dz:-1,strength,radius:19*(.24+.76*strength),duration:8,age:0}
}
function fixture(mobile=false) {
  const info:MapData={id:'fixture',name:'Test',country:'US',radius:1000,lat:0,lon:0,attribution:'',
    buildings:[{height:26,outline:[[21,-9],[39,-9],[39,9],[21,9]]}],
    roads:[{kind:'residential',width:8,path:[[0,-30],[0,30]]}],areas:[]}
  const scene=new T.Scene(),root=new T.Group(),camera=new T.PerspectiveCamera(51,1.6,.1,5000)
  scene.add(root)
  function aim(x=0,y=0,z=0) {
    camera.position.set(x+1,y+3,z+11)
    camera.lookAt(x,y,z)
    camera.updateMatrixWorld()
  }
  aim()
  const frame:Frame={time:0,realTime:0,dt:1/60,realDt:1/60,paused:false,speed:1,mode:'street',
    disasters:[],daylight:1,wind:new T.Vector2(2,-1),sun:new T.Vector3(0,1,0),
    reducedMotion:false,volume:0,muted:true,shake:0}
  const hits:Hit[]=[]
  const ctx:Context={frame,root,scene,camera,city:prepareCity(info),mobile,tier:'high',props:new PropGrid(),
    hit:h=>hits.push(h),shake:()=>assert.fail('Unexpected shake'),emit:()=>assert.fail('Unexpected event'),
    canvas:{} as HTMLCanvasElement,renderer:{} as T.WebGLRenderer,waterHeight:()=>-1.8}
  const system=create(ctx)
  const meshes=root.children as T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>[]
  function render(d:Disaster,time:number) {
    frame.disasters=[d]
    frame.time=d.age=time
    system.update!(frame)
  }
  const run=(d:Disaster)=>{
    hits.length=0
    const ticks:number[]=[]
    for (let tick=1;tick<=480;tick++) {
      const before=hits.length
      d.age=tick/60
      pulse(ctx,d,tick)
      assert.ok(hits.length<=before+1)
      if (before!==hits.length) ticks.push(tick)
    }
    return {hits:hits.slice(),ticks}
  }
  return {ctx,system,frame,aim,hits,meshes,render,run}
}

test('ignite grows from the picked point with reproducible, strength-scaled heat',()=>{
  const {run}=fixture()
  const base=run(event()), small=run(event(0,0,0,.5)), large=run(event(0,0,0,1.6))
  assert.deepEqual(base.ticks,[5,28,61,104,155,213,283,364])
  assert.ok(Math.abs(base.hits.reduce((q,h)=>q+h.energy,0)-.48)<1e-8)
  assert.deepEqual(run(event()),base)
  assert.notDeepEqual(run(event(0,0,0,1,3793)),base)
  const first=base.hits[0]
  assert.deepEqual([first.x,first.y,first.z],[0,0,0])
  assert.ok(first.radius<1)
  assert.equal(new Set(base.hits.map(p=>p.seed)).size,8)
  assert.equal(new Set(base.hits.map(p=>[p.x,p.z].join(','))).size,8)
  for (const [i,h] of base.hits.entries()) {
    assert.equal(h.type,'ignite')
    assert.deepEqual([h.dx,h.dz],[0,-1])
    assert.ok(h.radius>0 && h.radius<=3.81 && Math.hypot(h.x,h.z)<3.4)
    assert.ok(h.energy>0 && h.energy<=.15)
    assert.equal(small.hits[i].energy,h.energy*.5)
    assert.equal(large.hits[i].energy,h.energy*1.6)
    assert.ok(large.hits[i].radius>h.radius)
  }
})

test('normal-strength ignition heats the selected section without an immediate collapse',()=>{
  const {ctx,frame,system,aim,meshes,hits}=fixture()
  const structure=fracture(ctx), director=new Director(ctx)
  ctx.emit=e=>system.onEvent!(e)
  const [bottom,top]=ctx.city.sections
  aim(30,17,9)
  director.trigger(director.plan('ignite',30,17,9,0,-1,1,0))
  let next=0
  for (let tick=1;tick<=480;tick++) {
    frame.time=tick*FIXED
    director.step()
    while (next<hits.length) structure.onEvent!({kind:'hit',hit:hits[next++]})
    structure.step!(FIXED)
    if (tick===104) {
      system.update!(frame)
      assert.equal(meshes[1].geometry.instanceCount,3)
      assert.ok(top.heat>.3 && top.heat<.8)
      assert.equal(bottom.integrity,1)
      assert.ok(hits.every(h=>h.y===17 && h.z===9))
    }
  }
  system.update!(frame)
  assert.equal(hits.length,8)
  assert.equal(frame.disasters.length,0)
  assert.equal(top.phase,'intact')
  assert.ok(top.heat>.7 && top.integrity<.6)
  assert.ok(!meshes[1].visible && meshes[0].visible)
  structure.dispose()
  system.dispose()
})

test('facade follows one floor including reversed winding, roof stays on the slab',()=>{
  const {ctx,run}=fixture()
  for (const reversed of [false,true]) {
    if (reversed) ctx.city.buildings[0].outline.reverse()
    const d=event(39,17.39,0)
    const path=trail(ctx,d)
    assert.equal(path.kind,'wall')
    assert.equal(path.nx,1)
    const {hits}=run(d)
    assert.equal(hits.length,8)
    assert.ok(hits.every(h=>h.x===39 && h.y===17.39 && Math.abs(h.z)<3))
    assert.ok(run(event(39,14,8.77)).hits.every(h=>h.z<=9 && h.x===39))
    const roof=event(38.93,26,0)
    assert.equal(trail(ctx,roof).kind,'roof')
    for (const h of run(roof).hits) {
      assert.equal(h.y,26)
      assert.ok(contains(h.x,h.z,ctx.city.buildings[0].outline))
    }
    path.section!.phase='falling'
    assert.deepEqual(run(d).hits,[])
    path.section!.phase='intact'
  }
})

test('car contacts stay within a rotated parked vehicle and end if it is dislodged',()=>{
  const {ctx,run,render,meshes,system}=fixture()
  let parked=true
  const car=ctx.props!.put(0,0,.674,1.86,4.81,1.47,()=>parked)
  const d=event()
  assert.equal(trail(ctx,d).kind,'car')
  const {hits}=run(d)
  assert.equal(hits.length,8)
  assert.ok(hits.every(h=>contains(h.x,h.z,car.outline) && h.y>.79 && h.y<1.53))
  render(d,2)
  assert.ok(meshes[1].visible)
  parked=false
  render(d,2.5)
  assert.ok(meshes.every(m=>!m.visible))
  assert.equal(run(d).hits.length,0)
  assert.equal(trail(ctx,event()).kind,'ground')
  system.dispose()
})

test('the flame and fixed-step hit follow the same changing support',()=>{
  const {ctx,render,hits,meshes,system}=fixture()
  const d=event()
  ctx.walkSurface=()=>.33
  pulse(ctx,d,5)
  assert.equal(hits[0].y,.33)
  const support=(x:number,z:number)=>-1+.42*x+.1*z
  ctx.groundDamage=support
  pulse(ctx,d,28)
  render(d,.67)
  const points=meshes[1].geometry.getAttribute('hearth')
  assert.equal(meshes[1].geometry.instanceCount,2)
  const site=hits[1]
  assert.equal(site.y,support(site.x,site.z))
  for (let i=0;i<2;i++) {
    const y=support(points.getX(i),points.getZ(i))
    assert.ok(Math.abs(points.getY(i)-.022-y)<1e-5)
  }
  system.dispose()
})

test('sparks precede the first flame, paused frames hold it, carbon outlasts combustion',()=>{
  const {frame,hits,render,meshes,system}=fixture()
  const d=event()
  assert.equal(meshes.length,0)
  system.onEvent!({kind:'start',disaster:d})
  render(d,1/60)
  const [bed,flame,sparks]=meshes
  assert.deepEqual(meshes.map(m=>m.visible),[false,false,true])
  render(d,.3)
  assert.ok(Math.abs(bed.geometry.getAttribute('hearth').getY(0)-.033)<.001)
  assert.equal(flame.geometry.instanceCount,1)
  const initial=flame.geometry.getAttribute('hearth').getW(0)
  render(d,3)
  assert.equal(flame.geometry.instanceCount,5)
  assert.ok(flame.geometry.getAttribute('hearth').getW(0)>initial)
  const capture=()=>meshes.map(m=>Array.from(m.geometry.getAttribute('state').array))
  const before=capture()
  frame.paused=true
  frame.dt=0
  frame.realTime+=9
  system.update!(frame)
  assert.deepEqual(capture(),before)
  frame.reducedMotion=true
  system.update!(frame)
  assert.ok(sparks.material.uniforms.motion.value<1)
  frame.disasters=[]
  frame.time=10
  system.update!(frame)
  assert.deepEqual(meshes.map(m=>m.visible),[true,false,false])
  frame.time=39
  system.update!(frame)
  assert.ok(meshes.every(m=>!m.visible))
  assert.equal(hits.length,0)
  system.dispose()
  assert.equal(meshes.length,0)
})

test('pooled draws cover eight stacked ignitions, cull offscreen, skip water and reset',()=>{
  for (const low of [true,false]) {
    const {ctx,frame,meshes,system,aim}=fixture(low)
    frame.disasters=Array.from({length:8},(_,i)=>({...event(0,0,0,1,i+1),id:i+1,age:6.2}))
    frame.time=6.2
    system.update!(frame)
    assert.equal(meshes.length,3)
    const [bed,flame,sparks]=meshes
    // The projected-area budget limits volume overdraw close to the eye.
    assert.ok(flame.geometry.instanceCount>0 && flame.geometry.instanceCount<64)
    aim(0,0,42)
    system.update!(frame)
    assert.equal(bed.geometry.instanceCount,64)
    assert.equal(flame.geometry.instanceCount,64)
    assert.equal(sparks.geometry.instanceCount,(low ? 13 : 31)*64)
    assert.equal(flame.material.defines!.STEPS,low ? 5 : 9)
    for (const m of meshes) {
      assert.ok(Array.from(m.geometry.getAttribute('state').array).every(Number.isFinite))
    }
    aim(150)
    system.update!(frame)
    assert.ok(meshes.every(m=>!m.visible))
    aim()
    ctx.city.waterAt=()=>true
    system.update!(frame)
    assert.ok(meshes.every(m=>!m.visible))
    ctx.city.waterAt=()=>false
    ctx.floodFlow=()=>.42
    system.update!(frame)
    assert.ok(meshes.every(m=>!m.visible))
    ctx.floodFlow=undefined
    system.update!(frame)
    assert.equal(meshes[1],flame)
    assert.ok(flame.visible)
    frame.disasters=[]
    system.onEvent!({kind:'ui',action:'reset'})
    assert.ok(meshes.every(m=>!m.visible && !m.geometry.instanceCount))
    let disposed=0
    flame.material.uniforms.eddies.value.addEventListener('dispose',()=>disposed++)
    system.dispose()
    assert.equal(disposed,1)
    assert.equal(meshes.length,0)
  }
})
