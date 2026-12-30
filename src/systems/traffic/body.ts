import { clamp, lerp } from '../../core/math'
import { Coachwork, Finish, alloy, black, metal, rubber } from './coachwork'
import type { P } from './coachwork'
import { fleet, type Model } from './simulation'

export const white=0xffffff, paint=Finish.Body, chrome=Finish.Chrome
export const ease=(v:number)=>{
  const x=clamp(v,0,1)
  return x*x*(3-2*x)
}
export const move=([x,y,z]:P,dx:number,dy:number,dz:number):P=>[x+dx,y+dy,z+dz]

/** One analytic skin drives silhouette, wheel clearances, decals, shut lines
 * and the wraparound lights. Dimensions are full scale, with +Z at the nose. */
export class Form {
  readonly g:Coachwork
  readonly w:number; readonly h:number; readonly l:number; readonly r:number
  readonly suv:boolean; readonly hatch:boolean
  readonly front:number; readonly rear:number; readonly belt:number; readonly edge:number
  readonly near:boolean
  constructor(readonly model:Model,detail:0|1) {
    const dim=fleet[model]
    this.w=dim.w*.5; this.l=dim.l*.5; this.h=dim.h; this.r=dim.tire
    this.g=new Coachwork(dim.h,detail)
    this.near=detail===0
    this.suv=model==='suv'||model==='patrol'
    this.hatch=this.suv||model==='compact'
    this.front=this.l*(this.suv?.618:model==='compact'?.611:.596)
    this.rear=-this.l*(this.hatch?.637:.595)
    this.belt=this.suv?1.057:model==='taxi'?.972:.927
    this.edge=this.l-(this.suv?.302:.365)
  }
  // The hood falls away after the A pillar, the rear shoulder rises into the tail.
  top(z:number) {
    const u=z/this.edge
    return this.belt-.048*u-(this.suv?.078:.123)*ease((u-.41)/.66)+.034*ease((-u-.39)/.56)
      +.026*Math.exp(-((z-this.front)**2)*7)
  }
  side(z:number,y:number) {
    const top=this.top(z)
    const flare=Math.exp(-Math.min((z-this.front)**2,(z-this.rear)**2)*2.92)
    const crease=Math.exp(-((y-.834*top)**2)*164)
    const lower=ease((.39-y)/.23)
    return this.w*(.971-.053*(z/this.edge)**6+.023*flare+.016*crease
      -.053*lower-.034*ease((y/top-.876)/.124)-.018*Math.exp(-((y-.436)**2)*49))
  }
  end(a:number,y:number,sign:number,out=0):P {
    const z=sign*this.edge, t=y/this.top(z)
    const d=this.l-this.edge-.081*ease((.4-t)/.26)-.023*ease((t-.78)/.22)
    const lateral=a+.316*a**11*(1-a*a)
    return [lateral*this.side(z,y),y,z+sign*(d*(1-.192*a*a-.808*a**6)+out)]
  }
  deck(a:number,z:number):P {
    const y=this.top(z), tip=ease((Math.abs(z)-this.edge+.46)/.46)
    const x=(a+.316*a**11*(1-a*a)*tip)*this.side(z,y)
    const expand=this.l-this.edge-.023
    const u=Math.abs(a)
    const brow=(.039*(1-a*a)+.012*Math.exp(-((u-.699)**2)*179))*ease((this.edge-Math.abs(z))/.25)
    return [x,y+brow,z+Math.sign(z)*expand*(1-.192*a*a-.808*a**6)*tip]
  }
}

