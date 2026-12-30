// Run from the project root with the existing lab server. Pass low or direct
// to exercise the mobile budget or bypass the city post chain.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const low=process.argv.includes('low'), direct=process.argv.includes('direct')
const out='tools/spindrift/captures/'+(low?'low':'high')+(direct?'-direct':'')
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chromium',headless:true,args:[
  '--enable-gpu','--ignore-gpu-blocklist','--use-angle=d3d11','--enable-webgl',
  '--disable-background-timer-throttling','--disable-renderer-backgrounding'
]})
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1})
const errors=[]
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
page.on('console',m=>{
  if(m.type()==='error') {errors.push(m.text());console.error(m.text())}
  if(m.text().startsWith('GL ') || m.text().startsWith('Integration ')) console.log(m.text())
})
try {
  await page.goto('http://127.0.0.1:5184/tools/lab.html?m=nyc&low='+Number(low)+'&direct='+Number(direct))
  await page.waitForFunction(()=>window.ready===true,undefined,{timeout:65000})
  const boot=await page.evaluate(async()=>{
    const installed=!!w.ctx.root.getObjectByName('Spindrift')
    console.log('Integration',installed?'World':'lab',w.ctx.root.getObjectByName('Flood | street currents')?'with flood':'without flood')
    if(!installed) {
      const {default:create}=await import('/src/systems/spindrift/index.ts')
      w.add('spindrift',create)
    }
    window.foam=w.ctx.root.getObjectByName('Spindrift')
    return [w.city.map.id,w.ctx.tier,w.post.enabled,foam.children.length]
  })
  assert.deepEqual(boot,['nyc',low?'low':'high',!direct,3])
  const save=async(name,enabled=true)=>{
    const state=await page.evaluate(enabled=>{
      w.update(0,true)
      foam.visible=enabled
      const r=w.ctx.renderer
      for(let i=0;i<4;i++) {r.info.reset();w.render()}
      const g=foam.children[0].geometry
      return {sec:w.frame.time,visible:foam.visible,instances:g.instanceCount,draws:r.info.render.calls,
        eye:w.camera.position.toArray().map(Math.round),storm:w.frame.storm,gl:r.getContext().getError()}
    },enabled)
    console.log(name,state)
    assert.equal(state.visible,enabled)
    assert.equal(state.gl,0)
    assert.ok(state.instances>0,name+' must contain airborne spray')
    await page.screenshot({path:out+'/'+name+'.png'})
    assert.deepEqual(errors,[])
  }
  await page.evaluate(()=>{
    w.reset()
    w.rig.lookAt(-500,65,-260,565,.27,-Math.PI/2,true)
    draw(0)
    if(!w.impact('wave',-548,0,-260,1)) throw Error('wave refused')
    advance(140)
  })
  await save('shore')
  await page.evaluate(()=>advance(39))
  await save('wall')
  await save('wall-off',false)
  await page.evaluate(()=>{w.rig.lookAt(-380,89,-260,262,.145,-1.92,true);draw(0)})
  await save('close')
  await page.evaluate(()=>advance(18))
  await save('breakup')
  await page.evaluate(()=>{
    w.reset()
    if(!w.city.waterAt(-1130,-440)) throw Error('dry impact')
    w.rig.lookAt(-1130,64,-440,534,.174,-.43,true)
    draw(0)
    if(!w.impact('meteor',-1130,0,-440,1)) throw Error('meteor refused')
    advance(83)
  })
  await save('meteor')
  await save('meteor-off',false)
  await page.evaluate(()=>advance(45))
  await save('fallout')
  await page.evaluate(()=>{
    w.reset()
    w.rig.lookAt(-1130,1.8,-440,24,.14,-.43,true)
    draw(0)
    w.emit({kind:'vehicle',x:-1130,y:-1.1,z:-440,force:1.14,seed:1601})
    advance(14)
  })
  await save('vehicle')
  await page.evaluate(()=>{
    w.rig.lookAt(-1134,1,-423,10,.43,-.67,true)
    advance(55)
    const g=foam.children[0].geometry
    if(!g.instanceCount || g.getAttribute('kind').getW(0)!==1) throw Error('missing re-entry')
  })
  await save('reentry')
  await page.evaluate(()=>{
    w.reset()
    w.configure({volume:0,muted:true,motion:true,sensitivity:1,speed:1,day:.15,post:w.post.enabled},true)
    w.rig.lookAt(-1130,12,-440,110,.22,-.43,true)
    draw(0)
    w.emit({kind:'hit',hit:{type:'collapse',x:-1130,y:-1.1,z:-440,radius:21,energy:1,seed:1667}})
    advance(21)
  })
  await save('collapse-night')
  assert.equal(await page.evaluate(()=>{w.reset();draw(0);return foam.children[0].geometry.instanceCount}),0)
  await page.evaluate(()=>w.dispose())
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
}
