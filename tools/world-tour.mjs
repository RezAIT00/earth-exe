import {snapshotTiles} from './geo/tiles.mjs'
import fs from 'node:fs'
import {chromium} from 'playwright'
import {setTimeout as sleep} from 'node:timers/promises'
const folder=process.env.TOUR||'tour'
if(!/^[\w-]+$/.test(folder))throw Error('Bad tour label')
const dest='artifacts/'+folder+'/'
fs.mkdirSync(dest,{recursive:true})
const targets=process.argv.slice(2),log=[]
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--enable-webgl','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
const page=await browser.newPage({viewport:{width:1194,height:738},deviceScaleFactor:1})
if(process.env.SNAPSHOT)await snapshotTiles(page)
const note=(type,message)=>{console.log(type,String(message).slice(0,266));log.push([type,message])}
page.on('console',m=>{if(m.type()==='warning'||m.type()==='error')note(m.type(),m.text())})
page.on('requestfailed',r=>{if(!r.url().startsWith('data:'))note('request',r.url().slice(0,144)+' '+r.failure()?.errorText)})
page.on('pageerror',e=>note('exception',e.message))
const click=async name=>page.locator('[data-act="'+name+'"]').first().click({timeout:7200})
const take=async name=>page.screenshot({path:dest+name+'.png',timeout:16500})
async function ready(){
  await page.waitForSelector('#startup[hidden]',{state:'attached',timeout:24000})
  await page.locator('#search').waitFor({timeout:16000})
}
try {
  await page.goto('http://127.0.0.1:5184/',{waitUntil:'domcontentloaded'})
  await ready()
  for(const loc of targets.length?targets:['Tokyo','Paris','Chicago','San Francisco','Sydney']){
    const file=loc.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\-_.]+/gu,'-').replace(/^\.+/,'')||'place'
    const search=page.locator('#search')
    await search.fill(loc)
    await page.locator('#match-0').waitFor({timeout:8000})
    await click('match')
    await sleep(430)
    note(loc,(await page.locator('.station').first().innerText()).trim())
    const t=Date.now()
    await click('enter')
    await page.waitForFunction(()=>document.body.dataset.stage!=='loading',null,{timeout:80000})
    await sleep(800)
    await take(file)
    const info=await page.evaluate(()=>{
      const w=window.earth?.world
      if(!w)return {message:document.body.innerText.slice(-355)}
      return {name:w.city.map.name,id:w.city.map.id,buildings:w.city.buildings.length,
        roads:w.city.map.roads.length,evac:!!w.route,top:Math.max(...w.city.buildings.map(b=>b.height)),
        outside:w.city.map.fringe?.count||0,view:w.camera.position.toArray().map(Math.round),
        t:w.frame.time,info:w.ctx.renderer.info.memory}
    })
    note(file,JSON.stringify({ms:Date.now()-t,...info}))
    if(info.id){
      await page.keyboard.press('v')
      await sleep(620);await take(file+'-street')
      await click('leave')
    }else{
      await page.reload({waitUntil:'domcontentloaded'})
    }
    await ready()
    await sleep(400)
  }
} catch(e){note('fail',e.message);await take('error').catch(()=>{});process.exitCode=1}
finally{fs.writeFileSync(dest+'report.json',JSON.stringify(log,null,2));await browser.close()}
