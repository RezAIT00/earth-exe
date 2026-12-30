import {test} from 'node:test'
import assert from 'node:assert/strict'
import {skylineCities} from '../../src/core/catalog'
import {sceneFor,cueTick,lastTick,scenePose} from '../../src/core/scenes'
import {Playback,record} from '../../src/core/replay'
import {powers} from '../../src/core/disasters'
import type {City} from '../../src/core/types'
import {existsSync} from 'node:fs'

test('every skyline card leads to a named shot with an in-bounds trigger and matching local gameplay image',()=>{
  assert.equal(sceneFor('nyc'),undefined)
  assert.equal(sceneFor('unknown'),undefined)
  const types=new Set()
  for(const {id,name,radius} of skylineCities){
    const s=sceneFor(id)!
    assert.equal(s.map,id)
    assert.equal(s.place,name)
    assert.ok(existsSync('public/ui/'+s.map+'-scene.webp'))
    assert.ok(s.day>=0&&s.day<=1)
    assert.ok(powers.includes(s.trigger.power))
    types.add(s.trigger.power)
    assert.ok(s.trigger.strength>=.5&&s.trigger.strength<=1.6)
    const [x,y,z]=s.trigger.spot
    assert.ok(Math.max(Math.abs(x),Math.abs(z))<radius&&y>=0)
    assert.ok(cueTick(s)>=0&&cueTick(s)<lastTick(s))
    assert.equal(cueTick(s)%2,0)
    for(const path of [s.from,s.to]){
      assert.equal(path.length,6)
      assert.ok(path.every(Number.isFinite))
      assert.ok(path[3]>0&&Math.abs(path[4])<Math.PI/2)
    }
  }
  assert.equal(types.size,skylineCities.length)
})

for(const {id,name} of skylineCities)test(name+' preserves the approach, holds on pause and allows a stable reduced-motion view',()=>{
  const q=sceneFor(id)!,tick=cueTick(q),city={} as City
  const [x,y,z]=q.trigger.spot
  const record1={...record({tick,x,y,z,type:q.trigger.power,strength:q.trigger.strength,seed:421,dx:1,dz:0},
    {x:3,y:1,z:198}),scene:q}
  const p=new Playback([record1],true)
  assert.equal(p.actions[0].tick,tick)
  assert.equal(p.end,lastTick(q))
  const first=p.pose(city,0,false)!
  const toArray=(v:typeof first)=>[v.x,v.height,v.z,v.distance,v.pitch,v.yaw]
  assert.deepEqual(toArray(first),q.from)
  for(let i=0;i<p.end/2;i+=7){
    const during=p.pose(city,(i+1)*2,false)!
    assert.deepEqual(toArray(during),q.from.map((v,k)=>v+(q.to[k]-v)*(i/(p.end/2))))
    assert.deepEqual(p.pose(city,(i+1)*2,false),during)
  }
  assert.deepEqual(p.pose(city,p.end,true),first)
  p.follow=false
  assert.equal(p.pose(city,49,false),undefined)
  p.follow=true
  assert.deepEqual(p.pose(city,102,false),scenePose(q,102,false))
  const second={...record1,tick:p.end+177,seed:422,scene:undefined}
  const regular=new Playback([record1,second],true)
  assert.equal(regular.scene,undefined)
  assert.equal(regular.actions[0].tick,0)
  assert.equal(regular.actions[1].tick,second.tick-tick)
})
