// Inspect distant single-pane shots through the real player controls.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const [name='glass-view',maps='nyc,evanston',base='http://127.0.0.1:5184/']=process.argv.slice(2)
const out='artifacts/'+name
fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chromium',args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--enable-webgl']})
const errors=[],report=[]
try{
 for(const touch of [false,true])for(const id of maps.split(',')){
  const width=touch?844:1440,height=touch?390:900
  const tag=id+(touch?'-touch':'-desk')
  const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1})
  const click=async s=>touch?p.locator(s).first().tap():p.locator(s).first().click()
  const snap=async t=>p.screenshot({path:out+'/'+tag+'-'+t+'.png',scale:'css'})
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error'||/WebGLProgram|INVALID_|context lost/i.test(m.text()))errors.push(m.text().slice(0,560))})
  try{
    await p.goto(base,{waitUntil:'domcontentloaded'})
    await p.waitForSelector('#startup[hidden]',{state:'attached'})
    await click('[data-city='+id+']')
    await click('[data-act=enter]')
    await p.waitForSelector('.power-tray',{timeout:55000})
    await p.waitForTimeout(650)
    if(touch){
      await click('.browse-powers')
      await click('.power-grid [data-power=shatter]')
    }else await p.keyboard.press('Shift+Digit1')
    const errorCount=errors.length
    const picks=await p.evaluate(()=>{
      const w=window.earth?.world
      if(!w)return [[innerWidth*.5,innerHeight*.47]]
      const shots={}
      for(let j=5;j<15;j++)for(let i=6;i<15;i++){
        const x=Math.floor(i*innerWidth/20),y=Math.floor(j*innerHeight/20)
        const v=w.rig.pick(x,y)
        if(!v?.building||v.distance<47)continue
        const b=v.building
        const target=Math.abs(v.point.y-b.height)<.06?'roof':(b.landmark||'wall')
        if(!shots[target])shots[target]=[x,y,target,b.name,v.distance]
      }
      return Object.values(shots).slice(0,4)
    })
    assert.ok(picks.length)
    for(const [i,[x,y,kind,bldg]] of picks.entries()){
      const pre=await p.evaluate(()=>window.earth?.world.ctx.renderer.info.programs.map(r=>r.id)??[])
      const begin=performance.now()
      console.log('target',tag,i,x,y,kind,bldg??'')
      if(touch)await p.touchscreen.tap(x,y)
      else await p.mouse.click(x,y)
      await p.waitForSelector('.glass-view:not([hidden])',{timeout:9000})
      const elapsed=Math.round(performance.now()-begin)
      await p.waitForTimeout(245)
      await snap(i)
      if(!touch&&i===0){
        await p.keyboard.press('h')
        await p.waitForSelector('.glass-view[hidden]',{state:'attached',timeout:1200})
        await p.keyboard.press('h')
        await p.waitForSelector('.glass-view:not([hidden])',{timeout:1200})
      }
      const state=await p.evaluate(pre=>{
        const ctx=window.earth?.world.ctx
        const el=document.querySelector('.glass-view')
        const gl=document.querySelector('#game').getContext('webgl2')
        const b=el.getBoundingClientRect()
        return {added:ctx?.renderer.info.programs.filter(r=>!pre.includes(r.id)).map(r=>r.name||r.id),active:!el.hidden,box:[b.x,b.y,b.width,b.height],gl:gl.getError(),kind:ctx?.glassImpact?.site.kind,
          restored:!ctx?.renderer.getScissorTest(),id:ctx?.glassImpact?.site.section?.buildingId}
      },pre)
      console.log(tag,i,kind,bldg??'',state.kind,state.gl,elapsed+'ms')
      assert.equal(state.gl,0);assert.ok(state.active&&state.restored)
      report.push({tag,i,kind,bldg,state,elapsed})
      if(i+1<picks.length){
        await click('[data-act=resetAsk]')
        await click('dialog [data-act=reset]')
        await p.waitForSelector('.glass-view[hidden]',{state:'attached'})
      }
    }
    await p.waitForSelector('.glass-view[hidden]',{state:'attached',timeout:11000})
    assert.deepEqual(errors.slice(errorCount),[])
  }catch(e){await snap('err').catch(()=>{});errors.push(e.message.slice(0,510));console.log(errors.slice(-3))}
  finally{await p.close()}
 }
}finally{
  await browser.close()
  fs.writeFileSync(out+'/check.json',JSON.stringify({report,errors},null,2))
  if(errors.length)process.exitCode=1
}
