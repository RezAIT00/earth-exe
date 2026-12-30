import { performance } from 'node:perf_hooks'
import { strict as assert } from 'node:assert'
import { fixture } from './fixture'
import { Traffic } from '../../src/systems/traffic/simulation'
import create from '../../src/systems/traffic'
import type { InstancedMesh } from 'three'

const districts=process.argv.slice(2)
for (const city of districts.length?districts:['nyc','chicago','sf']) {
  const {ctx}=fixture(city)
  const start=performance.now()
  const sim=new Traffic(ctx)
  const loadMs=performance.now()-start
  let samples=0,inside=0,wet=0,close=0,observations=0,steps=0
  const pairs=new Set<number>()
  for (let k=0;k<1800;k++) {
    const begin=performance.now()
    sim.step(1/60)
    steps+=performance.now()-begin
    if (k%60!==0) continue
    const cells=new Map<number,number[]>()
    for (const c of sim.cars) {
      if (!c.lane.bridge && !(c.s>c.lane.length && c.next?.bridge) && ctx.city.waterAt(c.x,c.z)) wet++
      if (ctx.city.at(c.x,c.z,c.y)) inside++
      const x=Math.floor(c.x/2),z=Math.floor(c.z/2)
      for(let a=x-1;a<=x+1;a++) for(let b=z-1;b<=z+1;b++) {
        const group=cells.get(a+b*65536)
        if (!group) continue
        for (const i of group) {
          const o=sim.cars[i]
          if (Math.hypot(c.x-o.x,c.z-o.z)<1.8) {
            close++
            pairs.add(i*10000+c.id)
          }
        }
      }
      const key=x+z*65536,group=cells.get(key)??[]
      group.push(c.id)
      cells.set(key,group)
      observations++
      if(c.speed>0.1)samples++
    }
  }
  const sys=create(ctx)
  const list=ctx.root.children[0].children as InstancedMesh[]
  const visible=list.filter(m=>m.count>0)
  const rendering={
    calls:visible.length,
    cars:visible.reduce((n,m)=>n+(m.name==='Traffic contact'?0:m.count),0),
    triangles:visible.reduce((n,m)=>n+m.count*m.geometry.index!.count/3,0)
  }
  sys.dispose()
  console.log(JSON.stringify({city,loadMs:Math.round(loadMs),lanes:sim.lanes.length,cars:sim.cars.length,
    stepMs:Number((steps/1800).toFixed(3)),movingPct:Number((samples/observations*100).toFixed(2)),
    inside,wet,close,distinctPairs:pairs.size,observations,rendering}))
  assert.ok(sim.cars.length>=900 && sim.cars.length<=2500)
  assert.equal(inside,0)
  assert.equal(wet,0)
  assert.ok(samples/observations>0.5 && close/observations<0.005)
}
