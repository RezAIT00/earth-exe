// Exercise complete production UI loops. CDP observes memory without retaining
// any engine objects. All navigation and gameplay go through normal controls.
import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import fs from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
const [label='soak',mode='desktop',cities='evanston,nyc,evanston,nyc',url='http://127.0.0.1:5184/']=process.argv.slice(2)
const places=cities.split(',')
const mobile=mode==='touch',root='artifacts/'+label
fs.mkdirSync(root,{recursive:true})
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist',
  '--enable-webgl','--disable-background-timer-throttling','--disable-renderer-backgrounding','--autoplay-policy=no-user-gesture-required']})
const viewport=mobile?{width:844,height:390}:{width:1440,height:900}
const p=await browser.newPage({isMobile:mobile,hasTouch:mobile,viewport,deviceScaleFactor:mobile?2:1})
const cdp=await p.context().newCDPSession(p)
const snapshots=[],errors=[],warnings=[]
const report=()=>fs.writeFileSync(root+'/soak.json',JSON.stringify({mode,url,places,snapshots,errors,warnings},null,2))
if(url.startsWith('file:')){
  // No dev server, browser cache, or network access while testing the copy
  // someone can save and open by double-clicking it.
  await p.context().setOffline(true)
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('Unexpected external request '+r.url())})
  p.on('requestfailed',r=>errors.push([r.url(),r.failure()]))
}
p.on('pageerror',e=>errors.push(e.stack))
p.on('crash',()=>errors.push('crash'))
p.on('console',msg=>{
  if(msg.type()==='error'||/texture units|context lost|GL_INVALID|INVALID_OPERATION|shader error|framebuffer is incomplete/i.test(msg.text()))errors.push(msg.text().slice(0,4500))
  else if(msg.type()==='warning')warnings.push(msg.text().slice(0,500))
})
p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
await p.addInitScript(track=>{
  const gl=WebGL2RenderingContext.prototype
  const references=window.__shaders=[]
  const live=window.__live={},sources=window.__sources={},tracked=new WeakMap()
  for(const name of ['Buffer','Texture','VertexArray','Framebuffer','Program','Renderbuffer','Query','Sampler','Shader']){
    live[name]=0
    const create=gl['create'+name],remove=gl['delete'+name]
    gl['create'+name]=function(...args){
      const o=create.apply(this,args)
      if(o){
        live[name]++
        if(name==='Shader')references.push(new WeakRef(o))
        const who=track&&['Buffer','Texture','Framebuffer'].includes(name)?(new Error()).stack.split('\n').filter(x=>x.includes('/src/')).slice(0,3).join(' / ').replaceAll(/\?t=\d+/g,''):''
        const tag=name+': '+who
        if(track)sources[tag]=(sources[tag]||0)+1
        tracked.set(o,tag)
      }
      return o
    }
    gl['delete'+name]=function(o){
      if(o&&tracked.has(o)){
        if(track)sources[tracked.get(o)]--
        live[name]--;tracked.delete(o)
      }
      return remove.call(this,o)
    }
  }
},process.env.TRACK==='1')
const click=async s=>{const el=p.locator(s).first();await (mobile?el.tap({timeout:15000}):el.click({timeout:15000}))}
const action=a=>click('[data-act="'+a+'"]')
const hit=async(x,y)=>mobile?p.touchscreen.tap(x,y):p.mouse.click(x,y)
const settled=()=>p.waitForFunction(()=>document.querySelector('#startup')?.hidden&&document.body.dataset.stage==='atlas'&&document.querySelector('[data-act=enter]'),null,{timeout:45000})
async function look(name,shot=false){
  await wait(270)
  if(shot)await p.screenshot({path:root+'/'+name+'.png',timeout:30000,scale:'css'})
  const perf=await p.evaluate(async()=>{
    const samples=[]
    for(let n=0;n<14;n++)samples.push(await new Promise(requestAnimationFrame))
    const ms=samples.slice(1).map((t,i)=>t-samples[i]).sort((a,b)=>a-b)
    const player=window.earth,renderer=player?.budget?.renderer,w=player?.world
    const canvas=document.querySelector('#game'),gl=canvas.getContext('webgl2')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    return {stage:document.body.dataset.stage,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'?',live:window.__live,
      sources:Object.fromEntries(Object.entries(window.__sources).filter(([,n])=>n>0)),
      tier:w?.ctx.tier,render:[canvas.width,canvas.height],scale:player?.budget.factor,
      med:ms[6],max:ms.at(-1),draws:renderer?.info?.render,resources:renderer?.info?.memory,
      programs:renderer?.info?.programs?.length,active:w?.actionLog?.length,
      time:w?.frame.time,damage:w?.report,glerr:gl.getError(),lost:gl.isContextLost(),fatal:!document.querySelector('#startup')?.hidden}
  })
  await cdp.send('HeapProfiler.collectGarbage')
  await wait(110)
  const retained=await p.evaluate(()=>{const gl=document.querySelector('#game').getContext('webgl2');return window.__shaders.filter(r=>r.deref()&&gl.isShader(r.deref())).length})
  const mem=await cdp.send('Runtime.getHeapUsage')
  const nodes=await cdp.send('Memory.getDOMCounters')
  const mb=n=>Math.round(n/1048576)
  const row={name,...perf,retained,js:mb(mem.usedSize),arrays:mb(mem.backingStorageSize),nodes}
  snapshots.push(row)
  report()
  console.log(name,'GL',JSON.stringify(row.live),'references',retained,'js+buf',row.js,row.arrays,'listeners',nodes.jsEventListeners,'frame',row.med.toFixed(1),'ms',row.active??'')
  assert.equal(row.lost||row.fatal,false)
  assert.equal(row.glerr,0)
  assert.equal(errors.length,0,errors.join('\n').slice(0,320))
  return row
}
try{
  await p.goto(url,{waitUntil:'domcontentloaded'})
  await settled()
  await p.evaluate(()=>document.fonts.ready)
  await look('boot',true)
  if(process.env.CANCEL==='1'){
    await action('enter')
    await p.waitForSelector('#work-label')
    await action('cancelLoad')
    await settled()
    await wait(2000)
    await look('cancelled',true)
  }
  for(const [i,city] of places.entries()){
    const name=city+'-'+i
    let destination
    if(/^g\d+$/.test(city)){
      await action('skylines')
      const el='[data-act="skyline"][data-city="'+city+'"]'
      destination=(await p.locator(el).getAttribute('aria-label')).replace(/^Enter /,'').split(',')[0]
      assert.ok(destination)
      await click(el)
    }else{
      await click('[data-city="'+city+'"]')
      await action('enter')
    }
    await p.waitForSelector('.power-tray',{timeout:75000})
    if(destination)assert.equal((await p.locator('.location b').textContent()).trim(),destination)
    await look(name,true)
    for(const [j,power] of ['meteor','tornado','wave','lightning','quake','singularity'].entries()){
      await click('[data-power="'+power+'"]')
      await hit(viewport.width*(.46+(j%3)*.065),viewport.height*(.43+(j%2)*.1))
    }
    await wait(2450)
    const q=await look(name+'-impact',true)
    if(q.active!==undefined)assert.equal(q.active,6)
    await action('replay')
    const controls=p.locator('.replay-control')
    const camera=async on=>{
      await p.waitForSelector('[data-act=follow][aria-pressed="'+on+'"]',{timeout:3900})
      assert.equal(await p.locator('.power-tray').isVisible(),false)
      assert.ok((await p.locator('#replay-power').innerText()).length)
      const box=await controls.boundingBox()
      assert.ok(box.x>=0&&box.y+box.height<=viewport.height)
    }
    await camera(false)
    if(mobile)await action('follow')
    else await p.keyboard.press('y')
    await camera(true)
    await action('restartReplay')
    await camera(true)
    await action('pause')
    await look(name+'-follow',true)
    const x=viewport.width*.47,y=viewport.height*.44
    if(mobile){
      for(const type of ['touchStart','touchMove','touchEnd']){
        const touchPoints=type==='touchEnd'?[]:[{x:x+(type==='touchMove'?70:0),y,id:1}]
        await cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
      }
    }else{
      await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+87,y,{steps:3});await p.mouse.up()
    }
    await camera(false)
    await action('pause')
    await action('follow')
    await camera(true)
    await action('view')
    await camera(false)
    await look(name+'-replay')
    await action('view')
    await action('resetAsk')
    await action('reset')
    const r=await look(name+'-restored',true)
    if(r.active!==undefined)assert.ok(r.active===0&&r.damage.hurt===0)
    if(process.env.EXPANDED==='1'){
      const extra=i%2
        ?['volcano','laser','sinkhole','wave','boulder','geyser','hail','atomic']
        :['wrecking','laser','ignite','boulder','geyser','tornado','shatter','hail']
      for(const [j,power] of extra.entries()){
        await click('.browse-powers')
        await click('.power-grid [data-power="'+power+'"]')
        await hit(viewport.width*(.399+(j%4)*.072),viewport.height*(.453+(j%2)*.127))
      }
      const start=await look(name+'-expansion',true)
      if(start.active!==undefined)assert.equal(start.active,extra.length)
      await wait(1800)
      await look(name+'-combo',true)
      if(!mobile)await p.keyboard.press('y')
      else {await action('replay');await action('follow')}
      await camera(true)
      await wait(900)
      await look(name+'-comboReplay',true)
      await action('replay')
      await p.waitForSelector('.power-tray')
      assert.equal(await controls.isVisible(),false)
      await action('resetAsk')
      await action('reset')
      const reset=await look(name+'-cleared',true)
      if(reset.active!==undefined)assert.ok(reset.active===0&&reset.damage.hurt===0)
    }
    await action('leave')
    await settled()
    await wait(720)
    await look(name+'-back')
  }
  if(process.env.LOSE==='1'){
    await action('enter')
    await p.waitForSelector('.power-tray',{timeout:75000})
    await p.evaluate(()=>document.querySelector('#game').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
    await p.waitForSelector('#startup [data-act=reload]',{timeout:5000})
    await p.screenshot({path:root+'/recovery.png',scale:'css'})
    const prior=errors.filter(s=>/context lost/i.test(String(s)))
    if(prior.length>1)throw Error('Repeated losses')
    for(const e of prior)errors.splice(errors.indexOf(e),1)
    await Promise.all([p.waitForEvent('domcontentloaded'),action('reload')])
    await settled()
    await action('enter')
    await p.waitForSelector('.power-tray',{timeout:75000})
    await look('recovered',true)
  }
  assert.equal(errors.length,0,errors.join('\n').slice(0,550))
} catch(e) {
  errors.push(String(e));await p.screenshot({path:root+'/fail.png',scale:'css',timeout:6000}).catch(()=>{})
  throw e
}finally{report();await browser.close()}
