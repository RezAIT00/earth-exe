import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { Vector3 } from 'three'
import { compose, Playback, record } from '../../src/core/replay'
import { powers, effectRadius, type Action } from '../../src/core/disasters'
import type { City, Power } from '../../src/core/types'

const city={map:{radius:1600},at:()=>undefined,nearby:()=>[],buildings:[],waterAt:()=>false} as unknown as City
function action(type:Power,tick=82){
  const a:Action={tick,type,x:-2,z:26,y:39,dx:1,dz:0,strength:1,seed:990+tick}
  return record(a,new Vector3(-220,63,-43))
}

test('replay keeps every command, seed and inter-strike delay without mutating the action log',()=>{
  const log=[action('meteor'),action('wave',102),action('atomic',471)]
  const copy=structuredClone(log)
  const q=new Playback(log)
  assert.deepEqual(q.actions.map(a=>a.tick),[0,20,389])
  assert.equal(q.end,389+1200)
  assert.equal(q.pose(city,40,false),undefined)
  q.index=2
  assert.equal(q.current,1)
  q.follow=true
  const shot=q.pose(city,49,false)
  assert.ok(shot)
  assert.deepEqual(q.pose(city,49,false),shot)
  assert.deepEqual(log,copy)
  assert.notEqual(q.actions[0],log[0])
  assert.deepEqual(q.actions.map(a=>a.seed),log.map(a=>a.seed))
})

test('the shot holds across rapid taps, releases manually and rejoins the current action',()=>{
  const q=new Playback([action('ignite'),action('wave',92),action('meteor',107)],true)
  q.index=1;q.pose(city,1,false)
  q.index=2;q.pose(city,12,false)
  q.index=3;q.pose(city,36,false)
  assert.equal(q.current,0)
  q.pose(city,71,false)
  assert.equal(q.current,2)
  q.follow=false
  assert.equal(q.pose(city,90,false),undefined)
  q.follow=true
  assert.ok(q.pose(city,90,false))
  assert.equal(q.current,2)
})

test('every power has a finite stable camera at both strength limits and a fixed reduced motion pose',()=>{
  for(const type of powers)for(const strength of [.5,1.6]){
    const a={...action(type),strength}
    if(type==='wave')a.upstream=111
    const q=new Playback([a],true)
    q.index=1
    for(const elapsed of [0,1,45,92,99,151,270,511,1021,1200]){
      const pose=q.pose(city,elapsed,false)!
      assert.ok(Object.values(pose).every(Number.isFinite),type)
      assert.ok(pose.distance>2&&pose.pitch>0&&pose.pitch<1.54,type)
      assert.deepEqual(compose(a,elapsed,true,160),compose(a,0,true,160),type)
    }
  }
})

test('a replay looks into the actual broken window, first frame included',()=>{
  const a=action('shatter'),q=new Playback([a],true)
  q.index=1
  const center=new Vector3(-5,3.1,4)
  q.surface(a.seed,{center,normal:new Vector3(0,0,1),up:new Vector3(0,1,0),right:new Vector3(1,0,0),width:2.4,height:1.76,kind:'wall'})
  const p=q.pose(city,1,false)!
  assert.equal(p.x,center.x);assert.equal(p.z,center.z)
  assert.ok(Math.abs(p.height-center.y)<.22)
  assert.ok(p.distance<4.2&&Math.cos(p.yaw)>.9)
})

test('moving targets track the laser stop, tornado path, wave travel and rolling rock at the right tick',()=>{
  const spot=(type:Power,t:number)=>compose(action(type),t,false,0)
  assert.equal(spot('tornado',240).x,98)
  assert.equal(spot('wave',300).x,-2+475-effectRadius('wave',1)*.8)
  assert.equal(spot('laser',12).x,-2)
  assert.equal(spot('laser',320).x,spot('laser',720).x)
  assert.ok(spot('boulder',170).x>spot('boulder',84).x+100)
  assert.equal(spot('boulder',510).x,spot('boulder',920).x)
})

test('select a clear sightline once, even if intervening structures then disappear',()=>{
  let checks=0
  const cluttered={...city,at:()=>{checks++;return checks===1?{collapsed:false}:undefined}} as unknown as City
  const q=new Playback([action('lightning')],true)
  q.index=1
  const p=q.pose(cluttered,1,false)!
  assert.notEqual(p.yaw,compose(q.actions[0],1,false,0).yaw)
  const count=checks
  for(let tick=2;tick<90;tick++)q.pose(cluttered,tick,false)
  assert.equal(checks,count)
})
