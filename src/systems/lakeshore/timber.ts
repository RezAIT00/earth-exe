import { rng } from '../../core/math'
import type { XZ } from '../../core/types'
import { Builder, metal, paint, plus, raw, type P } from './batch'
import type { Motion } from './motion'
import { beachFloor, lerp, sandY, sectionAt } from './sites'

const iron=0x514c43,timber=0x88735a,oiled=0x6b543c,zinc=0x91897a
const markers=0xce5c28

// Locations and reach of the sheet-pile barriers follow the project aerial.
// Each independent bay starts below the floor with an exposed timber cap.
const groynes:XZ[][]=[
  [[442,-33.4],[512,-33.4],[570,-74]],
  [[449.5,-680.2],[505,-741.1]],
  [[639,946],[665,920],[709,875]],
  [[463,151.1],[495,150.5]],
]
export const walks=[
  [[377.2,-130.7],[435,-136.1]], [[534.4,858.9],[552.4,817.4]], [[303.5,-788],[341.5,-808]]
] as const

function bulkhead(g:Builder,motion:Motion) {
  const random=rng(1342)
  for(const path of groynes)for(let j=1;j<path.length;j++){
    const [x,z]=path[j-1],[x1,z1]=path[j],dx=x1-x,dz=z1-z
    const yaw=-Math.atan2(dz,dx),n=Math.ceil(Math.hypot(dx,dz)/2.86)
    const size=Math.hypot(dx,dz)/n
    for(let i=0;i<n;i++){
      const f=(i+.5)/n,a=x+dx*f,b=z+dz*f
      const high=beachFloor(motion.strips,a,b)
      const height=(j===1?.53-.49*f:.05-.41*f)+random()*.072
      const top=Math.max(height,high!==undefined?high+.28:-.94)
      const body=motion.body(a,top,b,yaw,.85+random()*.2,[size,.47,.25])
      g.begin(body,g.low?409:793)
      const side=size/2
      for(const sign of [-1,1]){
        g.beam([-side,.017,sign*.125],[side,.017,sign*.125],.131,.117,timber,raw)
        g.beam([-side,-.754,sign*.125],[side,-.754,sign*.125],.122,.154,oiled,raw)
      }
      g.box(0,.099,0,size+.006,.089,.44,0x98876e,raw)
      const count=g.low?5:11
      for(let k=0;k<count;k++){
        const h=2.87+random()*.1,at=-side+size*(k+.5)/count
        g.beam([at,-h,.001],[at,-.009,0],size/count-.004,.186,
          [0x866f58,0x74604f,0x947d63,0x7c664d][Math.floor(random()*4)],raw)
      }
      const postX=-side+.12
      for(const sign of [-1,1]){
        const q=sign*.254
        const slant=random()*.06
        g.tube([postX+slant,-2.83,q],[postX,.33,q],.137,oiled,raw,g.low?6:10,.115)
        for(const h of [-.831,.133])g.tube([postX,h,q],[postX,h+.074,q],.129,iron,metal,8,.126,false)
        g.tube([postX,.258,q],[postX,.345,q],.13,zinc,metal,8,.127)
        if(!g.low)g.tube([postX,.016,q],[postX,.016,q+sign*.156],.032,zinc,metal,6)
      }
      if(i===n-1&&j===path.length-1){
        g.tube([side,0,0],[side,1.86,0],.075,0xeadcba,paint,8)
        g.tube([side,1.19,0],[side,1.43,0],.079,markers,paint)
        g.tube([side,1.626,0],[side,1.869,0],.079,markers,paint)
        g.tube([side,1.869,0],[side,1.924,0],.093,iron,metal,8,.02)
      }
    }
  }
}

