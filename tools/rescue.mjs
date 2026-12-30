// Walk complete routes via Chromium keyboard/mouse or simultaneous touch.
// No position writes, time skips or scripted checkpoint triggers.
import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import fs from 'node:fs'
const [label='route',mode='desktop',...places]=process.argv.slice(2)
const touch=mode==='touch',root='artifacts/'+label
fs.mkdirSync(root,{recursive:true})
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--enable-webgl','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
const W=touch?844:1440,H=touch?390:810
const errors=[],report=[]
try {
  for(const name of places.length?places:['nyc','evanston','sf','chicago']){
    const page=await browser.newPage({viewport:{width:W,height:H},isMobile:touch,hasTouch:touch,deviceScaleFactor:1})
    page.on('console',m=>{if(m.type()==='error'){console.error(m.text().slice(0,500));errors.push(m.text())}})
    page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
    await page.goto('http://127.0.0.1:5184/tools/lab.html?m='+name+(touch?'&low=1':''))
    await page.waitForFunction(()=>window.ready,undefined,{timeout:60000})
    const shot=async k=>{
      await page.evaluate(()=>draw(0))
      await page.screenshot({path:root+'/'+name+'-'+k+'.png',timeout:20000})
    }
    const intro=await page.evaluate(()=>{
      w.beginRescue()
      window.ends=[]
      w.finished=result=>ends.push(result)
      window.moveCount=0
      const start=w.rescue.time
      w.update(.1,true)
      const paused=w.rescue.time===start
      w.update(.016,false)
      const canStrike=w.impact('wave',0,0,0,1)
      return {route:w.route.street,start:w.route.points[0],length:w.route.length,canStrike,paused,mode:w.frame.mode}
    })
    console.log(name,JSON.stringify(intro))
    assert.equal(intro.paused,true);assert.equal(intro.canStrike,false);assert.equal(intro.mode,'street')
    await shot('start')
    const cdp=await page.context().newCDPSession(page)
    const send=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points})
    const left={x:92,y:H-93,id:1}
    const move={...left,y:H-164}
    if(touch){
      await send('touchStart',[left])
      await send('touchMove',[move])
    }else{
      await page.keyboard.down('Shift')
      await page.keyboard.down('w')
    }
    let t=0,lastX=0,lastZ=0,stuck=0,highest=0
    const visits=[],trace=[]
    let nextShot=12
    for(let round=0;round<1250;round++){
      const s=await page.evaluate(()=>{
        const p=w.camera.position,r=w.rescue
        const [x,z]=r.guide
        const delta=w.camera.rotation.y-Math.atan2(p.x-x,p.z-z)
        return {x:p.x,z:p.z,time:r.time,stop:r.stop,guide:r.guide,result:r.result,turn:Math.atan2(Math.sin(delta),Math.cos(delta))}
      })
      if(process.env.TRACE&&s.time>=nextShot){
        const data=await page.evaluate(()=>{
          const {x,y,z}=w.camera.position
          const props=w.ctx.props.at(x,z).filter(p=>p.present()&&Math.hypot(x-p.x,z-p.z)<p.radius+2)
            .map(({x,z,bottom,top,radius})=>[x,z,bottom,top,radius])
          const rubble=[]
          for(const s of w.city.sections){
            if(s.phase!=='falling'&&s.phase!=='settled')continue
            const b=w.city.buildings[s.buildingId],p=w.camera.position.clone().set(b.x,(s.y0+s.y1)*.5,b.z).applyMatrix4(s.matrix)
            if(Math.hypot(p.x-x,p.z-z)>1+Math.hypot(b.w,b.d,s.y1-s.y0)*.5)continue
            rubble.push({id:s.buildingId,phase:s.phase,center:p.toArray(),size:[b.w,b.d,s.y1-s.y0]})
          }
          const ahead=[]
          for(let i=-2;i<=8;i++){
            const u=x-i*.25*Math.sin(w.camera.rotation.y),v=z-i*.25*Math.cos(w.camera.rotation.y)
            ahead.push(w.ctx.groundDamage?.(u,v)??w.ctx.walkSurface?.(u,v)??null)
          }
          return {eye:[x,y,z],water:w.ctx.waterHeight(x,z),land:w.ctx.walkSurface?.(x,z),props,rubble,ahead,
            velocity:w.frame.dt,guide:w.rescue.guide,effects:w.frame.disasters.map(d=>[d.type,d.x,d.z])}
        })
        trace.push({time:s.time,...data})
        fs.writeFileSync(root+'/'+name+'-trace.json',JSON.stringify(trace,null,2))
        if([12,15,18,22,26,40,65,78].includes(nextShot))await shot('trace-'+nextShot)
        nextShot++
      }
      if(s.stop>highest||s.result){
        visits.push(s)
        highest=s.stop
        await shot('point-'+s.stop)
      }
      if(s.result)break
      if(Math.hypot(s.x-lastX,s.z-lastZ)<(s.time-t)*.93)stuck+=s.time-t
      else stuck=0
      lastX=s.x;lastZ=s.z;t=s.time
      if(stuck>4){console.log('stuck',JSON.stringify(s));break}
      const deg=s.turn+(stuck>.38?.66:0)
      const dx=Math.max(-W*.206,Math.min(W*.206,deg/(touch?.004:.0036)))
      if(Math.abs(dx)>6.1) {
        if(touch){
          const aim={id:2,x:W*.695,y:H*.39}
          await send('touchStart',[move,aim])
          await send('touchMove',[move,{...aim,x:aim.x+dx}])
          await send('touchEnd',[{...aim,x:aim.x+dx}])
        }else{
          await page.mouse.move(W*.47,H*.48)
          await page.mouse.down({button:'right'})
          await page.mouse.move(W*.47+dx,H*.48)
          await page.mouse.up({button:'right'})
        }
      }
      const count=Math.abs(s.turn)>.32?1:3
      await page.evaluate(count=>{for(let j=0;j<count&&!w.rescue.result;j++)w.update(6/60,false)},count)
    }
    if(touch)await send('touchEnd',[])
    else{
      await page.keyboard.up('w')
      await page.keyboard.up('Shift')
    }
    const end=await page.evaluate(()=>({result:w.rescue.result,ends,down:w.report.down,people:w.crowd.evacuated,time:w.frame.time}))
    console.log(name,JSON.stringify(end))
    const saved=await page.evaluate(()=>{
      w.reset()
      w.update(0,false)
      return w.frame.time===0&&w.rescue===undefined&&!w.report.down&&w.crowd.evacuated===0
    })
    let timeout
    if(name==='evanston'){
      timeout=await page.evaluate(()=>{
        w.beginRescue()
        for(let k=0;k<963&&!w.rescue.result;k++)w.update(.1,false)
        return {result:w.rescue.result,ends:ends.length}
      })
      console.log(name,'timeout',JSON.stringify(timeout))
    }
    report.push({name,intro,visits,end,saved,timeout})
    await page.close()
    fs.writeFileSync(root+'/routes.json',JSON.stringify({report,errors},null,2))
  }
  for(const r of report){
    assert.ok(r.saved)
    assert.ok(r.end.result?.won,r.name+' did not complete')
    assert.equal(r.end.ends.length,1)
    assert.equal(r.end.people,r.end.result.rescued)
    assert.ok(r.end.people>0)
    if(r.timeout){assert.equal(r.timeout.ends,2);assert.equal(r.timeout.result.won,false)}
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
