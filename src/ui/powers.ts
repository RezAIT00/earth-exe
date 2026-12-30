import { help, labels, powers } from '../core/disasters'
import type { Power } from '../core/types'

const quickCount=6
const range:Power[]=[
  'shatter','ignite','geyser','wrecking',
  'boulder','lightning','sinkhole','laser',
  'hail','tornado','meteor','volcano',
  'quake','wave','singularity','atomic',
]

export function powerAtKey(code:string,shift:boolean):Power|undefined {
  if(!/^Digit\d$/.test(code))return
  const digit=Number(code.slice(5))||10
  if(shift)return powers[quickCount+digit-1]
  if(digit<=quickCount)return powers[digit-1]
}

function shortcut(key:Power) {
  const i=powers.indexOf(key)
  return i<quickCount?String(i+1):'⇧ '+((i+1-quickCount)%10)
}
function art(key:Power){
  const i=powers.indexOf(key)
  if(i<quickCount)return `<i class="art" style="background-position:${i%3*50}% ${Math.floor(i/3)*100}%"></i>`
  const n=i-quickCount
  return `<i class="art expansion" style="background-position:${n%5*25}% ${Math.floor(n/5)*100}%"></i>`
}

const gridIcon=`<svg class="grid-mark" width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.65" fill="none" aria-hidden="true">
  <rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/>
  <rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>
</svg>`

function tile(p:Power,selected?:Power) {
  const label=labels[p],key=shortcut(p)
  return `<button type="button" class="power" aria-pressed="${p===selected}" data-act="power" data-power="${p}" title="${label} (${key}) · ${help[p]}" aria-label="${label}">
    ${art(p)}<kbd>${key}</kbd><span>${label}</span>
  </button>`
}

export function shortcutTray() {
  return powers.slice(0,quickCount).map(p=>tile(p)).join('')+
    '<button type="button" class="power browse-powers" aria-haspopup="dialog" data-act="powers" aria-label="All powers"></button>'
}
export function currentPower(button:HTMLElement,p:Power){
  const extra=powers.indexOf(p)>=quickCount
  button.setAttribute('aria-pressed',String(extra))
  button.setAttribute('aria-label',extra?`${labels[p]} selected, browse all powers`:'All powers')
  button.title='All '+powers.length+' powers (K)'
  button.innerHTML=(extra?art(p):'<kbd>K</kbd>')+gridIcon+'<span>'+(extra?labels[p]:'All '+powers.length)+'</span>'
}

export function powerGallery(p:Power) {
  return `<div class="power-grid">${range.map(key=>tile(key,p)).join('')}</div>
    <div class="power-caption" id="power-detail">${help[p]}</div>`
}

export function enableGallery(dialog:HTMLDialogElement) {
  const buttons=[...dialog.querySelectorAll<HTMLButtonElement>('.power-grid button')]
  const info=dialog.querySelector('#power-detail')!
  const active=buttons.find(b=>b.getAttribute('aria-pressed')==='true')??buttons[0]
  for(let i=0;i<buttons.length;i++) {
    const button=buttons[i]
    const describe=()=>{info.textContent=help[range[i]]}
    button.onfocus=describe
    button.onpointerenter=describe
    button.onkeydown=event=>{
      const stride=event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:event.key==='ArrowDown'?4:event.key==='ArrowUp'?-4:0
      if(!stride)return
      event.preventDefault()
      buttons[(i+stride+buttons.length)%buttons.length].focus()
    }
  }
  active?.focus({preventScroll:true})
}
