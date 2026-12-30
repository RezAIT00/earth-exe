import {axis,at} from './sites'
import {Batch,Finish as F,type P} from './model'
import {Member} from './motion'
import type {City,Context} from '../../core/types'

// Surveyed landings of the souk footpath. Positive local Z faces the Burj.
// The source tile has one broad bridge polygon with a smaller viewing quay.
export const baharAxis=axis(254,152.5,211.4,205.8)
export function hasBahar(city:City){
  if(city.map.id!=='g292223')return false
  return [9,35,63].every(s=>city.waterAt(...at(baharAxis,s)))&&
    city.buildings.some(b=>b.landmark==='al-bahar')
}
const sand=0xd5c19b,inner=0x947d5e,rim=0xeee0c4,bronze=0x6b4e31
const dark=0x503722,rail=0x392b1c,light=0xd08139
const pitch=8.56,side=8.31
const level=(s:number)=>.26+2.41*Math.sin(Math.max(0,Math.min(1,s/(pitch*8)))*Math.PI)

// Match the sloping, straight panels exactly, including their joints.
// Pedestrian and street-camera queries lose only the sections that fell.
export function baharDeck(ctx:Context,walk:Member[]){
  const prior=ctx.walkSurface,a=baharAxis
  const floor=(x:number,z:number)=>{
    const s=(x-a.x)*a.dx+(z-a.z)*a.dz
    const w=(z-a.z)*a.dx-(x-a.x)*a.dz
    const i=Math.min(7,Math.floor(s/pitch))
    if(s<0||s>pitch*8||w<.31-side||w>(i>=2&&i<=5?12.29:side-.31)||walk[i].failed)
      return prior?.(x,z)
    const start=level(i*pitch),rise=level((i+1)*pitch)-start
    return start+rise*(s/pitch-i)+(w>side?.018:.016)
  }
  ctx.walkSurface=floor
  return ()=>{if(ctx.walkSurface===floor)ctx.walkSurface=prior}
}

function lamp(b:Batch,x:number,y:number,z:number){
  b.block(x,y,z,.23,.114,.23,rail,F.Brass,.181,.18)
  b.block(x,y+.112,z,.122,.256,.122,light,F.Lamp,.19,.19)
  b.block(x,y+.368,z,.245,.157,.245,bronze,F.Brass,.063,.063)
}

// Two pairs of lit gatehouses with four open doors each. The pointed
// arch, recessed fretwork, moulding and cap have separate silhouettes.
function portal(b:Batch,fine:Batch,x:number,y:number,z:number,low:boolean){
  const radius=1.97,h=y+8.39
  for(const i of [-1,1])for(const j of [-1,1]){
    const u=x+i*(radius-.372),v=z+j*(radius-.372)
    b.block(u,y-.05,v,.757,8.52,.757,sand,F.Shell)
    b.block(u,y,v,.881,.338,.881,rim,F.Shell)
    if(!low){
      fine.block(u,y+2.31,v+.43*j,.177,.823,.132,bronze,F.Brass)
      fine.block(u,y+2.38,v+.5*j,.092,.66,.094,light,F.Lamp)
    }
  }
  for(let wall=0;wall<4;wall++){
    const u=[1,0,-1,0][wall],v=[0,1,0,-1][wall]
    const p=(s:number,d:number,a:number):P=>[x+u*s+v*d,y+a,z+v*s-u*d]
    const n=low?6:10
    const rise=(s:number)=>5.07+2.14*Math.sqrt(Math.max(0,(1-Math.abs(s))* (1+.47*Math.abs(s))))
    for(let i=0;i<n;i++){
      const a=i*2/n-1,c=a+2/n,l=1.23*a,r=1.23*c
      b.quad(p(l,radius,rise(a)),p(l,radius,7.64),p(r,radius,7.64),p(r,radius,rise(c)),sand,F.Screen)
      b.quad(p(l,radius,rise(a)),p(r,radius,rise(c)),p(r,radius-.51,rise(c)),p(l,radius-.51,rise(a)),inner,F.Shell)
      if(!low)fine.beam(p(l,1.993,rise(a)),p(r,1.993,rise(c)),.135,.13,rim,F.Shell)
    }
    b.beam(p(-1.63,1.71,7.997),p(1.63,1.71,7.997),.58,.726,sand,F.Shell)
    b.beam(p(-1.381,1.73,4.32),p(1.381,1.73,4.32),.62,.248,rim,F.Shell)
    // Carved infill panels beneath the springs and an amber wall wash.
    for(const s of [-1,1]){
      b.beam(p(1.58*s,1.981,.52),p(1.58*s,1.981,7.61),.447,.063,inner,F.Screen)
      if(!low)fine.beam(p(1.58*s,2.02,.34),p(1.58*s,2.02,.47),.097,.413,light,F.Lamp)
    }
    b.beam(p(-1.89,2.006,.24),p(1.89,2.006,.24),.105,.127,rim,F.Shell)
    if(!low)fine.beam(p(-1.86,1.972,8.26),p(1.86,1.972,8.26),.136,.084,light,F.Lamp)
  }
  b.block(x,h,z,4.08,.247,4.08,rim,F.Shell,4.47,4.47)
  b.block(x,h+.23,z,4.49,.112,4.49,inner,F.Shell)
}

