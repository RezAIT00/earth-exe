import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as THREE from 'three'
import {prepareCity} from '../../src/core/city'
import type {Context,Frame,Hit,MapData} from '../../src/core/types'
import {canInstall,circuits,FountainControl,hardware,rings} from '../../src/systems/water/fountain-layout'
import {fountain} from '../../src/systems/water/fountain'
import {SEA} from '../../src/systems/water/surface'
import {prepareLandmarks} from '../../src/systems/landmarks/sites'
const map:MapData=JSON.parse(readFileSync('public/geo/g292223.json').toString())
prepareLandmarks(map)
const city=prepareCity(map)
const hit:Hit={type:'boulder',x:109,z:123,y:0,radius:7,energy:1,seed:999}
test('both Dubai layouts have seven supplies, with all nozzles entirely over the lake',()=>{
  assert.ok(canInstall(city))
  assert.ok(!canInstall({...city,map:{...map,id:'other'}}))
  assert.ok(!canInstall({...city,waterAt:()=>false}))
  for(const low of [true,false]){
    const ps=hardware(low)
    assert.equal(new Set(ps.map(p=>p.bank)).size,circuits)
    assert.equal(ps.length,low?154:301)
    for(const p of ps)for(let i=0;i<24;i++){
      const a=i*Math.PI/12
      assert.ok(city.waterAt(p.x+4.8*Math.cos(a),p.z+4.8*Math.sin(a)))
    }
  }
})

test('a local strike, a distant air burst and a passing shock front select only intersected circuits',()=>{
  const pumps=new FountainControl()
  pumps.strike({...hit,y:125},0)
  pumps.strike({...hit,type:'wave'},0)
  pumps.strike({...hit,type:'burn'},0)
  pumps.strike({...hit,type:'hail'},0)
  assert.ok(pumps.broken.every(x=>!x))
  pumps.strike(hit,2.34)
  assert.deepEqual([...pumps.broken],[0,0,0,1,0,0,0])
  pumps.strike({...hit,radius:227,innerRadius:195},3)
  assert.deepEqual([...pumps.broken],[0,0,0,1,0,0,0])
  pumps.strike({...hit,type:'atomic',radius:300},4.17)
  assert.ok(pumps.broken.every(Boolean))
  assert.equal(pumps.since[3],2.34)
  assert.equal(pumps.since[1],4.17)
  pumps.reset()
  assert.ok(pumps.broken.every(x=>!x))
  assert.ok(pumps.until.every(x=>x<0))
})

test('submersion releases the check valves after the surge, while damage outlasts the wave',()=>{
  const pumps=new FountainControl()
  pumps.step(1,()=>1)
  assert.ok(pumps.overtopped.every(x=>!x))
  pumps.step(1.52,(x)=>x<0?3:0)
  assert.equal(pumps.overtopped[0],1)
  assert.equal(pumps.overtopped[3],0)
  pumps.step(2,()=>2)
  assert.ok(pumps.overtopped.every(Boolean))
  pumps.strike(hit,2.5)
  pumps.step(3,()=>.47)
  assert.ok(pumps.until.every(x=>x>200))
  pumps.step(4,()=>0)
  assert.equal(pumps.until[0],4.47)
  assert.ok(pumps.until[3]>1000)
  assert.equal(pumps.since[0],1.52)
})

test('each arc loses lamp pressure first, leaves a wash, then settles independently',()=>{
  for(const low of [true,false]){
    const frame={time:4,disasters:[]} as unknown as Frame
    const show=fountain({city,frame} as Context,low,()=>0)!
    const jets=show.mesh(show.uniforms)
    const valves=show.uniforms.valves.value
    for(const i of [5,6]){
      const path=hardware().filter(p=>p.bank===i),{x,z}=path[path.length>>1]
      frame.time=4
      show.onEvent({kind:'hit',hit:{...hit,x,z,radius:2}})
      frame.time=4.5
      show.update(frame)
      assert.equal(valves[i].z,0)
      assert.ok(valves[i].w>0&&valves[i].w<1)
      assert.ok(valves.every((v,j)=>i===j||(v.z===1&&v.w===1)))
      frame.time=6.5
      show.update(frame)
      assert.equal(valves[i].w,0)
      show.onEvent({kind:'ui',action:'reset'})
      show.update(frame)
      assert.ok(valves.every(v=>v.z===1&&v.w===1))
    }
    jets.geometry.dispose()
    jets.material.dispose()
  }
})

test('one draw per tier shares pump state with the basin, records cut time and reopens on reset',()=>{
  const frame={time:2,disasters:[]} as unknown as Frame
  for(const small of [true,false]){
    const show=fountain({city,frame} as Context,small,()=>0)!
    const jets=show.mesh(show.uniforms)
    assert.equal(jets.geometry.instanceCount,small?5236:19565)
    assert.equal(jets.material.uniforms.pools.value.length,rings.length)
    assert.equal(jets.userData.harborReflection,!small)
    const v=jets.material.uniforms.valves.value[3]
    frame.time=2
    show.onEvent({kind:'hit',hit})
    frame.time=3
    show.update(frame)
    assert.equal(v.x,2)
    assert.equal(v.z,0)
    const last=v.clone()
    show.step();show.update(frame)
    assert.ok(v.equals(last))
    show.onEvent({kind:'ui',action:'reset'})
    frame.time=0
    show.update(frame)
    assert.equal(v.z,1)
    assert.ok(v.y<0)
    show.onEvent({kind:'plunge',x:108,y:SEA,z:122,tick:84,force:.55,size:55,seed:769})
    assert.deepEqual([...show.bank.broken],[0,0,0,1,0,0,0])
    assert.ok(jets.material.vertexShader.includes(String(SEA)))
    jets.geometry.dispose()
    jets.material.dispose()
  }
})
