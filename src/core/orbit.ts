import { PerspectiveCamera, Ray, Vector3 } from 'three'
import { aimAt, type Target } from './city'
import { arrival } from './arrival'
import { roofLift } from './clearance'
import { clamp, lerp } from './math'
import type { City, Frame } from './types'

export const center=new Vector3()
export interface CameraPose { x:number; z:number; height:number; yaw:number; pitch:number; distance:number }
type Finger={x:number;y:number;downX:number;downY:number;drag:boolean;button:number;time:number;touch:boolean}
const HOME:Record<string, CameraPose>={
  evanston:{x:129,z:-264,height:8,yaw:-1.25,pitch:.31,distance:210},
  g1880252:{x:307,z:-51,height:87,yaw:-1.37,pitch:.153,distance:557},
  g2643743:{x:447,z:282,height:34,yaw:.758,pitch:.143,distance:223},
  g1850147:{x:55,z:-92,height:120,yaw:-1.615,pitch:0.167,distance:503},
  g1796236:{x:-102,z:-264,height:294,yaw:-1.535,pitch:0.14,distance:1368},
  g2988507:{x:36.5,z:-29,height:134,yaw:-1.22,pitch:.169,distance:655},
  g292223:{x:-85,z:-24.3,height:420,yaw:0.472,pitch:0.119,distance:1455},
  nyc:{x:-72,z:-34,height:253,yaw:-0.477,pitch:0.19,distance:963},
  chicago:{x:-73,z:-75,height:154,yaw:2.032,pitch:0.256,distance:1085},
  sf:{x:30,z:62,height:130,yaw:0.181,pitch:0.179,distance:938},
}
const upright=new Vector3(0,1,0),sight=new Vector3(),right=new Vector3(),space=new Vector3(),ray=new Ray()
const TAU=2*Math.PI
function shortAngle(from:number,to:number) {return from+Math.atan2(Math.sin(to-from),Math.cos(to-from))}
export class OrbitRig {
  private readonly opening:CameraPose
  private goal:CameraPose
  private pose:CameraPose
  private dim={w:1,h:1}
  private keys=new Set<string>()
  private pointers=new Map<number,Finger>()
  private off=new AbortController()
  private drift=0
  private rise=0
  enabled=false
  street=false
  sensitivity=1
  lastInput=0
  pointer:{x:number;y:number;touch:boolean}|undefined
  spin=false
  onTap:(x:number,y:number,touch:boolean)=>void=()=>{}
  onInput:()=>void=()=>{}
  constructor(private canvas:HTMLCanvasElement,private camera:PerspectiveCamera,private city:City) {
    this.opening=HOME[city.map.id]??arrival(city)
    this.goal={...this.opening}
    this.pose={...this.goal}
    this.resize()
    const opts={signal:this.off.signal}
    canvas.addEventListener('contextmenu',e=>e.preventDefault(),opts)
    canvas.addEventListener('pointerdown',this.down,opts)
    canvas.addEventListener('pointermove',this.move,opts)
    window.addEventListener('pointerup',this.up,opts)
    window.addEventListener('pointercancel',this.cancel,opts)
    canvas.addEventListener('lostpointercapture',this.cancel,opts)
    canvas.addEventListener('pointerleave',()=>{this.pointer=undefined},opts)
    canvas.addEventListener('wheel',this.wheel,{...opts,passive:false})
    window.addEventListener('keydown',this.keydown,opts)
    window.addEventListener('keyup',e=>this.keys.delete(e.code),opts)
    window.addEventListener('blur',()=>this.clear(),opts)
  }
  private input(){
    this.lastInput=performance.now()
    this.spin=false; this.onInput()
  }
  private keydown=(e:KeyboardEvent)=>{
    if(!this.enabled || this.street || e.altKey || e.ctrlKey || e.metaKey || (e.target instanceof HTMLInputElement))return
    if(!/^(Key[WASDQE]|Shift(Left|Right)|Arrow(Up|Down|Left|Right)|Equal|Minus|PageUp|PageDown)$/.test(e.code))return
    e.preventDefault();this.input();this.keys.add(e.code)
  }
  private down=(e:PointerEvent)=>{
    if(!this.enabled || (e.button<0||e.button>2))return
    if(this.street&&e.pointerType==='touch'&&e.clientX<this.dim.w*.38)return
    this.input()
    const drag=this.pointers.size>0
    for(const f of this.pointers.values())f.drag=true
    this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,downX:e.clientX,downY:e.clientY,drag,button:e.button,time:performance.now(),touch:e.pointerType==='touch'})
    this.pointer={x:e.clientX,y:e.clientY,touch:e.pointerType==='touch'}
    try{this.canvas.setPointerCapture(e.pointerId)}catch{}
    this.canvas.focus({preventScroll:true})
  }
  private move=(e:PointerEvent)=>{
    if(!this.enabled)return
    const f=this.pointers.get(e.pointerId)
    this.pointer={x:e.clientX,y:e.clientY,touch:e.pointerType==='touch'}
    if(!f)return
    const dx=e.clientX-f.x,dy=e.clientY-f.y
    if(Math.hypot(e.clientX-f.downX,e.clientY-f.downY)>(f.touch||this.street?6:4))f.drag=true
    if(f.drag&&!this.street){
      const other=this.pointers.size===2?Array.from(this.pointers.values()).find(a=>a!==f):undefined
      if(other){
        const l0=Math.hypot(f.x-other.x,f.y-other.y),l1=Math.hypot(e.clientX-other.x,e.clientY-other.y)
        if(Math.min(l0,l1)>12) this.zoom(l0/l1)
        this.pan(-dx*.5,-dy*.5)
      }else if(f.button!==0||e.shiftKey)this.pan(-dx,-dy)
      else{
        this.goal.yaw-=dx*(f.touch?4.4:3.55)*this.sensitivity/this.dim.w
        this.goal.pitch=clamp(this.goal.pitch+dy*2.15*this.sensitivity/this.dim.h,.065,1.52)
      }
    }
    f.x=e.clientX;f.y=e.clientY
  }
  private up=(e:PointerEvent)=>{
    const p=this.pointers.get(e.pointerId)
    if(!p)return
    this.pointers.delete(e.pointerId)
    if(!p.drag&&this.enabled&&p.button===0&&performance.now()-p.time<650&&Math.hypot(e.clientX-p.downX,e.clientY-p.downY)<7){
      this.onTap(e.clientX,e.clientY,p.touch)
    }
    if(p.touch)this.pointer=undefined
  }
  private cancel=(e:PointerEvent)=>{this.pointers.delete(e.pointerId);if(e.pointerType==='touch')this.pointer=undefined}
  private wheel=(e:WheelEvent)=>{
    if(!this.enabled||this.street)return
    e.preventDefault();this.input()
    const factor=Math.exp(clamp(e.deltaY*(e.deltaMode===1?.039:.0012),-.41,.41))
    const hit=factor<1?this.pick(e.clientX,e.clientY):undefined
    this.zoom(factor,hit?.point)
  }
  clear(){
    this.keys.clear();this.pointers.clear();this.pointer=undefined
  }
  get dragging(){for(const p of this.pointers.values())if(p.drag)return true;return false}
  get target(){return this.goal}
  get current(){return this.pose}
  get bearing(){return ((this.pose.yaw/TAU*360)%360+360)%360}
  resize(){this.dim.w=this.canvas.clientWidth||innerWidth;this.dim.h=this.canvas.clientHeight||innerHeight}
  dispose(){ this.off.abort();this.clear() }
  home(instant=false){
    this.goal={...this.opening}
    this.goal.yaw=shortAngle(this.pose.yaw,this.goal.yaw)
    if(instant)this.pose={...this.goal}
    this.spin=false
  }
  lookAt(x:number,y:number,z:number,distance=735,pitch=.42,yaw?:number,instant=false){
    Object.assign(this.goal,{x,z,height:clamp(y,1,650),distance,pitch,yaw:shortAngle(this.pose.yaw,yaw??this.goal.yaw)})
    if(instant)this.pose={...this.goal}
  }
  setPose(p:CameraPose){this.goal={...p};this.pose={...p};this.spin=false}
  zoom(factor:number,hit?:Vector3) {
    const p=this.goal
    const newDist=clamp(p.distance*factor,Math.min(22,p.distance),this.city.map.radius*1.88)
    if(hit && p.distance>22){
      const u=clamp(1-newDist/p.distance,0,.48)
      p.x=lerp(p.x,hit.x,u);p.z=lerp(p.z,hit.z,u);p.height=lerp(p.height,hit.y,u)
    }else if(factor>1){
      p.height=lerp(p.height,Math.min(128,newDist*.096),clamp(factor-1,0,.32))
    }else if(factor<1){
      p.height=lerp(p.height,Math.min(p.height,newDist*.14),clamp(1-factor,0,.6))
    }
    p.distance=newDist
  }
  private pan(px:number,py:number) {
    const {yaw,pitch,distance}=this.goal
    const unit=distance*.89/this.dim.h,c=Math.cos(yaw),s=Math.sin(yaw)
    const h=py*unit/Math.max(.38,Math.sin(pitch))
    this.goal.x+=px*unit*c+h*s
    this.goal.z+=-px*unit*s+h*c
  }
  pick(x:number,y:number):Target|undefined {
    const c=this.camera
    c.updateMatrixWorld()
    space.set(x/this.dim.w*2-1,1-y/this.dim.h*2,.5).unproject(c).sub(c.position).normalize()
    return aimAt(this.city,ray.set(c.position,space))
  }
  centerHit(){return this.pick(this.dim.w*.5,this.dim.h*.5)}
  update(f:Frame,dt=f.realDt,guided?:CameraPose) {
    if(guided){this.setPose(guided);this.rise=0}
    const p=this.pose,g=this.goal
    const k=(a:string)=>Number(this.keys.has(a))
    if(this.enabled&&this.keys.size) {
      const dx=k('KeyD')-k('KeyA'),dy=k('KeyS')-k('KeyW')
      const rate=dt*(k('ShiftLeft')||k('ShiftRight')?1.1:.48)
      this.pan(dx*rate*this.dim.h,dy*rate*this.dim.h)
      g.yaw+=1.5*dt*(k('KeyQ')+k('ArrowLeft')-k('KeyE')-k('ArrowRight'))
      g.pitch=clamp(g.pitch+1.1*dt*(k('ArrowUp')-k('ArrowDown')),.065,1.52)
      const z=k('Minus')+k('PageDown')-k('Equal')-k('PageUp')
      if(z)this.zoom(Math.exp(1.55*dt*z))
    }
    if(this.spin&&!f.reducedMotion&&!f.paused)g.yaw+=dt*.125
    const lim=this.city.map.radius*(guided?1.18:.94)
    g.x=clamp(g.x,-lim,lim);g.z=clamp(g.z,-lim,lim)
    g.height=clamp(g.height,guided?-1.8:.75,660)
    const u=1-Math.exp(-dt*(this.dragging?28:11.8))
    for (const key of ['x','z','height','distance','yaw','pitch'] as const)p[key]=lerp(p[key],g[key],u)
    const cam=this.camera,scale=Math.cos(p.pitch)*p.distance
    const x=p.x+Math.sin(p.yaw)*scale,z=p.z+Math.cos(p.yaw)*scale
    let y=p.height+Math.sin(p.pitch)*p.distance
    const needed=roofLift(this.city,x,y,z,p.distance)
    this.rise=Math.max(needed,this.rise*Math.exp(-6*dt))
    y+=this.rise
    this.drift+=dt
    cam.position.set(x,y,z)
    cam.up.copy(upright)
    sight.set(p.x,p.height,p.z)
    if(f.shake&&!f.reducedMotion){
      right.set(Math.cos(p.yaw),0,-Math.sin(p.yaw))
      const amount=f.shake*clamp(p.distance*.011,.22,14)
      sight.addScaledVector(right,amount*Math.sin(87.4*f.time));sight.y+=amount*Math.sin(118.5*f.time)
      cam.position.y+=amount*.3*Math.sin(96*f.time)
    }
    cam.lookAt(sight)
    cam.fov=this.dim.w/this.dim.h<.92?58:48
    cam.aspect=this.dim.w/this.dim.h
    cam.near=clamp(p.distance*.002,.18,2)
    cam.far=14000
    cam.updateProjectionMatrix();cam.updateMatrixWorld()
  }
}
