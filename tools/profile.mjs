import { chromium } from 'playwright'
import fs from 'node:fs'
const [name='baseline',q='m=nyc',profile='all']=process.argv.slice(2)
const b=await chromium.launch({channel:'chromium',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--enable-webgl','--disable-frame-rate-limit','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
const p=await b.newPage({viewport:{width:1440,height:900}})
p.on('console',m=>{if(m.type()==='error'||m.text().startsWith('GL'))console.log(m.text().slice(0,600))})
p.on('pageerror',m=>console.log(m.message))
try {
  await p.goto('http://127.0.0.1:5184/tools/lab.html?'+q)
  await p.waitForFunction(()=>window.ready,undefined,{timeout:36000})
  const results=await p.evaluate(async profile=>{
    const rr=w.ctx.renderer
    const cx=rr.getContext()
    const pix=new Uint8Array(4)
    const fence=()=>cx.readPixels(0,0,1,1,cx.RGBA,cx.UNSIGNED_BYTE,pix)
    const calls=[],seen=[]
    const f=rr.renderBufferDirect
    rr.renderBufferDirect=function(...a){
      const [camera,scene,g,m,o]=a
      const t0=rr.info.render.triangles
      const result=f.apply(this,a)
      if(!o.isLight)calls.push([o.id,o.name||o.parent?.name||g.name||m.name||o.type,o.type,m.name,rr.info.render.triangles-t0])
      return result
    }
    draw(.02);fence();rr.renderBufferDirect=f
    calls.sort((a,b)=>b[4]-a[4])
    w.ctx.scene.traverseVisible(o=>{if(o.isMesh||o.isPoints)seen.push(o)})
    const render=()=>{rr.info.reset();w.render()}
    const checks=[]
    function loop(what,fun,count=12){
      const sample=[]
      for(let warm=0;warm<3;warm++)fun()
      fence()
      for(let k=0;k<4;k++){
        const t=performance.now()
        for(let i=0;i<count;i++)fun()
        fence()
        sample.push((performance.now()-t)/count)
      }
      sample.sort((a,b)=>a-b)
      checks.push([what,+((sample[1]+sample[2])*.5).toFixed(1),rr.info.render.calls,rr.info.render.triangles])
    }
    loop('sim',()=>w.update(.033,false),22)
    loop('render',render,8)
    if(profile==='all'){
      for(const key of ['Facade','Roof','Street|Tree|Road|Ground','Pedestrian|Traffic|Crowd|Car','Water|Harbo','Distant|Named','Landmark|WTC']) {
        const matches=seen.filter(o=>new RegExp(key,'i').test(o.name+' '+o.parent?.name+' '+o.material?.name))
        if(!matches.length)continue
        for(const o of matches)o.visible=false
        loop('no '+key,render,6)
        for(const o of matches)o.visible=true
      }
      const temp=w.post.enabled
      w.post.enabled=false
      loop('direct',render,8)
      w.post.enabled=temp
    }
    w.post.resize(1440,900,.69);rr.setDrawingBufferSize(1440,900,.69)
    loop('70%',render,8)
    w.street();draw(.033)
    loop('street',render,8)
    w.aerial(false);w.rig.home(true);draw(.033);w.impact('meteor',62,0,-100,1.2);advance(59)
    loop('hit',render,6)
    return {calls,checks}
  },profile)
  fs.writeFileSync('artifacts/profile-'+name+'.json',JSON.stringify(results,null,2))
  console.log(results.checks)
  console.log(results.calls.slice(0,15).map(([id,n,t,m,c])=>n+': '+c).join(' | '))
}finally{await b.close()}
