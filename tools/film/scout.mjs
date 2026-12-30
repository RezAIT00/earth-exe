// Compact contact sheets for camera and event timing. Uses real simulation
// steps and the same camera as capture.mjs. Intermediate frames skip drawing.
import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import {trace} from './takes.mjs'
import {snapshotTiles} from '../geo/tiles.mjs'
import sharp from 'sharp'
const [name,...keys]=process.argv.slice(2)
if(!name||!/^[\w-]+$/.test(name)||!keys.length)throw Error('scout.mjs folder take [take...]')
const folder='artifacts/'+name
mkdirSync(folder,{recursive:true})
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--use-angle=d3d11','--enable-gpu',
  '--ignore-gpu-blocklist','--enable-webgl','--disable-renderer-backgrounding','--disable-background-timer-throttling']})
try{
  for(const key of keys){
    const take=trace(key,30)
    const page=await browser.newPage({viewport:{width:960,height:540}})
    try{
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('console',m=>{if(m.type()==='error'||/texture units|INVALID_OPERATION|GL_INVALID|context lost|shader error/i.test(m.text()))errors.push(m.text())})
      if(take.place)await snapshotTiles(page)
      const url='http://127.0.0.1:5184/tools/lab.html?m='+encodeURIComponent(take.place??take.map)+'&day='+take.day
      await page.addInitScript(()=>{
        let s=21407091
        Math.random=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
      })
      await page.goto(url,{waitUntil:'domcontentloaded'})
      await page.waitForFunction(()=>window.ready===true,null,{timeout:85000})
      await page.waitForLoadState('networkidle',{timeout:25000})
      const prefix=folder+'/'+key
      const result=await page.evaluate(({map,frames})=>{
        const {w}=window
        if(w.city.map.id!==map)throw Error(w.city.map.id+' unexpected map '+map)
        w.reset()
        w.rig.lookAt(...frames[0].pose,true)
        for(let i=0;i<4;i++)window.draw(0)
        const samples=[]
        const wanted=new Set(Array.from({length:12},(_,i)=>Math.round((frames.length-1)*i/11)))
        for(const {id,pose,event} of frames){
          if(event&&!w.impact(event.power,...event.spot,event.strength))throw Error('Event rejected at '+id)
          w.rig.lookAt(...pose,true)
          w.update(1/30,false)
          if(wanted.has(id)){
            w.render()
            samples.push({id,time:w.frame.time,cam:w.camera.position.toArray(),report:{...w.report},
              image:w.ctx.canvas.toDataURL('image/jpeg',.93).split(',')[1]})
          }
        }
        return samples
      },{map:take.map,frames:take.frames})
      if(errors.length)throw Error(errors.join(','))
      const w=400,h=225,images=[]
      for(const [i,s] of result.entries()){
        const file=Buffer.from(s.image,'base64')
        delete s.image
        writeFileSync(prefix+'-'+s.id+'.jpg',file)
        images.push({input:await sharp(file).resize(w,h).png().toBuffer(),left:i%3*w,top:Math.floor(i/3)*h})
      }
      await sharp({create:{width:w*3,height:h*4,channels:3,background:'#10151b'}}).composite(images).png().toFile(prefix+'.png')
      writeFileSync(prefix+'.json',JSON.stringify(result,null,2))
      console.log(key,result.map(x=>x.id+'@'+x.report.down).join(' '))
    }finally{await page.close()}
  }
}finally{await browser.close()}
