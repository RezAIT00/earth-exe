import { Group, Matrix4, Quaternion, Ray, Vector3 } from 'three'
import { rayPrism } from '../../core/city'
import { clamp, rng } from '../../core/math'
import type { Context, Section, SimEvent, System } from '../../core/types'
import { worldAt, type Home } from '../homes/contract'
import { homeSites } from '../homes/layout'
import { Batch, Effects } from './batches'
import { Dynamics, up } from './dynamics'
import { finishes } from './finish'
import { Stock } from './joinery'
import { types, type Part } from './parts'

type Event=Extract<SimEvent,{kind:'break'|'settle'|'glass'}>
type Random=()=>number
const side=new Vector3(1,0,0),turn=new Quaternion()
const point=new Vector3(),outward=new Vector3()
const pi=Math.PI

// The solver may advance several times before display. Capture its matrix at
// delivery and prioritize nearby break and settle events independently.
class Source {
  h!:Home
  s!:Section
  m=new Matrix4()
  force=0;seed=0;heat=0;distance=0
  contact=new Vector3()
}
class Queue {
  count=0
  items:Source[]
  constructor(size:number){
    this.items=Array.from({length:size},()=>new Source())
  }
  take(e:Event,h:Home,camera:Vector3){
    const d=(e.x-camera.x)**2+(e.y-camera.y)**2+(e.z-camera.z)**2
    if(!Number.isFinite(d+e.force)||e.force<=0)return
    let i=this.count
    for(let j=0;j<this.count;j++)if(this.items[j].s===e.s){i=j;break}
    if(i===this.items.length){
      i=0
      for(let j=1;j<this.count;j++)if(this.items[j].distance>this.items[i].distance)i=j
      if(d>=this.items[i].distance)return
    }else if(i===this.count)this.count++
    const a=this.items[i]
    a.h=h;a.s=e.s;a.seed=e.seed
    a.m.copy(e.s.matrix)
    a.force=clamp(e.force,.12,1.7)
    a.heat=clamp(e.s.heat,0,1)
    a.distance=d
    a.contact.set(e.x,e.y,e.z)
  }
}

