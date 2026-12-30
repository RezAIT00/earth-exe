// Run from the project root with a freshly built dist. All routes here use
// a loopback-only Vite preview process, shut down on completion or failure.
import {preview} from 'vite'
import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {relative} from 'node:path'
import {spawn} from 'node:child_process'
const [label='release',...args]=process.argv.slice(2)
if(!/^[\w-]+$/.test(label))throw Error('Bad report name')
const root='artifacts/'+label
fs.mkdirSync(root,{recursive:true})
const jobs=args.length?args:['bytes','search','devices','desktop','touch','arsenal','trails','soak','scenes','recover']
function receipt() {
  const files=fs.readdirSync('dist',{withFileTypes:true,recursive:true}).filter(f=>f.isFile()).map(f=>{
    const path=f.parentPath+'/'+f.name
    const data=fs.readFileSync(path)
    const key=relative('dist',path).replaceAll('\\','/')
    assert(!/\.map$|(?:test|lab)\.html|capture\.mjs/i.test(key),key)
    if(key.endsWith('.js'))for(const name of ['sessionCapture','alltrim','fullhomes','localshadows','bigtrees','tools/lab.html','earth:{get world()']){
      assert(!data.includes(name),'Unexpected developer marker in '+key+' ('+name+')')
    }
    return {path:key,bytes:data.byteLength,sha256:createHash('sha256').update(data).digest('hex')}
  }).sort((a,b)=>a.path.localeCompare(b.path))
  return {files,total:files.reduce((s,f)=>s+f.bytes,0)}
}
const manifest=receipt()
fs.writeFileSync(root+'/build.json',JSON.stringify(manifest,null,2))
const sv=await preview({configFile:false,build:{outDir:'dist'},preview:{host:'127.0.0.1',port:0,open:false},logLevel:'warn'})
const url='http://127.0.0.1:'+sv.httpServer.address().port+'/'
console.log('files',manifest.files.length,'bytes',manifest.total)
async function run(name,...options){
  const log=fs.createWriteStream(root+'/'+name+'-'+options[0]+'.log')
  const proc=spawn(process.execPath,['tools/'+name+'.mjs',...options,url],{windowsHide:true,stdio:['ignore','pipe','pipe']})
  for(const src of [proc.stdout,proc.stderr])src.on('data',s=>{log.write(s);process.stdout.write(s)})
  const status=await new Promise((res,rej)=>{proc.once('error',rej);proc.once('exit',res)})
  log.end()
  if(status!==0)throw Error('Failed '+name+' '+options)
}
async function downloads(){
  const browser=await chromium.launch({channel:'chromium',headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--enable-webgl','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
  const stats=[]
  try{
    for(const spec of (process.env.CITIES||'evanston,nyc,evanston-touch,nyc-touch').split(',')){
      const [name,mode]=spec.split('-')
      const touch=mode==='touch'
      const context=await browser.newContext({hasTouch:touch,isMobile:touch,viewport:touch?{width:844,height:390}:{width:1440,height:900},
        deviceScaleFactor:touch?2:1,serviceWorkers:'block'})
      const page=await context.newPage(), errors=[]
      const cdp=await context.newCDPSession(page)
      await cdp.send('Network.enable')
      await cdp.send('Network.setBlockedURLs',{urls:['https://*']})
      await page.addInitScript(()=>performance.setResourceTimingBufferSize(3000))
      page.on('pageerror',e=>errors.push(e.message))
      page.on('console',e=>{if(e.type()==='error'||/context lost|INVALID_OPERATION|GL_INVALID/i.test(e.text()))errors.push(e.text().slice(0,3000))})
      page.on('requestfailed',r=>errors.push([r.url(),r.failure()]))
      page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
      const press=async(s)=>touch?page.locator(s).tap({timeout:15000}):page.locator(s).click({timeout:15000})
      async function check(){
        return page.evaluate(()=>({
          at:Math.round(performance.now()),stage:document.body.dataset.stage,
          keys:Object.keys(window).filter(k=>k==='earth'||k==='sessionCapture'||k==='advance'),
          resources:[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
            .filter(e=>e.name.startsWith(location.origin)).map(e=>[e.name.slice(location.origin.length+1),e.encodedBodySize,e.decodedBodySize,Math.round(e.responseEnd)]),
        }))
      }
      await page.goto(url,{waitUntil:'domcontentloaded'})
      await page.waitForSelector('#startup[hidden]',{state:'attached',timeout:35000})
      await page.evaluate(()=>document.fonts.ready)
      const intro=await check()
      const skyline=/^g\d+$/.test(name)
      await press(skyline?'[data-act=skylines]':'[data-city="'+name+'"]')
      const start=await check()
      await press(skyline?'[data-act=skyline][data-city="'+name+'"]':'[data-act=enter]')
      await page.waitForSelector('.power-tray',{timeout:70000})
      const frame=await check()
      await page.screenshot({path:root+'/'+spec+'.png',scale:'css',timeout:25000})
      await page.waitForLoadState('networkidle',{timeout:22000})
      const ready=await check()
      const size=(q,index=1)=>q.resources.reduce((a,b)=>a+b[index],0)
      const row={spec,menuMs:intro.at,cityMs:frame.at-start.at,menuBytes:size(intro),firstBytes:size(frame),
        firstUnpacked:size(frame,2),loadedBytes:size(ready),loadedUnpacked:size(ready,2),requests:ready.resources.length,errors}
      console.log(row)
      stats.push({...row,resources:ready.resources})
      fs.writeFileSync(root+'/network.json',JSON.stringify(stats,null,2))
      const packed=ready.resources.map(r=>r[0]).filter(n=>/^geo\/g\d+\.json$/.test(n))
      assert.deepEqual(packed,skyline?['geo/'+name+'.json']:[])
      const actors=manifest.files.map(f=>f.path).filter(n=>n.startsWith('crowds/') &&
        !(touch && /\/(?:near\.bin|normal\.webp)$/.test(n)))
      const delivered=ready.resources.filter(r=>r[0].startsWith('crowds/'))
      assert.deepEqual(delivered.map(r=>r[0]).sort(), actors.sort(),spec+' expected one read per requested character part')
      for(const [path,,decoded] of delivered)
        assert.equal(decoded,manifest.files.find(f=>f.path===path).bytes,path)
      assert.equal(ready.resources.filter(r=>r[0].startsWith('coachwork/')).length,touch?0:3)
      assert.ok(row.firstBytes<50_000_000,spec+' exceeded 50 MB before first play')
      assert.equal(frame.stage,'city')
      assert.deepEqual(frame.keys,[])
      assert.deepEqual(errors,[])
      await context.close()
    }
  }finally{await browser.close()}
}
try{
  for(const job of jobs){
    console.log(job)
    if(job==='bytes')await downloads()
    else if(job==='search')await run('atlas-search',label+'-search')
    else if(job==='scenes')await run('scene-play',label+'-scenes')
    else if(job==='recover')await run('recovery',label+'-gpu')
    else if(job==='engines')await run('engines',label+'-engines')
    else if(job==='devices')await run('devices',label+'-devices')
    else if(job==='desktop')await run('qa',label+'-desktop','1440x900','desktop')
    else if(job==='touch')await run('qa',label+'-touch','844x390','touch')
    else if(job==='arsenal')await run('arsenal',label+'-arsenal')
    else if(job==='trails')for(const mode of ['desktop','touch'])await run('trail',label+'-trail',mode)
    else if(job==='soak')await run('soak',label+'-soak','touch','evanston,nyc,chicago,sf')
    else throw Error(job)
  }
  assert.deepEqual(receipt(),manifest,'Build changed during release checks')
}finally{await sv.close()}
