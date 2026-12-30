import {Vector4, type Vector3} from 'three'
import type {Context,Frame} from '../../core/types'
import {clamp} from '../../core/math'
import {FLAME, SMOKE, type Particles} from './particles'

// A compact set of radiating volumes shared by every standard receiver. The
// gas itself moves in Fire. Sky uses these uniforms directly at draw time, so
// its much earlier update does not introduce a frame of lag. No new lights,
// render targets, shader variants on ignition, or shadow passes.
class Cluster {
  x=0; y=0; z=0
  area=0; radius=0; power=0; score=0
  accept(x:number,y:number,z:number,r:number,flux:number) {
    const w=r*r*flux
    const a=w/(this.area+w)
    this.x+=(x-this.x)*a
    this.y+=(y-this.y)*a
    this.z+=(z-this.z)*a
    this.area+=w
    this.power+=w*flux
    this.radius=Math.max(this.radius,r)
  }
  clear(){this.area=this.radius=this.power=this.score=0}
}
class Clouds {
  readonly bins=Array.from({length:36},()=>new Cluster())
  readonly ranked:Cluster[]=[]
  count=0
  clear(){
    for(let i=0;i<this.count;i++)this.bins[i].clear()
    this.ranked.length=this.count=0
  }
  add(x:number,y:number,z:number,r:number,energy:number){
    if(!(energy>.001&&r>.13))return
    for(let i=0;i<this.count;i++){
      const b=this.bins[i],dx=x-b.x,dy=y-b.y,dz=z-b.z
      const near=(b.radius+r)*1.13+1.85
      if(dx*dx+dy*dy+dz*dz<near*near){
        b.accept(x,y,z,r,energy)
        return
      }
    }
    if(this.count<this.bins.length)this.bins[this.count++].accept(x,y,z,r,energy)
  }
  rank(eye:Context['camera']['position']){
    for(let i=0;i<this.count;i++){
      const c=this.bins[i],x=c.x-eye.x,y=c.y-eye.y,z=c.z-eye.z
      c.score=c.area/(64+x*x+y*y+z*z+4*c.radius*c.radius)
      this.ranked.push(c)
    }
    this.ranked.sort((a,b)=>b.score-a.score)
  }
}

export function fireTransfer(low:boolean){
  const lights=new Clouds(),shadows=new Clouds()
  const count=low?2:4
  const lamps=Array.from({length:count},()=>new Vector4(0,0,0,0))
  const obscurer=new Vector4(0,0,0,0),energy=new Vector4(0,0,0,0)
  const state=new Vector4(0,0,0,0)
  const uniforms={
    cityEmbers:{value:lamps},
    cityEnergy:{value:energy},
    citySoot:{value:obscurer},
    citySmoke:{value:state}
  }
  function clear(){
    for(const l of lamps)l.set(0,0,0,0)
    energy.set(0,0,0,0)
    obscurer.set(0,0,0,0)
    state.set(0,0,0,0)
    lights.clear()
    shadows.clear()
  }
  // Sample the visible, venting fuel outside the masonry. An emitter at the
  // compartment centre illuminates the back of the bricks and leaves the
  // sidewalk in darkness. Vent and particle energy share the same budget.
  function vent(v:{point:Vector3,direction:Vector3,height:number,span:number,energy:number,seed:number}){
    const {point:p,direction:n,span:w,height:h,energy:q}=v
    if(!(w>.1&&q>.025))return
    const out=.47+.58*w
    const flux=q*q*(1.13+.12*Math.sin(state.z*10.1+37*v.seed)+.08*Math.sin(state.z*17.2+75*v.seed))
    lights.add(p.x+n.x*out,p.y+n.y*out+h*.33,p.z+n.z*out,Math.min(4.7,.65*w+.33*h),flux)
  }
  const used=new Uint8Array(count)
  function sample(fx:Particles,eye:Context['camera']['position'],f:Frame){
    if(f.mode==='globe'){clear();return}
    if(f.dt<=0){lights.clear();return}
    shadows.clear()
    // Include fires just off camera. Firelight on a wall stays in place
    // when its source crosses the near plane or is itself occluded.
    for(let k=0;k<4;k++){
      const pool=k===0?fx.impact:k===1?fx.vents:k===2?fx.plumes:fx.vehicles
      for(const p of pool.items){
        if(!(p.life>0&&p.age>0&&p.age<p.life))continue
        const flame=p.kind===FLAME, smoke=p.kind===SMOKE
        if(!flame&&!smoke)continue
        const fade=clamp((1-p.age/p.life)*3,0,1)
        const r=p.size*(1-.85*Math.exp(-p.age*p.growth))
        const h=clamp((p.temperature-.53)*1.48,0,1.32)
        const strength=p.density*fade
        if(h>.03)lights.add(p.x,p.y,p.z,r,h*h*strength*(flame?1:.68))
        if(smoke&&p.y>1&&r>5){
          shadows.add(p.x,p.y,p.z,r,strength*clamp(p.age*.89,0,1))
        }
      }
    }
    shadows.rank(eye)
    const target=shadows.ranked[0],dt=Math.min(f.dt,.1)
    if(target){
      const span=target.radius*.75+Math.min(target.radius*.55,Math.sqrt(target.area)*.21)
      const offset=(obscurer.x-target.x)**2+(obscurer.y-target.y)**2+(obscurer.z-target.z)**2
      if(obscurer.w<=0||offset>span*span*5){
        // Do not slide a shadow halfway across town to a different fire.
        state.y=0
        obscurer.set(target.x,target.y,target.z,span)
      }
      const t=1-Math.exp(-dt*8)
      obscurer.x+=t*(target.x-obscurer.x)
      obscurer.y+=t*(target.y-obscurer.y)
      obscurer.z+=t*(target.z-obscurer.z)
      obscurer.w+=t*(span-obscurer.w)
      const optical=1-Math.exp(-.38*target.area/(span*span))
      state.y+=t*(optical-state.y)
    }else{
      state.y*=Math.exp(-dt*6)
      if(state.y<.002)state.y=obscurer.w=0
    }
    lights.rank(eye)
    used.fill(0)
    // Give priority to matching the same fire before assigning an unused
    // slot to a new one. This avoids throbbing as groups swap rank.
    for(let pass=0;pass<2;pass++){
      for(let i=0;i<Math.min(count,lights.ranked.length);i++){
        const c=lights.ranked[i]
        if(!c.score)continue
        const span=Math.max(2.4,c.radius*2.85+Math.min(c.radius*1.29,.65*Math.sqrt(c.area)))+6.5*Math.min(1,c.radius*.62)
        let best=Infinity,index=-1
        for(let j=0;j<count;j++){
          if(used[j])continue
          const l=lamps[j]
          const d=(l.x-c.x)**2+(l.y-c.y)**2+(l.z-c.z)**2
          const match=l.w>0&&d<.81*span*span
          const cost=pass===0?(match?d:Infinity):energy.getComponent(j)
          if(cost<best){best=cost;index=j}
        }
        if(index<0)continue
        used[index]=1
        c.score=0
        const l=lamps[index]
        if(pass===1){
          l.set(c.x,c.y,c.z,span)
          energy.setComponent(index,0)
        }
        const a=1-Math.exp(-dt*14)
        l.x+=a*(c.x-l.x)
        l.y+=a*(c.y-l.y)
        l.z+=a*(c.z-l.z)
        l.w+=a*(span-l.w)
        const strength=Math.min(1.6,Math.sqrt(c.area)*1.2/c.radius)*Math.min(1,c.power/c.area)
        const gain=(f.reducedMotion?.36:1)*strength
        const old=energy.getComponent(index)
        energy.setComponent(index,old+(gain-old)*(1-Math.exp(-dt*(old>gain?7:19))))
      }
    }
    state.x=0
    for(let i=0;i<count;i++){
      if(!used[i]){
        const q=energy.getComponent(i)*Math.exp(-dt*8)
        energy.setComponent(i,q>.001?q:0)
        if(q<=.001)lamps[i].w=0
      }
      if(energy.getComponent(i)>.001)state.x=i+1
    }
    lights.clear()
    state.z=f.reducedMotion?0:f.time
  }
  return {uniforms,clear,sample,vent}
}
export type FireTransfer=ReturnType<typeof fireTransfer>