export default function lumber(ctx:Context):System {
  if(ctx.city.map.id!=='evanston')return {dispose(){}}
  const sites=homeSites(ctx.city)
  if(!sites.length)return {dispose(){}}
  const homes=new Map(sites.map(h=>[h.b,h]))
  const low=ctx.mobile||ctx.tier==='low'
  const root=new Group()
  root.name='Lumber'
  ctx.root.add(root)
  const materials=finishes(low)
  const dynamics=new Dynamics(ctx)
  const fx=new Effects(root,materials.effects,low)
  const eye=new Vector3(0,10000,0)
  const parts={} as Record<Part,Batch>
  for(const k of types)parts[k]=new Batch(root,k,materials.stock,low,eye)
  const batches=Object.values(parts)
  const breaks=new Queue(low?3:6),landings=new Queue(low?4:9)
  const ray=new Ray(),inverse=new Matrix4()
  let tick=0

  function housePoint(a:Source,x:number,y:number,z:number) {
    const [px,pz]=worldAt(a.h,x,z)
    return point.set(px,y,pz).applyMatrix4(a.m)
  }

  function powder(at:Vector3,a:Source,r:Random){
    if(!ctx.frame.reducedMotion&&at.y>ctx.waterHeight(at.x,at.z)+.04)
      fx.puff(at,a.heat,a.force,r)
  }

  function eject(a:Source,part:Part,i:number,r:Random) {
    const {h,s,m}=a
    const door=part==='door',sash=part==='sash',stud=part==='stud'
    const b=parts[part].reserve()
    b.spawn(h,a.heat,r(),a.contact,ctx.frame.time)
    const front=door||i<2||r()<.39
    const wall=front?0:1+Math.floor(r()*3)
    const theta=h.yaw+wall*pi*.5
    outward.set(Math.sin(theta),0,Math.cos(theta)).transformDirection(m)
    // Door, sash, stud bay and rafter start at their respective elevations.
    let x=(r()-.5)*h.w*.97,z=(r()-.5)*h.d*.96
    const story=Math.floor(s.y0/h.floorHeight)
    let y=s.y0+r()*(s.y1-s.y0)
    if(wall%2===0)z=(wall===0?1:-1)*h.d*.5
    else x=(wall===1?1:-1)*h.w*.5
    if(door){
      if(s.index===0){x=h.doorX;y=h.foundation+1.035}
      else{
        x=h.doorX<0?h.w*.2:-h.w*.2
        z=h.d*.5-1.76
        y=s.y0+.996
        b.finish=Stock.Framing
        b.size.set(.846,.83,.96)
      }
    }
    if(sash){
      if(front)x=(i%2?1:-1)*h.w*(.21+.16*r())
      y=h.foundation+story*h.floorHeight+1.53
    }
    if(stud&&i%4===0&&s.y1>=h.eave)y=h.eave+(h.ridge-h.eave)*r()*.67
    b.p.copy(housePoint(a,x,clamp(y,s.y0+.04,s.y1),z)).addScaledVector(outward,.072)
    b.rotation.setFromAxisAngle(up,theta).multiply(turn.setFromAxisAngle(side,pi*.5))
    b.rotation.premultiply(turn.setFromRotationMatrix(m))
    b.rotation.normalize()
    if(stud){
      b.size.set(.37+1.42*r(),.64+.76*r(),.72+r()*.88)
      if(i%3===1)b.finish=Stock.Siding
      if(i%5===2)b.finish=Stock.Trim
      if(i%4!==0)b.rotation.multiply(turn.setFromAxisAngle(up,pi*.5))
    }else if(part==='sheet'){
      b.size.set(.24+r()*.79,.65+r()*.74,.36+r()*.82)
      if(i%3===0&&s.y1>=h.eave)b.finish=Stock.Slate
    }
    b.radius*=Math.max(b.size.x,b.size.y,b.size.z)
    const impulse=.76+.27*Math.sqrt(a.force)
    const speed=door?clamp(h.front*.54,3.9,8.4):sash?4+r()*4:3+r()*10
    const spread=(r()-.5)*(door?2.7:sash?4.6:8)+(door&&s.index?(x<0?-2.84:2.84):0)
    b.v.copy(outward).multiplyScalar(impulse*speed)
    b.v.x+=spread*outward.z
    b.v.z-=spread*outward.x
    b.v.y+=door?2.28:r()*(stud?5.2:6.9)+.9
    b.resistance=door?.036:sash?.048:stud?.022:.061
    const spin=door?4:sash?6:13
    b.spin.set((r()-.5)*spin,(r()-.5)*spin,(r()-.5)*spin)
    b.yaw=theta+(r()-.5)*(door?1.69:pi*2)
    if(i<2)powder(b.p,a,r)
  }

  function release(a:Source,density:number) {
    const {h,s}=a
    parts.truss.release(s.id);parts.porch.release(s.id)
    if(a.distance>(low?133:285)**2)return
    const r=rng(a.seed^h.seed^233078)
    if(!h.garage&&(s.index===0||(!low&&s.index===1)))eject(a,'door',0,r)
    const count=density*(low?.55:1)*(h.garage?.62:1)*(ctx.frame.reducedMotion?.48:1)
    if(!h.garage)for(let i=0;i<Math.ceil(count*2.18);i++)eject(a,'sash',i,r)
    for(let i=0;i<Math.ceil(count*19);i++)eject(a,'stud',i,r)
    for(let i=0;i<Math.ceil(count*13);i++)eject(a,'sheet',i,r)
    powder(a.contact,a,r)
  }

  function heap(a:Source,part:'truss'|'porch',x:number,z:number,yaw:number,scale:number,r:Random,deck=-Infinity,rise=0){
    const ground=dynamics.level(x,z)
    if(ground===-1.8||ctx.city.at(x,z,Math.max(ground+.45,deck+.31)))return
    const b=parts[part].reserve()
    b.spawn(a.h,a.heat,r(),a.contact,ctx.frame.time)
    b.p.set(x,ground,z)
    b.size.set(scale*(.81+r()*.32),scale*(.76+r()*.43),scale*(.82+r()*.36))
    if(rise>0){
      // A broken frame below the tilted slab has shed the long unbroken
      // lengths of fence or roofing. Its height follows the supported edge.
      b.finish=Stock.Framing
      b.size.y=clamp(rise*.86,.65,2.07)
    }
    b.yaw=yaw
    b.deck=deck
    b.slab=a.s
    dynamics.seat(b,ground)
    if(a.distance<(low?65:114)**2)powder(point.copy(b.p).addScaledVector(up,.39),a,r)
  }

  function settle(a:Source) {
    const {s,h,m}=a
    if(s.phase!=='settled'||Math.abs(m.determinant())<1e-9)return
    const r=rng(a.seed^h.seed^85933)
    const upper=s.index===h.b.sections.length-1
    const span=clamp(Math.min(h.w,h.d)/7.3,.63,1.16)
    parts.truss.release(s.id);parts.porch.release(s.id)
    // Cast against the deformed prism, including tipped roof sections. Keep
    // the vertical ray parameter in metres by leaving its direction unscaled.
    inverse.copy(m).invert()
    const e=inverse.elements
    ray.direction.set(-e[4],-e[5],-e[6])
    const anchors=upper&&h.w>7.5?2:1
    const cap=s.y1-(upper?.53*(s.y1-h.eave):0)
    for(let j=0;j<anchors;j++){
      const x=h.w*(anchors===1?.0:(j===0?-.211:.211))
      const p=housePoint(a,x,(s.y0+s.y1)*.5,h.d*(r()-.5)*.48)
      ray.origin.set(p.x,1024,p.z).applyMatrix4(inverse)
      const d=rayPrism(ray,s.plan??h.b.outline,s.y0,cap,Infinity)
      if(Number.isFinite(d))heap(a,upper||h.garage?'truss':'porch',p.x,p.z,
        h.yaw+r()*pi,span*(.94+r()*.22),r,1024-d-.27)
    }
    if(h.b.collapsed){
      // Follow the front edge of the actual collapsed prism. This also works
      // when the roof skids into the next yard or turns onto its side.
      const count=h.w>8.25?3:2
      for(let j=0;j<count;j++){
        const side=j/(count-1)-.5
        const p=housePoint(a,h.w*side*.81,(s.y0+cap)*.5,h.d*(.36+r()*.113))
        const x=p.x,z=p.z
        const y=dynamics.level(x,z)
        if(p.y-y>5.3||p.y-y<.19)continue
        ray.origin.set(x,1024,z).applyMatrix4(inverse)
        const hit=rayPrism(ray,s.plan??h.b.outline,s.y0,cap,Infinity)
        const rise=Number.isFinite(hit)?1024-hit-y:p.y-y
        const k=h.garage||(j+s.index)%2===0?'truss':'porch'
        heap(a,k,x,z,h.yaw+(r()-.5)*pi*1.33,span*(1.03+r()*.38),r,-Infinity,rise)
      }
    }
    // A sheared porch and fencing are left behind in the original yard.
    // Unlike the roof, their position doesn't follow a tumbling upper floor.
    if(!s.index&&h.b.collapsed) {
      const side=h.doorX>0?-1:1
      const yard=clamp(h.front*.53,h.porchDepth+.71,7.7)
      const [x,z]=worldAt(h,side*h.w*.247,h.d*.5+yard)
      heap(a,h.garage?'truss':'porch',x,z,h.yaw+r()*1.24-.62,span,r)
      if(!h.garage&&h.w>7.3){
        const [u,v]=worldAt(h,-side*h.w*.31,h.d*.5+yard*.67)
        heap(a,'truss',u,v,h.yaw+pi*.5+r()*1.45,.86*span,r)
      }
    }
    // Splinter burst from the actual first contact rather than from the
    // original footprint. Fine powder dies quickly beside the heavier wood.
    if(a.distance>(low?105:189)**2)return
    const amount=(low?5:10)*(ctx.frame.reducedMotion?.5:1)
    for(let j=0;j<amount;j++) {
      const b=parts[j%3?'sheet':'stud'].reserve()
      b.spawn(h,a.heat,r(),a.contact,ctx.frame.time)
      b.p.copy(a.contact)
      b.p.y+=.24
      b.yaw=r()*2*pi
      b.rotation.setFromAxisAngle(up,b.yaw)
      const k=.15+.41*r()
      b.size.set(k,.49+k,k)
      b.radius*=.49+k
      b.v.set((r()-.5)*8,1.3+r()*3.1,(r()-.5)*8)
      b.spin.set(7*r(),-3*r(),4*r())
      b.resistance=.05
      if(j%3===1&&upper)b.finish=Stock.Slate
      if(j<3)powder(b.p,a,r)
    }
  }

  function reset() {
    for(const b of batches)b.reset()
    fx.reset()
    tick=breaks.count=landings.count=0
    eye.set(0,10000,0)
  }
  return {
    onEvent(e){
      if(e.kind==='ui'&&e.action==='reset'){reset();return}
      if((e.kind!=='break'&&e.kind!=='settle')||e.b.landmark!=='residence')return
      const h=homes.get(e.b)
      if(h)(e.kind==='break'?breaks:landings).take(e,h,ctx.camera.position)
    },
    step(dt){
      if(!(dt>0)||ctx.frame.paused)return
      dynamics.air.read(ctx.frame)
      tick++
      for(const b of batches)b.step(dt,dynamics,tick)
      fx.step(dt,ctx)
    },
    update(frame){
      materials.update(frame)
      if(!frame.paused){
        const density=Math.min(1,1.32/Math.sqrt(Math.max(1,breaks.count)))
        for(let i=0;i<breaks.count;i++)release(breaks.items[i],density)
        for(let i=0;i<landings.count;i++)settle(landings.items[i])
        breaks.count=landings.count=0
      }
      const moved=eye.distanceToSquared(ctx.camera.position)>16
      if(moved)eye.copy(ctx.camera.position)
      if(moved||batches.some(b=>b.dirty)){
        fx.begin()
        for(const b of batches)b.draw(moved,fx)
      }
      fx.draw(ctx)
    },
    dispose(){
      reset()
      root.removeFromParent()
      for(const b of batches)b.dispose()
      fx.dispose()
      materials.dispose()
    },
  }
}