function planks(g:Builder,motion:Motion) {
  const colors=[0xc3ab89,0xae9472,0xb7a183,0xb8a384,0xb19b82,0xc4b492]
  const random=rng(849)
  for(const [[x,z],[x1,z1]] of walks){
    const length=Math.hypot(x1-x,z1-z)
    const count=Math.ceil(length/2.5),segment=length/count
    const yaw=-Math.atan2(z1-z,x1-x)
    const n=g.low?9:13
    for(let i=0;i<count;i++){
      const f=(i+.5)/count
      const cx=lerp(x,x1,f),cz=lerp(z,z1,f)
      const base=beachFloor(motion.strips,cx,cz)??.16
      const b=motion.body(cx,base,cz,yaw,.52,[segment,1.76,.087])
      g.begin(b,g.low?215:484)
      function p(u:number,v:number,dy=0):P{
        const floor=beachFloor(motion.strips,cx+u*Math.cos(yaw)+v*Math.sin(yaw),cz+v*Math.cos(yaw)-u*Math.sin(yaw))
        return [u,(floor??.16)-base+dy,v]
      }
      for(const v of [-.72,.72])g.beam(p(-segment*.5,v,-.011),p(segment*.5,v,-.011),.11,.138,oiled,raw)
      for(let j=0;j<n;j++){
        const u=((j+.5)/n-.5)*segment
        const height=.051+random()*.009
        g.beam(p(u,-.923,height),p(u,.923,height),segment/n-.009,.084,colors[Math.floor(random()*colors.length)],raw)
        if(!g.low)for(const v of [-.724,.724]){
          const spot=p(u,v,height+.047)
          g.tube(plus(spot,0,-.009,0),spot,.012,iron,metal,5,.012,false)
        }
      }
      if(i%2===0&&i<count*.65){
        for(const v of [-1.13,1.13]){
          const post=p(0,v,.72)
          g.tube(p(0,v,-.2),post,.084,timber,raw,g.low?5:8)
          g.tube(post,plus(post,0,.041,0),.087,zinc,metal,8,.081)
          const n=7
          const r=(k:number)=>p(2*segment*k/n,v,.61-.188*Math.sin(k*Math.PI/n))
          if(i+2<count*.65)for(let k=0;k<n;k++)g.tube(r(k),r(k+1),.023,0xaea486,raw,5,.023,false)
        }
      }
    }
  }
}

function drift(g:Builder,motion:Motion){
  const random=rng(882504)
  const hues=[0xb8aa92,0x938671,0x997a5e,0x806953,0x766655]
  for(const strip of motion.strips) {
    if(strip.dry)continue
    const stop=strip.rows.at(-1)!.z
    for(let z=strip.rows[0].z+8;z<stop-4;z+=6+random()*16){
      const s=sectionAt(strip,z)
      const t=random()<.19?.21:.53+random()*.24
      const x=s.east+s.width*t,y=sandY(s,x)
      const derivative=sectionAt(strip,z+1).east-s.east
      const yaw=-Math.atan2(1,derivative)+.4*(random()-.5)
      const color=hues[Math.floor(random()*hues.length)]
      const length=.73+random()**2*3.83
      const radius=length*.036+.012
      g.begin(motion.body(x,y,z,yaw,.074),g.low?70:139)
      const knot=(u:number,v:number,dy:number):P=>{
        const px=x+Math.cos(yaw)*u+Math.sin(yaw)*v,pz=z+Math.cos(yaw)*v-Math.sin(yaw)*u
        return [u,Math.max(-.5,Math.min(.3,(beachFloor(motion.strips,px,pz)??y)-y))+dy,v]
      }
      let a=knot(-length*.5,0,radius*.26)
      for(let j=0;j<5;j++){
        const u=length*((j+1)*.2-.5),v=radius*(random()-.5)*2
        const b=knot(u,v,radius*(.46+random()*.52))
        const taper=radius*(.92-j*.105)
        g.tube(a,b,taper,color,raw,g.low?5:9,taper*.91)
        if(random()>.36){
          const s=random()<.5?-1:1
          const c=knot(u+length*.076,v+s*length*.099,b[1]+.16)
          const d=knot(u+length*.156,v+s*length*.109,radius*.63)
          g.tube(b,c,taper*.57,color,raw,5,taper*.33)
          g.tube(c,d,taper*.35,color,raw,5,taper*.062)
        }
        a=b
      }
      for(let j=0;j<(g.low?4:12);j++){
        const u=(random()-.5)*length*1.8,v=(random()-.5)*1.89
        g.tube(knot(u,v,.007),knot(u+random()*.42,v+.088*random(),.014),.006+random()*.012,
          hues[j%hues.length],raw,4,.007,false)
      }
    }
  }
}

export function timberwork(g:Builder,motion:Motion){
  bulkhead(g,motion)
  planks(g,motion)
  drift(g,motion)
}
