// Automated layout checks run against Vite dev or a production preview.
import {chromium} from 'playwright'
import fs from 'node:fs'
const [name='devices',url='http://127.0.0.1:5184/']=process.argv.slice(2)
const out='artifacts/'+name
fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']})
let failed=0
try {
  for(const mobile of [true,false]){
    const sizes=mobile?[[844,390],[667,375],[568,320],[932,430],[740,360],[1080,540],[1024,768],[390,844]]:
      [[1440,900],[1920,1080],[1280,720],[1024,650],[800,600],[1360,635],[980,507]]
    const p=await browser.newPage({viewport:{width:sizes[0][0],height:sizes[0][1]},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:mobile?2:1})
    p.on('pageerror',e=>{failed++; console.log('Script error',e.message.slice(0,150))})
    p.on('console',e=>{if(e.type()==='error')console.log(e.text().slice(0,100))})
    await p.goto(url,{waitUntil:'domcontentloaded'})
    await p.waitForSelector('#startup[hidden]',{state:'attached',timeout:24000})
    await p.evaluate(()=>document.fonts.ready)
    for(const [width,height] of sizes) {
      await p.setViewportSize({width,height})
      await p.waitForTimeout(440)
      const screen=width+'x'+height
      await p.screenshot({path:out+'/'+screen+'.png',scale:'css'})
      const flags=await p.evaluate(mobile=>{
        const files=[]
        for(const el of document.querySelectorAll('.brand,.sites,.station,.launch,.atlas-tools button,.search-box,.atlas-credits')){
          const b=el.getBoundingClientRect()
          if(!b.width||!b.height)continue
          const x=b.x+b.width*.5,y=b.y+b.height*.5
          const name=el.dataset.city||el.className
          if(b.x<0||b.y<0||b.right>innerWidth+.5||b.bottom>innerHeight+.5)files.push(name+' offscreen '+b.y.toFixed(0)+'-'+b.bottom.toFixed(0))
          if(el.tagName==='BUTTON'&&!el.contains(document.elementFromPoint(x,y)))files.push(name+' obscured')
          if(mobile&&el.tagName==='BUTTON'&&(b.width<43.8||b.height<43.8))files.push(name+' touch size')
          if(el.tagName==='BUTTON'&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1))files.push(name+' clipped')
        }
        return files
      },mobile)
      console.log(screen,flags.join(', ')||'ok')
      if(flags.length&&width>height)failed++
    }
    await p.close()
  }
} finally {await browser.close()}
if(failed)process.exitCode=1
