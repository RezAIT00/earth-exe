import { Batch, Finish as F, type P } from './model'
import type { Suspension } from './sites'

const both=[-1,1]
const stone=0xfaf1e0, ashlar=0xe6ddcd, cap=0xfffaf2, recess=0x998b78
const iron=0x474641,bronze=0x896746

export function ensign(m:Batch,x:number,y:number,z=0,scale=1) {
  m.rod([x,y,z],[x,y+9.4*scale,z],.103*scale,0xacada8,8)
  m.rod([x,y+9.4*scale,z],[x,y+9.7*scale,z],.19*scale,0xd2a368,8,F.Brass,.05*scale)
  const corner=(u:number,v:number):P=>[x+5.1*u*scale,y+scale*(8.99-2.8*v-.27*u+.17*u*Math.sin(8*u+v)),z+scale*(-.95*u+.33*Math.sin(11*u+.4*v))]
  for(let i=0;i<16;i++){
    const a=i/16,b=(i+1)/16
    m.quad(corner(a,0),corner(a,1),corner(b,1),corner(b,0),0xffffff,F.Flag,1,[a,0,a,1,b,1,b,0])
  }
}

// A pair of pointed vaults. Each voussoir has its own exposed stone face,
// canted bed, joint reveal, and soffit through the thickness of the tower.
function pointed(m:Batch,x:number,z:number) {
  const half=5.18,spring=59.6,rise=11.5,thick=6.45
  for(const side of both) {
    function p(t:number,r:number,face:number):P {
      const a=1-t
      const y=spring+rise*(1-a*a*.17-a*.83)+t*r*1.33
      return [x+face,y,z+side*(half+r)*(1-t*t)]
    }
    for(let i=0;i<17;i++){
      const t=i/17,u=(i+1)/17
      m.quad(p(t,0,-thick),p(t,0,thick),p(u,0,thick),p(u,0,-thick),ashlar,F.Stone,.73)
      for(const s of both){
        const inset=s*thick,front=inset+s*.27
        const a=p(t,0,inset),b=p(u,0,inset)
        m.quad(a,b,[x+inset,74,b[2]],[x+inset,74,a[2]],stone,F.Stone)
        const r=.99+(i===16?.44:0),c=p(t,0,front),d=p(u-.0014,0,front)
        m.quad(c,d,p(u-.0014,r,front),p(t,r,front),i%5?cap:ashlar,F.Stone,i%2?.98:1.1)
        m.quad(a,c,d,b,ashlar,F.Stone,.68)
        m.quad(p(t,r,front),p(u,r,front),p(u,r,inset),p(t,r,inset),recess,F.Stone)
        m.beam(p(t,.05,front),p(u,.05,front),.12,.12,0xcfbe9f,F.Stone)
      }
    }
    for(const face of both){
      const w=z+side*half
      m.block(x+face*6.48,35.35,w+side*.19,.57,24.3,.43,cap,F.Stone)
      m.block(x+face*6.55,58.84,w+side*.43,1.17,.66,1.36,cap,F.Stone)
    }
  }
}

export function masonryTower(m:Batch,d:Batch,x:number,low:boolean) {
  m.block(x,-7,0,18.8,8.8,43.1,0x968774,F.Stone,17.9,42.7)
  m.block(x,1.8,0,17.9,10,42.7,ashlar,F.Stone,16.3,41)
  m.block(x,11.8,0,16.3,18.8,41,stone,F.Stone,15.6,40)
  m.block(x,30.6,0,15.6,2.6,40,stone,F.Stone,17,41.5)
  m.block(x,33.2,0,17.3,1.18,42.1,cap,F.Stone)
  // Central pier and the two battered outside piers have projecting belts.
  m.block(x,34.38,0,13.78,39.62,5.04,stone,F.Stone,13.04,5.04)
  m.block(x,34.36,0,14,1,5.4,stone,F.Stone)
  for(const s of both){
    const w=16.28*s
    m.block(x,34.38,w,14.3,39.62,6.84,stone,F.Stone,13.2,6.84)
    m.block(x,34.35,w,16.36,4.18,7.34,ashlar,F.Stone,15.25,7.15)
    m.block(x,38.47,w,15.78,.52,7.43,cap,F.Stone)
    m.block(x,39,w+s*2.41,14.25,35.01,2.35,ashlar,F.Stone,13.74,1.81)
    m.block(x,56.97,w+s*2.5,14.95,.47,2.76,cap,F.Stone)
    pointed(m,x,s*7.7)
    for(const f of both){
      m.block(x+f*7.85,2.4,w,1.64,28.4,5.65,ashlar,F.Stone,1.34,5.1)
      m.block(x+f*7.8,30.8,w,1.72,2.58,6.18,cap,F.Stone)
      m.block(x+f*6.94,35,w,.77,38.96,4.59,ashlar,F.Stone,.26,4.16)
      m.block(x+f*6.73,73.25,w,.73,1.38,5.52,cap,F.Stone)
      // Recessed cartouche at each arch apex.
      m.block(x+f*6.61,71.47,7.7*s,.83,1.54,1.62,cap,F.Stone,.91,2.2)
      m.block(x+f*7.04,71.67,7.7*s,.08,1.03,.92,bronze,F.Brass)
      if(!low){
        for(let j=0;j<7;j++)d.block(x+f*7.1,71.78+.118*j,s*7.7,.048,.045,.77,0xceb995,F.Brass)
        for(let j=0;j<4;j++)d.block(x+f*7.4,36.2+j*.19,w,.24,.097,3.1,0x9d9281,F.Stone)
      }
    }
  }
  for(const [y,h,w,l,k] of [[74,.63,14.1,40,ashlar],[74.63,.31,14.85,40.68,recess],
    [74.94,.58,15,41.1,cap],[75.52,3.28,14.23,40.4,stone],[78.8,.42,15.32,41.48,cap],
    [79.22,.29,15.7,41.9,ashlar],[79.51,.53,16,42.21,cap],[80.04,.46,14.6,41,ashlar]]) {
    m.block(x,y,0,w,h,l,k,F.Stone)
  }
  for(const s of both){
    m.block(x,80.4,s*8.02,14.5,1.1,10.84,stone,F.Stone)
    m.block(x,81.5,s*8.02,14.8,.47,11.23,cap,F.Stone)
    for(const w of [.83,15.75]){
      m.block(x,80.4,s*w,15.1,1.78,1.44,iron)
      m.block(x,82.18,s*w,15.34,.32,1.71,0x69594d)
      for(let j=-3;j<=3;j++)m.block(x+j*1.93,82.49,s*w,.29,.19,1.83,bronze,F.Brass)
    }
    m.block(x,80.46,19*s,12.9,.77,2.91,cap,F.Stone)
    m.rod([x,81.2,19*s],[x,82.44,19*s],.14,iron)
    m.rod([x,82.44,19*s],[x,82.91,19*s],.27,0xff3020,7,F.Marker)
    if(!low)for(let i=-9;i<=9;i++) {
      d.block(x+7.11*s,75.8,i*1.92,.49,1.91,1.46,cap,F.Stone)
      d.block(x+7.45*s,78.03,i*1.92,.66,.67,.87,ashlar,F.Stone)
    }
  }
  ensign(m,x,82.5)
}

