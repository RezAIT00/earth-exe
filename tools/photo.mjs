import {chromium} from 'playwright'
import {snapshotTiles} from './geo/tiles.mjs'
import fs from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
const [name='baseline',query='',...steps]=process.argv.slice(2)
const out='artifacts/'+name
fs.mkdirSync(out,{recursive:true})
const hardware=['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--enable-webgl']
const browser=await chromium.launch({channel:'chromium',headless:true,args:[...hardware,'--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
const page=await browser.newPage({viewport:{width:+process.env.W||1536,height:+process.env.H||864},deviceScaleFactor:1})
if(process.env.SNAPSHOT||query.includes('snapshot=1'))await snapshotTiles(page)
const log=[]
function note(...m) {let msg=m.join(' '); log.push(msg);console.log(msg.slice(0,1300))}
let race=false
page.on('pageerror',e=>{note('ERR',e.stack||e.message);race=true})
page.on('response',r=>{if(r.status()>=500)race=true})
page.on('console',m=>{
  if(!m.text().startsWith('[vite]'))note(m.type(),m.text())
  if(/texture units|INVALID_OPERATION|GL_INVALID|shader error|framebuffer is incomplete|context lost/i.test(m.text()))process.exitCode=1
})
page.on('requestfailed',r=>note('REQ',r.url(),r.failure()?.errorText))
try {
  await page.goto('http://127.0.0.1:5184/tools/lab.html?'+query,{waitUntil:'domcontentloaded'})
  for(let n=0;n<4;n++){
    const deadline=Date.now()+60000
    while(!race&&Date.now()<deadline){
      if(await page.evaluate(()=>window.ready===true))break
      await delay(220)
    }
    if(!race&&await page.evaluate(()=>window.ready===true))break
    if(n===3||!race)throw Error('Scene did not finish loading')
    await delay(1600)
    race=false
    await page.reload({waitUntil:'domcontentloaded'})
  }
  const save=async (n)=>{
    await delay(80)
    if(!query.includes('globe')){
      const state=await page.evaluate(()=>window.stats())
      note(n,JSON.stringify(state))
      if(!state.info.calls)throw Error('Frame '+n+' has no draw calls, check for a lost graphics context')
    }
    await page.screenshot({path:out+'/'+n+'.png',timeout:16000})
  }
  await save('00')
  for(const step of steps) {
    const [label,exec]=step.split('::')
    await page.evaluate(exec)
    await save(label)
  }
} finally {
  fs.writeFileSync(out+'/log.txt',log.join('\n'))
  await browser.close()
}
