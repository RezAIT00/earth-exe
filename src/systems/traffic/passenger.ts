import { lerp } from '../../core/math'
import { Coachwork, Finish, alloy, black, glass, metal, navy, red, rubber, yellow, type P } from './coachwork'
import { body, Form, paint, white, chrome, move } from './body'
import { cabin } from './cabin'
import { fleet, type Model } from './simulation'

const blue=0x1464ac, dark=0x17191e

export function lightbar(g:Coachwork,y:number,z:number,w:number) {
  if (g.detail===0) {
    for (const s of [-1,1]) g.box(s*w*.32,y+.034,z,.113,.089,.137,rubber)
    g.round(0,y+.074,z,w+.052,.051,.237,black,Finish.Matte,.34,16)
  }
  for (const s of [-1,1]) {
    const color=s>0?red:blue,finish=s>0?Finish.Red:Finish.Blue
    if (g.detail===0) {
      g.round(s*w*.278,y+.118,z,w*.434,.069,.231,color,finish,.334,12)
      for(let i=0;i<4;i++) g.box(s*w*(.145+i*.093),y+.118,z,.022,.076,.237,0x565960)
    } else g.box(s*w*.28,y+.128,z,w*.438,.112,.248,color,finish)
  }
  g.box(0,y+.121,z,w*.113,.059,.225,alloy,chrome)
}

function livery(f:Form) {
  const {g,w,h,near,model}=f
  if(model==='taxi'){
    if (near) {
      g.round(0,h+.018,-.212,.376,.086,.936,rubber,Finish.Matte,.43,12)
      g.round(0,h+.147,-.212,.241,.223,.849,0xf2e6c9,Finish.Sign,.269,16)
      g.round(0,h+.251,-.212,.244,.037,.849,rubber,Finish.Matte,.364,12)
      for(const s of [-1,1]){
        g.label(1,(u,v)=>[s*.125,h+.15+(v-.5)*.14,-.212-s*(u-.5)*.651])
      }
    } else g.box(0,h+.12,-.212,.321,.239,.882,0xf2e6c9,Finish.Sign)
  }
  if (model==='patrol' || model==='suv' && !near) {
    if(!near)g.option=32
    lightbar(g,h,-.153,1.226)
    for (const s of [-1,1]) {
      const band=(y:number,span:number,color:number)=>g.patch(near?16:4,near?3:1,(u,v)=>{
        const z=2.18*u-1.09,t=y+v*span
        return [s*(f.side(z,t)+.005),t,z]
      },color,Finish.Enamel,s>0)
      band(.519,.247,blue)
      band(.464,.027,navy)
      if (!near)continue
      g.drape=([,y,z])=>[s*(f.side(z,y)+.013),y,z]
      g.label(4,(u,v)=>{
        const z=.467-s*(u-.5)*.887,y=.643+(v-.5)*.148
        return [s*(f.side(z,y)+.015),y,z]
      },5,3)
      g.text('side',s*w,.639,-.628,'911',.321,.126,white)
      g.drape=undefined
      g.round(s*.427,.607,f.l+.051,.067,.533,.129,rubber,Finish.Matte,.47,8)
    }
    if (near) g.rod([-.45,.822,f.l+.066],[.45,.822,f.l+.066],.032,black)
    g.option=0
  }
  if (model==='taxi' && near) for (const s of [-1,1]) {
    const badge=.508-s*.135
    g.drape=([x,y,z])=>[s*(f.side(z,y)+.009+Math.abs(x)-w),y,z]
    g.disc(s*w,.59,badge,.153,black,Finish.Matte,30)
    g.text('side',s*(w+.009),.59,badge,'T',.176,.197,0xffbe21)
    for(const row of [2,3])g.label(row,(u,v)=>{
      const y=.59+(v-.5)*(row===2?.1:.067)
      const z=(row===2?badge+s*.296:-.576)-s*(u-.5)*(row===2?.264:.516)
      return [s*(f.side(z,y)+.009),y,z]
    },4,2)
    g.drape=undefined
  }
}

