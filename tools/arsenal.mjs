// Exercise the real UI through pointer and keyboard inputs in both builds.
import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const [name='arsenal',url='http://127.0.0.1:5184/',scope='all']=process.argv.slice(2)
const out='artifacts/'+name
fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chromium',headless:true,args:[
  '--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--enable-webgl','--disable-background-timer-throttling','--disable-renderer-backgrounding'
]})
const ids='meteor quake tornado wave singularity lightning shatter ignite geyser wrecking boulder sinkhole laser hail volcano atomic'.split(' ')
const names={meteor:'Meteor',quake:'Earthquake',tornado:'Tornado',wave:'Tsunami',singularity:'Black hole',lightning:'Lightning',
  shatter:'Shatter',ignite:'Ignite',geyser:'Water main',wrecking:'Wrecking ball',boulder:'Boulder',
  sinkhole:'Sinkhole',laser:'Orbital beam',hail:'Hailstorm',volcano:'Volcano',atomic:'Atomic blast'}
const failures=[],result=[]
try{
  for(const touch of [false,true]){
    if(scope!=='all'&&scope!=='layout'&&(touch?'touch':'desktop')!==scope) continue
    const sizes=touch?[[844,390],[667,375],[568,320],[932,430],[740,360],[1080,540],[1024,768]]:
      [[1440,900],[1920,1080],[1280,720],[1080,680],[1024,650],[800,600],[1360,635],[980,507]]
    const [width,height]=sizes[0]
    const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1})
    p.setDefaultTimeout(9000)
    const tap=async q=>{const loc=p.locator(q).first();if(touch)await loc.tap();else await loc.click()}
    const snap=async id=>p.screenshot({path:out+'/'+id+'.png',scale:'css'})
    p.on('pageerror',e=>failures.push('script '+e.stack?.slice(0,340)))
    p.on('response',r=>{if(r.status()>=400)failures.push('HTTP '+r.url())})
    p.on('console',m=>{
      if(m.type()==='error'||/texture units|WebGLProgram|INVALID_|context lost|framebuffer incomplete/i.test(m.text()))failures.push(m.text().slice(0,350))
    })
    try{
      await p.goto(url,{waitUntil:'domcontentloaded'})
      await p.waitForSelector('#startup[hidden]',{state:'attached',timeout:30000})
      await tap('[data-act=enter]')
      await p.waitForSelector('.power-tray',{timeout:46000})
      await p.evaluate(()=>document.fonts.ready)
      await p.waitForTimeout(540)
      const next=async()=>tap('.browse-powers')
      const layout=async(grid,key)=>{
        const faults=await p.evaluate(({grid,touch,replay})=>{
          const bad=[]
          const viewport=document.querySelector('.power-grid')?.parentElement
          if(grid&&viewport&&viewport.scrollHeight>viewport.clientHeight+2)bad.push('scroll '+(viewport.scrollHeight-viewport.clientHeight))
          // Scene art preloads behind the replay HUD, preserving its boxes.
          // Assert that tray buttons disappear from sight and keyboard focus.
          const tray=document.querySelectorAll('.power-tray .power')
          if(!grid){
            if(tray.length!==7)bad.push('incomplete tray')
            if(!replay&&!document.querySelector('.view-rail [data-act=home]')?.checkVisibility({visibilityProperty:true,opacityProperty:true}))
              bad.push('missing home')
            for(const el of tray){
              if(el.checkVisibility({visibilityProperty:true,opacityProperty:true})===replay)bad.push('wrong tray visibility')
              if(replay){
                el.focus({preventScroll:true})
                if(document.activeElement===el)bad.push('hidden tray took focus')
              }
            }
            for(const action of replay?['follow','restartReplay','pause','speed']:['pause','speed']){
              if(!document.querySelector('.bottom-panel [data-act='+action+']')?.checkVisibility({visibilityProperty:true,opacityProperty:true}))
                bad.push('missing '+action)
            }
          }
          for(const el of document.querySelectorAll(grid?'.power-grid .power,.all-powers header button':'.bottom-panel button,.view-rail button')){
            if(replay&&el.closest('.power-tray'))continue
            const r=el.getBoundingClientRect()
            const title=el.dataset.power??el.dataset.act
            if(!r.width||!r.height)continue
            const item=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
            if(!el.contains(item))bad.push('hidden '+title+' '+item?.className)
            if(r.x<-.1||r.y<-.1||r.right>innerWidth+.1||r.bottom>innerHeight+.1)bad.push('cropped '+title)
            if(touch&&(r.height<43.8||r.width<43.8))bad.push('target '+title+' '+r.width+'x'+r.height)
            const label=el.querySelector('span')
            if(label&&(label.scrollWidth>r.width+1||label.scrollHeight>r.height*.61))bad.push('type '+title)
          }
          const caption=document.querySelector('#replay-power')
          if(caption?.offsetWidth&&caption.scrollWidth>caption.clientWidth+1)bad.push('truncated replay name')
          return bad
        },{grid,touch,replay:key.endsWith('-replay')})
        if(faults.length)failures.push([key,Array.from(new Set(faults))])
        await snap(key)
      }
      for(const [w,h]of sizes){
        const key=w+'x'+h
        await p.setViewportSize({width:w,height:h})
        await p.waitForTimeout(270)
        await layout(false,key+'-hud')
        await next()
        await p.waitForTimeout(240)
        const buttons=p.locator('.power-grid .power')
        assert.equal(await buttons.count(),16)
        assert.deepEqual((await buttons.evaluateAll(els=>els.map(b=>b.dataset.power))).sort(),[...ids].sort())
        await layout(true,key+'-gallery')
        await tap('.power-grid [data-power=atomic]')
        await p.waitForTimeout(125)
        await layout(false,key+'-atomic')
      }
      await p.setViewportSize({width,height})
      const tag=touch?'touch':'desktop'
      const selected=async id=>{
        assert.equal(await p.locator('dialog[open]').count(),0)
        const val=await p.locator('.power-tray [aria-pressed=true]').evaluate(el=>[el.dataset.power,el.querySelector('span')?.textContent])
        if(ids.indexOf(id)<6)assert.equal(val[0],id)
        assert.equal(val[1],names[id])
      }
      if(!touch){
        await p.keyboard.press('k')
        await p.keyboard.press('ArrowRight')
        await p.keyboard.press('Enter')
        await selected('shatter')
        for(let i=0;i<ids.length;i++){
          await p.keyboard.press(i<6?'Digit'+(i+1):'Shift+Digit'+((i-5)%10))
          await selected(ids[i])
        }
      }
      if(scope!=='layout')for(const id of ids){
        await next()
        await tap('.power-grid [data-power='+id+']')
        await selected(id)
        const x=width*.512,y=height*.51
        if(touch)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y)
        await p.waitForTimeout(id==='atomic'||id==='laser'?1230:470)
        const state=await p.evaluate(()=>{const w=window.earth?.world;return w?{action:w.actionLog.at(-1)?.type,replay:w.playback,time:w.frame.time,down:w.report.down}:null})
        if(state)assert.equal(state.action,id)
        if(['atomic','laser','volcano','shatter'].includes(id))await snap(tag+'-'+id)
        // The production build deliberately has no debug world. Replay is
        // the player's record of the action that actually reached the sim.
        await p.evaluate(()=>{
          const rail=document.querySelector('.hud')
          window.firstReplayLabel=null
          const watcher=new MutationObserver(()=>{
            if(!rail.classList.contains('replaying'))return
            window.firstReplayLabel={
              power:document.querySelector('#replay-power').textContent,
              count:document.querySelector('#replay-number').textContent,
              toast:document.querySelector('#toasts.on')?.textContent??null
            }
            watcher.disconnect()
          })
          watcher.observe(rail,{attributes:true,attributeFilter:['class']})
        })
        await tap('[data-act=replay]:enabled')
        await p.waitForSelector('.replay-control #replay-power')
        const first=await p.evaluate(()=>window.firstReplayLabel)
        assert.deepEqual(first,{power:names[id],count:'1 / 1',toast:null},'Initial replay label for '+id)
        const actual=await p.locator('#replay-power').textContent()
        assert.equal(actual,names[id],tag+' replayed the wrong action for '+id)
        assert.equal(await p.locator('#replay-number').textContent(),'1 / 1')
        result.push({tag,id,actual,...(state?{state}:{})})
        if(id==='atomic'){
          await tap('[data-act=follow]')
          await tap('[data-act=pause]')
          await p.waitForSelector('.replay-control [data-act=follow][aria-pressed=true]')
          assert.equal(await p.locator('#replay-power').innerText(),'Atomic blast')
          for(const [w,h] of sizes){
            await p.setViewportSize({width:w,height:h})
            await p.waitForTimeout(120)
            await layout(false,tag+'-'+w+'-replay')
          }
          await p.setViewportSize({width,height})
        }
        await tap('[data-act=replay]')
        await p.waitForSelector('.power-tray')
        if(id==='atomic')await tap('[data-act=pause]')
        await tap('[data-act=resetAsk]')
        await tap('dialog [data-act=reset]')
        await p.waitForSelector('[data-act=replay]:disabled',{state:'attached'})
        if(state)assert.equal(await p.evaluate(()=>window.earth.world.actionLog.length),0)
      }
      console.log('tested',tag,sizes.length,'sizes',result.length,'strikes')
    }catch(e){await snap('error-'+touch).catch(()=>{});failures.push(e.message.slice(0,560));console.log(e.stack?.slice(0,620))}
    finally{await p.close()}
  }
}finally{
  await browser.close()
  fs.writeFileSync(out+'/validation.json',JSON.stringify({failures,result},null,2))
  if(failures.length){console.error(failures.slice(0,14));process.exitCode=1}
}
