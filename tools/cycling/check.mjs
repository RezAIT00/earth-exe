import {spawnSync} from 'node:child_process'

// Run via the existing local Vite lab. Require the actual world integration.
const low=process.argv.includes('--low')
const first=`(async()=>{
  if(w.ctx.city.map.id!=='evanston')throw Error('wrong district')
  window.bikes=w.ctx.root.getObjectByName('Cycling')
  console.log('cycling wired',!!bikes)
  if(!bikes)throw Error('cycling not registered')
  const start=performance.now()
  while(!bikes.getObjectByName('cycling/commuters')&&performance.now()-start<3000)await new Promise(r=>setTimeout(r,60))
  window.shot=(x,y,z,a,b,c,step=0)=>{
    w.street(x,z,[a,c])
    w.update(step,!step)
    w.camera.position.set(x,y,z)
    w.camera.lookAt(a,b,c)
    w.camera.updateMatrixWorld()
    w.ctx.renderer.info.reset()
    w.render()
    const calls=bikes.children.reduce((total,m)=>total+(m.visible&&m.count?1+Number(m.castShadow):0),0)
    if(calls>=6)throw Error('cycling draw budget')
    console.log('Bikes',JSON.stringify(bikes.children.map(m=>[m.name,m.count,m.geometry.index.count/3,Array.from(m.instanceMatrix.array.slice(12,15))])))
  }
  shot(-17.61,1.14,-500.2,-18.71,.75,-503,.065)
  window.parked=()=>Array.from(bikes.getObjectByName('cycling/near').instanceMatrix.array.slice(0,16))
  window.original=parked()
})()`
const steps=['pair::'+first,
  'basket::shot(-18.52,.855,-500.98,-18.92,.75,-502.7)',
  'lock::shot(-19.41,1.05,-501.99,-19.0,.774,-502.7)',
  'bars::shot(-17.21,1.34,-505.41,-18.69,.794,-503.3)',
  'single::shot(-21.03,1.08,-411.48,-19.97,.702,-413.4)',
  'avenue::shot(-52.6,1.82,-442.1,-91,1.1,-435)',
  `rider::window.follow=(dx,y,dz,h)=>{let m=bikes.getObjectByName('cycling/commuters');if(!m.count)throw Error('missing cyclist');let a=m.instanceMatrix.array;shot(a[12]+dx,y,a[14]+dz,a[12],h,a[14])};follow(1.31,1.36,2.45,.97)`,
  'side::follow(-.21,1.13,2.43,.91)',
  'hands::follow(.82,1.52,1.17,1.263)',
  'opposite::follow(-.4,1.41,-2.62,.97)']
if(!low)steps.push(
  'ride::advance(12,.028);follow(.11,1.24,2.47,.89)',
  'night::w.configure({day:0,post:true,muted:true,volume:0,motion:true,sensitivity:1,speed:1},true);shot(-17.61,1.14,-500.2,-18.71,.75,-503,.06)',
  `blast::w.configure({day:.97,post:true,muted:true,volume:0,motion:true,sensitivity:1,speed:1},true);window.strike={type:'quake',x:-21,z:-503,y:.1,radius:18,energy:.91,seed:54};w.emit({kind:'hit',hit:strike});advance(19,.05);shot(-16.5,1.57,-499.6,-18.19,.38,-503);if(parked().join()==original.join())throw Error('stationary after shock')`,
  `reset::w.reset();shot(-17.61,1.14,-500.2,-18.71,.75,-503,.065);if(parked().join()!=original.join())throw Error('reset failed')`)
const result=spawnSync(process.execPath,['tools/photo.mjs','cycling/'+(process.argv[2]||'review'),
  'm=evanston'+(low?'&low=1':''),...steps],{stdio:'inherit',env:{...process.env,W:'1180',H:'740'}})
process.exitCode=result.status??1
