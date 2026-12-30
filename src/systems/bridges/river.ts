import { Batch,Finish as F, type P } from './model'
import { Member } from './motion'
import type { Lift } from './sites'
import { lamp } from './span'
import { ensign } from './towers'

const both=[-1,1]
const limestone=0xecdfc6,band=0xf7edda,pane=0x33444b,iron=0x413e39,roof=0x54786f

// Carved sunburst and a river scene in shallow relief. The same local frame
// works on the street and river elevations of each DuSable bridgehouse.
function relief(d:Batch,x:number,z:number,w:number,side:number,front:boolean) {
  const p=(u:number,v:number,r=0):P=>front?[x+u,v,z+side*(w+.57+r)]:[x+side*(w+.57+r),v,z+u]
  const sun=(a:number,r:number,h:number)=>p(Math.cos(a)*r,5.2+Math.sin(a)*r,h)
  const center=p(0,5.2,.21)
  for(let i=0;i<20;i++){
    const a=i*Math.PI/10,b=(i+1)*Math.PI/10
    d.quad(sun(a,.51,.092),sun(b,.51,.092),center,center,band,F.Stone)
    d.beam(sun(a,.59,.08),sun(b,.59,.08),.07,.074,limestone,F.Stone)
    d.beam(sun(a,.73,.034),sun(a,i%2?1.15:1.54,.04),.104,.148,0xdac59f,F.Stone,true)
  }
  for(let j=0;j<3;j++)for(let k=0;k<10;k++){
    const wave=(i:number)=>p(.392*(i-5),3.03+j*.21+.1*Math.sin(1.8*i+j),.09)
    d.beam(wave(k),wave(k+1),.12,.094,band,F.Stone)
  }
  for(const s of both){
    d.beam(p(s*2.12,2.52,.03),p(s*2.12,7.03,.03),.16,.13,band,F.Stone)
    d.beam(p(-2.13,4.79+s*2.24,.03),p(2.13,4.79+s*2.24,.03),.16,.13,band,F.Stone)
  }
}

function house(m:Batch,d:Batch,x:number,z:number,hero:boolean,low:boolean,c:number){
  const w=hero?5.95:3.85,h=hero?8.85:4.55
  const stone=hero?limestone:0xb4937e
  m.block(x,-3.2,z,w+1.9,4,w+1.9,0x9e9588,F.Cement,w+1.3,w+1.3)
  m.block(x,.8,z,w+.9,h-.8,w+.9,stone,F.Stone,w,w)
  m.block(x,h-.28,z,w+.91,.46,w+.91,band,F.Stone)
  m.block(x,h+.18,z,w+.35,.35,w+.35,0xb9b39e,F.Stone)
  m.block(x,h+.53,z,w,2.43,w,pane,F.Glass)
  for(const s of both){
    const w2=w/2
    for(const f of both)m.block(x+s*w2,h+.36,z+f*w2,.59,2.79,.59,stone,F.Stone)
    for(const side of [-1,0,1]){
      const o=side*w*.237
      m.block(x+o,h+.49,z+s*w2,.168,2.57,.26,iron)
      m.block(x+s*w2,h+.49,z+o,.26,2.57,.168,iron)
    }
    if(hero){
      // Raised frames around recessed limestone panels on the bridgehouses.
      m.block(x+s*(w2+.25),2.11,z,.35,5.39,w-.93,0x9c8f78,F.Stone)
      m.block(x+s*(w2+.46),2.39,z,.16,4.85,w-1.4,0xe3d2b3,F.Stone)
      m.block(x,2.11,z+s*(w2+.26),w-.93,5.39,.35,0xb2a386,F.Stone)
      m.block(x,2.39,z+s*(w2+.48),w-1.4,4.85,.16,0xeee2c8,F.Stone)
      if(!low){
        relief(d,x,z,w2,s,true)
        relief(d,x,z,w2,s,false)
        for(const v of [h+.65,h+2.44]){
          d.block(x,v,z+s*w2,w,.113,.17,iron)
          d.block(x+s*w2,v,z,.17,.113,w,iron)
        }
        for(let i=-5;i<=5;i++){
          const u=i*.553
          d.block(x+u,h+2.76,z+s*(w2+.18),.24,.49,.47,band,F.Stone)
          d.block(x+s*(w2+.18),h+2.76,z+u,.47,.49,.24,band,F.Stone)
          d.beam([x+u,h+4.12,z+s*(w2+.36)],[x+u*.125,h+6.72,z+s*.43],.04,.064,0x7da398)
          d.beam([x+s*(w2+.36),h+4.12,z+u],[x+s*.43,h+6.72,z+u*.125],.04,.064,0x7da398)
        }
      }
    }
  }
  const top=h+2.96
  m.block(x,top,z,w+1,.32,w+1,hero?band:c,F.Stone)
  m.block(x,top+.32,z,w+.74,.61,w+.74,hero?stone:c,F.Stone)
  m.block(x,top+.93,z,w+1.04,.23,w+1.04,roof)
  m.block(x,top+1.16,z,w+.72,hero?2.6:1.58,w+.72,roof,F.Steel,.86,.86)
  const upper=top+(hero?3.76:2.74)
  m.block(x,upper,z,.89,.37,.89,iron)
  m.rod([x,upper,z],[x,upper+1.6,z],.14,0x877451,6,F.Brass,.05)
  if(hero){
    ensign(m,x,upper,z,.703)
    for(const s of both)for(const f of both){
      m.beam([x+s*(w*.5+.37),top+1.11,z+f*(w*.5+.37)],[x+s*.43,upper,z+f*.43],.16,.18,0x81a39a)
    }
  }
}

