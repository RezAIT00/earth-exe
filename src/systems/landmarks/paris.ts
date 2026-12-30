import {legAt,legs} from './paris-site'
import {finish,iron,steel,lamp,roofDeck,lobby,warm,polar,type Model,type Point,type Finish} from './model'
import {rect} from './sites'

const paint=finish(0x887764),strap=finish(0x685748,1),edge=finish(0xb89570,1)
const web=finish(0x6b5a4c),shadow=finish(0x443d36),sand=finish(0xb5a18b),car=finish(0x8b3024)
const glass=finish(0x50606b,11,1.4,2.8),cabin=finish(0x804839,1)
const sides=[-1,1]
const point=(i:number,x:number,y:number,z:number):Point=>i===0?[x,y,z]:i===1?[-z,y,x]:i===2?[-x,y,-z]:[z,y,-x]

function foundation(m:Model,s:number,t:number){
  const lo=rect(21.5,21.5,s*51.4,t*51.4),hi=rect(18.9,18.9,s*50.4,t*50.4)
  m.loft(lo,hi,0,4.85,sand,shadow)
  m.box(s*51.4,t*51.4,21.76,21.76,0,.39,iron)
  m.box(s*50.45,t*50.45,19.47,19.47,4.75,5.2,paint)
  m.box(s*50.6,t*40.38,9.46,1.92,.32,4.2,lobby)
  m.box(s*50.6,t*39.07,10.6,4.86,3.75,4.17,strap)
  for(const sign of sides){
    m.box(s*50.6+4.4*sign,t*37.3,.3,.3,.1,3.84,edge)
    m.box(s*50.6+4.06*sign,t*39.74,.41,.47,.1,4.09,paint)
  }
  if(m.high)m.detail(()=>{
    for(let j=0;j<6;j++)m.box(s*50.6,t*(38.3-j*.44),8.34,.47,0,.38-j*.063,sand)
    for(let j=-3;j<=3;j++)m.box(s*50.6+j*1.28,t*39.06,.086,3.8,4.1,4.28,edge)
    for(const y of [1.2,2.5,3.76]){
      const ring=rect(21.68-y*.54,21.68-y*.54,s*(51.4-y*.2),t*(51.4-y*.2))
      m.rim(ring,y,.16,strap,.15)
    }
  })
}

