import '@fontsource/barlow-condensed/latin-800.css'
import '@fontsource-variable/space-grotesk/index.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './ui/style.css'
import './ui/game.css'
import './ui/mobile.css'
import './ui/powers.css'
import './ui/skylines.css'
import {powerAtKey} from './ui/powers'
import { ACESFilmicToneMapping, SRGBColorSpace, WebGLRenderer } from 'three'
import { og } from '@opengamehq/sdk'
import manifest from '../opengame.json'
import { clamp } from './core/math'
import { featured, Gazetteer, loadMap, skylineCities, type Place } from './core/catalog'
import { powers } from './core/disasters'
import { sceneFor,type SkylineShot } from './core/scenes'
import type { RescueResult } from './core/escape'
import type { Power } from './core/types'
import type { Preferences, World } from './core/world'
import { PixelBudget, chooseTier, compactDevice } from './core/quality'
import globeView,{type Globe} from './systems/globe'
import { unlockAudio } from './systems/audio'
import { $,Atlas } from './ui/atlas'
import { HUD } from './ui/hud'
import { action,icon,escapeHTML } from './ui/icons'
import { panel,type Panel } from './ui/panels'

// A standalone disk copy has no host origin. It still stores personal records locally.
const portable=location.protocol==='file:'
const host=portable?undefined:og.init({manifest}).catch(()=>undefined)
const canvas=$<HTMLCanvasElement>('#game')
$('#app').innerHTML='<div id="screen"></div><div id="toasts" role="status"></div><dialog id="panel" aria-labelledby="panel-title"></dialog>'
const dialog=$<HTMLDialogElement>('#panel')
const screen=$('#screen')
const touch=compactDevice()
const gaz=new Gazetteer()
const settingsKey='earth.exe.settings.v1'
const recordKey='earth.exe.rescue.v1'
function read(key:string){try{return JSON.parse(localStorage.getItem(key)??'null')}catch{return null}}
function store(key:string,val:unknown){try{localStorage.setItem(key,JSON.stringify(val))}catch{}}
function initial():Preferences{
  const p=read(settingsKey)??{}
  const number=(x:unknown,v:number,a:number,b:number)=>typeof x==='number'&&Number.isFinite(x)?clamp(x,a,b):v
  return {quality:['high','low'].includes(p.quality)?p.quality:'auto',motion:typeof p.motion==='boolean'?p.motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,
    post:p.post!==false,day:number(p.day,1,0,1),sensitivity:number(p.sensitivity,1,.4,2),muted:p.muted===true,volume:number(p.volume,.72,0,1),speed:1}
}
const prefs=initial()
// A photographed time of day belongs to this visit. Changing sound or
// quality while playing a scene must not save its lighting over the user's.
let sceneDay:number|undefined,retryShot:SkylineShot|undefined
const activePrefs=()=>sceneDay===undefined?prefs:{...prefs,day:sceneDay}
let best=Number(read(recordKey))||0
let pick=featured[0],activePanel:Panel|undefined,prevPanel:Panel|undefined
let globe:Globe|undefined,world:World|undefined,atlas:Atlas|undefined,hud:HUD|undefined
let renderer:WebGLRenderer, budget:PixelBudget
let controller:AbortController|undefined,loading=0,loadProgress=0,tipId=0
let hostMuted=false,hostPaused=false,manualPause=false,flagged=false,initialized=false,placeMode=false
let failure='',lastResult:RescueResult|undefined
type Stage='atlas'|'loading'|'city'
let stage:Stage='atlas',session=0
let interrupted:Stage|undefined
const stageSet=(v:Stage)=>{stage=v;document.body.dataset.stage=v}
const nextFrame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
const canPlay=()=>!document.hidden&&!hostPaused&&!activePanel&&!flagged&&!interrupted
const setPaused=()=>{world?.listen(canPlay());globe?.setActive(canPlay()&&stage==='atlas')}
function resize(){
  if(!budget||interrupted)return
  const {w,h,r,output}=budget.size(stage==='atlas',world?.post.temporal&&world.post.enabled)
  world?.resize(w,h,r,output)
}
function toast(message:string,ms=2900){
  const t=$('#toasts')
  t.textContent=message
  t.classList.toggle('on',!!message)
  clearTimeout(tipId)
  if(message)tipId=window.setTimeout(()=>t.classList.remove('on'),ms)
}
function apply(save=false){
  if(save)store(settingsKey,prefs)
  document.body.classList.toggle('steady',!prefs.motion)
  world?.configure(activePrefs(),hostMuted)
  const i=screen.querySelector('button[data-act="mute"]')
  if(i){
    const off=prefs.muted||hostMuted||prefs.volume===0
    i.innerHTML=icon(off?'mute':'sound')
    i.setAttribute('aria-label',hostMuted?'Muted by host':off?'Enable sound':'Mute sound')
    i.setAttribute('aria-pressed',String(off))
  }
  hud?.refresh()
}
function show(name:Panel) {
  prevPanel=activePanel
  activePanel=name
  setPaused()
  panel(name,activePrefs(),{power:hud?.power,isGame:!!world,score:best,street:world?.route?.street,message:failure,hostMuted,rescue:!!world?.rescue,trail:!!world?.ctx.localWood,result:lastResult})
}
function dismiss(){
  activePanel=undefined
  if(dialog.open)dialog.close()
  dialog.innerHTML=''
  setPaused()
  if(world)canvas.focus({preventScroll:true})
}
function cover(text:string){
  setPaused()
  // A native modal sits above even a full-screen loading layer. Keep its
  // contents for resume, but leave the reload option accessible during loss.
  if(dialog.open)dialog.close()
  $('#app').inert=true
  const startup=$('#startup')
  startup.hidden=false
  startup.innerHTML=`<img src="${import.meta.env.BASE_URL}ui/earth.svg" alt=""><p>${escapeHTML(text)}</p><button class="primary" data-act="reload">Reload</button>`
}
function fatal(text:string){
  flagged=true
  cover(text)
}
function loadingLabel(fraction:number,message:string){
  if(stage!=='loading')return
  loadProgress=Math.max(loadProgress,fraction)
  $('#work-label').textContent=message
  $('#work-percent').textContent=Math.floor(100*loadProgress)+'%'
  $('#work-bar').style.transform='scaleX('+loadProgress+')'
}
async function mapView(){
  toast('')
  const id=++session
  controller?.abort()
  controller=undefined
  if(dialog.open)dismiss()
  hud?.dispose();hud=undefined
  world?.dispose();world=undefined
  atlas?.dispose();atlas=undefined
  manualPause=placeMode=false
  sceneDay=undefined
  prefs.speed=1
  stageSet('atlas')
  screen.innerHTML=''
  budget.reset();resize()
  if(!globe)globe=globeView(renderer,canvas,chooseTier(renderer,prefs,touch))
  globe.zoomToCity(0)
  atlas=new Atlas(globe,gaz,pick,(place)=>void enter(place))
  setPaused();apply()
  if(!initialized){
    // Startup must reach its first frame even when the host begins paused.
    await Promise.race([globe.ready,new Promise<void>(resolve=>setTimeout(resolve,3200))])
    if(id!==session||!globe)return
    globe.render(.016)
    $('#startup').hidden=true
    initialized=true
    if(host){await host;og.ready()}
  }
}
function markScore(r:RescueResult){
  lastResult=r
  best=Math.max(best,r.score)
  store(recordKey,best)
  if(host&&r.score>0)void og.leaderboard('rescue').submit(r.score,{mode:'evacuation',level:pick.code==='PIN'?'custom':pick.id,duration_ms:Math.round(r.seconds*1000)}).catch(()=>{})
  show('score')
}
async function enter(where:Place,shot?:SkylineShot) {
  if(stage!=='atlas'||!globe||activePanel||interrupted||flagged)return
  const id=++session
  controller?.abort()
  const ac=controller=new AbortController()
  const curGlobe=globe
  pick=where
  retryShot=shot
  atlas?.dispose();atlas=undefined
  stageSet('loading');resize()
  curGlobe.focus(pick.lat,pick.lon)
  loading=performance.now();loadProgress=0
  screen.innerHTML=`<div class="loading">
    <div class="load-info">
      <div class="eyebrow">${escapeHTML(pick.district)}</div>
      <h2>${escapeHTML(pick.name)}</h2>
      <div class="load-track"><i id="work-bar"></i></div>
      <div class="load-caption"><span id="work-label"></span><b id="work-percent"></b></div>
    </div>
    ${action('cancelLoad','close','Cancel loading')}
  </div>`
  const progress=(n:number,label:string)=>{if(id===session)loadingLabel(n,label)}
  progress(.04,pick.offline?'Reading district':'Connecting to OpenFreeMap')
  let candidate:World|undefined
  try{
    const [map,m]=await Promise.all([loadMap(pick,ac.signal),import('./core/world')])
    ac.signal.throwIfAborted()
    progress(.14,'Surveying '+map.buildings.length.toLocaleString()+' buildings')
    await nextFrame()
    candidate=await m.World.create({renderer,map,tier:chooseTier(renderer,prefs,touch),mobile:touch,signal:ac.signal,progress})
    ac.signal.throwIfAborted()
    progress(1,'Ready')
    await nextFrame()
    if(id!==session){candidate.dispose();return}
    world=candidate
    retryShot=undefined
    const scene=shot&&world.startScene(shot)?shot:undefined
    sceneDay=scene?.day
    if(!scene&&where.view?.map===world.city.map.id)world.rig.setPose(where.view.pose)
    curGlobe.dispose();globe=undefined
    stageSet('city')
    budget.reset()
    prefs.speed=1
    apply()
    resize()
    // Connect before the first interactive frame, with no second loading screen.
    world.update(.016,false)
    world.render()
    hud=new HUD(pick,world,prefs)
    if(scene){
      hud.chooseStrength(Math.round(scene.trigger.strength*20)*5)
      hud.select(scene.trigger.power,false)
      hud.clearHint()
    }else hud.chooseStrength(110)
    world.rig.onTap=(x,y)=>strike(x,y)
    world.notices=message=>toast(message)
    world.finished=markScore
    world.missionStep=n=>{if(n>0&&n<3)toast('Zone '+n+' cleared  ·  Keep moving',1700)}
    world.emit({kind:'ui',action:'go'})
    setPaused()
    apply()
    canvas.focus({preventScroll:true})
  }catch(e){
    if(candidate&&world!==candidate)candidate.dispose()
    if(ac.signal.aborted||session!==id)return
    console.error('Loading failed',e)
    failure=e instanceof Error?e.message:'Could not load this location.'
    if(/NetworkError|fetch|abort|timed out/i.test(failure))failure='We couldn’t reach the city map server. Check your connection or try a built-in city.'
    await mapView()
    show('failed')
  }
}
function changeView(x?:number,z?:number) {
  if(!world||world.rescue||!hud)return
  if(world.frame.mode==='street'){
    world.aerial();hud.instructions()
  }else{
    if(x!==undefined&&z!==undefined)world.street(x,z)
    else if(world.actionLog.length){
      const a=world.actionLog.at(-1)!
      world.camera.getWorldDirection(approach)
      const k=65/Math.max(.001,Math.hypot(approach.x,approach.z))
      world.street(a.x-approach.x*k,a.z-approach.z*k,[a.x,a.z])
    }else world.street()
    hud.hint('<span class="desktop">WASD to walk &nbsp; · &nbsp; Drag to look &nbsp; · &nbsp; Shift to sprint</span><span class="touch">Left thumb to walk &nbsp; · &nbsp; Drag right to look</span>',4600)
  }
  world.emit({kind:'ui',action:'mode'})
  hud.refresh()
}
import { Vector3 } from 'three'
const approach=new Vector3()
function strike(x:number,y:number) {
  const w=world,ui=hud
  if(!w||!ui||!canPlay()||w.rescue)return
  if(ui.hidden&&touch)return
  ui.closeStrength()
  const hit=w.rig.pick(x,y)
  if(!hit){toast('Aim at the city or nearby water',1600);return}
  const p=hit.point
  if(placeMode&&w.frame.mode==='orbit'){changeView(p.x,p.z);return}
  if(w.playback){toast('Stop the replay to place a disaster',1500);return}
  if(!w.impact(ui.power,p.x,p.y,p.z,ui.strength)){toast('Eight disasters active. Let one finish.',1600);return}
  ui.burst(x,y)
  if(manualPause)toast('Paused. Press play to set it in motion.',2200)
}
function reset(){
  if(!world||!hud)return
  toast('')
  manualPause=false
  world.reset();world.rig.home(true)
  prefs.speed=1
  hud.photo(false)
  hud.select(hud.power,false)
  hud.instructions()
  apply();dismiss()
}
function button(act:string,key?:string){
  const w=world
  if(act==='reload'){location.reload();return}
  if(interrupted||flagged)return
  if(act==='cancelLoad'){void mapView();return}
  if(stage==='loading')return
  if(!['begin','sandbox','reset'].includes(act))w?.emit({kind:'ui',action:'tap'})
  switch(act){
    case 'skylines':if(stage==='atlas')show('skylines');return
    case 'skyline':{
      const site=skylineCities.find(p=>p.id===key)
      if(site&&stage==='atlas'&&activePanel==='skylines'){
        const shot=dialog.querySelector('.skylines-grid')?.getAttribute('data-mode')==='scene'?sceneFor(site.id):undefined
        dismiss()
        void enter(site,shot)
      }
      return
    }
    case 'settings':show('settings');return
    case 'mute':
      if(hostMuted){toast('Sound is muted by OpenGame.');return}
      if(!prefs.volume){prefs.volume=.7;prefs.muted=false}else prefs.muted=!prefs.muted
      apply(true);return
    case 'credits':show('credits');return
    case 'keys':show('keys');return
    case 'backPanel':if(prevPanel==='settings')show('settings');else dismiss();return
    case 'dismiss':dismiss();return
    case 'retry':dismiss();void enter(pick,retryShot);return
    case 'leave':
      if(!w)return
      if(w.actionLog.length)show('leave')
      else void mapView()
      return
    case 'globe':void mapView();return
  }
  if(act.startsWith('quality-')){
    prefs.quality=act.slice(8) as Preferences['quality']
    dialog.querySelectorAll<HTMLElement>('[data-act^=quality-]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.act===act)))
    apply(true);budget.reset();resize();return
  }
  if(!w||!hud)return
  if(w.rescue&&!['begin','sandbox','abort','jump'].includes(act))return
  switch(act) {
    case 'powers':
      if(!w.playback)show('powers')
      else toast('Stop the replay to select a power')
      break
    case 'power':
      if(activePanel==='powers')dismiss()
      if(!w.playback&&powers.includes(key as Power))hud.select(key as Power)
      break
    case 'trail':
      if(!w.ctx.localWood)return
      if(activePanel)dismiss()
      w.street(404.8,196,[392,207])
      w.emit({kind:'ui',action:'mode'})
      hud.hint('<span class="desktop">Lakefront trail &nbsp; · &nbsp; WASD to walk &nbsp; · &nbsp; V for aerial</span><span class="touch">Lakefront trail &nbsp; · &nbsp; Left thumb to walk &nbsp; · &nbsp; Drag right to look</span>',4400)
      break
    case 'view':changeView();break
    case 'strengthPanel':hud.toggleStrength();break
    case 'home':w.follow(false);w.aerial(false);w.rig.home(!prefs.motion);break
    case 'photo':hud.photo(!hud.hidden);break
    case 'jump':w.walk.jump();break
    case 'kneel':if(w.frame.mode==='street')w.walk.kneel();break
    case 'zoom':
      if(w.frame.mode==='street'){
        const scale=w.walk.zoom()
        if(!hud.hidden)hud.hint(`Street camera &nbsp; · &nbsp; ${scale}×`,1150)
      }
      break
    case 'takeover':case 'replay':case 'follow':case 'restartReplay':{
      if(act==='takeover'&&!w.playback?.scene)break
      if(w.playback&&(act==='replay'||act==='takeover')){
        const scene=w.playback.scene
        w.stopReplay();hud.clearHint()
        toast(scene?'Free play':'Replay stopped')
        break
      }
      if(!w.actionLog.length){toast('Place a disaster to start a replay.');break}
      if(w.playback&&act==='follow'){w.follow(!w.playback.follow);hud.clearHint();break}
      const follow=act==='follow'||!!w.playback?.follow
      hud.closeStrength();hud.clearHint();toast('')
      manualPause=false;w.replay(follow)
      if(!hud.hidden&&act!=='restartReplay')hud.hint(follow?'Drag to take the camera':'Choose Follow to track the action',2400)
      break
    }
    case 'resetAsk':
      if(w.actionLog.length)show('restore')
      else {w.aerial(false);w.rig.home(!prefs.motion)}
      break
    case 'reset':case 'sandbox':reset();return
    case 'sun':{
      const day=activePrefs().day
      sceneDay=undefined
      prefs.day=day>.79?.54:day>.14?.05:1
      apply(true);break
    }
    case 'speed':prefs.speed=prefs.speed===1?.25:prefs.speed===.25?.5:prefs.speed===.5?2:1;manualPause=false;apply();break
    case 'pause':manualPause=!manualPause;break
    case 'mission':if(w.route)show('challenge');else toast('No suitable evacuation route here.');break
    case 'begin':
      dismiss();manualPause=false;w.beginRescue()
      hud.hint('Reach all three blue rescue zones',2500)
      apply();break
    case 'abort':show('abort');break
  }
  hud.refresh()
}
document.addEventListener('click',e=>{
  const b=(e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]')
  if(!b||b.disabled)return
  const act=b.dataset.act!
  if(['match','enter','select'].includes(act))return
  button(act,b.dataset.power??b.dataset.city)
  if(!activePanel&&stage==='city')canvas.focus({preventScroll:true})
})
document.addEventListener('input',e=>{
  const el=e.target as HTMLInputElement
  if(el.type==='range'){
    const v=+el.value
    if(el.id==='strength'){hud?.chooseStrength(v);return}
    if(el.id!=='sensitivity'&&el.id!=='day'&&el.id!=='volume')return
    if(el.id==='day')sceneDay=undefined
    prefs[el.id]=v/100
    const pct=100*(v-Number(el.min))/(Number(el.max)-Number(el.min))
    el.style.setProperty('--fill',pct+'%')
    $('[data-for="'+el.id+'"]').textContent=v+'%'
    if(el.id==='volume'&&v>0){
      prefs.muted=false
      $<HTMLInputElement>('#mute').checked=false
    }
  }else if(el.type==='checkbox'){
    if(el.id==='mute')prefs.muted=el.checked
    if(el.id==='post')prefs.post=el.checked
    if(el.id==='motion')prefs.motion=el.checked
  }else return
  apply(true)
  if(el.id==='post')resize()
})
function escape(){
  if(activePanel){
    if(activePanel==='score')reset()
    else if(activePanel==='keys'||activePanel==='credits'&&prevPanel==='settings')show('settings')
    else dismiss()
  }else if(stage==='loading')void mapView()
  else if(hud?.hidden)hud.photo(false)
  else show('settings')
}
dialog.addEventListener('cancel',e=>{e.preventDefault();escape()})
dialog.addEventListener('click',e=>{if(e.target===dialog&&activePanel!=='score')escape()})
const shortcuts:Record<string,string>={KeyK:'powers',KeyV:'view',KeyJ:'trail',KeyZ:'zoom',KeyC:'kneel',KeyM:'mute',KeyP:'pause',KeyT:'speed',KeyB:'replay',KeyY:'follow',KeyR:'resetAsk',KeyH:'photo',Home:'home',KeyL:'sun',KeyX:'mission'}
window.addEventListener('keydown',e=>{
  if(flagged||interrupted||e.ctrlKey||e.metaKey||e.altKey||e.repeat||e.target instanceof HTMLInputElement&&e.target.type==='search')return
  if(activePanel==='powers'){
    if(e.code==='KeyK'){e.preventDefault();dismiss();return}
    const key=powerAtKey(e.code,e.shiftKey)
    if(key){e.preventDefault();button('power',key)}
  }
  if(activePanel)return
  if(e.code==='Escape'){e.preventDefault();escape();return}
  if(stage==='atlas'){if(e.code==='KeyM')button('mute');else atlas?.handleKey(e);return}
  if(!world||!hud||!canPlay())return
  if(e.code==='KeyG'){placeMode=true;return}
  if(e.target instanceof HTMLInputElement)return
  if(e.code==='KeyF'){e.preventDefault();strike(innerWidth/2,innerHeight/2);return}
  const power=powerAtKey(e.code,e.shiftKey)
  if(power){e.preventDefault();button('power',power);return}
  if(e.code==='Space'&&world.frame.mode!=='street'){e.preventDefault();button('pause');return}
  const act=shortcuts[e.code]
  if(act){e.preventDefault();button(act)}
})
window.addEventListener('keyup',e=>{if(e.code==='KeyG')placeMode=false})
window.addEventListener('blur',()=>{placeMode=false})
document.addEventListener('visibilitychange',setPaused)
window.addEventListener('resize',resize)
window.visualViewport?.addEventListener('resize',resize)
window.addEventListener('pointerdown',unlockAudio,{passive:true})
window.addEventListener('keydown',unlockAudio,{passive:true})
canvas.addEventListener('touchstart',e=>{if(e.touches.length===2&&hud?.hidden)hud.photo(false)},{passive:true})
if(host){
  og.onPause(value=>{hostPaused=value;setPaused()})
  og.audio.onHostMute(value=>{hostMuted=value;apply()})
  void host.then(()=>{hostMuted=og.audio.muted;apply()})
}
// Mobile browsers can discard WebGL resources while a tab is in the
// background. Keep the simulation, manual pause, menu and camera in memory.
// The reload button remains available if the browser never restores the GPU.
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault()
  if(flagged||interrupted)return
  interrupted=stage
  if(!initialized||stage==='loading'){
    ++session
    controller?.abort()
  }
  placeMode=false
  cover('Graphics paused. Waiting for your browser to reconnect…')
  // Drop the old renderer's tracked texture, target and geometry listeners
  // while that context is lost. Otherwise a later resize or district change
  // can try to delete old handles through the newly restored context.
  world?.releaseInstances()
  renderer?.dispose()
})
canvas.addEventListener('webglcontextrestored',()=>{
  requestAnimationFrame(()=>{
    if(!interrupted||flagged||!renderer||renderer.getContext().isContextLost())return
    const restart=interrupted==='loading'||!initialized
    interrupted=undefined
    try{
      renderer=createRenderer()
      budget.restoreGraphics(renderer)
      if(world)world.ctx.renderer=renderer
      globe?.restoreGraphics(renderer)
      resize()
      if(!restart){
        if(world)world.restoreGraphics()
        else globe?.render(0)
      }
      $('#app').inert=false
      $('#startup').hidden=true
      if(restart){
        void mapView().catch(()=>fatal('Could not restore the globe. Reload to continue.'))
      }else{
        if(activePanel)dialog.showModal()
        else if(world)canvas.focus({preventScroll:true})
        setPaused()
      }
      lastTime=performance.now()
    }catch(e){
      console.error('Graphics recovery failed',e)
      fatal('Graphics could not resume. Reload to continue.')
    }
  })
})
let lastTime=performance.now()
function tick(now:number){
  const dt=Math.max(0,Math.min((now-lastTime)/1000,.32))
  lastTime=now
  if(flagged)return
  if(interrupted){requestAnimationFrame(tick);return}
  try{
    if(stage==='city'&&world){
      if(!document.hidden){
        // Keep the sampling grid fixed on a paused shot, including the
        // first seconds after the browser restores a graphics context.
        if(!manualPause&&canPlay()&&budget.sample(dt,now))resize()
        world.update(dt,manualPause||!canPlay())
        hud?.update(manualPause)
        world.render()
        hud?.drawCloseup()
      }
    }else if(stage==='atlas'&&atlas)atlas.update(activePanel||hostPaused?0:dt,canvas)
    else if(globe){
      globe.zoomToCity(prefs.motion?Math.min(1,(now-loading)/2100):0)
      globe.render(dt)
    }
  }catch(error){
    console.error('Render error',error)
    fatal('The renderer stopped. Reload the simulation.')
    return
  }
  requestAnimationFrame(tick)
}
function createRenderer(){
  const r=new WebGLRenderer({canvas,powerPreference:'high-performance',antialias:false,alpha:false,stencil:false})
  r.toneMapping=ACESFilmicToneMapping
  r.toneMappingExposure=1
  r.outputColorSpace=SRGBColorSpace
  return r
}
async function boot(){
  try{
    renderer=createRenderer()
    budget=new PixelBudget(renderer,prefs,touch)
    document.body.classList.toggle('mobile',touch)
    requestAnimationFrame(tick)
    await mapView()
    if(import.meta.env.DEV)Object.assign(window,{earth:{get world(){return world},get globe(){return globe},get budget(){return budget},get prefs(){return prefs},get hud(){return hud},get place(){return pick}}})
  }catch(e){console.error(e);fatal('Earth.exe needs a browser with WebGL 2 and hardware acceleration.')}
}
void boot()
