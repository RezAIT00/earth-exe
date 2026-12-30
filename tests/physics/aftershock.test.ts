import test from 'node:test'
import {strict as assert} from 'node:assert'
import {Ray,Vector3} from 'three'
import type {Hit} from '../../src/core/types'
import {impactBed} from '../../src/systems/scars/impact'
import {terrainRay,surfaceHeight} from '../../src/systems/scars'
import {bandTicks,frontFraction,lastTick} from '../../src/systems/powers/atomic/pulse'
import {impact,burned} from '../../src/systems/streets/fall'
import type {Site} from '../../src/systems/streets/layout'
import {Disturbance} from '../../src/systems/botany/weather'

const reach=670
const ground={waterAt:()=>false}
const bands:Hit[]=Array.from({length:lastTick/bandTicks},(_,i)=>({
  x:0,y:0,z:0,seed:19,type:'atomic',energy:3.6,reach,
  radius:reach*frontFraction((i+1)*bandTicks),innerRadius:reach*frontFraction(i*bandTicks),
}))

test('one atomic pressure front excavates once, even on a narrow shoreline',()=>{
  const coast={waterAt:(x:number)=>x>46}
  for(const city of [ground,coast]){
    const cuts=bands.map(h=>impactBed(city,h)).filter(Boolean)
    assert.equal(cuts.length,1)
    const b=cuts[0]!
    assert.equal(b.hole,(b.size*.704)**2)
    assert.equal(b.inverse,-1/(.79*reach))
    if(city===coast)assert.ok(b.size>8&&b.size<46)
    else assert.ok(b.size>100&&b.size<105)
  }
  const m=impactBed(ground,{...bands[0],type:'meteor',radius:108})!
  assert.equal(m.size,.37*108)
  assert.ok(m.inverse>0)
  assert.equal(impactBed(ground,{...bands[0],type:'shatter'}),undefined)
})

test('thermal dust can reach the coast without adding an invisible floor in water',()=>{
  const water={waterAt:()=>true},b=impactBed(water,bands[0])!
  assert.equal(b.size,0)
  assert.equal(b.hole,0)
  assert.ok(b.inverse<0)
  const spot={...b,x:0,z:0,seed:91}
  const ray=new Ray(new Vector3(0,25,0),new Vector3(0,-1,0))
  assert.equal(surfaceHeight(spot,0,0),undefined)
  assert.equal(terrainRay([spot],ray,100),undefined)
  assert.equal(impactBed(water,{...bands[0],type:'meteor'}),undefined)
})

test('street furniture takes just one impulse per front including band boundaries',()=>{
  for(const x of [0,17,185,bands[8].radius,609,reach,675]){
    const site:Site={x,z:0,yaw:0,kind:'tree',seed:100,phase:0,width:1,height:1,curbYaw:0,park:false,street:'road'}
    const events=bands.filter(h=>impact(site,h,0)>0)
    assert.equal(events.length,Number(x<reach))
    assert.equal(bands.filter(h=>burned(site,h)).length,Number(x<reach*Math.sqrt(.45)))
    assert.equal(bands.reduce((v,h)=>impact(site,h,v),0),
      impact(site,{...bands[0],radius:reach},0))
    assert.equal(impact(site,{...bands.at(-1)!,type:'shatter',innerRadius:0},0),0)
  }
})

test('scorched shrubs and pressure match a single full disk and reset together',()=>{
  const stepped=new Disturbance(790),once=new Disturbance(790)
  for(const h of bands)stepped.hit(h)
  once.hit({...bands[0],radius:reach})
  assert.deepEqual(stepped.pressure,once.pressure)
  assert.deepEqual(stepped.soot,once.soot)
  assert.ok(stepped.soot[stepped.id(0,0)]>0)
  assert.equal(stepped.soot[stepped.id(705,0)],0)
  stepped.reset()
  assert.ok(!stepped.pressure.some(Boolean)&&!stepped.soot.some(Boolean))
})
