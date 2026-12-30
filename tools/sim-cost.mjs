// Exercise the real fixed-step world with clustered events. Run against the Vite lab.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const [name='sim-cost',query='m=nyc',set='cataclysm',runs='2']=process.argv.slice(2)
const low=query.includes('low=1')
const browser=await chromium.launch({channel:'chromium',headless:true,args:[
  '--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--enable-webgl',
  '--disable-frame-rate-limit','--disable-renderer-backgrounding','--disable-background-timer-throttling'
]})
const page=await browser.newPage({viewport:low?{width:844,height:390}:{width:1280,height:720}})
const errors=[]
const evidence={query,set,runs:[],errors}
fs.mkdirSync('artifacts',{recursive:true})
page.on('console',m=>{if(m.type()==='error'||/shader error|context lost|WebGL: INVALID/i.test(m.text()))errors.push(m.text().slice(0,650))})
page.on('pageerror',e=>errors.push(e.message))
try{
  await page.goto('http://127.0.0.1:5184/tools/lab.html?'+query)
  await page.waitForFunction(()=>window.ready,null,{timeout:56000})
  await page.evaluate(()=>{
    const names=Object.keys(w.timings)
    if(names.length!==w.systems.length)throw Error('World/system names diverged')
    window.meter={}
    w.systems.forEach((v,i)=>{
      for(const fn of ['onEvent','update','step']){
        if(!v[fn])continue
        const original=v[fn],key=names[i]+'.'+fn
        v[fn]=function(a){
          const start=performance.now()
          const result=original.call(this,a)
          const elapsed=performance.now()-start
          const m=meter[key]??(meter[key]={total:0,calls:0,worst:0})
          m.total+=elapsed;m.calls++;m.worst=Math.max(m.worst,elapsed)
          return result
        }
      }
    })
    for(let i=0;i<16;i++)draw(.055)
    w.reset()
    draw(0)
  })
  let cdp
  if(process.env.TRACE_SIM==='1'){
    cdp=await page.context().newCDPSession(page)
    await cdp.send('Profiler.enable')
    await cdp.send('Profiler.setSamplingInterval',{interval:650})
    await cdp.send('Profiler.start')
  }
  for(let run=0;run<Number(runs);run++){
    const data=await page.evaluate(({set,run})=>{
      const local=w.city.map.id==='evanston'
      const x=local?151:-112,z=local?-271:-136
      const orders={
        local:['shatter','ignite','wrecking','geyser','boulder','sinkhole','laser','hail'],
        cataclysm:['volcano','atomic','sinkhole','wave','geyser','boulder','laser','hail'],
        elements:['lightning','quake','wave','meteor','singularity','tornado','ignite','shatter']
      }
      const powers=orders[set]||set.split(',')
      w.rig.lookAt(x,local?12:155,z,local?420:900,.41,local?-1.3:1.6,true)
      if(run===0)w.reset()
      else w.replay()
      draw(0)
      if(w.clockTick!==0||w.report.hurt||w.report.down||w.report.cost||w.frame.disasters.length)throw Error('Stale world after reset')
      window.meter={}
      const renderer=w.ctx.renderer,gl=renderer.getContext()
      const marks=[],samples=[],gpu=[],drops=[],pixel=new Uint8Array(4)
      const sample=(t)=>{
        const status={tick:w.clockTick,active:w.frame.disasters.length,down:0,hurt:0,window:0,integrity:0,heat:0,settled:0,falling:0}
        for(const b of w.city.buildings){
          if(!Number.isFinite(b.integrity))throw Error('Non-finite building '+b.id)
          status.window+=b.brokenPanes||0
          if(b.collapsed||b.sections.some(s=>s.phase!=='intact'))status.down++
          else if(b.integrity<.995||b.brokenPanes)status.hurt++
          for(const s of b.sections){
            if(!Number.isFinite(s.heat+s.integrity)||!s.matrix.elements.every(Number.isFinite))throw Error('Non-finite section in building '+b.id)
            status.integrity+=Math.round(s.integrity*1e5);status.heat+=Math.round(s.heat*1e5)
            if(s.phase==='settled')status.settled++
            if(s.phase==='falling')status.falling++
          }
        }
        if(!Object.values(w.report).every(Number.isFinite))throw Error('Non-finite damage counters')
        const ground=[]
        for(let j=-88;j<=88;j+=11)for(let k=-88;k<=88;k+=11){
          const g=w.ctx.groundDamage?.(x+j,z+k)??w.ctx.soilHeight?.(x+j,z+k)??0
          const h=w.ctx.waterHeight(x+j,z+k)
          if(!Number.isFinite(g)||!Number.isFinite(h))throw Error('Non-finite terrain or water')
          ground.push(g)
        }
        status.minGround=+Math.min(...ground).toFixed(3)
        status.maxGround=+Math.max(...ground).toFixed(3)
        const start=performance.now()
        renderer.info.reset()
        w.render()
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
        if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('WebGL error at tick '+status.tick)
        gpu.push({t,draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,ms:+(performance.now()-start).toFixed(2)})
        marks.push(status)
      }
      for(let i=0;i<660;i++){
        if(!run&&i<powers.length){
          const val=w.impact(powers[i],x+(i%3-1)*19,(i%2)*7,z+(i%4-2)*17,1.17)
          if(!val)throw Error('Refused '+powers[i])
        }
        const t=performance.now()
        w.update(1/30,false)
        const ms=performance.now()-t
        samples.push(ms)
        if(ms>25)drops.push([i,+ms.toFixed(2)])
        if([7,29,59,89,149,239,329,419,539,599,659].includes(i))sample((i+1)/30)
      }
      const cost=Object.entries(meter).map(([key,m])=>({key,total:+m.total.toFixed(1),calls:m.calls,worst:+m.worst.toFixed(2)})).sort((a,b)=>b.total-a.total)
      samples.sort((a,b)=>a-b)
      const times=[.5,.90,.95,.99,1].map(p=>+samples[Math.min(samples.length-1,Math.floor(samples.length*p))].toFixed(2))
      return {times,cost,drops,gpu,marks,actions:w.actionLog.length}
    },{set,run})
    evidence.runs.push(data)
    console.log('run',run,'ms med/p90/p95/p99/max',data.times,'top',data.cost.slice(0,8).map(v=>v.key+' '+v.total).join(', '),'end',JSON.stringify(data.marks.at(-1)))
    assert.equal(data.marks.at(-1).active,0)
    assert.equal(data.actions,data.marks[0].active)
    assert.equal(errors.length,0,errors.join(' ').slice(0,320))
  }
  if(cdp){
    const {profile}=await cdp.send('Profiler.stop')
    fs.writeFileSync('artifacts/'+name+'.cpuprofile',JSON.stringify(profile))
  }
  for(const r of evidence.runs.slice(1))assert.deepEqual(r.marks,evidence.runs[0].marks)
} finally {
  fs.writeFileSync('artifacts/'+name+'.json',JSON.stringify(evidence,null,2))
  await browser.close()
}
