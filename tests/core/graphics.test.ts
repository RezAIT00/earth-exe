import {test} from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,Group,InstancedMesh,Mesh,MeshBasicMaterial,Scene,type WebGLRenderer} from 'three'
import {PixelBudget,touchLayout} from '../../src/core/quality'
import {World,type Preferences} from '../../src/core/world'

test('coarse touch input still gets mobile controls with no reported contact count',()=>{
  assert.equal(touchLayout(0,true,true,390),true)
  assert.equal(touchLayout(0,true,true,1024),true)
  assert.equal(touchLayout(0,false,true,390),false)
  assert.equal(touchLayout(0,true,false,720),false)
  assert.equal(touchLayout(5,false,true,900),false)
  assert.equal(touchLayout(5,false,true,480),true)
  assert.equal(touchLayout(5,true,false,800),true)
})

test('releasing instanced GPU handles preserves the CPU pose of buckled debris',()=>{
  const geometry=new BoxGeometry(2,2,2)
  const bent=geometry.attributes.position.clone()
  bent.setY(0,-.5)
  geometry.morphAttributes.position=[bent]
  const material=new MeshBasicMaterial()
  const source=new Mesh(geometry,material)
  source.morphTargetInfluences![0]=.7
  const debris=new InstancedMesh(geometry,material,2)
  debris.setMorphAt(0,source)
  const data=debris.morphTexture!
  assert.ok(data)
  const pose=Array.from(data.image.data)
  const scene=new Scene(),group=new Group()
  scene.add(group);group.add(source,debris)
  debris.visible=false
  let listeners=0
  debris.addEventListener('dispose',()=>listeners++)
  source.addEventListener('dispose',()=>assert.fail('unrelated mesh was disposed'))
  World.prototype.releaseInstances.call({ctx:{scene}} as World)
  assert.equal(listeners,1)
  assert.equal(debris.morphTexture,data)
  assert.deepEqual(Array.from(data.image.data),pose)
  assert.equal(group.children.length,2)
  debris.dispose();geometry.dispose();material.dispose()
})

test('graphics restoration reuses the world, refreshes cached images and draws a paused frame',()=>{
  const order:string[]=[]
  const world={
    systems:[{restoreGraphics(){order.push('sun')}},{},{restoreGraphics(){order.push('mirror')}}],
    update:(dt:number,paused:boolean)=>{assert.equal(dt,0);assert.equal(paused,true);order.push('update')},
    render:()=>order.push('draw'),
  } as unknown as World
  World.prototype.restoreGraphics.call(world)
  assert.deepEqual(order,['sun','mirror','update','draw'])
})

test('adaptive display stays full size only with a desktop temporal renderer',()=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,'devicePixelRatio')
  try{
    Object.defineProperty(globalThis,'devicePixelRatio',{value:1,configurable:true})
    const calls:number[][]=[]
    const renderer={domElement:{clientWidth:1440,clientHeight:900},
      setDrawingBufferSize(...args:number[]){calls.push(args)}} as unknown as WebGLRenderer
    const prefs={quality:'auto'} as Preferences
    const budget=new PixelBudget(renderer,prefs,false)
    budget.factor=.69
    assert.deepEqual(budget.size(false,true),{w:1440,h:900,r:44/64,output:1,changed:true})
    budget.factor=.82
    assert.equal(budget.size(false,true).changed,false)
    assert.deepEqual(calls,[[1440,900,1]])
    budget.factor=.69
    let clock=10000
    const observe=(fps:number)=>{
      let resized=false
      clock+=3000
      for(let i=0;i<40;i++)resized=budget.sample(1/fps,clock+=1000/fps)||resized
      return resized
    }
    assert.equal(observe(22),false)
    assert.equal(observe(29),false)
    assert.equal(budget.size(false,true).output,1)
    assert.equal(observe(23),false)
    assert.equal(observe(23),true)
    assert.equal(budget.size(false,true).output,55/64)
    assert.equal(observe(16),true)
    assert.equal(budget.size(false,true).output,44/64)
    for(const target of [55/64,1]){
      assert.equal(observe(35),false)
      assert.equal(observe(35),false)
      assert.equal(observe(35),true)
      assert.equal(budget.size(false,true).output,target)
    }
    budget.factor=.82
    assert.equal(budget.size(false,false).output,52/64)
    assert.equal(budget.size(true,true).output,1)
    prefs.quality='high'
    assert.equal(budget.size(false,true).r,1)
    prefs.quality='auto'
    const touch=new PixelBudget(renderer,prefs,true)
    touch.factor=.65
    const {output,r}=touch.size(false,true)
    assert.equal(output,r)
    assert.ok(r<.65)
  }finally{
    if(old)Object.defineProperty(globalThis,'devicePixelRatio',old)
    else Reflect.deleteProperty(globalThis,'devicePixelRatio')
  }
})

test('a new context receives the cached canvas dimensions without losing adaptive resolution',()=>{
  const calls:number[][]=[]
  const budget=new PixelBudget({setDrawingBufferSize(){}} as unknown as WebGLRenderer,{quality:'auto'} as Preferences,false)
  budget.factor=.72
  budget.change(1440,900,.72)
  budget.restoreGraphics({setDrawingBufferSize(...args:number[]){calls.push(args)}} as unknown as WebGLRenderer)
  assert.ok(budget.change(1440,900,.72))
  assert.equal(budget.change(1440,900,.72),false)
  assert.deepEqual(calls,[[1440,900,.72]])
  assert.equal(budget.factor,.72)
})