function track(m:Batch,b:Lift,x:number,u:number,paint:number,low:boolean) {
  const l=b.width*.36
  for(const side of both){
    m.beam([x,6.38,l*side],[u,6.38,l*side],.45,.89,paint)
    m.beam([x,.21,l*side],[x,6.63,l*side],.43,.52,paint)
    m.beam([x,4.26,l*side],[x,6.3,l*.48*side],.4,.48,paint)
    for(const z of [1.32,2.76])m.beam([x,7.21,z*side],[u,7.21,z*side],.156,.2,0xbcae9a)
    m.beam([x,7.22,3.29*side],[u,7.22,3.29*side],.22,.16,0x948571)
    m.beam([x,6.92,4.36*side],[u,6.92,4.36*side],1.42,.23,0x5e574f)
    m.beam([x,8.12,5*side],[u,8.12,5*side],.112,.131,paint)
    for(let j=x;j<u-.05;j+=3.2)m.beam([j,6.95,5*side],[j,8.12,5*side],.13,.13,paint)
  }
  if(low)m.beam([x,6.91,0],[u,6.91,0],7.3,.41,0x433b36)
  else for(let j=x;j<u-.05;j+=.76)m.beam([j,6.95,-3.84],[j,6.95,3.84],.24,.31,0x554634)
  m.beam([x,6.46,-l],[x,6.46,l],.52,.85,paint)
}