export function body(f:Form) {
  const {g,front,rear,edge,r,w,near,suv,l}=f
  const base=suv?.212:.163,rad=r+(suv?.066:.045)
  const ySteps=near?[0,.072,.171,.29,.428,.659,.766,.845,.916,.974,1]:[0,.72,1]
  const side=(s:number,z:number,y:number):P=>[s*f.side(z,y),y,z]
  for (const s of [-1,1]) {
    // Separate patches end exactly at the wheel cut. The sill never covers the tyre.
    const panel=(steps:number,locate:(u:number)=>[number,number])=>{
      g.patch(steps,ySteps.length-1,(u,v)=>{
        const [z,low]=locate(u)
        return side(s,z,lerp(low,f.top(z),ySteps[Math.round(v*(ySteps.length-1))]))
      },white,paint,s>0)
    }
    let start=-edge
    for(const axle of [rear,front,Infinity]) {
      const stop=Number.isFinite(axle)?axle-rad:edge
      const a=start
      panel(near?Math.max(3,Math.ceil((stop-a)*6)):2,u=>[lerp(a,stop,u),base])
      g.patch(near?5:1,1,(u,v)=>{
        const z=lerp(a,stop,u)
        return [s*lerp(f.side(z,base),w*.62,v),base,z]
      },rubber,Finish.Matte,s<0)
      if(!Number.isFinite(axle)) break
      const arch=(u:number):[number,number]=>[axle-rad*Math.cos(u*Math.PI),r+rad*Math.sin(u*Math.PI)]
      panel(near?18:6,arch)
      if (near) {
        g.patch(18,1,(u,v)=>{
          const [z,y]=arch(u)
          return [s*w*.618,lerp(base,y+.012,v),z]
        },0x101113,Finish.Matte,s>0)
        // Flared lip and inset liner remain visible with a turned or rolling wheel.
        g.patch(22,2,(u,v)=>{
          const [z,y]=arch(u)
          const d=(suv?.052:.026)*v, k=Math.sin(v*Math.PI)*.008
          const q=side(s,z-d*Math.cos(u*Math.PI),y+d*Math.sin(u*Math.PI))
          return move(q,s*(.004+k),0,0)
        },suv?0x303135:0xf5f5f5,suv?Finish.Matte:paint,s>0)
        g.patch(20,1,(u,v)=>{
          const [z,y]=arch(u)
          return [s*lerp(f.side(z,y),w*.61,v),y,z]
        },0x111215,Finish.Matte,s<0)
        for(const dir of [-1,1]){
          const z=axle+dir*rad
          g.patch(1,2,(u,v)=>{
            const y=lerp(base,r,v)
            return [s*lerp(f.side(z,y),w*.61,u),y,z]
          },black,Finish.Matte,dir!==s)
        }
      }
      start=axle+rad
    }
    // Sill shadow and brushed rocker moulding.
    const trim=(v:number)=>lerp(rear+rad+.023,front-rad-.023,v)
    g.patch(near?14:2,1,(u,v)=>{
      const z=trim(u), y=base+.005+v*(suv?.117:.053)
      return move(side(s,z,y),s*.009,0,0)
    },suv?0x27282b:0xbfc1c5,suv?Finish.Matte:paint,s>0)
    if (near) {
      if(suv) {
        const length=trim(1)-trim(0)
        g.round(s*(w-.042),base+.012,(trim(0)+trim(1))*.5,.163,.079,length,0x292b30,Finish.Matte,.47,12)
        g.side(s*(w+.039),base+.013,0,length-.218,.022,alloy,chrome)
      }
      g.patch(14,1,(u,v)=>{
        const z=trim(u), y=base+(suv?.122:.059)+v*.013
        return move(side(s,z,y),s*.009,0,0)
      },suv?alloy:0x999ca3,suv?chrome:paint,s>0)
      // Character line from taillight to fender. Door edges sit on the actual surface.
      g.patch(26,1,(u,v)=>{
        const z=lerp(-edge+.04,edge-.18,u), y=f.top(z)*.837+.011*v
        return move(side(s,z,y),s*.003,0,0)
      },0xe5e7ea,paint,s>0)
      for (const i of [-1,0,1]) {
        g.patch(1,13,(u,v)=>{
          const bend=i<0 ? .106*(1-v)**3-.073*v**3 : i>0 ? .034*Math.sin(Math.PI*v)-.065*v**3 : -.064*v
          const z=(i===0?.017:i<0?rear+rad+.039:front-rad-.022)+bend+.011*(u-.5)
          const y=lerp(base+.071,f.top(z),v)
          return move(side(s,z,y),s*.008,0,0)
        },0x28272a,Finish.Matte,s>0)
      }
      for (const z of [front*.17,rear*.533]) {
        const y=f.top(z)*.827, x=s*f.side(z,y)
        g.round(x,y-.009,z,.018,.069,.192,0xb1afa9,paint,.92,10)
        g.round(x+s*.018,y+.009,z,.039,.036,.193,white,suv?chrome:paint,.51,10)
        g.round(x+s*.039,y+.009,z-.066,.008,.015,.014,metal,chrome,.84,6)
      }
      if(s===1){
        const z=rear-.145, y=f.top(z)-.127
        g.patch(24,1,(u,v)=>{
          const a=u*Math.PI*2,d=.082+.006*v, q=z+d*Math.cos(a), t=y+d*Math.sin(a)
          return move(side(s,q,t),.004,0,0)
        },0x373436,Finish.Matte,false,true)
      }
    }
  }
  // Curved deck and return over both bumpers.
  g.patch(near?20:6,near?26:7,(u,v)=>f.deck(2*u-1,edge*(2*v-1)),white,paint,true)
  for(const s of [-1,1]) {
    g.patch(near?24:8,near?10:3,(u,v)=>f.end(u*2-1,lerp(base,f.top(edge*s),v),s),white,paint,s<0)
    g.patch(near?16:4,1,(u,v)=>{
      const q=f.end(2*u-1,base,s)
      return [q[0],base,lerp(q[2],edge*s,v)]
    },rubber,Finish.Matte,s>0)
    if (near) {
      g.patch(24,2,(u,v)=>f.end(1.957*u-.978,base+.006+(suv?.112:.044)*v,s,.014),
        s<0||suv?rubber:0xa1a9ac,s<0||suv?Finish.Matte:paint,s<0)
      for(const dir of [-1,1]) {
        // Gaps around bonnet and tailgate follow stamped ribs.
        g.patch(1,12,(u,v)=>{
          const z=lerp(s===1?l*.441:-l*.676,edge*s,v)
          return move(f.deck(dir*(.73-.113*v)+.009*u,z),0,.005,0)
        },0x484644,Finish.Matte,s>0)
      }
      g.patch(18,1,(u,v)=>f.end(u*1.88-.94,f.top(edge*s)-.009*v,s,.003),metal,Finish.Matte,s>0)
    }
  }
  g.box(0,.398,0,w*1.38,.483,l*1.805,0x181a1c)
  if (near) {
    for (const s of [-1,1]) {
      g.box(s*.531,.202,0,.057,.109,l*1.46,0x404347,Finish.Metal)
      g.rod([s*.538,.192,-edge],[s*.538,.182,-l+.092],.054,alloy,Finish.Metal,12)
      g.round(s*.538,.182,-l+.092,.098,.098,.009,black,Finish.Matte,1,12)
      g.box(s*.517,.206,-l+.499,.218,.129,.433,metal,Finish.Metal)
    }
  }
  for (const axle of [rear,front]) g.wheels(w-.023,r,axle,false,suv?2:f.model==='taxi'?1:0)
}
