import {chromium} from 'playwright'
import fs from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
const [name='flow',size='1440x900',mode='desktop',url='http://127.0.0.1:5184/']=process.argv.slice(2)
const mobile=mode==='touch',out='artifacts/'+name
fs.mkdirSync(out,{recursive:true})
const [width,height]=size.split('x').map(Number)
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--enable-webgl','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:mobile?2:1})
const log=[]
function note(...msg){const t=msg.join(' ');log.push(t);console.log(t.slice(0,640))}
page.on('pageerror',e=>note('ERR',e.stack||e.message))
page.on('console',m=>{
  if(['warning','error'].includes(m.type()))note(m.type(),m.text())
  if(/texture units|INVALID_OPERATION|GL_INVALID|shader error|framebuffer is incomplete|context lost/i.test(m.text()))process.exitCode=1
})
page.on('requestfailed',r=>note('REQ',r.url(),r.failure()?.errorText))
page.on('response',r=>{if(r.status()>=400)note('HTTP',r.url(),r.status())})
const snap=async key=>{
  await wait(130)
  await page.screenshot({path:out+'/'+key+'.png',timeout:14000,scale:'css'})
  note(key,await page.evaluate(()=>{const w=window.earth?.world;return w?JSON.stringify({elapsed:w.frame.time,place:w.city.map.id,mode:w.frame.mode,tier:w.ctx.tier,pos:w.camera.position.toArray().map(Math.round),hud:document.querySelector('#hint')?.textContent?.slice(0,23),damaged:w.report.hurt,down:w.report.down,speed:w.frame.speed,budget:window.earth?.budget?.factor}):document.body.dataset.stage}))
}
const click=async s=>{const el=page.locator(s).first();if(mobile)await el.tap({timeout:5000});else await el.click({timeout:5000})}
const hit=async (x,y)=>mobile?await page.touchscreen.tap(x,y):await page.mouse.click(x,y)
const action=act=>click('[data-act="'+act+'"]')
const frames=async n=>note('frame-data',JSON.stringify(await page.evaluate(async n=>{
  const times=[]
  for(let i=0;i<n;i++)times.push(await new Promise(requestAnimationFrame))
  const sorted=times.slice(1).map((x,i)=>x-times[i]).sort((a,b)=>a-b),gl=document.querySelector('#game').getContext('webgl2'),dbg=gl.getExtension('WEBGL_debug_renderer_info')
  return {fps:+((n-1)*1000/(times.at(-1)-times[0])).toFixed(1),med:sorted[Math.round(n*.5)],p95:sorted[Math.round(n*.93)],gpu:dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):'webgl2',ratio:window.earth?.budget?.factor}
},n)))
try {
  if(url.startsWith('file:')){
    await page.context().setOffline(true)
    page.on('request',r=>{if(/^https?:/.test(r.url())){note('external',r.url());process.exitCode=1}})
  }
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#startup[hidden]',{state:'attached',timeout:16000})
  await page.evaluate(()=>document.fonts.ready)
  await wait(400)
  await snap('00')
  await action('settings')
  await snap('01')
  await action('dismiss')
  await page.locator('#search').fill('Tokyo')
  await wait(220);await snap('02')
  await page.locator('#search').press('Escape')
  await action('enter')
  await wait(440);await snap('03')
  await page.waitForSelector('.power-tray',{timeout:30000})
  await wait(140)
  await snap('04')
  await frames(48)
  await hit(width*.535,height*.516)
  await wait(1400)
  await snap('05')
  await frames(42)
  await snap('06')
  await action('view')
  await wait(540)
  await snap('07')
  await action('view')
  await action('mission')
  await snap('08')
  await action('begin')
  if(!mobile)await page.keyboard.down('w')
  await wait(1100);await snap('09')
  if(!mobile)await page.keyboard.up('w')
  await action('abort');await action('sandbox')
  await action('leave')
  await wait(820)
  await snap('10')
} catch(e) {note('TEST FAIL',e.message);await snap('error').catch(()=>{});process.exitCode=1}
finally{fs.writeFileSync(out+'/log.txt',log.join('\n'));await browser.close()}
