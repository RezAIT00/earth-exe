import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import fs from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'

const [folder='walkthrough',mode='desktop',url='http://127.0.0.1:5184/']=process.argv.slice(2)
const touch=mode==='touch'
const browser=await chromium.launch({channel:'chromium',headless:true,args:[
  '--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--enable-webgl','--disable-background-timer-throttling',
  '--disable-renderer-backgrounding','--autoplay-policy=no-user-gesture-required'
]})
const page=await browser.newPage({viewport:touch?{width:844,height:390}:{width:1536,height:864},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1})
const path='artifacts/'+folder+'-'+mode
fs.mkdirSync(path,{recursive:true})
const issues=[]
page.on('pageerror',e=>issues.push(e.message))
page.on('console',e=>{if(e.type()==='error'||/texture units|INVALID_OPERATION|GL_INVALID|framebuffer is incomplete/i.test(e.text()))issues.push(e.text().slice(0,480))})
page.on('response',r=>{if(r.status()>=400)issues.push([r.status(),r.url()])})
const press=async selector=>{
  const button=page.locator(selector).first()
  if(touch)await button.tap({timeout:11000})
  else await button.click({timeout:11000})
}
const action=id=>press('[data-act="'+id+'"]')
const command=(id,k)=>touch?action(id):page.keyboard.press(k)
const stats=()=>page.evaluate(()=>{
  const w=window.earth?.world
  if(w)return {pos:w.camera.position.toArray(),fov:w.camera.fov,low:w.walk.lowView,mode:w.frame.mode,
    sim:w.frame.time,tier:w.ctx.tier,quality:window.earth?.budget?.factor,log:w.actionLog.length}
  return {}
})
const capture=async name=>{
  await wait(260)
  const data=await stats()
  console.log(name,JSON.stringify(data))
  await page.screenshot({path:path+'/'+name+'.png',scale:'css',timeout:18000})
  return data
}
async function accessible(){
  const lost=await page.evaluate(()=>[...document.querySelectorAll('.hud button:not([hidden])')]
    .filter(b=>!b.disabled&&b.offsetWidth&&b.offsetHeight&&getComputedStyle(b).visibility!=='hidden')
    .filter(b=>{
      const box=b.getBoundingClientRect()
      return !b.contains(document.elementFromPoint(box.x+box.width*.5,box.y+box.height*.5))
    }).map(b=>b.dataset.act+': '+b.getAttribute('aria-label')))
  if(lost.length)issues.push('unreachable controls '+lost.join(', '))
}

try{
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#startup[hidden]',{state:'attached',timeout:30000})
  await page.evaluate(()=>document.fonts.ready)
  await press('[data-city="evanston"]')
  await action('enter')
  await page.waitForSelector('.time-rail [data-act=trail]',{timeout:60000})
  await capture('01')
  await accessible()
  await command('trail','j')
  await page.waitForSelector('.hud.street')
  await wait(640)
  const a=await capture('02')
  if(a.pos){
    assert.ok(Math.abs(a.fov-64)<.01)
    assert.ok(Math.abs(a.pos[0]-404.8)<.1&&Math.abs(a.pos[2]-196)<.1)
  }
  await accessible()
  await command('zoom','z')
  await wait(790)
  const b=await capture('03')
  if(b.fov)assert.ok(b.fov<36&&b.fov>33)
  await command('kneel','c')
  await wait(850)
  const c=await capture('04')
  if(c.pos){
    assert.equal(c.low,true)
    assert.ok(Math.abs(a.pos[1]-c.pos[1]-.61)<.054)
  }
  await command('zoom','z')
  await wait(740)
  const d=await capture('05')
  if(d.fov)assert.ok(d.fov>20&&d.fov<22)
  await action('zoom')
  await action('kneel')
  if(touch){
    for(const [width,height] of [[568,320],[667,375],[915,412],[1024,768]]){
      await page.setViewportSize({width,height})
      await wait(300)
      await capture('size-'+width)
      await accessible()
    }
    await page.setViewportSize({width:844,height:390})
  }else{
    await wait(650)
    await page.mouse.move(710,464)
    await page.mouse.wheel(0,-510)
    await wait(630)
    const e=await stats()
    if(e.fov)assert.ok(e.fov<55)
    await page.keyboard.down('w')
    await wait(870)
    await page.keyboard.up('w')
  }
  await action('view')
  await page.waitForSelector('.hud:not(.street)')
  const f=await capture('06')
  if(f.mode)assert.equal(f.mode,'orbit')
  await action('settings')
  await press('dialog [data-act=trail]')
  await wait(510)
  const g=await capture('07')
  if(g.fov){
    assert.equal(g.fov,64)
    assert.equal(g.log,0)
    assert.equal(g.low,false)
  }
  await action('view')
  await action('leave')
  await page.waitForSelector('[data-act=enter]',{timeout:18000})
  assert.deepEqual(issues,[])
} catch(e) {
  await capture('error').catch(()=>{})
  throw e
} finally {
  console.log('issues',issues)
  await browser.close()
}
