import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { prepareCity, containsArea } from '../../src/core/city'
import type { Context, Frame, Hit, MapData, XZ } from '../../src/core/types'
import create from '../../src/systems/botany'
import { Garden, type Site } from '../../src/systems/botany/layout'
import { Disturbance, materials } from '../../src/systems/botany/weather'

function rect(x:number,z:number,w:number,d:number):XZ[]{
  return [[x,z],[x+w,z],[x+w,z+d],[x,z+d]]
}

function fixture(){
  const map:MapData={
    id:'botany-tests',country:'US',name:'Pocket park',lat:0,lon:0,radius:96,attribution:'',
    areas:[{kind:'park',outline:rect(-46,-46,92,92).reverse(),holes:[rect(-28,11,9,17)]},
      {kind:'water',outline:rect(33,-40,26,81)},{kind:'plaza',outline:rect(-2,10,24,18)}],
    buildings:[{outline:rect(-16,-41,14,22),height:30}],
    roads:[-4.3,4.3].map(z=>({kind:'primary',width:6.4,path:[[-72,z],[72,z]]}))
  }
  return prepareCity(map)
}
const all=(garden:Garden)=>{
  const out:Site[]=[]
  for(let x=-3;x<3;x++)for(let z=-3;z<3;z++)out.push(...garden.tile(x,z))
  return out
}
test('Planting envelopes exclude lanes, park holes, plazas, water and buildings',()=>{
  const city=fixture(),g=new Garden(city)
  const sites=all(g)
  assert.ok(sites.some(p=>p.kind==='island'))
  assert.ok(sites.some(p=>p.kind==='rail'))
  assert.ok(sites.some(p=>p.kind==='bloom'))
  for(const p of sites){
    for(let i=0;i<18;i++){
      const t=i*Math.PI/9,rail=p.kind==='rail'
      const u=p.radius*Math.cos(t)*(rail?.5:1),w=(rail?.06:p.radius)*Math.sin(t)
      const x=p.x+Math.cos(p.yaw)*u+Math.sin(p.yaw)*w,z=p.z-Math.sin(p.yaw)*u+Math.cos(p.yaw)*w
      assert.ok(!city.at(x,z) && !city.waterAt(x,z))
      assert.ok(Math.abs(Math.abs(z)-4.3)>=3.2-1e-6)
      assert.ok(!containsArea(x,z,city.map.areas[2]))
      if(p.kind!=='planter' && p.kind!=='island')assert.ok(containsArea(x,z,city.map.areas[0]))
    }
  }
  assert.deepEqual(all(g),sites)
  g.dispose()
})
test('Street tree guards fit narrow planting strips only when aligned',()=>{
  const garden=new Garden(fixture())
  assert.equal(garden.guardFits(0,.24,0),true)
  assert.equal(garden.guardFits(0,.24,Math.PI/4),false)
  assert.equal(garden.guardFits(0,4.3,0),false)
  assert.equal(garden.guardFits(4,14,0),false)
  garden.dispose()
})
const pulse:Hit={x:0,y:0,z:0,radius:54,energy:2.3,type:'meteor',seed:44}
test('Scorch persists off camera and wave impulses act only near the front',()=>{
  const d=new Disturbance(800)
  d.hit(pulse)
  assert.equal(d.soot[d.id(0,0)],255)
  assert.equal(d.soot[d.id(72,1)],0)
  d.reset()
  assert.equal(d.soot[d.id(0,0)],0)
  d.hit({...pulse,type:'collapse',y:80})
  assert.equal(d.pressure[d.id(0,0)],0)
  d.hit({...pulse,type:'wave',radius:420,dx:0,dz:1})
  assert.ok(d.pressure[d.id(-150,0)]>0)
  assert.equal(d.pressure[d.id(0,-150)],0)
  assert.equal(d.soot[d.id(0,0)],0)
})

test('Wind, damage and shadows share simulation time and honor reduced motion',()=>{
  const paint=materials(false)
  const shader=(lib:typeof T.ShaderLib.lambert)=>({...lib,uniforms:{}} as T.WebGLProgramParametersWithUniforms)
  const color=shader(T.ShaderLib.lambert),depth=shader(T.ShaderLib.depth)
  paint.mat.onBeforeCompile(color,{} as T.WebGLRenderer)
  paint.depth.onBeforeCompile(depth,{} as T.WebGLRenderer)
  const frame={time:5,paused:true,daylight:.9,storm:.7,wind:new T.Vector2(4,-2),
    disasters:[{type:'tornado',x:0,z:0,age:2,radius:18,strength:.8}]} as Frame
  paint.blast(pulse,5)
  paint.update(frame)
  const {breeze,front,swirl}=color.uniforms
  assert.equal(breeze,depth.uniforms.breeze)
  assert.equal(front,depth.uniforms.front)
  assert.ok(breeze.value.x>0&&front.value.w>0&&swirl.value.w>0)
  const pressure=front.value.w
  paint.update(frame)
  assert.equal(front.value.w,pressure)
  frame.reducedMotion=true
  paint.update(frame)
  assert.ok(breeze.value.x===0&&front.value.w===0&&swirl.value.w===0)
  frame.reducedMotion=false
  paint.reset()
  paint.update(frame)
  assert.equal(front.value.w,0)
  paint.dispose()
})

for(const tier of ['low','high'] as const)test(tier+' detail, pause, hit, reset, replay and disposal',()=>{
  const city=fixture(),root=new T.Group(),camera=new T.PerspectiveCamera(64,1.66,.15,14000)
  camera.position.set(-8,1.7,39)
  camera.lookAt(0,.5,9)
  const frame={mode:'street',time:2,disasters:[],daylight:1,paused:true,wind:new T.Vector2(5,-1)} as unknown as Frame
  const system=create({city,root,camera,tier,mobile:tier==='low',frame} as Context)
  const items=root.children[0].children as T.InstancedMesh[]
  function snapshot(){
    system.update!(frame)
    return items.map(m=>Array.from(m.instanceMatrix.array.slice(0,16*m.count)))
  }
  const before=snapshot()
  assert.ok(items.length<=16)
  assert.ok(items.some(m=>m.count>0))
  const triangles=items.reduce((n,m)=>n+m.count*m.geometry.index!.count/3,0)
  assert.ok(triangles<(tier==='low'?100000:250000))
  for(const m of items){
    assert.ok(m.count<=m.instanceMatrix.count)
    assert.ok(m.geometry.attributes.position.array.every(Number.isFinite))
    assert.ok(m.geometry.attributes.normal.array.every(Number.isFinite))
    assert.ok(m.geometry.attributes.uv.array.every(x=>x>=0 && x<=1))
  }
  const versions=items.map(m=>m.instanceMatrix.version)
  assert.deepEqual(snapshot(),before)
  assert.deepEqual(versions,items.map(m=>m.instanceMatrix.version))
  system.onEvent!({kind:'hit',hit:pulse})
  const after=snapshot()
  assert.notDeepEqual(after,before)
  system.onEvent!({kind:'ui',action:'reset'})
  assert.deepEqual(snapshot(),before)
  system.onEvent!({kind:'hit',hit:pulse})
  assert.deepEqual(snapshot(),after)
  camera.position.y=550
  assert.ok(snapshot().every(m=>m.length===0))
  system.dispose()
  system.dispose()
  assert.equal(root.children.length,0)
})
