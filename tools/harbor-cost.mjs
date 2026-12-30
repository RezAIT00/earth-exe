// Developer diagnostic, not shipped. A blocking one-pixel read includes GPU
// completion. Treat these as paired frame costs, not estimates of game FPS.
import { chromium } from 'playwright'
import { snapshotTiles } from './geo/tiles.mjs'
import { mkdirSync,writeFileSync } from 'node:fs'
const output=process.argv[2]||'harbor-cost'
const report=[]
const browser=await chromium.launch({channel:'chromium',args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--enable-webgl','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
try{
  mkdirSync('artifacts/'+output,{recursive:true})
  for(const [name,low] of [['London',false],['Singapore',false],['London',true],['Singapore',true]]){
    const viewport=low?{width:844,height:390}:{width:1280,height:720}
    const page=await browser.newPage({viewport,hasTouch:low})
    await snapshotTiles(page)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',e=>{if(/INVALID_OPERATION|GL_INVALID|shader error|context lost/i.test(e.text()))errors.push(e.text())})
    await page.goto('http://127.0.0.1:5184/tools/lab.html?m='+name+'&day=.27&low='+Number(low),{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.ready,null,{timeout:90000})
    await page.waitForTimeout(660)
    const result=await page.evaluate(({name,low})=>{
      const {w,draw}=window
      const gl=w.ctx.renderer.getContext(),dbg=gl.getExtension('WEBGL_debug_renderer_info')
      const gpu=dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):'unknown'
      const view=w.ctx.root.getObjectByName('Water | harbor').material.uniforms
      const enabled=w.water.reflect,disabled=()=>{view.harborReady.value=0}
      const sample=new Uint8Array(4),f=w.rig.current
      const focus=name==='London'?[452,29,314,170,.105,1.5]:[f.x,f.height,f.z,f.distance,f.pitch,f.yaw]
      const samples=[]
      for(const mode of [true,false,true,true,false,false,true]){
        w.water.reflect=mode?enabled:disabled
        for(let j=-4;j<24;j++){
          const [x,y,z,r,p,yaw]=focus
          w.rig.lookAt(x,y,z,r,p,yaw+j*.0036,true)
          const start=performance.now()
          draw(1/40)
          gl.readPixels(1,1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,sample)
          if(gl.isContextLost())throw Error('Context lost')
          const ms=performance.now()-start
          if(j>=0)samples.push({mode,ms,calls:w.ctx.renderer.info.render.calls,triangles:w.ctx.renderer.info.render.triangles,ready:view.harborReady.value})
        }
      }
      const byMode=[false,true].map(mode=>{
        const rows=samples.slice(24).filter(x=>x.mode===mode).sort((a,b)=>a.ms-b.ms)
        return {mode,frames:rows.length,median:rows[rows.length/2].ms,p90:rows[Math.floor(rows.length*.9)].ms,
          avgCalls:rows.reduce((n,r)=>n+r.calls,0)/rows.length,avgTris:Math.round(rows.reduce((n,r)=>n+r.triangles,0)/rows.length),
          ready:rows.reduce((n,r)=>n+r.ready,0)}
      })
      return {gpu,focus,byMode,allocated:!!view.harborPlate.value,samples}
    },{name,low})
    report.push({name,low,viewport,...result,errors})
    writeFileSync('artifacts/'+output+'/results.json',JSON.stringify(report,null,2))
    console.log(name,low,JSON.stringify(result.byMode))
    if(errors.length||result.allocated===low)throw Error(errors.join('\n')||name+' unexpected profile')
    await page.close()
  }
}finally{await browser.close()}
