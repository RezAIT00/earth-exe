// In-game comparison. The old camera positions are kept here, so the building
// shaders can be checked independently from changes in first impressions.
import fs from 'node:fs'
import {strict as assert} from 'node:assert'
import {chromium} from 'playwright'
const original={"evanston":{"x":129,"z":-264,"height":8,"yaw":-1.25,"pitch":0.31,"distance":210},"g1880252":{"x":307,"z":-51,"height":87,"yaw":-1.37,"pitch":0.153,"distance":557},"g2643743":{"x":447,"z":282,"height":34,"yaw":0.758,"pitch":0.143,"distance":223},"g1850147":{"x":33,"z":-65,"height":110,"yaw":-1.224,"pitch":0.195,"distance":527},"g1796236":{"x":10,"z":-234,"height":275,"yaw":-1.292,"pitch":0.168,"distance":1468},"g2988507":{"x":36.5,"z":-29,"height":134,"yaw":-1.22,"pitch":0.169,"distance":655},"g292223":{"x":-85,"z":-24.3,"height":391,"yaw":1.24,"pitch":0.117,"distance":1512},"nyc":{"x":-100,"z":-100,"height":150,"yaw":0.3,"pitch":0.25,"distance":985},"chicago":{"x":-48,"z":0,"height":125,"yaw":1.84,"pitch":0.34,"distance":1150},"sf":{"x":0,"z":0,"height":147,"yaw":0.1,"pitch":0.245,"distance":1005}}
const [tag='clarity',...cities]=process.argv.slice(2)
const {W=1440,H=900,TOUCH,PROFILE,POSES='',LOCK='',VARIANTS='',DPR}=process.env
const dest='artifacts/'+tag
if(!/^[\w-]+$/.test(tag))throw Error('Bad tag')
fs.mkdirSync(dest,{recursive:true})
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--enable-webgl','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
const data=[]
try{
 for(const city of (cities.length?cities:['nyc'])){
  const p=await browser.newPage({viewport:{width:+W,height:+H},deviceScaleFactor:+DPR||(TOUCH?2:1),isMobile:!!TOUCH,hasTouch:!!TOUCH,serviceWorkers:'block'})
  const errors=[]
  p.on('console',m=>{if(m.type()==='error'||/INVALID_|shader error|context lost/i.test(m.text())){errors.push(m.text().slice(0,770));console.log(errors.at(-1))}})
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
  if(VARIANTS)await (await import('../artifacts/'+VARIANTS+'.mjs')).default(p,city)
  const press=async selector=>p.locator(selector)[TOUCH?'tap':'click']({timeout:20000})
  await p.goto('http://127.0.0.1:5184/',{waitUntil:'domcontentloaded'})
  await p.waitForSelector('#startup[hidden]',{state:'attached',timeout:35000})
  await p.evaluate(()=>document.fonts.ready)
  const isExtra=/^g\d+$/.test(city)
  const query=process.env.FIND?JSON.parse(process.env.FIND)[city]:undefined
  if(query){
    await p.locator('#search').fill(query)
    await p.waitForSelector('#match-0')
    if(TOUCH)await press('#match-0')
    else await p.locator('#search').press('Enter')
    await press('[data-act=enter]')
  }else{
    await press(isExtra?'[data-act=skylines]':'[data-city="'+city+'"]')
    await press(isExtra?'[data-act=skyline][data-city="'+city+'"]':'[data-act=enter]')
  }
  await p.waitForSelector('.power-tray',{timeout:90000})
  await p.evaluate(({lock,city})=>{
    const b=earth.budget,w=earth.world
    if(w.city.map.id!==city)throw Error('Mismatch')
    if(lock){b.factor=+lock;b.next=Number.MAX_VALUE;dispatchEvent(new Event('resize'))}
  },{lock:LOCK,city})
  const capture=async (name,frames=18)=>{
    const row=await p.evaluate(async n=>{
      const w=earth.world,b=earth.budget,canvas=w.ctx.renderer.domElement
      const values=[]
      for(let i=0;i<=n;i++)values.push(await new Promise(requestAnimationFrame))
      const dt=values.slice(1).map((t,i)=>t-values[i]).sort((a,b)=>a-b)
      return {time:w.frame.time,day:w.frame.daylight,pose:w.rig.current,eye:w.camera.position.toArray(),tier:w.ctx.tier,factor:b.factor,
        canvas:[canvas.width,canvas.height],last:b.last,fps:1000*n/(values[n]-values[0]),ms50:dt[n>>1],ms95:dt[Math.floor(n*.95)]}
    },frames)
    data.push({city,name,...row})
    await p.screenshot({path:dest+'/'+city+'-'+name+'.png',scale:'css',timeout:35000})
    console.log([city,name,row.canvas.join('x'),row.factor.toFixed(3),row.fps.toFixed(1),row.ms50.toFixed(1),row.ms95.toFixed(1)].join(' '))
    fs.writeFileSync(dest+'/frames.json',JSON.stringify(data,null,2))
  }
  await capture('open',13)
  if(query){
    const result=await p.evaluate(()=>{
      const {place,world}=earth
      return {title:place.view?.title,expected:place.view?.pose,pose:world.rig.current}
    })
    assert.ok(result.expected,query)
    assert.deepEqual(result.pose,result.expected,query)
    assert.equal(await p.locator('.location small').textContent(),result.title)
  }
  if(process.env.GRID){
    const stages=JSON.parse(process.env.GRID)
    const rescale=async (scene,output)=>p.evaluate(async ([scene,output])=>{
      const {budget:b,world:w}=earth
      const c=w.ctx.renderer.domElement
      b.next=Number.MAX_VALUE;b.factor=scene
      b.change(c.clientWidth,c.clientHeight,output)
      w.resize(c.clientWidth,c.clientHeight,scene,output)
      for(let i=0;i<24;i++)await new Promise(requestAnimationFrame)
      return w.post.temporal
    },[scene,output])
    for(const [label,scene,output] of stages){
      assert.equal(await rescale(scene,output),true)
      await capture(label,Number(process.env.FRAMES||93))
    }
  }
  if(PROFILE)for(let i=0;i<Number(PROFILE);i++)await capture('steady-'+i,100)
  const poses=POSES?JSON.parse(POSES)[city]:[original[city]]
  for(let i=0;i<(poses?.length??0);i++){
    await p.evaluate(pose=>{
      const w=earth.world
      if(Array.isArray(pose))w.rig.lookAt(...pose,true)
      else w.rig.setPose(pose)
      w.rig.rise=0
    },poses[i])
    await capture('ref'+i)
  }
  assert.deepEqual(errors,[])
  await p.close()
 }
}finally{await browser.close()}