// Soft finite emitters. Bound irradiance at the source instead of the
// inverse-square singularity of a point light. A broad reflection lobe
// picks out smooth panes, wet stone and twisted metal facing the flame.
export const fireUniforms=/* glsl */`
  #ifdef CITY_SKY_LITE
    #define CITY_HOT_SLOTS 2
  #else
    #define CITY_HOT_SLOTS 4
  #endif
  uniform vec4 cityEmbers[CITY_HOT_SLOTS];
  uniform vec4 cityEnergy,citySoot,citySmoke;
`
export const smokeCover=/* glsl */`
  if(citySmoke.y>.001) {
    vec3 plume=citySoot.xyz-citySkyP;
    float projection=dot(plume,citySkySun);
    if(projection>0.){
      vec3 offset=plume-citySkySun*projection;
      float invRadius=1./max(1.,citySoot.w);
      float r2=dot(offset,offset)*invRadius*invRadius;
      float cover=citySmoke.y*smoothstep(0.,.61,projection*invRadius)*exp2(-2.68*r2);
      citySkyTransmission*=1.-.81*cover;
    }
  }
`
export const fireBounce=/* glsl */`
  if(citySmoke.x>.5) {
    for(int i=0;i<CITY_HOT_SLOTS;i++){
      if(float(i)>=citySmoke.x)break;
      vec3 v=cityEmbers[i].xyz-citySkyP;
      float r2=max(.01,cityEmbers[i].w*cityEmbers[i].w);
      float d2=dot(v,v);
      if(d2<r2){
        float f=d2/r2;
        float gain=cityEnergy[i]*(1.-f)*(1.-f)/(.19+3.7*f);
        vec3 incoming=v*inversesqrt(.013*r2+d2);
        vec3 heatLight=vec3(1.,.236,.038)*gain;
        float facing=dot(incoming,skyN);
        irradiance+=heatLight*(.41+1.84*max(.0,facing));
        #ifdef RE_IndirectSpecular
          vec3 mirrorRay=reflect(normalize(citySkyP-cameraPosition),skyN);
          float gloss=max(.0,dot(mirrorRay,incoming));
          radiance+=heatLight*(.09+2.22*pow(gloss,10.0));
        #endif
      }
    }
  }
`