export function steelTower(m:Batch,d:Batch,b:Suspension,x:number,low:boolean) {
  const bay=b.style==='bay', height=b.height, paint=b.color,edge=bay?0xb3b4ad:0x779aab
  const foot=bay?14:10
  m.block(x,-9,0,16,foot+7,bay?36:51,0x918e84,F.Cement,13,bay?33:48)
  m.block(x,foot-2,0,14.7,2,bay?34.7:49.8,0xd2cbb9,F.Cement)
  const base=bay?13.2:15.9,top=bay?10.81:15.9
  const spread=(y:number)=>base+(top-base)*(y-foot)/(height-foot)
  const levels=bay?[foot,foot+22,b.deck-13,b.deck+6.9,92,116,137,height-4]:
    [foot,24,b.deck-10,b.deck+6.9,68,88,height-2]
  for(const s of both){
    const a:P=[x,foot,s*base],c:P=[x,height,s*top]
    m.beam(a,c,4.1,3.23,paint,F.Steel,true)
    m.block(x,foot,s*base,5.68,2.9,5.53,edge,F.Steel,4.78,4.88)
    for(const f of both){
      m.beam([x+f*2.03,foot,s*base],[x+f*2.03,height,s*top],.31,3.67,edge)
      for(const side of both){
        const off=side*1.73
        m.beam([x+f*1.94,foot,s*base+off],[x+f*1.94,height,s*top+off],.52,.42,edge)
        if(!low)for(let j=foot+1;j<height-2;j+=2.8){
          d.beam([x+f*2.23,j,s*spread(j)+off*.85],[x+f*2.23,j+2.8,s*spread(j+2.8)-off*.85],.164,.187,paint)
          d.block(x+f*2.23,j,s*spread(j),.21,.22,3.78,edge)
        }
      }
    }
    if(!bay)for(const f of both){
      // Four fluted finials over each Manhattan Bridge tower leg.
      const w=top*s+f*1.98
      m.rod([x,height-2,w],[x,height+3,w],1.06,edge,10,F.Steel,.8)
      m.rod([x,height+2.97,w],[x,height+4.24,w],1.16,paint,10,F.Steel,.29)
      m.rod([x,height+4.23,w],[x,height+5.38,w],.27,edge,8,F.Steel,.06)
    }
    m.block(x,height-1,top*s,5.73,1.74,4.65,edge)
    m.rod([x,height+.75,top*s],[x,height+1.42,top*s],.31,0xff3d2a,7,F.Marker)
  }
  for(let i=0;i<levels.length;i++){
    const y=levels[i],w=spread(y)
    if(i===3&&!bay)continue
    m.block(x,y-.64,0,3.71,1.38,w*2+1,paint)
    for(const f of both)m.block(x,y+f*.73,0,4.35,.25,w*2+4.43,edge)
    if(i===0 || i===3)continue
    const bottom=levels[i-1],old=spread(bottom)
    if(!bay && i===4){
      // Riveted arched portal with a lens-shaped opening and pierced spandrels.
      for(let j=-12;j<12;j++){
        const t=j/12,u=(j+1)/12
        const arch=(t:number):P=>[x,y-1.93-11.3*(1-Math.sqrt(Math.max(0,1-t*t))),w*t]
        m.beam(arch(t),arch(u),3.56,1.31,edge)
        m.beam(arch(t),[x,y,w*t],1,.45,paint)
      }
    }else if(!bay&&i===5){
      for(const s of both)for(const f of both){
        m.beam([x+f*1.32,bottom,s*old],[x+f*1.32,y,0],.74,1.14,edge)
        m.beam([x+f*1.32,bottom,0],[x+f*1.32,y,s*w],.74,1.14,paint)
      }
      m.block(x,bottom,0,3.2,y-bottom,1.3,paint)
    }else for(const s of both){
      m.beam([x,bottom,s*old],[x,y,-s*w],2.63,1.22,paint)
      for(const f of both)m.beam([x+f*1.34,bottom,s*old],[x+f*1.34,y,-s*w],.2,1.46,edge)
      for(const f of both)m.block(x+f*1.56,y-.86,s*(w-1),.21,2.2,3.1,edge)
    }
  }
}
