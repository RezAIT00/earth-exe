// Integration and draw-call check against Earth.exe's actual world and traffic.
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
const dir='artifacts/coachwork'
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({channel:'chromium',headless:true,args:[
  '--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--enable-webgl',
  '--disable-background-timer-throttling','--disable-renderer-backgrounding',
]})
const page=await browser.newPage({viewport:{width:+process.env.W||1280,height:+process.env.H||720},deviceScaleFactor:1})
const errors=[]
page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'||m.text().startsWith('GL '))console.log(m.text().slice(0,3500)); if(m.type()==='error')errors.push(m.text())})
page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
const shots={
  taxi:['taxi',3.75,3.86,1.44], side:['taxi',4.86,.72,1.19], rear:['taxi',3.54,-4.17,1.53],
  wheel:['taxi',1.98,2.09,.546,0,.639,.355,1.46], sedan:['sedan',3.68,4.14,1.26],
  red:['sedan',3.46,4.44,1.18,1],suv:['suv',-3.98,3.99,1.38],patrol:['patrol',3.97,4.07,1.53],
  compact:['compact',3.51,-3.69,1.35],hatch:['compact',3.61,3.83,1.41],
  suvRear:['suv',3.8,-4.16,1.68],night:['taxi',3.75,3.86,1.44],
  cabin:['sedan',2.53,1.41,1.42,0,.34,1.1,.16],front:['sedan',1.13,4.17,.95,1,0,.68,1.5],
  street:['taxi',5.2,8.6,1.46],
  cabSun:['taxi',-4.15,4.27,1.37,3],carSun:['sedan',-3.71,4.77,1.38,5],
  high:['taxi',4.4,3.41,2.71,1],detail:['suv',-3.73,3.09,1.22,3],
  block:['sedan',7.4,4.61,1.32,3],district:['compact',3.87,3.97,1.29,2],
  turn:['taxi',3.85,4.55,1.22],wet:['taxi',3.75,3.86,1.44],damage:['taxi',3.75,3.86,1.44],
}
try {
  await page.goto('http://127.0.0.1:5184/tools/lab.html?m=nyc'+(process.env.DIRECT?'&direct=1':''),{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.ready===true,null,{timeout:90000})
  console.log('Loading',await page.evaluate(async()=>{
    const {Traffic}=await import('/src/systems/traffic/simulation.ts')
    const {default:coachwork}=await import('/src/systems/coachwork/index.ts')
    const sim=new Traffic(w.ctx)
    w.reset()
    w.frame.mode='street'
    w.frame.dt=w.frame.realDt=0
    const camera=w.camera,renderer=w.ctx.renderer
    camera.near=.15;camera.fov=42;camera.updateProjectionMatrix()
    const group=w.ctx.root.getObjectByName('Moving traffic')
    window.car=([kind,side,along,eye,choice=0,tx=0,ty=.84,tz=0],name)=>{
      const eligible=sim.cars.filter(c=>c.model===kind&&c.lane.width>7&&!c.lane.bridge&&Math.abs(c.x)<920&&Math.abs(c.z)<950&&c.lane.length>22)
      let c=eligible[choice]||sim.cars.find(v=>v.model===kind)
      if(name==='turn'){
        w.reset()
        w.frame.mode='street'
        sim.onEvent({kind:'ui',action:'reset'})
        c=undefined
        for(let i=0;i<360&&!c;i++){
          for(const system of w.systems)system.step?.(1/60)
          sim.step(1/60)
          w.frame.time+=1/60
          if(i>=120)c=sim.cars.find(v=>v.model===kind&&v.lane.width>8&&!v.lane.bridge&&
            Math.abs(v.steer)>.31&&Math.abs(v.roll)>.008&&Math.hypot(v.x,v.z)<1100)
        }
        if(!c)throw Error('No turning cab for the suspension check')
        side*=Math.sign(c.steer)
      }
      if(name==='wet'){
        w.emit({kind:'hit',hit:{type:'lightning',x:-920,y:24,z:-980,energy:.02,radius:3,seed:450}})
        w.frame.time+=1.2
      }
      const {x,z,dx,dz}=c
      camera.position.set(x+side*dz+along*dx,eye,z-side*dx+along*dz)
      camera.lookAt(x+tx*dz+tz*dx,ty,z-tx*dx+tz*dz)
      camera.updateMatrixWorld()
      w.frame.daylight=name==='night'?.04:1
      if(name==='damage')w.emit({kind:'hit',hit:{x,y:.75,z,radius:5,type:'meteor',energy:1.7,seed:9734}})
      for(const s of w.systems)if(s!==w.walk)s.update?.(w.frame)
      renderer.info.reset()
      w.render()
      const result={id:c.id,color:c.color.getHexString(),calls:renderer.info.render.calls,tris:renderer.info.render.triangles,
        steer:c.steer,roll:c.roll,wheel:c.wheel,
        batches:group.children.filter(o=>o.visible&&o.geometry.name.startsWith('Coachwork')).map(o=>[o.geometry.name,o.count])}
      if(['turn','wet','damage'].includes(name)){
        w.reset()
        w.frame.mode='street'
        sim.onEvent({kind:'ui',action:'reset'})
      }
      return result
    }
    const start=performance.now()
    window.kit=w.systems.find(s=>s.isCoachwork)??coachwork(w.ctx)
    window.install=()=>coachwork(w.ctx)
    await kit.ready
    return [performance.now()-start,group.children.filter(o=>o.geometry.name.startsWith('Coachwork')).map(o=>o.geometry.name)]
  }))
  if(process.env.BENCH){
    const results=await page.evaluate(async(params)=>{
      // Hold the same camera and simulation tick for both passes. Draw only
      // the traffic group to isolate geometry and material cost. Read back
      // one pixel per block to include outstanding GPU work in the timing.
      const renderer=w.ctx.renderer, gl=renderer.getContext()
      const scene=new T.Scene()
      scene.environment=w.ctx.scene.environment
      scene.environmentIntensity=w.ctx.scene.environmentIntensity
      scene.fog=w.ctx.scene.fog
      w.ctx.root.traverse(node=>{
        if(node.isDirectionalLight||node.isHemisphereLight){
          const light=node.clone()
          light.castShadow=false
          scene.add(light)
        }
      })
      const group=w.ctx.root.getObjectByName('Moving traffic')
      window.car(params,'sedan')
      const parent=group.parent
      const pixel=new Uint8Array(4)
      const wait=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
      async function measure(){
        scene.add(group)
        renderer.info.reset()
        const render=()=>renderer.render(scene,w.camera)
        render()
        const {calls,triangles}=renderer.info.render
        const values=[]
        for(let j=0;j<9;j++){
          await new Promise(requestAnimationFrame)
          wait()
          const start=performance.now()
          for(let i=0;i<10;i++)render()
          wait()
          if(j>1)values.push((performance.now()-start)/10)
        }
        parent.add(group)
        values.sort((a,b)=>a-b)
        return {calls,triangles,medianMs:values[3],samples:values}
      }
      const batches=group.children.filter(o=>o.visible&&o.geometry.name.startsWith('Coachwork')).map(o=>[o.name,o.count])
      const upgraded=await measure()
      kit.dispose()
      const baseline=await measure()
      const start=performance.now()
      window.kit=window.install()
      await kit.ready
      const reloadMs=performance.now()-start
      if(!batches.length||upgraded.calls!==baseline.calls||upgraded.triangles===baseline.triangles)throw Error('Expected replacement of nearest LOD only')
      return {batches,baseline,upgraded,reloadMs}
    },shots.sedan)
    console.log('BENCH',results)
    writeFileSync(dir+'/benchmark.json',JSON.stringify(results,null,2))
  }
  const args=process.argv.slice(2)
  for(const name of args.length?args:Object.keys(shots)){
    const result=await page.evaluate(([params,name])=>window.car(params,name),[shots[name],name])
    console.log(name,JSON.stringify(result))
    await page.screenshot({path:dir+'/'+name+'.png',timeout:20000})
  }
  if(errors.length)throw Error('Rendering errors')
}finally{await browser.close()}
