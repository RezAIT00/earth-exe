// Compare the same moving geometry from each camera sample, plus transitions
// between resolutions. No output processing, sharpening or image substitution.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import sharp from 'sharp'
const [tag='motion',city='nyc']=process.argv.slice(2)
if(!/^[\w-]+$/.test(tag))throw Error('Invalid report name')
const folder='artifacts/'+tag
fs.mkdirSync(folder,{recursive:true})
const width=+(process.env.W||1440),height=+(process.env.H||900)
const browser=await chromium.launch({channel:'chromium',headless:true,args:[
  '--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--enable-webgl',
  '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-frame-rate-limit']})
const rows=[],errors=[]
const modes={native:[1,1],stretch:[44/64,44/64],rebuild:[44/64,1],balanced:[44/64,56/64]}
const shots=['still','pan','orbit','stop','burst','collapse','stopped','clean']
try{
 const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 p.on('console',m=>{
   if(m.type()==='error'||/context lost|INVALID_|shader error/i.test(m.text())){
     errors.push(m.text().slice(0,750));console.error(errors.at(-1))
   }
 })
 if(process.env.VARIANTS)await (await import('../artifacts/'+process.env.VARIANTS+'.mjs')).default(p,city)
 await p.goto('http://127.0.0.1:5184/tools/lab.html?m='+encodeURIComponent(city))
 await p.waitForFunction(()=>window.ready,null,{timeout:90000})
 const measure=await p.evaluate(async (modes)=>{
   const r=w.ctx.renderer,gl=r.getContext(),pixel=new Uint8Array(4)
   const drain=()=>{gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);if(gl.isContextLost())throw Error('gpu lost')}
   window.resizeToMode=([src,out])=>{
     r.setDrawingBufferSize(innerWidth,innerHeight,out)
     w.resize(innerWidth,innerHeight,src,out)
   }
   window.batch=(n,dt=1/30)=>{for(let i=0;i<n;i++)draw(dt)}
   batch(40)
   const samples={}
   for(let iter=0;iter<3;iter++)for(const [id,m] of (iter%2?Object.entries(modes).reverse():Object.entries(modes))){
     resizeToMode(m)
     batch(7);drain()
     const then=performance.now()
     batch(14);drain()
     ;(samples[id]??=[]).push(+((performance.now()-then)/14).toFixed(2))
   }
   return samples
 },modes)
 console.log('GPU synchronized time (ms)',measure)
 for(const [id,m] of Object.entries(modes)){
   await p.evaluate(m=>{
     w.reset()
     w.rig.home(true)
     resizeToMode(m)
     draw(0)
     window.initial={...w.rig.current}
     batch(32)
   },m)
   for(const name of shots){
     const state=await p.evaluate(name=>{
       const sweep=(a,b,amount)=>{
         for(let i=1;i<=amount;i++){
           const yaw=initial.yaw+a+(b-a)*i/amount
           w.rig.setPose({...initial,yaw})
           draw(1/30)
         }
       }
       if(name==='pan')sweep(0,.092,16)
       if(name==='orbit')sweep(.092,.576,14)
       if(name==='stop')batch(16)
       if(name==='burst'){
         w.impact('meteor',initial.x,initial.height*.34,initial.z,1.24)
         batch(37)
       }
       if(name==='collapse')batch(32)
       if(name==='stopped'){batch(10);draw(0)}
       if(name==='clean'){w.reset();w.rig.home(true);batch(18)}
       return {eye:w.camera.position.toArray(),time:w.frame.time,down:w.report.down,hit:w.report.hurt,mode:w.frame.mode}
     },name)
     await p.screenshot({path:folder+'/'+name+'-'+id+'.png',scale:'css',timeout:23000})
     rows.push({name,id,...state})
   }
   assert.equal(errors.length,0)
   console.log('Completed',id,rows.at(-3).down,rows.at(-3).hit)
 }
 const metrics=[]
 for(const name of shots){
   const images=await Promise.all(Object.keys(modes).map(m=>sharp(folder+'/'+name+'-'+m+'.png').greyscale().raw().toBuffer()))
   const pose=rows.filter(r=>r.name===name)
   const travel=Math.max(...pose.map(({eye})=>Math.hypot(...eye.map((x,i)=>x-pose[0].eye[i]))))
   const [ref,...modesToCheck]=images
   const metricsByMode=modesToCheck.map(values=>{
     assert.equal(values.length,ref.length)
     let err=0,high=0,edge=0,n=0
     for(let i=width+1;i<ref.length-width-1;i++){
       const d=Math.abs(values[i]-ref[i])
       err+=d
       if(d>38)high++
       if(Math.abs(ref[i-1]-ref[i+1])+Math.abs(ref[i-width]-ref[i+width])>25){edge+=d;n++}
     }
     return [err/ref.length,edge/Math.max(1,n),100*high/ref.length].map(x=>+x.toFixed(3))
   })
   const [stretch,rebuild,balanced]=metricsByMode
   metrics.push({name,travel,stretch,rebuild,balanced})
 }
 console.table(metrics)
 fs.writeFileSync(folder+'/receipt.json',JSON.stringify({measure,rows,metrics,errors},null,2))
 assert.deepEqual(errors,[])
 assert.ok(metrics.filter(m=>m.name==='still'||m.name==='pan'||m.name==='stop').every(m=>m.travel<.0001))
 assert.ok(metrics[0].rebuild[1]<metrics[0].stretch[1],'No measured edge improvement on the static city')
}finally{await browser.close()}
