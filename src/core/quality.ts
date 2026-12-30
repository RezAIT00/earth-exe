import type { WebGLRenderer } from 'three'
import type { Tier } from './types'
import type { Preferences } from './world'
import { clamp } from './math'
// Some touch WebKit contexts report zero simultaneous contacts. Combine
// touch-event support with the primary pointer so a desktop mouse still
// gets its keyboard layout even when the browser exposes the touch API.
export function touchLayout(points:number,coarse:boolean,events:boolean,shortSide:number){
  return (coarse&&(points>0||events))||(points>0&&shortSide<690)
}
export const compactDevice=()=>touchLayout(navigator.maxTouchPoints,
  matchMedia('(pointer: coarse)').matches,'ontouchstart' in window,Math.min(screen.width,screen.height))

export function chooseTier(renderer:WebGLRenderer,p:Preferences,mobile:boolean):Tier {
  if(p.quality!=='auto')return p.quality
  const mem=(navigator as Navigator & {deviceMemory?:number}).deviceMemory??8
  if(mobile||mem<5||navigator.hardwareConcurrency<=4||renderer.capabilities.maxTextureSize<4096)return 'low'
  return 'high'
}
export class PixelBudget {
  dt=0
  n=0
  next=0
  factor=1
  last=0
  private reconstruct=false
  private outputStep=0
  private pressure=0
  private ratio=0
  private width=0
  private height=0
  constructor(private renderer:WebGLRenderer,public prefs:Preferences, public mobile:boolean){}
  restoreGraphics(next:WebGLRenderer){
    this.renderer=next
    this.ratio=0
    this.pressure=0
    this.dt=this.n=0
    this.next=performance.now()+2800
  }
  change(w:number,h:number,r:number){
    if(w===this.width&&h===this.height&&r===this.ratio)return false
    this.width=w;this.height=h;this.ratio=r
    this.renderer.setDrawingBufferSize(w,h,r)
    return true
  }
  size(atlas:boolean,temporal=false){
    const c=this.renderer.domElement,w=Math.max(1,c.clientWidth),h=Math.max(1,c.clientHeight)
    const fast=this.prefs.quality==='low',ultra=this.prefs.quality==='high'
    const area=atlas?(this.mobile?1.25e6:3.4e6):this.mobile?(ultra?1.55e6:fast?.53e6:.82e6):
      (ultra?5.4e6:fast?.92e6:2.36e6)
    const requested=Math.min(devicePixelRatio||1,this.mobile?2.1:2)
    const native=Math.min(requested,Math.sqrt(area/(w*h)))
    const auto=!atlas&&this.prefs.quality==='auto'
    const quantize=(v:number)=>Math.max(.25,Math.round(v*64)/64)
    const r=quantize(native*(auto?this.factor:1))
    // On a temporal renderer keep a stable output grid when the GPU budget
    // changes. A smaller scene then contributes subpixel samples to it.
    this.reconstruct=auto&&temporal&&!this.mobile
    if(!this.reconstruct)this.outputStep=this.pressure=0
    const outputScale=this.outputStep===0?1:this.outputStep===1?.86:this.factor
    const output=this.reconstruct?Math.max(r,quantize(native*outputScale)):r
    return {w,h,r,output,changed:this.change(w,h,output)}
  }
  reset(){
    this.outputStep=this.pressure=0
    this.dt=this.n=0;this.factor=1;this.next=performance.now()+2800
  }
  sample(delta:number,now:number){
    if(this.prefs.quality!=='auto'||now<this.next||delta>.4||delta<=0)return false
    this.dt+=Math.min(delta,.1)
    if(++this.n<40&&this.dt<2.7)return false
    const fps=this.n/this.dt
    this.last=fps;this.n=this.dt=0
    const goal=this.mobile?32:40
    // Heavy effects can saturate even the minimum geometry budget. Wait
    // out transient hitches before stepping down the more expensive output
    // grid, then restore it first as soon as there is sustained headroom.
    if(this.reconstruct&&this.factor<=.7){
      const slow=this.outputStep<2&&fps<(this.outputStep===0?24.5:21.5)
      const fast=this.outputStep>0&&fps>31
      this.pressure=slow?Math.max(0,this.pressure)+1:fast?Math.min(0,this.pressure)-1:0
      if(this.pressure>=2||this.pressure<=-3||(slow&&fps<17)){
        this.outputStep+=slow?1:-1
        this.next=now+1900
        this.pressure=0
        return true
      }
      if(this.outputStep>0)return false
    }else this.pressure=0
    let f=this.factor
    if(fps<goal*.83)f-=fps<goal*.56?.15:.085
    else if(fps>goal*1.31)f+=.057
    f=clamp(f,this.mobile?.65:.69,1)
    if(Math.abs(f-this.factor)<.025)return false
    this.factor=f;this.next=now+1600
    return true
  }
}
