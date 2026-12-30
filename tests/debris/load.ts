// CPU-only repeatable diagnostic. Deliberately keep timings out of unit tests.
import type { InstancedMesh } from 'three'
import type { SimEvent } from '../../src/core/types'
import { setup } from './fixture'

for (const tier of ['high','low'] as const) {
  const {ctx,group,mesh,advance,event,send,system,s,b} = setup(tier)
  s.phase='settled'
  b.collapsed=true
  s.matrix.makeTranslation(0,-s.y0+.12,0)
  const hit: SimEvent = {kind:'hit',hit:{x:0,y:.2,z:-11,seed:46,radius:60,energy:1.25,type:'meteor'}}
  const events = [hit,event('glass'),event('break'),event('settle')]
  ctx.frame.disasters.push({
    type:'tornado', x:35,y:0,z:0,dx:1,dz:0, seed:5,ox:0,oz:0,radius:140,age:1,strength:1,duration:18,id:0,
  })
  for (const count of [2400,0]) {
    const durations: number[] = []
    let triangles = 0, glass = 0
    for (let i=0; i<360; i++) {
      const t = performance.now()
      for (let j=0; j<count; j++) send(events[j%4])
      advance(1)
      if (i>=60) durations.push(performance.now()-t)
      glass = Math.max(glass,mesh('splinter').count+mesh('pane').count)
      const total = group.children.reduce((n,child) => {
        const m = child as InstancedMesh, g = m.geometry
        return n + m.count*(g.index?.count ?? g.attributes.position.count)/3
      },0)
      triangles = Math.max(triangles,total)
    }
    durations.sort((a,b)=>a-b)
    console.log({tier, eventsPerStep:count, glass, triangles,
      medianMs:durations[150].toFixed(3), p95ms:durations[285].toFixed(3)})
  }
  system.dispose()

  // A second district exercises full support buffers and repeated culling.
  const city=setup(tier,false,17)
  for(const b of city.ctx.city.buildings) {
    b.collapsed=true
    for(const s of b.sections) {
      s.phase='settled'
      s.matrix.makeScale(1,.21,1).setPosition(0,.12,0)
      city.send({kind:'settle',x:b.x,z:b.z,y:s.y0*.21+.12,s,b,force:1.2,seed:3403+s.id})
    }
    city.draw()
  }
  const costs:number[]=[]
  let max=0
  for(let tick=0;tick<240;tick++) {
    const a=tick*.042
    city.ctx.camera.position.set(Math.sin(a)*122,16+36*(1+Math.sin(a)),Math.cos(a)*122)
    city.ctx.camera.lookAt(0,0,0)
    const t=performance.now()
    city.draw()
    costs.push(performance.now()-t)
    max=Math.max(max,city.mesh('strata').count)
  }
  costs.sort((a,b)=>a-b)
  console.log({tier,sections:city.ctx.city.sections.length,max,
    cameraMedianMs:costs[120].toFixed(3),cameraP95ms:costs[228].toFixed(3)})
  city.system.dispose()
}
