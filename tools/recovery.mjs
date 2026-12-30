// Exercise the browser's own context-lost/restored events. Deliberately keep
// the round paused while comparing the recovered view with the earlier one.
import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import sharp from 'sharp'
const [name='gpu-recovery',url='http://127.0.0.1:5184/',...targets]=process.argv.slice(2)
const out='artifacts/'+name
fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist',
  '--use-angle=d3d11','--enable-webgl','--disable-renderer-backgrounding','--disable-background-timer-throttling']})
const errors=[],report=[]
function delta(a,b){
  let sum=0,n=0,peaks=0
  for(let i=0;i<a.length;i++){
    const d=Math.abs(a[i]-b[i])
    sum+=d
    if(d>49)peaks++
    n++
  }
  return {mean:Math.round(sum/n*100)/100,strong:Math.round(peaks/n*10000)/100}
}
try{
  for(const spec of targets.length?targets:['nyc','evanston-touch','g2643743','g292223','g1880252','atlas-touch','loading-touch']){
    const [city,mode]=spec.split('-'),touch=mode==='touch'
    const viewport=touch?{width:844,height:390}:{width:1280,height:800}
    const p=await browser.newPage({viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1})
    const bad=msg=>{
      if(!errors.some(e=>e[0]===spec&&e[1]===msg.slice(0,1160)))console.log(spec,msg.slice(0,1100))
      errors.push([spec,msg.slice(0,1160)])
    }
    p.on('pageerror',e=>bad(e.message))
    p.on('console',m=>{
      if(/webgl.*context (lost|restor)|context_lost_webgl/i.test(m.text()))return
      if(m.type()==='error'||/GL_INVALID|INVALID_|shader error|framebuffer.*incomplete|unrenderable|texture units|GL_OUT_OF_MEMORY/i.test(m.text()))bad(m.text())
    })
    const click=async s=>{const el=p.locator(s).first();await (touch?el.tap({timeout:12000}):el.click({timeout:12000}))}
    const action=a=>click('[data-act="'+a+'"]')
    const stable=async()=>{
      await p.evaluate(async()=>{ for(let i=0;i<28;i++) await new Promise(requestAnimationFrame) })
    }
    const shot=async id=>{
      const buf=await p.screenshot({path:out+'/'+spec+'-'+id+'.png',scale:'css',timeout:24000})
      return sharp(buf).removeAlpha().raw().toBuffer()
    }
    const snapshot=()=>p.evaluate(()=>{
      const w=window.earth?.world
      const gl=document.querySelector('#game').getContext('webgl2')
      return {
        status:document.body.dataset.stage, counters:document.querySelector('.counters')?.textContent,
        lost:gl.isContextLost(), error:gl.getError(), tick:w?.frame.time, actions:w?.actionLog.length,
        camera:w?.camera.position.toArray().map(v=>v.toFixed(2)),loads:performance.getEntriesByType('navigation').length
      }
    })
    try{
      if(url.startsWith('file:'))await p.context().setOffline(true)
      await p.goto(url,{waitUntil:'domcontentloaded'})
      await p.waitForSelector('#startup[hidden]',{state:'attached',timeout:42000})
      if(city==='loading'){
        await action('enter')
        await p.waitForSelector('#work-label')
      }else if(city!=='atlas'){
        if(city.startsWith('g')){
          await action('skylines')
          await click('[data-act=skyline][data-city="'+city+'"]')
        }else{
          await click('[data-city="'+city+'"]')
          await action('enter')
        }
        await p.waitForSelector('.power-tray',{timeout:70000})
        await stable()
        // At this height a ray beside the Burj Khalifa runs beyond the
        // playable area. Aim at the tower and require damage on every map.
        const x=viewport.width*(city==='g292223'?.5:.515),y=viewport.height*.52
        if(touch) await p.touchscreen.tap(x,y)
        else await p.mouse.click(x,y)
        await p.waitForFunction(()=>Number(document.querySelector('#down')?.textContent)+Number(document.querySelector('#hurt')?.textContent)>0,null,{timeout:18000})
        await p.waitForTimeout(920)
        await action('pause')
      }
      if(city!=='loading')await stable()
      const before=await snapshot(),a=city==='loading'?null:await shot('before')
      if(process.env.MODAL&&city!=='loading')await action('settings')
      await p.evaluate(()=>{
        const canvas=document.querySelector('#game')
        const ext=canvas.getContext('webgl2').getExtension('WEBGL_lose_context')
        if(!ext)throw Error('WEBGL_lose_context missing')
        canvas.addEventListener('webglcontextlost',()=>{
          window.lossObserved=true
          setTimeout(()=>ext.restoreContext(),750)
        },{once:true})
        canvas.addEventListener('webglcontextrestored',()=>{window.gpuRestored=true},{once:true})
        ext.loseContext()
      })
      await p.waitForFunction(()=>window.lossObserved,null,{timeout:8000})
      await p.waitForSelector('#startup [data-act=reload]',{timeout:2000})
      await shot('lost')
      await p.waitForFunction(()=>window.gpuRestored,null,{timeout:25000})
      await p.waitForFunction(()=>document.querySelector('#startup').hidden||document.querySelector('#startup').textContent.includes('could not'),null,{timeout:32000})
      assert.ok(await p.locator('#startup').isHidden(),'Recovery overlay still active')
      if(process.env.MODAL&&city!=='loading')await action('dismiss')
      await stable()
      const after=await snapshot(),b=await shot('after'),change=a?delta(a,b):undefined
      report.push({spec,before,after,change})
      console.log(spec,change,after)
      assert.equal(after.lost,false)
      assert.equal(after.error,0)
      if(city==='loading'){
        assert.equal(before.status,'loading')
        assert.equal(after.status,'atlas')
      }else assert.deepEqual(after,before)
      if(city!=='atlas'&&city!=='loading'){
        assert.ok(change.mean<4.4 && change.strong<1.7,'Paused scene changed after recovery')
        await action('pause')
        await action('view')
        await stable()
        await shot('street')
        await action('view')
        await action('leave')
        await click('dialog [data-act=globe]')
        await p.waitForSelector('#search')
      }else{
        await action('enter')
        await p.waitForSelector('.power-tray',{timeout:70000})
      }
    }catch(e){
      await shot('failure').catch(()=>{})
      bad(String(e.stack))
    }finally{await p.close()}
  }
  assert.equal(errors.length,0)
}finally{
  fs.writeFileSync(out+'/status.json',JSON.stringify({report,errors},null,2))
  await browser.close()
}
