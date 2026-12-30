import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {PerspectiveCamera} from 'three'
import {prepareCity} from '../../src/core/city'
import {PropGrid} from '../../src/core/props'
import type {Context} from '../../src/core/types'
import create from '../../src/systems/walk'

function approach(sprint=true,height=1.29,log=true,kneel=false,x=0) {
  const camera=new PerspectiveCamera(48,1.6,.15,2500)
  const main=new EventTarget(),doc=Object.assign(new EventTarget(),{defaultView:main})
  const canvas=Object.assign(new EventTarget(),{style:{},ownerDocument:doc})
  const props=new PropGrid()
  const solid=props.put(x,-5,0,5,.57,height,()=>true)
  solid.fallenTrunk=log
  const city=prepareCity({id:'test',name:'T',country:'',attribution:'',lat:0,lon:0,
    radius:300,areas:[],buildings:[],roads:[]})
  const frame={mode:'street',time:0,realDt:1/60,reducedMotion:true,shake:0,paused:false}
  const ctx={city,canvas,props,camera,frame,waterHeight:()=>-1.8} as unknown as Context
  const player=create(ctx)
  const key=(code:string)=>main.dispatchEvent(Object.assign(new Event('keydown'),{code}))
  player.enter(0,0,0,-18)
  if(kneel)player.kneel()
  key('KeyW')
  if(sprint)key('ShiftLeft')
  let peak=0,speed=0,touched=false,previous=camera.position.y
  for(let i=0;i<156;i++){
    frame.time+=1/60
    player.step(1/60);player.update!(ctx.frame)
    const p=camera.position
    if(Math.abs(p.z+5)<.275&&p.y-1.67<height-.01)touched=true
    peak=Math.max(peak,p.y)
    speed=Math.max(speed,Math.abs(p.y-previous))
    previous=p.y
  }
  const z=camera.position.z
  const landed=player.grounded()
  player.dispose()
  return {z,landed,touched,speed,peak}
}
test('a sprint clears a fallen trunk in a continuous arc and lands on the other side',()=>{
  const pass=approach()
  assert.ok(pass.z< -10&&pass.landed&&!pass.touched)
  assert.ok(pass.peak>2.95&&pass.peak<3.4&&pass.speed<.15)
})
test('a stroll, crouch, wall and tall trunk retain solid contacts',()=>{
  for(const r of [approach(false),approach(true,1.9),approach(true,.82,false),approach(true,1,true,true)]){
    assert.ok(r.z< -4&&r.z> -4.4&&r.peak<1.92)
  }
  assert.ok(approach(true,1,true,false,5).peak<1.92)
})
