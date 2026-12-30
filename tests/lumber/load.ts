// Run after the unit suite. Timings exclude rendering and upload costs.
import { setup } from './fixture'
import type { InstancedMesh } from 'three'

for(const tier of ['high','low'] as const){
  const a=setup(tier,'evanston',80)
  for(let i=0;i<a.homes.length;i++)a.settle(i)
  const events=a.homes.flatMap((_,i)=>[a.event('break',i),a.event('settle',i)])
  const capacity=a.group.children.reduce((total,child)=>{
    const m=child as InstancedMesh
    return total+m.instanceMatrix.count*(m.geometry.index?.count??m.geometry.attributes.position.count)/3
  },0)
  for(const storm of [true,false]){
    if(!storm)a.advance(450)
    const duration:number[]=[]
    let max=0
    for(let i=0;i<300;i++){
      const t=performance.now()
      if(storm)for(let j=0;j<2400;j++)a.send(events[j%events.length])
      a.advance(1)
      if(i>=50)duration.push(performance.now()-t)
      max=Math.max(max,a.group.children.reduce((total,child)=>{
        const m=child as InstancedMesh
        return total+m.count*(m.geometry.index?.count??m.geometry.attributes.position.count)/3
      },0))
    }
    duration.sort((a,b)=>a-b)
    console.log({tier,eventsPerStep:storm?2400:0,maxTriangles:max,capacity,
      medianMs:duration[125].toFixed(3),p95Ms:duration[237].toFixed(3)})
  }
  a.system.dispose()
}
