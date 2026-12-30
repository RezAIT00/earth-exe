import {clamp,lerp,rng} from '../../core/math'
import {Finish as F,type Point} from '../homes/contract'
import {between,felt,pick,timber,type Remains} from './remains'

// Two broken lengths of the ridge. Each carries the two roof pitches,
// racked in opposite directions. There is a torn opening between them.
export function fallenRoof(m:Remains,distant=false){
  const {g,h,level,height,scale}=m
  const r=rng(m.seed^0x5187481)
  const side=h.roof==='side'
  const a=side?m.b:m.a,b=side?m.a:m.b
  const at=(x:number,z:number,y:number)=>side?m.point(z,x,y):m.point(x,z,y)
  const split=(r()-.5)*.45*b
  const high=r()<.5?1:-1
  const lift=clamp(Math.min((h.ridge-h.eave)*.71,a*.48),.53,2.28)
  for(const j of [-1,1]){
    const near=split+j*b*(.16+.095*r())
    const far=j*b*(h.roof==='hip'?.64:.91)
    const peak=(r()-.5)*a*.67,tilt=(r()-.5)*a*.56
    const ridge=height*.77+lift*(j===high?1:.51)
    const fall=(r()-.6)*lift*.64
    const eave=height*.35+scale*.14
    const truss=(t:number)=>at(peak+tilt*t,lerp(near,far,t),ridge+fall*t)
    for(const sign of [-1,1]){
      const radius=a*(.82+r()*.22),yaw=(r()-.5)*b*.57
      const angle=(r()-.5)*lift*.49,slip=r()*.134
      const edge=(t:number)=>at(sign*radius+tilt*t*.39,lerp(near,far,t)+yaw+(h.roof==='hip'?j*b*.29*t:0),eave+angle*(t-.5))
      const span=radius-sign*peak
      const width=Math.abs(far-near)
      const length=Math.hypot(span,ridge-eave)
      const n=clamp(Math.round(width/(level?.59:1.1)),3,level?10:4)
      const rand=rng(m.seed^(j*923+sign*3719))
      const wood=()=>pick(timber,rand)
      const decking=pick(timber,rand)
      const cut=rand()*.47+.25
      const left=.11+r()*.27,right=.77+r()*.23
      const sag=Math.min(.41,length*.085)
      const p=(t:number,d:number,y=0):Point=>{
        const v=between(truss(t),edge(t),d)
        v[1]+=y-sag*Math.max(0,1-3.9*Math.abs(t-cut))*d
        return v
      }
      if(distant){
        // Retain the very same break and tilt through the distance switch.
        const lo=p(0,slip+.13),hi=p(1,slip+.06)
        const bite=p(cut,j===high?.81:.57)
        g.quad(lo,hi,p(1,.89),bite,F.Roof,h.shingles)
        g.tri(lo,bite,p(0,.84),F.Roof,h.shingles)
        g.quad(p(0,.004),p(.043,.004),p(.056,1),p(0,1),F.Wood,decking)
        g.quad(p(left,1),p(right,1),p(right,1,-.18),p(left,1,-.18),F.Paint,h.trim)
        g.quad(p(cut,.5,-.043),p(cut+.037,.5,-.043),p(cut+.037,1),p(cut,1),F.Wood,wood())
        continue
      }
      // Depth at each rafter. The sheathing, felt and asphalt tear at
      // different points and leave an occasional entire bay open.
      const tear=rng(m.seed^(j*1163+sign*173))
      let lastTop=slip+rand()*.26,lastFoot=.63+rand()*.32
      for(let i=0;i<=n;i++){
        const v=i/n,u=(i-1)/n
        const bite=Math.max(0,.23-Math.abs(v-cut))
        const top=slip+.011+rand()*.083+bite*.68
        const foot=.915+rand()*.087-(i===n?.125:0)-bite*.53
        const end=1+(rand()-.52)*.143
        m.beam(p(v,.003,-.1),p(v,end,-.1),.076,.163,wood(),F.Wood,(rand()-.5)*.105)
        if(!i)continue
        const broken=i===Math.ceil(cut*n)&&(j!==high||sign<0)
        const depth=broken?.43:foot
        const front=broken?.55:lastFoot
        const lo=lastTop,hi=top
        const a0=p(u,lo),b0=p(v,hi),a1=p(u,front),b1=p(v,depth)
        g.quad(a0,b0,b1,a1,F.Board,decking,[[u*width,lo*length],[v*width,hi*length],[v*width,depth*length],[u*width,front*length]])
        const uv=(t:number,d:number):[number,number]=>[t*width,(1-d)*length]
        const roof=(l:number,k:number,x:number,y:number,dy:number,mat:F,col:number)=>{
          g.quad(p(u,l,dy),p(v,k,dy),p(v,y,dy),p(u,x,dy),mat,col,[uv(u,l),uv(v,k),uv(v,y),uv(u,x)])
        }
        const loss=broken?.038:rand()*.055+.016
        if(level)roof(lo+.009,hi+.009,front-.006,depth-.006,.019,F.Rubber,pick(felt,rand))
        const peel=broken?0:tear()**3*.19
        const l=lo+loss+peel,k=hi+loss+peel*.58,x=front-loss,y=depth-loss
        if(l<x&&k<y)roof(l,k,x,y,.036,F.Roof,h.shingles)
        if(level){
          g.quad(a1,b1,p(v,depth,-.043),p(u,front,-.043),F.Wood,wood())
          if(!broken){
            // Staggered individual tabs peel up and overhang the torn edge.
            const tabs=level===1?3:5
            for(let q=0;q<tabs;q++){
              if(rand()<.27)continue
              const t0=q/tabs,t1=(q+.98)/tabs
              const a=lerp(u,v,t0),b=lerp(u,v,t1)
              const d0=lerp(x,y,t0),d1=lerp(x,y,t1)
              const dt=(.08+rand()*.22)/length,lip=.031+rand()*.092
              g.quad(p(a,d0-.044,.041),p(b,d1-.044,.041),p(b,d1+dt,lip),p(a,d0+dt,lip),
                F.Roof,rand()<.59?h.shingles:0x535153,[uv(a,d0-.044),uv(b,d1-.044),uv(b,d1+dt),uv(a,d0+dt)])
            }
            if(rand()<.57)m.beam(p(v,foot,-.027),p(v-.63/n,foot+rand()*.117,-.044),.115,.04,wood(),F.Wood,.063)
            // A run of asphalt lifted at the nail line. The black underside
            // curls back while a few tabs still lie in their original course.
            const steps=level===1?1:3
            for(let row=0;row<steps;row++){
              const center=(.26+.32*row+.08*j+.045*sign)*length
              const course=1-Math.round(center/.176)*.176/length
              if(course<Math.max(l,k)+.071||course>Math.min(x,y)-.032)continue
              const widthM=width/n,depthM=.207/length
              const tabs=Math.max(2,Math.round(widthM/.29))
              for(let k=0;k<tabs;k++){
                if(tear()<.22)continue
                const v0=u+(k+.01)/(n*tabs),v1=u+(k+.982)/(n*tabs)
                const depth=course+depthM*(.52+tear()*.56)
                const wing=.056+tear()**2*.125
                const a=p(v0,course,.047),b=p(v1,course,.047)
                const c=p(v1,depth,wing),d=p(v0,depth,wing*.8)
                const slate=tear()<.59?h.shingles:pick([0x514a44,0x635d56,0x575254],tear)
                g.quad(a,b,c,d,F.Roof,slate,[uv(v0,course),uv(v1,course),uv(v1,depth),uv(v0,depth)])
                if(wing>.09)g.quad(d,c,p(v1,depth,.04),p(v0,depth,.04),F.Rubber,0x2a2624)
              }
            }
          }else{
            // Sheathing left hanging from one side of the missing bay.
            for(let k=0;k<3;k++){
              const d=.51+.115*k,torn=u+(.29+.53*tear())/n
              g.quad(p(u,d),p(torn,d+.025,-.067),p(torn-.03,d+.084,-.13),p(u,d+.075),
                F.Wood,pick(timber,tear))
            }
          }
        }
        lastTop=top;lastFoot=foot
      }
      m.beam(p(left,1,-.12),p(right,1,-.12),.069,.214,h.trim,F.Paint,.086)
      if(level){
        m.beam(p(left,1.01,-.025),p(right,1.01,-.092),.104,.066,0x827e75,F.Flashing)
        m.beam(p(.16,.07,-.21),p(.91,.07,-.21),.107,.152,wood())
      }
    }
    const tint=pick(timber,r)
    if(distant)continue
    m.beam(truss(-.11),truss(1.04),.086,.183,tint)
    web(m,at(-a*.89,near,eave-.08),truss(-.05),at(a*.9,near,eave-.11))
  }
  // One free truss spans the split. One end is still embedded in the pile.
  const angle=(r()-.5)*.67
  const l=at(-a*.95,split-b*angle,height*.29),mid=at(-a*.144,split+.27,height+lift*.86)
  const u=at(a*.74,split+b*angle,height*.51)
  if(distant){
    m.beam(l,mid,.142,.186,pick(timber,r))
    m.beam(mid,u,.142,.186,pick(timber,r))
  }else web(m,l,mid,u)
}

function web(m:Remains,a:Point,b:Point,c:Point){
  const r=m.r
  const chord=(p:Point,q:Point,d=.14)=>m.beam(p,q,.078,d,pick(timber,r))
  const mid=between(a,c,.49),l=between(a,b,.5),u=between(b,c,.53)
  chord(a,b,.174);chord(b,c,.174);chord(a,c)
  chord(l,mid,.095);chord(mid,u,.095)
  chord(b,mid,.104)
  chord(l,between(a,c,.26),.087);chord(u,between(a,c,.756),.09)
  if(m.level){
    for(const [p,q,k] of [[b,a,c],[mid,l,u]] as const){
      const left=between(p,q,.083),right=between(p,k,.085)
      const end=between(p,between(q,k,.5),.14)
      m.g.quad(p,left,end,right,F.Metal,0x868178)
    }
  }
}
