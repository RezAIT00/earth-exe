/** Single-browser integrated camera bookmarks for the vehicle department. */
import { spawnSync } from 'node:child_process'
const [out='look',...names]=process.argv.slice(2)
const bookmarks={
  taxi:"carPhoto('taxi',3.75,3.86,1.44)",
  side:"carPhoto('taxi',4.86,0.72,1.19)",
  back:"carPhoto('taxi',3.54,-4.17,1.53)",
  wheel:"carPhoto('taxi',1.98,2.09,0.546,0,0.639,0.355,1.46)",
  mid:"carPhoto('taxi',5.5,14,1.65)",
  block:"carPhoto('taxi',1.96,42,2.2)",
  sedan:"carPhoto('sedan',3.68,4.14,1.26)",
  red:"carPhoto('sedan',3.46,4.44,1.18,1)",
  suv:"carPhoto('suv',-3.98,3.99,1.38)",
  patrol:"carPhoto('patrol',3.97,4.07,1.53)",
  compact:"carPhoto('compact',3.51,-3.69,1.35)",
  truck:"carPhoto('truck',5.7,6.44,1.71)",
  ambulance:"carPhoto('ambulance',5.7,6.44,1.71)",
  bus:"carPhoto('bus',-6.92,9.3,1.85)",
  damaged:"carPhoto('taxi',3.75,3.86,1.44,0,0,0.8,0,true)",
  wet:"w.emit({kind:'hit',hit:{type:'lightning',x:-920,y:24,z:-980,energy:.02,radius:3,seed:450}});w.frame.time+=1.2;carPhoto('taxi',3.75,3.86,1.44)",
  turn:"takeTurn()",
  night:"w.frame.daylight=0.04;carPhoto('taxi',3.75,3.86,1.44)",
  street:"w.street();draw(.08)"
}
const init=`(async()=>{
  const {Traffic}=await import('/src/systems/traffic/simulation.ts')
  const sim=new Traffic(w.ctx),cars=sim.cars
  const group=w.ctx.root.getObjectByName('Moving traffic')
  const batches=()=>console.log('Traffic',group.children.filter(o=>o.visible).map(o=>[o.name,o.count,o.count*o.geometry.index.count/3].join(' ')).join(' | '))
  batches()
  w.reset()
  w.frame.mode='street'
  w.frame.dt=w.frame.realDt=0
  const camera=w.camera
  camera.near=.15
  camera.fov=42
  camera.updateProjectionMatrix()
  window.takeTurn=()=>{
    w.reset()
    w.frame.mode='street'
    w.frame.daylight=1
    sim.onEvent({kind:'ui',action:'reset'})
    let car
    for(let i=0;i<360 && !car;i++){
      for (const system of w.systems)system.step?.(1/60)
      sim.step(1/60)
      w.frame.time+=1/60
      if(i<120)continue
      car=cars.find(c=>c.model==='taxi' && c.lane.width>8 && !c.lane.bridge && Math.abs(c.steer)>.31 &&
        Math.abs(c.roll)>.008 && c.x*c.x+c.z*c.z<1100*1100)
    }
    if(!car) throw Error('No suitable turn')
    console.log('ride',car.yaw,car.steer,car.pitch,car.roll)
    carPhoto(car.model,Math.sign(car.steer)*3.6,4.55,1.17,0,0,.79,0,false,car)
  }
  window.carPhoto=(kind,side,along,eye,choice=0,targetX=0,targetY=0.84,targetZ=0,damaged=false,fixed)=>{
    const eligible=cars.filter(c=>c.model===kind && c.lane.width>7 && !c.lane.bridge && Math.abs(c.x)<920 && Math.abs(c.z)<950 && c.lane.length>22)
    const car=fixed||eligible[choice]||cars.find(c=>c.model===kind)
    const {x,z,dx,dz}=car
    console.log('tracking',kind,car.id,x,z,dx,dz,car.color.getHexString(),car.lane.width)
    camera.position.set(x+side*dz+along*dx,eye,z-side*dx+along*dz)
    camera.lookAt(x+targetX*dz+targetZ*dx,targetY,z-targetX*dx+targetZ*dz)
    camera.updateMatrixWorld()
    if(damaged) w.emit({kind:'hit',hit:{x,y:0.75,z,radius:5,type:'meteor',energy:1.7,seed:9734}})
    w.ctx.renderer.info.reset()
    for(const s of w.systems) if(s!==w.walk)s.update?.(w.frame)
    w.render()
    batches()
  }
})()`
const take=names.length?names:['taxi','side','back','wheel','mid','sedan','suv','truck','bus']
const args=take.map((n,i)=>n+'::'+(i?'':'(async()=>{await '+init+';')+(bookmarks[n]||'carPhoto('+n+')')+(i?'': '})()'))
const p=spawnSync(process.execPath,['tools/photo.mjs','traffic/'+out,'m=nyc'+(process.env.LOW?'&low=1':''),...args],{
  stdio:'inherit',env:{...process.env,W:process.env.W||'1104',H:process.env.H||'621'}
})
process.exitCode=p.status??1
