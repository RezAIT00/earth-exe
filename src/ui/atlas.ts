import type { Globe } from '../systems/globe'
import { coords, featured, Gazetteer, hasLocalScript, skylineCities, type Place } from '../core/catalog'
import { action, icon, escapeHTML as escape } from './icons'
export const $=<T extends HTMLElement=HTMLElement>(selector:string)=>document.querySelector<T>(selector)!
export function utilityButtons(){
  return `<div class="utilities">
    ${action('mute','sound','Toggle sound (M)')}
    ${action('settings','settings','Settings and controls (Esc)')}
  </div>`
}
export const thumbnail=(p:Place)=>`${import.meta.env.BASE_URL}ui/${p.id}.webp`
const station=(p:Place,chosen:boolean)=>`
  <button data-act="select" data-city="${p.id}" aria-pressed="${chosen}" class="station">
    ${p.offline?`<img src="${thumbnail(p)}" alt="" draggable="false">`:`<span class="geo-symbol">${icon('globe',25)}</span>`}
    <span><b>${escape(p.name)}</b><small>${escape(p.view?.title??p.district)}</small></span>
    ${icon(chosen?'check':'chevron',18)}
  </button>`

export class Atlas {
  private results:Place[]=[]
  private cursor=-1
  private cities=featured
  private input:HTMLInputElement
  private pin:HTMLElement
  private list:HTMLElement
  private screen=$('#screen')
  private status=$('#toasts')
  private stop=new AbortController()
  constructor(public globe:Globe, private gaz:Gazetteer, public selected:Place,private enter:(p:Place)=>void) {
    const {signal}=this.stop
    this.screen.innerHTML=`
      <div class="atlas-gradient"></div>
      <div class="atlas-copy">
        <header class="brand">
          <h1>EARTH<span>.EXE</span></h1>
          <div class="eyebrow">Disaster simulator</div>
        </header>
        <div class="site-picker">
          <div class="search-box">${icon('search',19)}
            <input id="search" type="search" role="combobox" placeholder="City or landmark" aria-label="Search by city, landmark or latitude and longitude" aria-controls="matches" aria-autocomplete="list" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" maxlength="88">
            <kbd>/</kbd>
            <div id="matches" role="listbox" hidden></div>
          </div>
          <div class="sites"></div>
          <button data-act="enter" class="primary launch">Enter city ${icon('arrow',26)}</button>
        </div>
      </div>
      <div class="pin" hidden><i></i><div class="leader"></div><div class="callout"></div></div>
      <div class="orbit-guide">${icon('rotate',19)} <span class="desktop">Drag to rotate &nbsp; / &nbsp; Scroll to zoom &nbsp; / &nbsp; Click to locate</span><span class="touch">Drag to rotate &nbsp; / &nbsp; Pinch to zoom</span></div>
      <div class="atlas-tools">
        <button class="skylines-key" data-act="skylines" aria-haspopup="dialog">${icon('city',19)}Skylines</button>
        ${utilityButtons()}
      </div>
      <button class="atlas-credits" data-act="credits">${icon('info',15)} Credits</button>`
    this.input=$('#search')
    this.list=$('#matches')
    this.pin=$('.pin')
    this.input.addEventListener('input',()=>this.search(),{signal})
    this.input.addEventListener('focus',()=>this.search(),{signal})
    this.input.addEventListener('keydown',e=>{
      if(e.isComposing)return
      if(e.key==='Escape'){
        e.stopPropagation();this.input.blur();this.close();return
      }
      if(e.key==='Enter'){
        e.preventDefault();e.stopPropagation()
        if(this.cursor<0&&!this.input.value.trim())this.enter(this.selected)
        else if(this.results.length)this.choose(this.results[Math.max(0,this.cursor)])
      }
      if((e.key==='ArrowUp'||e.key==='ArrowDown')&&this.results.length) {
        e.preventDefault();e.stopPropagation()
        this.cursor=this.cursor<0?(e.key==='ArrowUp'?this.results.length-1:0):
          (this.cursor+this.results.length+(e.key==='ArrowUp'?-1:1))%this.results.length
        this.updateSearch()
      }
    },{signal})
    window.addEventListener('pointerdown',e=>{
      if(!(e.target as Element).closest('.search-box'))this.close()
    },{signal,capture:true})
    this.screen.addEventListener('click',e=>{
      const el=(e.target as Element).closest<HTMLElement>('button[data-act]')
      if(!el)return
      const {act,city,index}=el.dataset
      if(act==='match')this.choose(this.results[Number(index)])
      if(act==='select')this.choose(this.cities.find(c=>c.id===city)!)
      if(act==='enter')this.enter(this.selected)
    },{signal})
    this.globe.onPick=(lat,lon)=>{
      const city=this.gaz.nearest(lat,lon)
      if(this.gaz.count)this.choose(city)
      else void gaz.load().then(()=>{if(!signal.aborted)this.choose(this.gaz.nearest(lat,lon))}).catch(()=>{})
    }
    this.choose(selected,true)
    void gaz.load().then(()=>{if(!signal.aborted&&document.activeElement===this.input)this.search()}).catch(()=>{})
  }
  private choose(p:Place,initial=false){
    if(!p)return
    this.input.value=''
    this.close()
    this.input.blur()
    this.selected=p
    this.globe.focus(p.lat,p.lon,initial)
    this.cities=featured.some(c=>c.id===p.id)?featured.map(c=>c.id===p.id?p:c):[p,...featured.slice(0,featured.length-1)]
    $('.sites').innerHTML=this.cities.map(c=>station(c,c.id===p.id)).join('')
    $('.callout').innerHTML=`<b>${escape(p.name)}</b><small>${coords(p.lat,p.lon)}</small>`
    this.pin.hidden=false
  }
  private close(){
    this.list.hidden=true
    this.input.setAttribute('aria-expanded','false')
    this.input.removeAttribute('aria-activedescendant')
    this.results=[]
    this.cursor=-1
  }
  private search(){
    const input=this.input.value.trim()
    this.results=input?this.gaz.find(input,6):skylineCities
    this.cursor=-1
    this.list.scrollTop=0
    this.input.removeAttribute('aria-activedescendant')
    this.list.hidden=false
    this.input.setAttribute('aria-expanded','true')
    const loading=!this.gaz.localized&&hasLocalScript(input)
    this.updateSearch(loading)
    if(loading)void this.gaz.localNames().then(()=>{
      if(this.stop.signal.aborted||this.list.hidden||this.input.value.trim()!==input)return
      this.results=this.gaz.find(input,6)
      this.cursor=-1;this.updateSearch()
    }).catch(()=>{
      if(!this.stop.signal.aborted&&!this.list.hidden&&this.input.value.trim()===input)this.updateSearch()
    })
  }
  private updateSearch(loading=false){
    const suggestions=!this.input.value.trim()
    const subhead=(p:Place)=>p.view?.title??(suggestions?skylineCities.find(v=>v.id===p.id)?.terms[0]??p.district:p.district)
    this.list.innerHTML=this.results.length?(suggestions?'<div class="atlas-suggest">Featured skylines</div>':'')+this.results.map((p,i)=>`
      <button data-act="match" id="match-${i}" role="option" aria-selected="${i===this.cursor}" data-index="${i}">
        ${icon(p.offline?'city':'pin',17)}
        <span><b>${escape(p.name)}</b><small>${escape(subhead(p))}</small></span>
        <em>${p.offline?'Built in':'Online'}</em>
      </button>`).join(''):`<p>${loading?'Looking up local names…':this.gaz.count?'No matches. Try a city or latitude, longitude.':'Loading the city index…'}</p>`
    if(this.cursor>=0){
      this.input.setAttribute('aria-activedescendant','match-'+this.cursor)
      $('#match-'+this.cursor).scrollIntoView({block:'nearest'})
    }
  }
  handleKey(e:KeyboardEvent){
    if(document.activeElement===this.input)return
    if(e.code==='Slash'){e.preventDefault();this.input.focus();return}
    if((document.activeElement as HTMLElement)?.tagName==='BUTTON'&&e.code==='Enter')return
    if(e.code==='Enter'){e.preventDefault();this.enter(this.selected)}
    if(e.code==='ArrowDown'||e.code==='ArrowUp'){
      e.preventDefault()
      const i=this.cities.indexOf(this.selected)
      this.choose(this.cities[(i+(e.code==='ArrowDown'?1:this.cities.length-1))%this.cities.length])
    }
  }
  update(dt:number,canvas:HTMLCanvasElement){
    this.globe.render(dt)
    const p=this.globe.project(this.selected.lat,this.selected.lon)
    this.pin.hidden=!p.visible
    if(p.visible){
      const x=canvas.offsetLeft+p.x,y=canvas.offsetTop+p.y
      this.pin.style.transform='translate3d('+x+'px,'+y+'px,0)'
      this.pin.classList.toggle('left',x>innerWidth-(innerHeight<=540?146:224))
      this.pin.classList.toggle('below',y<115)
    }
  }
  dispose(){
    this.stop.abort()
    this.globe.onPick=undefined
    this.globe.setActive(false)
  }
}