// Four curved truss legs. Outside faces carry twin crossing diagonal
// rafters with lighter internal bracing. The centre remains open.
function pier(m:Model,s:number,t:number){
  foundation(m,s,t)
  for(let j=1;j<legs.length-1;j++){
    const [y,c,w]=legs[j], [h,d,u]=legs[j+1]
    const main=y<55?1.42:y<115?.95:y<180?.67:.495
    const cross=y<55?.81:y<115?.57:y<180?.425:.316
    const p=(i:number,k:number,f:number):Point=>[
      s*(c+(d-c)*f+i*(w+(u-w)*f)*.5),y+(h-y)*f,
      t*(c+(d-c)*f+k*(w+(u-w)*f)*.5)]
    for(const a of sides)for(const b of sides){
      m.strut(p(a,b,0),p(a,b,1),main,a===b?paint:web,main*.86,main*.96)
      if(m.high&&y<116)m.detail(()=>{
        m.strut(p(a*1.074,b*1.077,0),p(a*1.074,b*1.077,1),.2,edge,.23)
      })
    }
    for(const i of [0,1,2,3]){
      const inner=i>1
      if(inner&&!m.high&&y>116)continue
      const q=(x:number,v:number)=>i===0?p(x,1,v):i===1?p(1,x,v):i===2?p(x,-1,v):p(-1,x,v)
      m.strut(q(-1,0),q(1,0),main*.69,paint,main*.83)
      m.strut(q(-1,0),q(1,1),cross,inner?shadow:paint,cross*.81)
      m.strut(q(1,0),q(-1,1),cross,inner?web:strap,cross*.75)
      if(m.high&&!inner&&y<185){
        m.strut(q(0,0),q(0,1),cross*.48,web,cross*.59)
        m.detail(()=>{
          m.strut(q(-1,.5),q(1,.5),cross*.38,strap,cross*.5)
          for(const side of sides){
            m.strut(q(side,.53),q(.04,1),.19,paint,.16)
            m.strut(q(side,.47),q(.04,0),.19,paint,.16)
          }
        })
      }
    }
    if(y<113){
      for(const side of sides)m.strut(p(side*.22,-.32,0),p(side*.22,-.32,1),.55,car,.61)
      if(m.high)m.detail(()=>{
        for(let i=1;i<=6;i++)m.strut(p(-.25,-.32,i/6),p(.25,-.32,i/6),.15,iron,.165)
      })
    }
  }
  const lift=s*t>0?28:81, {c}=legAt(lift)
  m.box(s*c,t*(c-2.7),4.88,4.49,lift,lift+4.45,car)
  m.box(s*c,t*(c-2.7),5.04,4.64,lift+1.55,lift+3.66,glass)
}
function arch(m:Model,side:number){
  const n=m.high?32:22
  const v=(j:number,h:number,d:number)=>{
    const a=(j/n-.5)*Math.PI*.991,y=3.82+37.6*Math.cos(a)+h
    return point(side,42.2*Math.sin(a),y,legAt(y).c+d)
  }
  for(let j=0;j<n;j++){
    for(const d of sides){
      m.strut(v(j,0,d*.97),v(j+1,0,d*.97),.93,paint,.91)
      m.strut(v(j,2.45,d*.97),v(j+1,2.45,d*.97),.56,strap,.56)
    }
    m.strut(v(j,0,-1),v(j,0,1),.41,web)
    m.strut(v(j,0,1),v(j+1,2.45,1),.32,paint)
    if(m.high)m.strut(v(j+1,0,.97),v(j,2.45,.97),.24,edge)
    const x=42.2*Math.sin((j/n-.5)*Math.PI*.991)
    if(Math.abs(x)>33)continue
    m.strut(v(j,2.45,1),point(side,x,54,legAt(54).c+.97),.366,strap)
    const xn=42.2*Math.sin(((j+1)/n-.5)*Math.PI*.991)
    if(Math.abs(xn)<34)m.strut(v(j,2.45,1),point(side,xn,54,legAt(54).c+.97),.31,paint)
  }
}
function gallery(m:Model,start:number,width:number,height:number,open:boolean){
  const w=width*.5,depth=open?9:width
  const y=start+height
  for(let i=0;i<(open?4:1);i++){
    const odd=i%2===1,q=point(i,0,y,w-depth*.5)
    const x=q[0],z=q[2],a=odd?depth:width,b=odd?width:depth
    m.box(x,z,a,b,start,y,web,roofDeck,shadow)
    if(open){
      const r=point(i,0,y,w-depth*.51)
      const wide=i%2?.422:.32
      m.box(r[0],r[2],odd?5:width*wide,odd?width*wide:5,y,y+3.95,i===1?cabin:glass,paint)
      m.box(r[0],r[2],odd?6.04:width*wide+1.1,odd?width*wide+1.1:6.04,y+3.85,y+4.34,strap,roofDeck)
    }
  }
  const ring=rect(width+.48,width+.48)
  for(const h of [start,y-.14,y+1.28])m.rim(ring,h,h>y?.16:.52,h>y?paint:edge,.42)
  for(let i=0;i<4;i++){
    const n=Math.max(6,Math.round(width/3.32))
    const q=(j:number,v:number)=>point(i,(j/n-.5)*width,v,w+.32)
    for(let j=0;j<n;j++){
      m.strut(q(j,start),q(j,y+1.3),.184,web,.21)
      m.strut(q(j,start),q(j+1,y),.248,paint,.24)
      m.strut(q(j+1,start),q(j,y),.222,strap,.21)
      if(m.high)m.detail(()=>{
        m.strut(q(j,start+.5),q(j+.38,start+1.22),.11,edge)
        m.strut(q(j+.5,y),q(j+.5,y+1.25),.082,iron)
        m.strut(q(j,y+.47),q(j+1,y+.47),.093,strap)
      })
    }
    m.strut(q(0,y-.36),q(n,y-.36),.17,warm,.23)
  }
}
export function eiffel(m:Model){
  for(const s of sides)for(const t of sides)pier(m,s,t)
  gallery(m,52.97,70.6,4.32,true)
  gallery(m,111.34,41.55,3.98,true)
  for(let side=0;side<4;side++){
    arch(m,side)
    for(let j=11;j<legs.length-1;j++){
      const [y,c,w]=legs[j],[h,d,u]=legs[j+1]
      const a=(x:number)=>point(side,(c-w*.32)*x,y,c+w*.15)
      const b=(x:number)=>point(side,(d-u*.32)*x,h,d+u*.15)
      const thick=y<158?.713:.466
      m.strut(a(-1),a(1),thick*.94,paint)
      m.strut(a(-1),b(1),thick,web)
      m.strut(a(1),b(-1),thick,paint)
      if(m.high)m.strut(a(0),b(0),.208,edge)
    }
  }
  // Passenger hoist shafts, gallery, curved lantern and antenna stages.
  m.box(0,0,4.53,4.53,114.5,276,strap)
  for(const x of sides)for(const z of sides)m.box(x*2.28,z*2.28,.52,.52,115,275,car)
  gallery(m,270.95,17.9,5.35,false)
  m.box(0,0,16.74,16.74,276.2,281.1,lobby,paint)
  m.box(0,0,17.82,17.82,281,282.38,paint)
  m.drum(0,0,7.75,282.31,286.55,glass,16,6,iron)
  m.drum(0,0,6.3,286.55,290.78,paint,16,3.72)
  m.drum(0,0,3.4,290.78,299.82,web,12,2.24)
  for(let j=0;j<8;j++)m.strut(polar(7.64,j,8,282.4),polar(1.8,j,8,299.8),.38,edge)
  for(const [a,b,u,v,f] of [[299,306,1.75,1.63,iron],[306,316,1.61,1.15,steel],[316,325,.97,.68,paint],
    [325,329.44,.69,.54,steel],[329.44,330,.55,.45,lamp]] as [number,number,number,number,Finish][]){
    m.drum(0,0,u,a,b,f,10,v)
  }
  for(const y of [290,296,302,309,316,322])m.drum(0,0,y<300?4.34:2.15,y,y+.52,strap,12)
  for(let i=0;i<4;i++)m.strut(point(i,6,282.28,6),point(i,6,284.48,6),.32,lamp)
}
