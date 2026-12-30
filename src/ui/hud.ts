import { Vector3 } from 'three'
import { $, utilityButtons } from './atlas'
import { icon, escapeHTML, action } from './icons'
import { range } from './panels'
import type { World, Preferences } from '../core/world'
import { glassView } from './glassView'
import { currentPower,shortcutTray } from './powers'
import { powers,help,labels } from '../core/disasters'
import { LIMIT } from '../core/escape'
import type { Place } from '../core/catalog'
import type { Power } from '../core/types'
const usd = new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1,currency:'USD',style:'currency'})
const meter=(id:string,label:string)=>`<div><span id="${id}">0</span><small>${label}</small></div>`
const viewButton=(name:string,glyph:string,label:string,title:string)=>`<button class="view-key" data-act="${name}" title="${title}" aria-label="${title}">${icon(glyph,20)}<span>${label}</span></button>`
const fwd=new Vector3(),pin=new Vector3()
const set=(node:HTMLElement,v:string)=>{if(node.textContent!==v)node.textContent=v}
export class HUD {
  private root=$('#screen')
  private stat!:HTMLElement[]
  private place:Place
  private name!:HTMLElement
  private aim!:HTMLElement
  private closeup:ReturnType<typeof glassView>
  private tip!:HTMLElement
  private guide!:HTMLElement
  private lines!:SVGPathElement
  private paused!:HTMLElement
  private lastTip=0
  private mode=''
  private exposure=0
  private hintUntil=0
  private orbit=false
  private playback=false
  private hintTimer?:number
  private activeStrength=1
  private index=0
  private launchTime=-1
  private mission=false
  private strengthPanel!:HTMLElement
  private rail!:HTMLElement
  private lastCost=-1
  private sleeping=false
  constructor(place:Place,private world:World,public prefs:Preferences){
    this.place=place
    this.root.innerHTML=`<div class="hud">
      <div class="film-top"></div><div class="film-bottom"></div>
      <div class="status-corner">
        <button data-act="leave" class="location" title="Change city">
          ${icon('globe',21)}<span><b>${escapeHTML(place.name)}</b><small>${escapeHTML(place.view?.title??place.district)}</small></span>${icon('down',15)}
        </button>
      </div>
      <div class="counters">${meter('down','Collapses')}${meter('hurt','Damaged')}${meter('cost','Est. damage')}</div>
      <div class="top-tools">
        ${world.route?`<button data-act="mission" class="mission-link">${icon('rescue',19)}<span>Evacuation</span></button>`:''}
        ${utilityButtons()}
      </div>
      <div class="view-rail">
        ${viewButton('view','walk','Street','Switch to street view (V)')}
        ${action('sun','sun','Change daylight')}
        ${action('home','gps','Reset view (Home)')}
        ${action('photo','camera','Hide interface (H)')}
      </div>
      <div class="time-rail">
        ${world.ctx.localWood?viewButton('trail','sapling','Trail','Walk the lakefront trail (J)'):''}
        ${viewButton('zoom','search','Zoom','Cycle street camera zoom (Z)')}
        ${viewButton('kneel','down','Kneel','Lower camera (C)')}
        ${action('resetAsk','reset','Restore city (R)')}
        ${action('replay','replay','Replay disasters (B)')}
      </div>
      <div class="glass-view" hidden aria-hidden="true"><b>Shatter</b><span></span></div>
      <div id="pointer" aria-hidden="true"><div></div><span></span></div>
      <div id="hint"></div>
      <div class="simulation-tag" hidden></div>
      <div class="bottom-panel">
        <div class="intensity">
          ${range('strength','Power',110,50,160,5)}
        </div>
        <button data-act="strengthPanel" class="compact-strength" aria-label="Change disaster power">${icon('sliders',17)}<span>110%</span></button>
        <div class="power-tray" role="group" aria-label="Disasters">
          ${shortcutTray()}
        </div>
        <div class="replay-control" role="group" aria-label="Replay camera">
          <div><small id="replay-number"></small><b id="replay-power"></b></div>
          <button data-act="takeover" hidden title="Switch to free play (B)">Take over</button>
          <button data-act="follow" aria-pressed="false" title="Follow the action (Y)">${icon('camera',18)}Follow</button>
          <button data-act="restartReplay" title="Restart replay" aria-label="Restart replay">${icon('reset',19)}</button>
        </div>
        <div class="clock">
          ${action('pause','pause','Pause simulation (P)')}
          <button data-act="speed" title="Change simulation speed (T)" aria-label="Change speed">1×</button>
        </div>
      </div>
      <div class="rescue-ui" hidden>
        <div class="run-metrics">
          ${icon('timer',20)}<b id="countdown">1:35</b>
          <span class="checkpoints"><i></i><i></i><i></i></span>
          <span id="rescued">0 evacuated</span>
        </div>
        <svg id="path" aria-hidden="true"><path class="under" d=""/><path class="route" d=""/></svg>
        <div class="checkpoint"><div>${icon('rescue',24)}</div><b id="stop-id"></b></div>
        <div id="heading"><i>${icon('arrow',21)}</i><span></span></div>
        <button data-act="abort" class="exit-run">End run</button>
      </div>
      <div class="touch walking"><div class="ghost-stick"><b></b></div>
        <button data-act="jump" aria-label="Jump" class="jump">${icon('arrow',24)}</button>
      </div>
      <button data-act="credits" class="attribution">© OpenStreetMap contributors</button>
      <div class="photo-help" hidden>Press H to return</div>
      <div class="flash" aria-hidden="true"></div>
    </div>`
    this.rail=$('.hud')
    this.closeup=glassView(world.ctx,$('.glass-view'))
    this.stat=[$('#down'),$('#hurt'),$('#cost')]
    this.tip=$('#hint')
    this.aim=$('#pointer')
    this.name=$('#pointer span')
    this.paused=$('.simulation-tag')
    this.guide=$('.checkpoint')
    this.lines=document.querySelector('path.route')!
    this.strengthPanel=$('.intensity')
    this.select('meteor',false)
    this.refresh()
    this.instructions()
  }
  instructions(){
    this.hint(`<span class="desktop">Click to strike &nbsp; · &nbsp; Drag to orbit &nbsp; · &nbsp; Wheel to zoom</span><span class="touch">Tap to strike &nbsp; · &nbsp; Drag to orbit &nbsp; · &nbsp; Pinch to zoom</span>`,7500)
  }
  clearHint(){this.hintUntil=0;this.tip.classList.remove('shown')}
  hint(markup:string,ms=2700){
    if(!this.tip)return
    this.tip.innerHTML=markup
    this.hintUntil=performance.now()+ms
    this.tip.hidden=false
    this.tip.classList.add('shown')
  }
  get power(){return powers[this.index]}
  get strength(){return this.activeStrength}
  get hidden(){return this.rail.classList.contains('photo')}
  photo(on:boolean){
    this.rail.classList.toggle('photo',on)
    const label=$('.photo-help')
    label.hidden=!on
    label.innerHTML='<span class="desktop">H to restore controls</span><span class="touch">Tap with two fingers to restore controls</span>'
    clearTimeout(this.hintTimer)
    this.hintTimer=window.setTimeout(()=>label.hidden=true,3300)
  }
  chooseStrength(value:number){
    this.activeStrength=value/100
    set($('.compact-strength span'),value+'%')
    const el=$<HTMLInputElement>('#strength')
    el.value=String(value)
    el.style.setProperty('--fill',(value-50)*100/110+'%')
    set($('[data-for="strength"]'),value+'%')
  }
  toggleStrength(){this.strengthPanel.classList.toggle('raised')}
  closeStrength(){this.strengthPanel.classList.remove('raised')}
  select(key:Power,explain=true){
    this.index=powers.indexOf(key)
    currentPower(this.root.querySelector<HTMLElement>('.browse-powers')!,key)
    this.root.querySelectorAll<HTMLElement>('[data-power]').forEach(el=>{
      el.setAttribute('aria-pressed',String(el.dataset.power===key))
    })
    this.closeStrength()
    if(explain)this.hint(escapeHTML(help[key]))
  }
  burst(x:number,y:number){
    const f=$('.flash')
    f.style.left=x+'px';f.style.top=y+'px'
    f.getAnimations().forEach(a=>a.cancel())
    f.animate([{transform:'translate(-50%,-50%) scale(.4)',opacity:1},{transform:'translate(-50%,-50%) scale(2.5)',opacity:0}],{duration:450,easing:'ease-out'})
    this.hintUntil=0
    this.launchTime=this.world.frame.realTime
    this.refresh()
  }
  private replayLabel(q:NonNullable<World['playback']>){
    const i=q.current
    set($('#replay-number'),q.scene?'SCENE':(i+1)+' / '+q.actions.length)
    set($('#replay-power'),labels[q.actions[i].type])
  }
  refresh(){
    const w=this.world, street=w.frame.mode==='street'
    this.mode=w.frame.mode
    this.mission=!!w.rescue;this.playback=!!w.playback
    this.rail.classList.toggle('street',street)
    this.rail.classList.toggle('rescue',this.mission)
    // Pointer and shortcut handlers can open the controls between frames.
    // Never display the previous run's action while waiting for an update.
    if(w.playback)this.replayLabel(w.playback)
    this.rail.classList.toggle('replaying',this.playback)
    $('[data-act="takeover"]').hidden=!w.playback?.scene
    if(w.playback)$('[data-act="follow"]').setAttribute('aria-pressed',String(w.playback.follow))
    $('.rescue-ui').hidden=!this.mission
    const view=$('[data-act="view"]')
    view.innerHTML=icon(street?'city':'walk',20)+'<span>'+(street?'Aerial':'Street')+'</span>'
    view.title=street?'Switch to aerial view (V)':'Switch to street view (V)'
    view.setAttribute('aria-label',view.title)
    const kneel=$('[data-act="kneel"]')
    const low=street&&w.walk.lowView
    set(kneel.querySelector('span')!,low?'Stand':'Kneel')
    kneel.setAttribute('aria-pressed',String(low))
    kneel.title=low?'Raise camera (C)':'Lower camera (C)'
    kneel.setAttribute('aria-label',kneel.title)
    const pause=$('[data-act="pause"]')
    pause.innerHTML=icon(this.sleeping?'play':'pause')
    pause.setAttribute('aria-label',this.sleeping?'Resume simulation':'Pause simulation')
    pause.title=(this.sleeping?'Resume':'Pause')+' simulation (P)'
    const replay=$<HTMLButtonElement>('[data-act="replay"]')
    replay.disabled=!w.actionLog.length
    replay.classList.toggle('active',this.playback)
    replay.innerHTML=icon(this.playback?'stop':'replay')
    replay.title=w.playback?.scene?'Take over (B)':this.playback?'Stop replay (B)':'Replay disasters (B)'
    replay.setAttribute('aria-label',replay.title)
    $('[data-act="sun"]').innerHTML=icon(w.frame.daylight>.5?'sun':'moon')
    set($('[data-act="speed"]'),w.frame.speed+'×')
    this.paused.hidden=!(this.sleeping||this.playback&&!w.playback?.scene||!w.rescue&&w.frame.speed!==1)
    this.paused.innerHTML=this.sleeping?'Paused':(this.playback?'Replay &nbsp; · &nbsp; ':'')+w.frame.speed+'×'
  }
  update(paused:boolean){
    const w=this.world,r=w.report
    if(this.mode!==w.frame.mode||this.mission!==!!w.rescue||this.playback!==!!w.playback||this.sleeping!==paused){
      this.sleeping=paused;this.refresh()
    }
    if(this.hidden)return
    if(w.rescue){this.runGuide()}
    if(w.playback){
      const q=w.playback
      this.replayLabel(q)
      const follow=$('[data-act="follow"]')
      if(follow.getAttribute('aria-pressed')!==String(q.follow)){
        if(!q.follow)this.clearHint()
        follow.setAttribute('aria-pressed',String(q.follow))
      }
    }
    if(this.lastCost!==r.cost){
      this.lastCost=r.cost
      set(this.stat[0],r.down.toLocaleString());set(this.stat[1],r.hurt.toLocaleString())
      set(this.stat[2],r.cost?usd.format(r.cost):'$0')
    }
    this.tip.classList.toggle('shown',performance.now()<this.hintUntil)
    const mouse=w.rig.pointer
    const street=this.mode==='street'
    this.aim.hidden=!!(this.mission||this.playback||w.rig.dragging||(!street&&(!mouse||mouse.touch)))
    if(!this.aim.hidden){
      const x=mouse?.x??innerWidth*.5,y=mouse?.y??innerHeight*.5
      this.aim.style.transform='translate3d('+x+'px,'+y+'px,0)'
      if(w.frame.realTime>this.lastTip+.10){
        const hit=w.rig.pick(x,y)
        this.aim.classList.toggle('absent',!hit)
        const name=hit?.building?.name
        set(this.name,name&& !street && x<innerWidth-245&&y<innerHeight-130?name:'')
        this.lastTip=w.frame.realTime
      }
    }
  }
  private runGuide(){
    const w=this.world,r=w.rescue!
    if(r.result)return
    const secs=Math.ceil(LIMIT-r.time)
    set($('#countdown'),Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0'))
    $('#countdown').classList.toggle('urgent',secs<=15)
    set($('#rescued'),r.rescued+' evacuated')
    this.root.querySelectorAll('.checkpoints i').forEach((n,i)=>n.classList.toggle('done',i<r.stop))
    const cam=w.camera,eye=cam.position,[x,z]=r.marker,[gx,gz]=r.guide
    cam.getWorldDirection(fwd)
    const a=Math.atan2((gx-eye.x)*-fwd.z+(gz-eye.z)*fwd.x,(gx-eye.x)*fwd.x+(gz-eye.z)*fwd.z)
    $('#heading i').style.transform='rotate('+(a-Math.PI/2)+'rad)'
    const distance=Math.round(Math.hypot(x-eye.x,z-eye.z))
    set($('#heading span'),'Zone '+(r.stop+1)+'  ·  '+distance+' m')
    pin.set(x,3.6,z).project(cam)
    this.guide.hidden=pin.z>=1||pin.z<=-1||Math.abs(pin.x)>.94||Math.abs(pin.y)>.85
    if(!this.guide.hidden){
      this.guide.style.transform=`translate3d(${(pin.x+1)*innerWidth/2}px,${(1-pin.y)*innerHeight/2}px,0)`
      set($('#stop-id'),distance+' m')
    }
    // Project the actual route at regular metre intervals and clip behind the eye.
    let path='',visible=false
    let [u,v]=r.route.points[Math.max(0,r.next-1)]
    for(let i=r.next;i<=r.route.marks[r.stop];i++){
      const [ex,ez]=r.route.points[i],n=Math.max(1,Math.ceil(Math.hypot(ex-u,ez-v)/2))
      for(let j=0;j<=n;j++){
        const tx=u+(ex-u)*j/n,tz=v+(ez-v)*j/n
        pin.set(tx,.21,tz).project(cam)
        if(pin.z>=1||pin.z<0||Math.abs(pin.x)>1.4||Math.abs(pin.y)>1.45){visible=false;continue}
        path+=(visible?'L':'M')+Math.round((pin.x+1)*innerWidth*.5)+' '+Math.round((1-pin.y)*innerHeight*.5)
        visible=true
      }
      u=ex;v=ez
    }
    this.lines.setAttribute('d',path)
    this.lines.previousElementSibling?.setAttribute('d',path)
  }
  drawCloseup(){this.closeup.draw(this.hidden||this.mission)}
  dispose(){this.closeup.dispose();window.clearTimeout(this.hintTimer)}
}