function balustrade(b:Batch,fine:Batch,l:number,r:number,z:number,u:number,v:number,low:boolean){
  const h=(x:number)=>u+(v-u)*(x-l)/(r-l)
  b.beam([l,u+.913,z],[r,v+.913,z],.223,.163,rim,F.Shell)
  b.beam([l,u+.247,z],[r,v+.247,z],.21,.48,sand,F.Shell)
  b.beam([l,u+.627,z],[r,v+.627,z],.153,.65,sand,F.Screen)
  const n=Math.round((r-l)/2.09)
  for(let j=0;j<n;j++){
    const x=l+(r-l)*j/n,y=h(x)
    b.block(x,y-.056,z,.263,1.144,.32,rim,F.Shell)
    if(j===0||j===2&&!low){
      b.block(x,y+1.037,z,.36,.128,.36,sand,F.Shell)
      lamp(b,x,y+1.16,z)
    }
    if(!low)fine.block(x,y+1.079,z,.186,.167,.18,rim,F.Shell,.065,.07)
  }
}

function arcade(b:Batch,s:number,t:number,z:number,low:boolean){
  const u=level(s),v=level(t),n=low?6:12
  const ring=(j:number)=>{
    const a=j/n,station=s+.69+(pitch-1.38)*a
    const deck=u+(v-u)*(station-s)/pitch
    return {station,bottom:deck-.734-(2*a-1)**2*.864,top:deck-.196}
  }
  const outside=z+Math.sign(z)*.58,inside=z-Math.sign(z)*.58
  for(let j=0;j<n;j++){
    const a=ring(j),c=ring(j+1)
    for(const d of [outside,inside]){
      b.quad([a.station,a.bottom,d],[a.station,a.top,d],[c.station,c.top,d],[c.station,c.bottom,d],sand,F.Shell,d===outside?1:.62)
    }
    b.quad([a.station,a.bottom,outside],[c.station,c.bottom,outside],[c.station,c.bottom,inside],[a.station,a.bottom,inside],inner,F.Shell)
  }
  for(const i of [0,n]){
    const a=ring(i),end=i?t:s,y=i?v:u
    b.quad([a.station,a.bottom,outside],[a.station,a.top,outside],[end,y-.196,outside],[end,y-1.66,outside],sand,F.Shell)
  }
}

// A breakable impost and arch ring belong to one bay, including its
// lanterns and the corresponding portion of the shaded timber walkway.
export function bahar(b:Batch,fine:Batch,low:boolean){
  const members:Member[]=[]
  b.axis=fine.axis=baharAxis
  for(let i=0;i<8;i++){
    const s=i*pitch,t=s+pitch,x=(s+t)*.5
    const u=level(s),v=level(t),y=(u+v)*.5
    const member=new Member(baharAxis,x,y,pitch,side*2,'span')
    members.push(member)
    b.member=fine.member=member
    b.beam([s,u-.177,0],[t,v-.177,0],2*side,.386,sand,F.Shell,true)
    for(const sign of [-1,1]){
      const z=sign*(side-.59)
      arcade(b,s,t,z,low)
      b.block(s,-3.53,z,1.383,u+3.26,1.155,sand,F.Shell)
      b.rod([s,-1.9,z],[s,-1.44,z],1.17,inner,10,F.Shell,1.26)
      b.rod([s,-1.47,z],[s,-1.293,z],1.27,rim,10,F.Shell)
      b.block(s,u-.367,z,1.437,.19,1.387,rim,F.Shell,1.666,1.647)
      b.beam([s,u-.129,sign*side],[t,v-.129,sign*side],.12,.14,rim,F.Shell)
      if(i===2||i===5)portal(b,fine,x,y,z*.704,low)
      if(sign<0||i<2||i>5)balustrade(b,fine,s,t,sign*(side-.105),u,v,low)
      if(i>=2&&i<=5){
        // Viewing terrace on the fountain side of the bridge.
        if(sign>0){
          b.beam([s,u-.245,10.45],[t,v-.245,10.45],4.42,.521,inner,F.Timber,true)
          balustrade(b,fine,s,t,12.55,u,v,low)
          b.block(s,-3.36,12.11,.47,u+3.14,.47,inner,F.Stone)
          if(i===2||i===5)b.block(i===2?s:t,u-.09,10.386,.28,1.09,4.38,sand,F.Screen)
        }
        b.beam([s,u+4.086,sign*3.41],[t,v+4.086,sign*3.41],.35,.33,dark,F.Timber)
        b.block(s,u,sign*3.41,.296,4.23,.29,bronze,F.Timber)
      }
    }
    if(i>=2&&i<=5){
      const n=low?6:17
      for(let j=0;j<n;j++){
        const a=(j+.5)/n,U=s+a*pitch,Y=u+(v-u)*a
        for(const sign of [-1,1]){
          b.beam([U,Y+4.19,3.82*sign],[U,Y+5.69,0],j%3?.147:.242,j%3?.13:.213,j%3?0xaf7944:dark,F.Timber)
          if(!low&&j%3===1)fine.beam([U,Y+4.07,3.16*sign],[U,Y+4.07,2.46*sign],.085,.091,light,F.Lamp)
        }
      }
    }
  }
  b.member=fine.member=undefined
  for(const s of [0,8*pitch]){
    b.block(s,-2.58,0,1.438,2.74,2*side,sand,F.Shell)
    b.block(s===0?s-.84:s+.84,.019,0,.51,.124,2*side,inner,F.Stone)
  }
  return members
}
