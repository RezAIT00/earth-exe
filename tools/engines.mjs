// Smoke-test a WebGL 2 build with Playwright's independent browser engines.
// Run "node tools/release.mjs engine-check engines" after installing the test
// browsers, or pass the FILE url to this script to exercise the portable build.
import {webkit,firefox,chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import sharp from 'sharp'

const [label='engines',url='http://127.0.0.1:5184/',...specs]=process.argv.slice(2)
assert.match(label,/^[\w-]+$/)
const out='artifacts/'+label,local=url.startsWith('file:'),reports=[]
mkdirSync(out,{recursive:true})
for(const spec of specs.length?specs:['firefox','webkit-touch']){
  const [name,mode]=spec.split('-'),touch=mode==='touch'
  const engine={webkit,firefox,chromium}[name]
  assert(engine&&(!mode||touch))
  const browser=await engine.launch(name==='chromium'?{channel:'chromium',args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11']}:{})
  const viewport=touch?{width:844,height:390}:{width:1280,height:800}
  const page=await browser.newPage({viewport,hasTouch:touch,...(name==='firefox'?{}:{isMobile:touch}),deviceScaleFactor:touch?2:1})
  const extra=local?null:JSON.parse(process.env.LIVE_PLACES||'{}')[spec]
  let streaming=false,tiles=0
  const errors=[],warnings=[],report={name,version:browser.version(),touch,local,errors,warnings,views:[]}
  reports.push(report)
  const note=s=>{if(errors.length<12)errors.push(String(s).slice(0,1600))}
  page.on('pageerror',e=>note(e.stack||e.message))
  page.on('console',m=>{
    const s=m.text()
    if(m.type()==='error'||/INVALID_(?:OPERATION|ENUM|VALUE)|GL_INVALID|WebGLProgram: Shader Error|incomplete framebuffer|context lost|texture units/i.test(s))note(s)
    else if(m.type()==='warning'&&warnings.length<10)warnings.push(s.slice(0,250))
  })
  page.on('response',r=>{if(r.status()>=400)note('HTTP '+r.status()+' '+r.url())})
  page.on('request',r=>{
    if(!/^https?:/.test(r.url())||new URL(r.url()).origin===new URL(url).origin)return
    if(streaming&&r.url().startsWith('https://tiles.openfreemap.org/planet')){
      if(r.url().endsWith('.pbf'))tiles++
      return
    }
    note('external '+r.url())
  })
  const press=async s=>{
    const element=page.locator(s).first()
    await (touch?element.tap({timeout:14000}):element.click({timeout:14000}))
  }
  const act=key=>press('[data-act="'+key+'"]')
  const shot=async id=>{
    const file=out+'/'+spec+'-'+id+'.png'
    const data=await page.screenshot({path:file,scale:'css',timeout:35000})
    const {width:w,height:h}=await sharp(data).metadata()
    const rect={width:Math.floor(.6*w),height:Math.floor(.39*h),left:Math.floor(.2*w),top:Math.floor(.27*h)}
    const image=await sharp(data).extract(rect).greyscale().png().toBuffer()
    const {mean,stdev}= (await sharp(image).stats()).channels[0]
    report.views.push({id,mean:+mean.toFixed(1),deviation:+stdev.toFixed(1)})
    assert.ok(stdev>5&&mean>5&&mean<249,'Blank game view '+id)
  }
  try{
    if(local)await page.context().setOffline(true)
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:88000})
    await page.waitForSelector('#startup[hidden]',{state:'attached',timeout:42000})
    report.gl=await page.evaluate(()=>{
      const gl=document.querySelector('#game').getContext('webgl2')
      return {size:gl.getParameter(gl.MAX_TEXTURE_SIZE),fp:!!gl.getExtension('EXT_color_buffer_float'),touch:document.body.classList.contains('mobile')}
    })
    assert.equal(report.gl.touch,touch)
    await shot('atlas')
    const query=touch?'OCBC Skyway':'Address Sky View'
    await page.locator('#search').fill(query)
    await page.waitForFunction(q=>document.querySelector('#match-0 small')?.textContent===q,query)
    if(touch)await press('#match-0')
    else await page.locator('#search').press('Enter')
    await act('enter')
    await page.waitForSelector('.power-tray',{timeout:92000})
    assert.equal(await page.locator('.location small').textContent(),query)
    await page.waitForTimeout(820)
    await shot('start')
    await act('view')
    await page.waitForFunction(()=>document.querySelector('[data-act=view] span')?.textContent==='Aerial')
    await page.waitForTimeout(740)
    await shot('street')
    await act('view')
    await act('home')
    await page.waitForTimeout(1400)
    const x=Math.round(viewport.width*.503),y=Math.round(viewport.height*.515)
    await (touch?page.touchscreen.tap(x,y):page.mouse.click(x,y))
    await page.waitForFunction(()=>Number(document.querySelector('#down')?.textContent)+Number(document.querySelector('#hurt')?.textContent)>0,null,{timeout:34000})
    report.impact=await page.locator('.counters').textContent()
    await shot('impact')
    await act('resetAsk')
    await press('dialog [data-act=reset]')
    await page.waitForFunction(()=>document.querySelector('#down')?.textContent==='0'&&document.querySelector('#hurt')?.textContent==='0')
    await shot('reset')
    await act('leave')
    await page.waitForSelector('#search',{timeout:41000})
    if(extra){
      await page.locator('#search').fill(extra)
      await page.waitForFunction(q=>document.querySelector('#match-0 b')?.textContent===q,extra)
      await press('#match-0')
      assert.equal(tiles,0)
      streaming=true
      await act('enter')
      await page.waitForSelector('.power-tray',{timeout:85000})
      await page.waitForTimeout(750)
      report.stream={extra,tiles}
      assert.ok(tiles>0,'Expected external map data')
      assert.equal(await page.locator('.location b').textContent(),extra)
      await shot('stream')
      await act('leave')
      await page.waitForSelector('#search',{timeout:30000})
    }
    if(await page.evaluate(()=>document.querySelector('#game').getContext('webgl2').getError()))note('WebGL error after leaving the city')
  }catch(e){note(e.stack||e);await shot('failure').catch(()=>{})}
  finally{
    writeFileSync(out+'/report.json',JSON.stringify(reports,null,2))
    console.log(spec,report.version,report.gl,report.views.length,report.impact,errors.length,errors[0]?.slice(0,560))
    await browser.close()
  }
}
assert.ok(reports.every(r=>!r.errors.length),'See '+out+'/report.json')