function fascia(f:Form) {
  const {g,edge,near,suv,l}=f
  const hatch=f.model==='compact'
  const frontY=f.top(edge),tailY=f.top(-edge)
  // A rounded, tapered air intake nestles in a stamped recess. Separate
  // facets for gasket, polished surround and inset lower grille vanes.
  const shape=(u:number,v:number,margin:number,depth:number):P=>{
    const tx=u*2-1
    const width=(suv?.526+.083*v:hatch?.419+.187*v:.671-.257*v)+margin
    const y=lerp(suv?.468:.233,frontY-(suv?.095:.18),v)
      +(.043-.079*v)*tx**8+(v*2-1)*margin
    return f.end(width*tx,y,1,depth)
  }
  const grille=(margin:number,depth:number,hex:number,finish:Finish)=>{
    g.patch(near?16:6,near?7:2,(u,v)=>shape(u,v,margin,depth),hex,finish)
  }
  if (near) grille(.022,.005,0x929799,chrome)
  grille(0,.012,0x0f1014,Finish.Matte)
  if(near) {
    if(suv) {
      for(let i=0;i<3;i++) {
        g.patch(16,3,(u,v)=>shape(u,.157+i*.294+.082*v,-.011,.022+Math.sin(v*Math.PI)*.011),
          f.model==='patrol'?0x38404a:alloy,chrome)
      }
      for(let i=0;i<11;i++){
        g.patch(1,4,(u,v)=>shape(.083*i+.082+.007*u,v,-.021,.019),0x3a3c3b,Finish.Metal)
      }
      g.patch(12,2,(u,v)=>f.end((u-.5)*1.181,.337+.079*v+.022*(2*u-1)**6,1,.01),rubber,Finish.Matte)
      g.patch(12,2,(u,v)=>f.end((u-.5)*1.176,.258+.046*v+.019*(2*u-1)**6,1,.022),alloy,chrome)
    } else {
      for(let i=0;i<6;i++) {
        g.patch(10,2,(u,v)=>shape(u,.076+i*.153+.053*v,-.022,.016+Math.sin(v*Math.PI)*.008),0x42454b,Finish.Metal)
      }
      g.patch(14,2,(u,v)=>f.end((u-.5)*.932,frontY-.184+v*.123+.04*(2*u-1)**2,1,.013),dark,Finish.Matte)
      g.patch(12,1,(u,v)=>f.end((u-.5)*.907,frontY-.123+v*.019+.051*(2*u-1)**2,1,.017),alloy,chrome)
    }
    const badge=frontY-(suv?.181:.104),out=suv?.042:.009
    g.round(0,badge,l+out,.146,.085,.038,alloy,chrome,.81,12)
    g.round(0,badge,l+out+.013,.116,.063,.023,0x19303c,Finish.Metal,.7,12)
    g.box(0,suv?.546:.447,l+.001,.361,.19,.071,black)
    g.plate(suv?.546:.447,l+.039)
    g.box(0,.679,-l+.006,.439,.204,.049,rubber)
    g.plate(.679,-l-.021)
    g.patch(20,1,(u,v)=>f.end((u-.5)*1.194,tailY-.164+v*.028,-1,.015),alloy,chrome,true)
    g.round(0,tailY-.111,-l+.001,.123,.061,.037,alloy,chrome,.83)
    for(const s of [-1,1]){
      const inlet=(u:number,v:number,d:number)=>{
        const width=(suv?.173:.134)*(.736+.264*Math.sin(v*3.14159))
        const x=(suv?.787:.773)+(suv?.011:.071)*v+(u-.5)*width
        const y=lerp(suv?.351:.315,frontY-.226,v)+.021*(1-2*v)*(2*u-1)**4
        return f.end(s*x,y,1,d)
      }
      g.patch(6,7,(u,v)=>inlet(u,v,.008),0x1e2127,Finish.Matte,s<0)
      g.patch(6,3,(u,v)=>inlet(.132+u*.748,.112+v*.73,.013),black,Finish.Matte,s<0)
      g.patch(5,2,(u,v)=>inlet(.13+.708*u,.161+v*.103,.019),alloy,chrome,s<0)
      if(suv)g.patch(2,6,(u,v)=>inlet(.762+.095*u,.196+v*.691,.023),0xedefef,Finish.Head,s<0)
      else for(let i=0;i<3;i++)g.patch(4,1,(u,v)=>inlet(.144+u*.664,.357+.144*i+.041*v,.022),metal,Finish.Metal,s<0)
      g.patch(5,1,(u,v)=>f.end(s*(.677+.214*u),.391+v*.037,-1,.014),red,Finish.Tail,s>0)
    }
  }
  for(const end of [-1,1]) for(const s of [-1,1]) {
    const front=end>0, yTop=front?frontY:tailY
    const span=front?.593:.664
    const panel=(u:number,v:number,d:number):P=>{
      const a=1.002-(1-u)*span
      const ymin=yTop-(front?.155:.211)+.089*u**2+.027*Math.cos(u*6.28)
      const ymax=yTop-.064+.047*u
      const p=f.end(s*a,lerp(ymin,ymax,v),end,d)
      return move(p,s*d*u**3,0,0)
    }
    const flip=s!==end
    const bar=(a:number,b:number,lo:number,hi:number,d:number,hex:number,finish:Finish)=>
      g.patch(near?15:4,near?3:1,(u,v)=>panel(lerp(a,b,u),lerp(lo,hi,v),d),hex,finish,flip)
    const finish=front?Finish.Head:Finish.Tail
    bar(0,1,0,1,.006,front?0x26303a:0x791015,Finish.Lens)
    bar(.03,.986,near?.683:.41,.891,.011,front?0xd4eafa:0xd71519,finish)
    if(!near) continue
    bar(.044,.942,.049,.14,.011,front?0x899baa:0xe62323,front?chrome:finish)
    bar(.854,.977,.232,.596,.014,front?yellow:0x85151a,front?Finish.Amber:finish)
    if(front){
      for(const u of [.242,.513]) {
        // Projector cup, polished bezel and cold optic within the swept lens.
        for (const [rad,d,hex,finish] of [[1,.016,alloy,chrome],[.807,.018,0x1c2632,Finish.Lens],[.51,.022,0x9db3c3,Finish.Head]]){
          const pts:P[]=[]
          for(let i=0;i<16;i++) pts.push(panel(u+.087*rad*Math.cos(i*Math.PI/8),.425+.321*rad*Math.sin(i*Math.PI/8),d))
          g.face(pts,hex,finish,flip)
        }
      }
    }
    // Side marker follows the actual tapered fender past the corner.
    g.patch(6,2,(u,v)=>{
      const z=end*(edge-u*.205),y=f.top(z)-.019-.054*(1-v)*(1-u)
      return [s*(f.side(z,y)+.009),y,z]
    },front?yellow:red,front?Finish.Amber:Finish.Tail,s!==end)
  }
}

