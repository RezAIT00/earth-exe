import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { DUST, FLAME, Particles, SMOKE } from '../../src/systems/fire/particles'
import { fireTransfer } from '../../src/systems/fire/transport'
import { fixture } from './fixture'

test('firelight tracks the moving opening, pauses and cools on both budgets', () => {
  for(const low of [false,true]) {
    const {camera,frame,dispose}=fixture(low)
    const transfer=fireTransfer(low),fx=new Particles(low)
    const {cityEmbers,citySmoke,cityEnergy}=transfer.uniforms
    assert.equal(cityEmbers.value.length,low?2:4)
    const source={point:new Vector3(23,3,8),direction:new Vector3(1,0,0),height:5,span:1.6,energy:.86,seed:17}
    const step=()=>transfer.sample(fx,camera.position,frame)
    transfer.vent({...source,energy:0})
    step()
    assert.equal(citySmoke.value.x,0)
    transfer.vent(source)
    step()
    assert.equal(citySmoke.value.x,1)
    const lamp=cityEmbers.value[0]
    assert.ok(lamp.x>23 && lamp.y>3 && lamp.z===8 && lamp.w>10)
    const before=lamp.x,power=cityEnergy.value.x
    frame.dt=0
    source.point.x+=2
    for(let i=0;i<15;i++){transfer.vent(source);step()}
    assert.equal(lamp.x,before)
    assert.equal(cityEnergy.value.x,power)
    frame.dt=1/60
    transfer.vent(source)
    step()
    assert.ok(lamp.x>before && lamp.x<before+2)
    assert.ok(cityEnergy.value.x>power)
    for(let i=0;i<70;i++)step()
    assert.equal(citySmoke.value.x,0)
    assert.equal(cityEnergy.value.x,0)
    assert.equal(lamp.w,0)
    dispose()
  }
})

test('only hot gas lights receivers and only dense suspended smoke shades them', () => {
  const {camera,frame,dispose}=fixture()
  const fx=new Particles(false),transfer=fireTransfer(false)
  const u=transfer.uniforms,step=()=>transfer.sample(fx,camera.position,frame)
  const p=fx.impact.add(DUST,12,3,38,-7,20,8)
  p.age=2
  p.temperature=1.4
  step()
  assert.equal(u.citySmoke.value.x+u.citySmoke.value.y,0)
  p.kind=SMOKE
  p.temperature=.28
  step()
  assert.ok(u.citySmoke.value.y>0 && u.citySoot.value.w>5)
  assert.equal(u.citySmoke.value.x,0)
  const q=fx.vents.add(FLAME,55,4,3,12,2,4)
  q.age=.3
  q.temperature=1.47
  step()
  assert.ok(u.cityEnergy.value.x>0 && u.cityEmbers.value[0].x===4)
  assert.equal(u.citySmoke.value.x,1)
  transfer.clear()
  assert.ok(u.cityEmbers.value.every(v=>v.lengthSq()===0))
  assert.equal(u.citySmoke.value.lengthSq()+u.citySoot.value.lengthSq(),0)
  frame.reducedMotion=true
  step()
  assert.equal(u.citySmoke.value.z,0)
  assert.ok(u.cityEnergy.value.x<.58)
  frame.mode='globe'
  frame.dt=0
  step()
  assert.equal(u.citySmoke.value.lengthSq()+u.cityEnergy.value.lengthSq(),0)
  dispose()
})

test('a new light across town takes over without passing through the intervening blocks', () => {
  const {camera,frame,dispose}=fixture(true)
  const t=fireTransfer(true),fx=new Particles(true)
  const step=()=>t.sample(fx,camera.position,frame)
  for (let n=0;n<53;n++) {
    const p=fx.vents.add(FLAME,n,64*n,4,0,2,5)
    p.age=1
    p.temperature=1.2
  }
  camera.position.set(20,6,0)
  step()
  const points=t.uniforms.cityEmbers.value
  assert.equal(t.uniforms.citySmoke.value.x,2)
  camera.position.set(700,3,0)
  step()
  assert.ok(points.every(l=>l.x>600 && l.x<800 && l.x%64===0))
  dispose()
})
