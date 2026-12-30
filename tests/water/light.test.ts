import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,PerspectiveCamera} from 'three'
import type {Context} from '../../src/core/types'
import {createFlashes} from '../../src/systems/sky/flashes'
import {waterLights} from '../../src/systems/water/light'
import {fireTransfer} from '../../src/systems/fire/transport'

function fixture(low:boolean) {
  const ctx={root:new Group(),camera:new PerspectiveCamera(),
    frame:{time:1,disasters:[{type:'lightning',age:.15,x:8,y:0,z:-22,strength:1,radius:85}]}} as unknown as Context
  const flash=createFlashes(ctx,low)
  const water=waterLights(ctx,low)
  return {ctx,flash,water}
}

test('a lightning stroke and its river reflection share position, colour, reduced-motion gain and reset',()=>{
  for(const low of [false,true]){
    const {ctx,flash,water}=fixture(low)
    const {waterCount,waterSources,waterFlux}=water.uniforms
    assert.equal(waterCount.value,0)
    flash.update(ctx.frame)
    water.update()
    assert.equal(waterCount.value,1)
    assert.equal(waterSources.value[0].x,8)
    assert.equal(waterSources.value[0].z,-22)
    assert.ok(waterFlux.value[0].z>waterFlux.value[0].x)
    const before=waterFlux.value[0].z
    ctx.frame.reducedMotion=true
    flash.update(ctx.frame)
    water.update()
    assert.ok(waterFlux.value[0].z<before)
    flash.onEvent({kind:'ui',action:'reset'})
    water.update()
    assert.equal(waterCount.value,0)
    flash.dispose()
    assert.equal(ctx.impactLights,undefined)
    assert.equal(ctx.root.children.length,0)
  }
})

test('a fire registered after water construction reflects at draw time and never displaces the nearest blast',()=>{
  const {ctx,flash,water}=fixture(true)
  flash.update(ctx.frame)
  const fires=ctx.fireTransfer=fireTransfer(true)
  const {citySmoke,cityEmbers,cityEnergy}=fires.uniforms
  cityEmbers.value[0].set(-42,45,2,10)
  cityEmbers.value[1].set(-17,5,43,36)
  citySmoke.value.x=2
  cityEnergy.value.set(.16,.81,0,0)
  water.update()
  assert.equal(water.uniforms.waterCount.value,2)
  assert.equal(water.uniforms.waterSources.value.length,2)
  assert.equal(water.uniforms.waterSources.value[0].x,8)
  assert.equal(water.uniforms.waterSources.value[1].x,-17)
  assert.ok(water.uniforms.waterFlux.value[1].x>water.uniforms.waterFlux.value[1].z)
  cityEmbers.value[1].y=-4
  water.update()
  assert.equal(water.uniforms.waterSources.value[1].x,-42)
  fires.clear()
  water.update()
  assert.equal(water.uniforms.waterCount.value,1)
  flash.dispose()
  water.update()
  assert.equal(water.uniforms.waterCount.value,0)
})
