import test from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,Color,CustomBlending,Group,Mesh,NoBlending,OneMinusSrcAlphaFactor,PerspectiveCamera,Scene,ShaderMaterial,ZeroFactor} from 'three'
import type {Context,Disaster,Power} from '../../src/core/types'
import {createStormAtlas,stormGrid,stormDensity} from '../../src/systems/storms/atlas'

test('only combined heavy disasters reduce the ray sampling budget',()=>{
  const stack=(...powers:Power[])=>powers.map(type=>({type} as Disaster))
  assert.equal(stormDensity(stack('atomic')),1)
  assert.equal(stormDensity(stack('wave','atomic')),1)
  assert.equal(stormDensity(stack('lightning','ignite','shatter','atomic','shatter')),1)
  const combined=stormDensity(stack('atomic','volcano','wave','sinkhole','hail'))
  assert.ok(combined<.85&&combined>.725)
  assert.equal(stormDensity(Array(8).fill({type:'tornado'})),.725)
})

test('each view has an independent cell, including 8 overlapping three-layer blasts',()=>{
  for(const mobile of [true,false])for(const [w,h] of [[568,320],[1560,720],[3840,2160],[1,1]]){
    const base=stormGrid(w,h,1,mobile)
    for(let n=1;n<=24;n++){
      const a=stormGrid(w,h,n,mobile)
      assert.equal(a.w,base.w);assert.equal(a.h,base.h)
      assert.ok(a.cw>=1&&a.ch>=1&&a.cw*a.columns<=a.w&&a.ch*Math.ceil(n/a.columns)<=a.h)
      assert.ok(a.w<=(mobile?1152:1920)&&a.h<=(mobile?696:1128))
    }
  }
})

test('atmosphere keeps the atomic transmission blend and releases added layers exactly once',()=>{
  const geometry=new BoxGeometry(2,2,2)
  const storms=new Group(),blast=new Group(),active:Scene[]=[]
  const main=new Scene()
  const color=new Color(.4,.2,.1)
  let opacity=.3,rt:unknown=main
  const shadowMap={autoUpdate:true,needsUpdate:true}
  const renderer={
    extensions:{has:()=>true},capabilities:{},shadowMap,
    getRenderTarget:()=>rt,setRenderTarget:(v:unknown)=>rt=v,
    getClearAlpha:()=>opacity,getClearColor:(v:Color)=>v.copy(color),
    setClearColor:(c:Color,a:number)=>{color.set(c);opacity=a},
    render:(scene:Scene)=>active.push(scene)
  }
  const ctx={scene:main,camera:new PerspectiveCamera(),renderer,canvas:{width:1537,height:876}} as unknown as Context
  const atlas=createStormAtlas(ctx,storms,[],false)!
  const layer=new Mesh(geometry,new ShaderMaterial({blending:CustomBlending,blendSrcAlpha:ZeroFactor,blendDstAlpha:OneMinusSrcAlphaFactor}))
  const original=layer.material
  let disposed=0
  original.addEventListener('dispose',()=>disposed++)
  blast.add(layer)
  storms.visible=false
  const release=atlas.attach(layer,blast)
  assert.notEqual(layer.material,original)
  assert.equal(layer.material.blending,CustomBlending)
  assert.equal(layer.material.blendSrcAlpha,ZeroFactor)
  assert.equal(layer.material.blendDstAlpha,OneMinusSrcAlphaFactor)
  assert.equal(original.blending,NoBlending)
  assert.equal(original.uniforms.uRadiance,undefined)
  atlas.draw()
  assert.equal(active.length,1)
  assert.equal(active[0].children.length,1)
  assert.ok(color.equals(new Color(.4,.2,.1)))
  assert.equal(opacity,.3)
  assert.equal(rt,main)
  assert.ok(shadowMap.autoUpdate&&shadowMap.needsUpdate)
  blast.visible=false
  atlas.draw()
  assert.equal(active.length,1)
  release();release()
  assert.equal(active[0].children.length,0)
  atlas.dispose()
  layer.material.dispose();geometry.dispose()
  assert.equal(disposed,1)
})
