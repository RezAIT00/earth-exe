import {chromium} from 'playwright'
import fs from 'node:fs'
const [folder='cost',query='m=evanston',preset='street',ms='1']=process.argv.slice(2)
const browser=await chromium.launch({channel:'chromium',headless:true,args:[
  '--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--enable-webgl','--disable-frame-rate-limit',
  '--disable-background-timer-throttling','--disable-renderer-backgrounding'
]})
const page=await browser.newPage({viewport:{width:1440,height:900}})
try{
 page.on('pageerror',e=>console.log('error',e.message))
 page.on('console',m=>{if(m.type()==='error'||m.text().startsWith('GL ')||/context lost|shader compilation/i.test(m.text()))console.log(m.text().slice(0,360))})
 let err=false
 page.on('response',r=>{if(r.status()>=500)err=true})
 for(let attempt=0;attempt<5;attempt++){
   err=false
   await page.goto('http://127.0.0.1:5184/tools/lab.html?'+query)
   const deadline=Date.now()+49000
   while(!err && !await page.evaluate(()=>window.ready) && Date.now()<deadline)
     await page.waitForTimeout(230)
   if(!err && await page.evaluate(()=>window.ready))break
   if(attempt===4)throw new Error('Unable to initialize test map')
   await page.waitForTimeout(650)
 }
 const info=await page.evaluate(({preset,scale,groups})=>{
   const r=w.ctx.renderer,root=w.ctx.root,camera=w.camera
   const ctx=r.getContext(),pixel=new Uint8Array(4)
   const gpu=()=>{
     ctx.readPixels(0,0,1,1,ctx.RGBA,ctx.UNSIGNED_BYTE,pixel)
     if(ctx.isContextLost())throw new Error('WebGL context lost during GPU benchmark')
   }
   r.setDrawingBufferSize(1440,900,scale)
   w.post.resize(1440,900,scale)
   if(preset==='street')w.street()
   if(preset==='glass'||preset==='glass-static'){
     w.rig.lookAt(-169,272,-382,164,.195,-2.21,true)
     if(preset==='glass-static')w.skyline?.dispose()
   }
   if(preset==='district'||preset==='district-static'){
     w.rig.lookAt(-92,118,-122,855,.24,1.57,true)
     if(preset==='district-static')w.skyline?.dispose()
   }
   if(preset==='overlap'||preset==='aftermath'||preset==='blast'){
     w.rig.lookAt(-112,155,-136,900,.41,1.6,true)
     w.reset()
     draw(0)
     const storms=preset==='blast'?['atomic']:['volcano','atomic','sinkhole','wave','geyser','boulder','laser','hail']
     for(const [i,key] of storms.entries()){
       w.impact(key,-112+(i%3-1)*19,(i%2)*7,-136+(i%4-2)*17,1.17)
       w.update(1/30,false)
     }
     const finish=preset==='aftermath'?675:preset==='blast'?95:142
     advance(finish-storms.length)
   }
   if(preset==='postquake'){
     w.reset();w.street();draw(.02);w.impact('quake',-74,0,-444,1.29);advance(100)
   }
   if(preset==='tornado'){
     w.reset();w.rig.lookAt(-92,118,-122,855,.24,1.57,true)
     draw(.02);w.impact('tornado',52,0,-90,1.41);advance(147)
   }
   if(preset==='fire'){
     w.reset();w.street(-30,-29,[-47,-17]);draw(.02)
     w.impact('lightning',-46,5.4,-18,.82);advance(35)
   }
   if(preset==='wave'){
     w.reset();w.rig.lookAt(134,10,-276,236,.35,-1.29,true)
     draw(.02);w.impact('wave',152.7,0,-271.875,1.1);advance(136)
   }
   if(preset==='drone')w.rig.lookAt(-731,6,493,115,.38,-1.24,true)
   if(preset==='wood')w.street(410,237,[385,254])
   for(let i=0;i<20;i++)w.update(.016,false)
   for(let i=0;i<10;i++)draw(.018)
   if(preset.startsWith('glass')||preset.startsWith('district'))for(let i=0;i<22;i++)draw(.037)
   const seen=[],calls=[],cost={}
   root.traverseVisible(o=>{if(o.isMesh||o.isPoints)seen.push(o)})
   const render=()=>{r.info.reset();w.post.render()}
   gpu()
   const f=r.renderBufferDirect
   r.renderBufferDirect=function(...a){
     const [camera,scene,g,m,o]=a
     const t=r.info.render.triangles
     const result=f.apply(this,a)
     const line=[o.id,o.parent?.name??'',o.name||g.name||m.name||o.type,m.name||m.type,r.info.render.triangles-t]
     calls.push(line)
     return result
   }
   render();gpu();r.renderBufferDirect=f
   calls.sort((a,b)=>b[4]-a[4])
   const dict=o=>o.name+' '+o.parent?.name+' '+o.material?.name
   function time(name,fun,n=4){
     fun();fun();gpu()
     const times=[]
     for(let j=0;j<3;j++){
       const start=performance.now()
       for(let k=0;k<n;k++)fun()
       gpu()
       times.push((performance.now()-start)/n)
     }
     times.sort((a,b)=>a-b)
     cost[name]=[+times[1].toFixed(2),r.info.render.calls,r.info.render.triangles]
   }
   time('baseline',render)
   if(!cost.baseline[1])throw new Error('Baseline rendered no draw calls')
   for(const name of groups?groups.split(','):['Woodland','terminal shoots','crown survey','distant survey','Grove /','Grove / grasses','Grove / wood|Grove / branch','Grove / photosynthesis','streets/','canopy/','Outskirts|Outer tree','Lawns','Bent grass|Fescue','Homes|Residential','garden|Botany|hedge','Crowd|Traffic|Car|Pedestrian|Bicycle|Cycling','Ground|Roads|Lakeshore|water|asphalt|gravel|sidewalk','Steeple|church|poles|Catenaries']){
     const matched=seen.filter(o=>new RegExp(name,'i').test(dict(o)))
     if(!matched.length)continue
     for(const o of matched)o.visible=false
     time('no '+name,render)
     for(const o of matched)o.visible=true
   }
   w.post.enabled=false
   time('direct',render)
   w.post.enabled=true
   time('again',render)
   time('simulation',()=>w.update(.016,false),25)
   time('play',()=>draw(.016),7)
   return {cost,calls}
 },{preset,scale:+ms,groups:process.argv[6]})
 fs.writeFileSync('artifacts/'+folder+'.json',JSON.stringify(info,null,2))
 console.log(info.cost)
 console.log(info.calls.slice(0,30).map(([id,p,n,m,c])=>n+': '+c).join(' | '))
}finally{await browser.close()}
