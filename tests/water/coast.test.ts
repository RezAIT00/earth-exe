import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepareCity } from '../../src/core/city'
import { Director, FIXED } from '../../src/core/disasters'
import { incomingWave } from '../../src/core/coast'
import type { Context, MapData } from '../../src/core/types'

function waterfront(waterAt:(x:number,z:number)=>boolean) {
  return {waterAt,map:{radius:1450,id:'coast'} as MapData}
}
test('coastal waves come from actual open water even facing out to sea',()=>{
  const lakeshore=waterfront((x,z)=>x>270||Math.hypot(x+430,z)<63)
  for(let i=0;i<12;i++){
    const angle=i*Math.PI/6
    const c=incomingWave(lakeshore,0,0,Math.cos(angle),Math.sin(angle),530)
    assert.ok(c)
    assert.ok(c.dx<-.7)
    assert.ok(-c.upstream*c.dx>270)
    assert.ok(Math.abs(Math.hypot(c.dx,c.dz)-1)<1e-9)
    assert.deepEqual(c,incomingWave(lakeshore,0,0,Math.cos(angle),Math.sin(angle),530))
  }
})

test('inland and narrow pond targets keep the manual bearing and scripted surge distance',()=>{
  for(const map of [waterfront(()=>false),waterfront((x,z)=>Math.hypot(x+418,z)<47)]){
    assert.equal(incomingWave(map,0,0,1,0,530),undefined)
  }
})

test('a surge marked offshore favours a course toward the shore',()=>{
  const c=incomingWave(waterfront(x=>x>0),99,0,1,0,530)
  assert.ok(c&&c.dx<-.65)
})

test('all bundled waterfront strikes use sampled wet origins',()=>{
  for(const [id,x,z] of [['evanston',152,-272],['nyc',-477,-375],['chicago',0,0],['sf',0,0]] as const){
    const map=prepareCity(JSON.parse(readFileSync('public/geo/'+id+'.json','utf8')))
    const c=incomingWave(map,x,z,1,0,530)
    assert.ok(c,id)
    assert.ok(map.waterAt(x-c.upstream*c.dx,z-c.upstream*c.dz),id)
    if(id==='evanston')assert.ok(c.dx<-.6)
  }
})

test('logged offshore approach is continuous on the first tick and crosses the original mark on replay',()=>{
  const city=waterfront(x=>x>725)
  const c=incomingWave(city,0,0,1,0,530)
  assert.ok(c&&c.upstream>725)
  const ctx={city,frame:{disasters:[]},emit(){},hit(){}} as unknown as Context
  const director=new Director(ctx)
  const log={...director.plan('wave',0,0,0,1,0,1,0),...c}
  for(let i=0;i<2;i++){
    director.trigger(JSON.parse(JSON.stringify(log)))
    const d=director.active[0]
    assert.ok(city.waterAt(d.x,d.z))
    const {x,z}=d
    director.step()
    assert.ok(Math.abs(Math.hypot(d.x-x,d.z-z)-95*FIXED)<1e-8)
    const steps=Math.round(c.upstream/(95*FIXED))
    for(let k=1;k<steps;k++)director.step()
    assert.ok(Math.hypot(d.x,d.z)<95*FIXED)
    ctx.frame.disasters.length=0
  }
})