function aerial(g:Coachwork,w:number,l:number,h:number) {
  // Each panel is at most a pixel or two at altitude. Keep the silhouette,
  // paint silhouettes and end lighting without hidden wheels or optional boxes.
  const y=.624*h
  const lower:P[]=[[-w,.073,l],[w,.073,l],[w,.073,-l],[-w,.073,-l]]
  const waist:P[]=[[-w,y,l],[w,y,l],[w,y,-l],[-w,y,-l]]
  const cabin:P[]=[[-w,y,l*.493],[w,y,l*.493],[w,y,-l*.752],[-w,y,-l*.752]]
  const roof:P[]=[[-w*.788,h,l*.151],[w*.788,h,l*.151],[w*.788,h,-l*.464],[-w*.788,h,-l*.464]]
  g.link(lower,waist,white,paint)
  g.face(lower,black,Finish.Matte,true)
  g.face([waist[0],waist[1],cabin[1],cabin[0]],white,paint)
  g.face([cabin[3],cabin[2],waist[2],waist[3]],white,paint)
  g.link(cabin,roof,glass,Finish.Window)
  g.face(roof,white,paint)
  for(const s of [-1,1]){
    g.end(s*.586,y*.768,l+.02,.382,.214,0xb9cdda,Finish.Head)
    g.end(s*.586,y*.768,-l-.02,.374,.211,red,Finish.Tail)
  }
  g.option=32
  for(const s of [-1,1]){
    const a=s*w*.733
    g.face([[0,h+.045,.11],[a,h+.045,.11],[a,h+.045,-.339],[0,h+.045,-.339]],s>0?red:blue,s>0?Finish.Red:Finish.Blue,s<0)
  }
  return g.build()
}

export function passenger(model:Model,detail:0|1|2) {
  const {w,h,l}=fleet[model]
  if(detail===2) return aerial(new Coachwork(h,detail),w/2,l/2,h)
  const f=new Form(model,detail)
  body(f)
  cabin(f)
  fascia(f)
  livery(f)
  return f.g.build()
}