export function bascule(m:Batch,d:Batch,b:Lift,low:boolean) {
  const hero=b.name==='DuSable',wells=b.name==='Wells',broad=b.width>26
  const paint=hero?0x873329:b.name==='LaSalle'?0x9e5c42:b.name==='Columbus'?0x713e32:0x803b30
  const bright=hero?0xaa4835:0x995345
  const n=low?5:8,L=b.length,w=b.width/2,walk=hero?3.54:broad?3:2.3,l=w-walk
  m.axis=d.axis=b
  m.member=d.member=undefined
  if(wells)for(let j=0;j<10;j++){
    // Tie the elevated track into the street viaduct on both riverbanks.
    track(m,b,-16*(j+1),-16*j,paint,low)
    track(m,b,L+j*16,L+(j+1)*16,paint,low)
  }
  for(const f of both){
    const x=f===1?L:0
    m.block(x,-4,0,4.4,4.02,b.width+.6,0xa09380,F.Cement)
    for(const s of both){
      const z=(w+1.26)*s
      m.block(x,-3,z,5.9,3.77,3.46,limestone,F.Stone,5.6,3.22)
      m.block(x,.77,z,5.81,.41,3.47,band,F.Stone)
      if((hero||s===f)&&b.name!=='Lake Shore'&&b.name!=='Harrison'){
        house(m,d,x+f*(hero?2.26:1.9),s*(w+1.44),hero,low,paint)
      }
      m.rod([x,.36,s*l],[x,.36,s*(l+.62)],.79,iron,12,F.Steel)
      m.rod([x,.36,s*(l+.6)],[x,.36,s*(l+.69)],.54,paint,12,F.Steel)
    }
  }
  const leaves:Member[]=[]
  for(let leaf=0;leaf<2;leaf++) {
    const a=leaf*L/2,e=a+L/2
    const member=new Member(b,(a+e)/2,.08,L/2,b.width,'leaf')
    leaves.push(member);m.member=d.member=member
    m.block((a+e)*.5,-.68,0,L*.5-.077,.755,b.width,0x565459,F.Road)
    m.block(a+.08,.08,0,.146,.039,b.width,0x373e40)
    for(const s of both){
      m.block((a+e)*.5,.075,s*(w-walk*.5),L*.5-.066,.167,walk,0xada7a0,F.Cement)
      m.block((a+e)*.5,-.33,s*(w-.16),L*.5-.057,.61,.36,paint)
      for(const dh of [.55,1.28])m.beam([a,dh,w*s],[e,dh,w*s],.12,.11,bright)
      m.block((a+e)*.5,.078,s*.18,L*.5-.11,.018,.124,0xd6aa66,F.Stripe)
      if(!low)for(let j=0;j<Math.ceil(L*.5/.67);j++)d.block(a+j*.67,.22,s*w,.058,1.06,.066,paint)
    }
    const arch=(x:number)=>.95+(hero?1.07:wells?2.45:1.88)*Math.pow(Math.abs(2*x/L-1),1.5)
    for(let j=0;j<n;j++){
      const x=a+j*L/(2*n),u=x+L/(2*n),y=arch(x),v=arch(u)
      m.beam([x,-.49,-w],[x,-.49,w],.39,.7,paint)
      for(const s of both){
        const z=s*l
        m.beam([x,y,z],[u,v,z],.41,.32,bright)
        m.beam([x,-.61,z],[u,-.61,z],.53,.53,paint)
        m.beam([x,-.45,z],[x,y,z],.257,.235,paint)
        m.beam([x,-.46,z],[u,v,z],.19,.19,paint)
        m.beam([x,y,z],[u,-.46,z],.19,.19,paint)
        m.block(x,.218,s*w,.14,1.15,.14,paint)
        m.block(x,y-.25,z,.56,.49,.48,paint)
        if(j%Math.floor(n/2)===0&&j+1<n)lamp(m,x,.25,w*s,hero?4.88:4.1,iron,true)
        if(j%2===0 && l>6)m.block(x+(u-x)*.47,.087,l*s*.48,(u-x)*.92,.022,.14,laneColor,F.Stripe)
        if(!low){
          d.beam([x,y+.15,z],[u,v+.15,z],.48,.068,0xb06049)
          for(const i of both)for(const k of both){
            const point:P=[x+.16*i,y-.15+.093*k,z+.246*s]
            d.rod(point,[point[0],point[1],point[2]+.056*s],.038,0xc58262,5,F.Brass)
          }
        }
      }
      if(wells&&j%2===0)track(m,b,x,Math.min(e,x+(u-x)*2),paint,low)
    }
  }
  return leaves
}
const laneColor=0xded9ce
