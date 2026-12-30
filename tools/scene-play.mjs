// Launch through the real city menu. Works unchanged against the built game,
// the standalone file, or the developer build with extra clock assertions.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import shots from '../src/core/skyline-shots.json' with {type:'json'}
const [name='scene-play',url='http://127.0.0.1:5184/',...keys]=process.argv.slice(2)
const dir='artifacts/'+name
fs.mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--use-angle=d3d11','--enable-gpu',
  '--ignore-gpu-blocklist','--enable-webgl','--disable-renderer-backgrounding','--disable-background-timer-throttling']})
const report=[],errors=[]
try{
  const targets=keys.length?keys:Object.keys(shots)
  for(const [index,key] of targets.entries()){
    const s=shots[key],mobile=process.env.INPUT?process.env.INPUT==='touch':!(index%2)
    const viewport=mobile?(index===0?{width:568,height:320}:{width:844,height:390}):{width:1366,height:768}
    const p=await browser.newPage({hasTouch:mobile,isMobile:mobile,viewport,deviceScaleFactor:mobile?2:1,
      reducedMotion:process.env.STILL?'reduce':'no-preference'})
    const click=async selector=>{
      const el=p.locator(selector).first()
      if(mobile)await el.tap({timeout:8000});else await el.click({timeout:8000})
    }
    const action=act=>click('[data-act="'+act+'"]')
    const shot=desc=>p.screenshot({path:dir+'/'+key+'-'+desc+'.png',scale:'css',timeout:18000})
    const ready=()=>p.waitForSelector('#startup[hidden]',{state:'attached',timeout:50000})
    const row={key,mobile,viewport,place:s.place,log:[]}
    report.push(row)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(m.type()==='error'||/texture units|INVALID_OPERATION|GL_INVALID|context lost|shader error/i.test(m.text()))errors.push(m.text().slice(0,500))})
    p.on('response',r=>{if(r.status()>=400)errors.push({url:r.url().slice(0,140),status:r.status()})})
    try{
      if(url.startsWith('file:'))await p.context().setOffline(true)
      const base=new URL(url).origin
      await p.route(/^https?:/,route=>{
        const url=route.request().url()
        if(new URL(url).origin!==base){
          errors.push('Unexpected remote asset '+url)
          return route.abort()
        }
        return route.continue()
      })
      await p.goto(url,{waitUntil:'domcontentloaded',timeout:60000})
      await ready()
      await action('skylines')
      await click('[data-choose=scene]')
      await p.locator('.skylines-grid img').evaluateAll(list=>Promise.all(list.map(img=>img.decode())))
      await wait(190)
      await shot('menu')
      await click('[data-act=skyline][data-city="'+s.map+'"]')
      await p.waitForSelector('[data-act=takeover]:visible,dialog[open] .subtle',{timeout:90000})
      assert.equal(await p.locator('dialog[open]').count(),0,'City failed to load')
      await action('pause')
      assert.equal(await p.locator('.location b').textContent(),s.place)
      assert.equal(await p.locator('#replay-number').textContent(),'SCENE')
      assert.equal(await p.locator('[data-act=follow]').getAttribute('aria-pressed'),'true')
      for(const ctrl of ['takeover','restartReplay','follow','pause','speed']){
        assert.equal(await p.locator('[data-act='+ctrl+']').evaluate(el=>{
          const b=el.getBoundingClientRect()
          return b.left>=0&&b.top>=0&&b.bottom<=innerHeight&&b.right<=innerWidth&&b.height>=43.5&&
            el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
        }),true,'Missing or covered '+ctrl)
      }
      const state=()=>p.evaluate(()=>{
        const w=window.earth?.world,gl=document.querySelector('#game').getContext('webgl2')
        return {gl:gl.getError(),lost:gl.isContextLost(),scene:w?.playback?.scene?.map,
          time:w?.frame.time,day:w?.frame.daylight,aim:w?.actionLog[0],report:w?.report,eye:w?.camera.position.toArray()}
      })
      await wait(120)
      const start=await state()
      row.log.push(start)
      await action('mute')
      await wait(220)
      await shot('paused')
      const paused=await state()
      assert.equal(start.time,paused.time,'Scene advanced during pause')
      if(start.scene){
        assert.equal(start.day,s.day)
        assert.equal(start.scene,s.map)
        assert.equal(start.aim.type,s.trigger.power)
        assert.equal(start.aim.tick,Math.round(30*s.trigger.at)*2)
      }
      const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('earth.exe.settings.v1')??'{}'))
      assert.equal(saved.day,1,'Temporary scene lighting persisted')
      await action('restartReplay')
      await wait(Math.min(2250,s.duration*430))
      await shot('playing')
      const play=await state()
      row.log.push(play)
      if(process.env.STILL&&start.scene)assert.deepEqual(start.eye,play.eye,'Camera moved during reduced motion')
      await action('follow')
      await p.waitForSelector('[data-act=follow][aria-pressed=false]',{timeout:2000})
      await action('follow')
      if(index%2===0)await action('takeover')
      await p.waitForSelector('.power-tray',{timeout:30000})
      assert.equal(await p.locator('[data-act=takeover]').isVisible(),false)
      await shot('free')
      await action('replay')
      await p.waitForSelector('[data-act=takeover]',{timeout:8000})
      await action('takeover')
      await p.waitForSelector('.power-tray',{timeout:8000})
      await click('[data-power=lightning]')
      if(mobile)await p.touchscreen.tap(viewport.width*.5,viewport.height*.54)
      else await p.mouse.click(viewport.width*.5,viewport.height*.54)
      await wait(720)
      const after=await state()
      row.log.push(after)
      assert.equal(after.lost,false)
      assert.equal(after.gl,0)
      assert.deepEqual(errors,[])
      await action('leave')
      if(await p.locator('dialog[open] [data-act=globe]').count())await action('globe')
      await p.waitForSelector('[data-act=skylines]',{timeout:20000})
      console.log(key,s.place,mobile?'touch':'desktop',index%2?'auto end':'take over','OK')
    }catch(e){
      await shot('fail').catch(()=>{})
      errors.push(String(e))
      throw e
    }finally{
      fs.writeFileSync(dir+'/report.json',JSON.stringify({report,errors},null,2))
      await p.close()
    }
  }
}finally{await browser.close()}
