import type { Preferences } from '../core/world'
import type { RescueResult } from '../core/escape'
import { escapeHTML,icon,action } from './icons'
import { $,thumbnail } from './atlas'
import {skylineCities} from '../core/catalog'
import {sceneFor} from '../core/scenes'
import {labels} from '../core/disasters'
import {enableGallery,powerGallery} from './powers'
import type {Power} from '../core/types'
export type Panel='skylines'|'powers'|'settings'|'keys'|'credits'|'leave'|'restore'|'challenge'|'abort'|'score'|'failed'
const btn=(name:string,label:string,active=false,ico?:string)=>`<button type="button" class="${active?'primary':'subtle'}" data-act="${name}">${ico?icon(ico,18):''}${label}</button>`
const link=(url:string,name:string)=>`<a href="${url}" target="_blank" rel="noreferrer noopener">${name} ↗</a>`
const packUrl=(id:string)=>import.meta.env.BASE_URL+'geo/'+id+'.json'
const pairs=(rows:[string,string][])=>rows.map(([label,key])=>`<div class="keyrow"><span>${label}</span><b>${key}</b></div>`).join('')
export function range(id:string,title:string,value:number,min=0,max=100,step=1,unit='%') {
  return `<label class="range"><span>${title} <output data-for="${id}">${Math.round(value)}${unit}</output></span><input id="${id}" aria-label="${title}" type="range" min="${min}" max="${max}" step="${step}" value="${value}" style="--fill:${100*(value-min)/(max-min)}%"></label>`
}
const toggle=(id:string,label:string,checked:boolean)=>`<label class="toggle"><span>${label}</span><input id="${id}" type="checkbox" role="switch" ${checked?'checked':''}></label>`
export interface Details {power?:Power;isGame:boolean; result?:RescueResult; score:number; street?:string; message?:string; hostMuted:boolean; rescue:boolean; trail?:boolean}
export function panel(name:Panel,p:Preferences,info:Details){
  let heading='',content='',footer='',eyebrow='Earth.exe'
  const goBack=btn('dismiss',info.isGame?'Resume':'Back',true)
  switch(name){
    case 'skylines':
      heading='Skylines'
      eyebrow='Built in'
      content=`<div class="skylines-grid" data-mode="explore">${skylineCities.map(p=>`
        <button data-act="skyline" data-city="${p.id}" aria-label="Enter ${escapeHTML(p.name)}, ${escapeHTML(p.terms[0])}">
          <img alt="" draggable="false" src="${thumbnail(p)}">
          <span><b>${escapeHTML(p.name)}</b><small>${escapeHTML(p.terms[0])}</small></span>
          ${icon('arrow',20)}
        </button>`).join('')}</div>`
      break
    case 'powers':
      heading='Choose a power'
      eyebrow='Earth.exe'
      content=powerGallery(info.power??'meteor')
      break
    case 'settings':
      heading=info.isGame?'Paused':'Settings'
      content=`
      ${info.trail&&!info.rescue?`<div class="links">${btn('trail','Walk the lakefront trail',false,'sapling')}</div>`:''}
      <section class="settings">
        <div class="settings-line"><span>Detail</span>
        <div class="segments">${[['auto','Auto'],['low','Fast'],['high','Ultra']].map(([id,label])=>`<button type="button" data-act="quality-${id}" aria-pressed="${p.quality===id}">${label}</button>`).join('')}</div></div>
        ${info.isGame?'<small>Geometry detail applies on the next city load.</small>':''}
        ${toggle('post','Cinematic lighting',p.post)}
        ${toggle('motion','Camera motion',p.motion)}
        ${range('sensitivity','Orbit sensitivity',Math.round(p.sensitivity*100),40,200,5)}
        ${!info.rescue?range('day','Daylight',Math.round(p.day*100),0,100,1):''}
        ${range('volume',info.hostMuted?'Sound · muted by host':'Sound',Math.round(p.volume*100))}
        ${toggle('mute','Mute sound',p.muted)}
      </section>
      <div class="links">${btn('keys','Controls',false,'keyboard')}${btn('credits','Credits',false,'info')}</div>`
      footer=(info.isGame?btn(info.rescue?'abort':'leave',info.rescue?'End run':'Change city'):'')+goBack
      break
    case 'keys':
      heading='Controls'
      content=`<h3>Orbit</h3>${pairs([
        ['Strike','Click, tap or F'],['All powers','K'],['Quick powers','1 – 6'],['More powers','Shift + 1 – 0'],['Orbit','Drag or Q / E'],['Move','WASD, right drag or two fingers'],['Zoom','Wheel, pinch or + / −'],
        ['Street / aerial','V'],['Set street entry','Hold G and click'],['Pause / play','P'],['Slow motion','T'],['Restore city','R'],['Replay / stop','B'],['Follow action','Y'],['Hide interface','H'],['Reset view','Home'],['Sound','M']
      ])}${info.trail?pairs([['Lakefront trail','J']]):''}<h3>On foot</h3>${pairs([['Look','Drag'],['Zoom','Wheel, Z or Zoom button'],['Kneel / stand','C or Kneel button'],['Move','WASD or left thumb'],['Sprint','Shift or full stick'],['Jump','Space or jump button']])}
      <p>In evacuation mode, reach the three markers in order before the countdown ends. Residents close to each marker are evacuated automatically.</p>`
      footer=btn('settings','Back',true)
      break
    case 'credits':
      heading='Credits'
      content=`<h3>Earth & cities</h3>
        <p>Blue Marble and Black Marble imagery courtesy of NASA Earth Observatory, Reto Stöckli, Robert Simmon and the Suomi NPP VIIRS team. Elevations and ocean depths from GEBCO.</p>
        <p>Map data ${link('https://www.openstreetmap.org/copyright','© OpenStreetMap contributors')} under ODbL 1.0, via ${link('https://openfreemap.org/','OpenFreeMap')} and ${link('https://openmaptiles.org/','OpenMapTiles')}. ${link(import.meta.env.BASE_URL+'geo/LICENSE.txt','Map licenses')} · ${link(import.meta.env.BASE_URL+'geo/landmarks.json','Landmark plans')}</p>
        <p>District maps (JSON) &nbsp; ${skylineCities.map(c=>`<a download="${c.name}.json" href="${packUrl(c.id)}">${escapeHTML(c.name)}</a>`).join(' · ')}</p>
        <p>Building profiles from ${link('https://data.cityofnewyork.us/City-Government/3-D-Building-Model/tnru-abg2','NYC Open Data')}. Search uses ${link('https://www.geonames.org/','GeoNames')} data adapted under ${link('https://creativecommons.org/licenses/by/4.0/','CC BY 4.0')}.</p>
        <h3>Production</h3>
        <p>Rendered in Three.js. Sound design combines CC0 recordings with procedural effects. Architectural textures and power illustrations include generated artwork.</p>
        <p>${link(new URL('credits.txt',document.baseURI).href,'Assets, authors and licenses')}</p>
        <p>Earth.exe is a fictional simulation. Building appearances, structural response and estimated damage are artistic approximations. No organization listed here endorses the game.</p>`
      footer=btn('backPanel','Back',true)
      break
    case 'challenge':
      heading='Evacuation'
      eyebrow='Street challenge'
      content=`<p class="intro">Reach three rescue zones before the flood hits. Follow the blue markers and keep moving as the street falls apart.</p>
        <div class="scorecards"><div><b>95s</b>Time limit</div><div><b>3</b>Rescue zones</div><div><b>${info.score.toLocaleString()}</b>Personal best</div></div>
        <p class="desktop">WASD to move. Hold Shift to run. Drag to look around and press Space to jump.</p>
        <p class="touch">Move with your left thumb and look with your right. Push the stick all the way to run.</p>
        <p class="subnote">Starting a run restores the city and clears your current replay.</p>`
      footer=btn('dismiss','Cancel')+btn('begin','Start run',true,'rescue')
      break
    case 'score':{
      const r=info.result!
      eyebrow='Evacuation'
      heading=r.won?'District cleared':'Time’s up'
      content=`<p class="intro">${r.won?'You got the last group out with '+Math.max(0,95-r.seconds).toFixed(1)+' seconds to spare.':'The flood reached the district. Push past debris and sprint between markers.'}</p>
      <div class="scorecards"><div><b>${r.stops}/3</b>Zones</div><div><b>${r.rescued}</b>Evacuated</div><div><b>${r.score.toLocaleString()}</b>Points</div></div>
      <p>Personal best &nbsp; ${info.score.toLocaleString()} points</p>`
      footer=btn('sandbox','Sandbox')+btn('begin','Retry',true,'replay')
      break
    }
    case 'failed':
      heading='City unavailable'
      content=`<p class="intro">${escapeHTML(info.message||'Try a built-in district.')}</p><p>The four featured districts and all six Skylines include local map data. Other cities need an internet connection and sufficient map coverage.</p>`
      footer=btn('dismiss','Choose another')+btn('retry','Retry',true)
      break
    default:{
      const leave=name==='leave',abort=name==='abort'
      heading=abort?'End this run?':leave?'Change cities?':'Restore the city?'
      content=`<p class="intro">${abort?'Return to the sandbox and discard this evacuation run.':leave?'Return to Earth. Your current city damage and replay will be cleared.':'Repair every building, clear the streets and remove all active disasters. This also clears your replay.'}</p>`
      footer=btn('dismiss','Cancel')+btn(abort?'sandbox':leave?'globe':'reset',abort?'End run':leave?'Change city':'Restore',true)
    }
  }
  const modal=$<HTMLDialogElement>('#panel')
  modal.innerHTML=`<section class="dialog-body" data-panel="${name}">
    <header><div><div class="eyebrow">${eyebrow}</div><h2 id="panel-title">${heading}</h2></div>
    ${name==='skylines'?`<div role="group" aria-label="How to enter" class="skyline-modes">
      <button data-choose="explore" aria-pressed="true">${icon('globe',16)}Explore</button>
      <button data-choose="scene" aria-pressed="false">${icon('play',16)}Play scene</button>
    </div>`:''}
    ${action(name==='score'?'sandbox':'dismiss','close','Close')}</header>
    <article>${content}</article><footer>${footer}</footer></section>`
  modal.classList.toggle('all-powers',name==='powers')
  modal.classList.toggle('all-skylines',name==='skylines')
  if(!modal.open)modal.showModal()
  if(name==='powers')enableGallery(modal)
  if(name==='skylines'){
    const cards=Array.from(modal.querySelectorAll<HTMLButtonElement>('[data-act="skyline"]'))
    const grid=modal.querySelector<HTMLElement>('.skylines-grid')!
    const choices=modal.querySelectorAll<HTMLButtonElement>('.skyline-modes button')
    choices.forEach(button=>button.onclick=()=>{
      const mode=button.dataset.choose
      if(grid.dataset.mode===mode)return
      grid.dataset.mode=mode
      const play=mode==='scene'
      choices.forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
      cards.forEach((card,i)=>{
        const p=skylineCities[i],s=sceneFor(p.id)!
        const label=play?labels[s.trigger.power]:p.terms[0]
        card.querySelector('img')!.src=thumbnail(play?{...p,id:p.id+'-scene'}:p)
        card.querySelector('small')!.textContent=label
        card.setAttribute('aria-label',(play?'Play ':'Enter ')+p.name+', '+label)
        card.querySelector('svg')!.outerHTML=icon(play?'play':'arrow',20)
      })
    })
    cards.forEach((card,i)=>card.onkeydown=e=>{
      const step=({ArrowRight:1,ArrowLeft:-1,ArrowDown:3,ArrowUp:-3} as Record<string,number>)[e.key]
      if(!step)return
      e.preventDefault()
      cards[(i+step+cards.length)%cards.length].focus()
    })
    cards[0].focus({preventScroll:true})
  }
  modal.querySelector<HTMLElement>('footer .primary')?.focus({preventScroll:true})
}
