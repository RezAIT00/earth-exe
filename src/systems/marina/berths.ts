import type {City,Hit} from '../../core/types'
import {clamp, rng} from '../../core/math'

export interface Hull {
  x:number; z:number; yaw:number; size:number; phase:number; variant:number
  breach:number; stress:number; vx:number; vz:number; roll:number
}
// Endpoints of real slip fingers, base to tip. Local metres east and south.
const cove=[
  [-474.5,-308.2,-470.8,-327.8],[-494.8,-311.9,-489.2,-337.2],[-520.2,-317.3,-514.6,-342.6],
  [-501.8,-444.7,-507.3,-419],[-475,-438.3,-478.1,-417],[-453,-435.2,-455.2,-423]
]

export function moorings(city:City){
  const boats:Hull[]=[],piles:[number,number][]=[]
  const rnd=rng(2432523)
  function add(x:number,z:number,heading:number,size:number,sail:boolean){
    const dx=Math.sin(heading),dz=Math.cos(heading)
    // Keep the footprint clear of breakwaters even at low tide.
    for(const a of [-8.9,0,8.9])for(const b of [-2.97,2.97]){
      const px=x+(dx*a+dz*b)*size,pz=z+(dz*a-dx*b)*size
      if(!city.waterAt(px,pz)||city.at(px,pz))return
    }
    const variant=Number(sail)*2+Number(rnd()>.64)
    boats.push({x,z,yaw:heading,variant,size,phase:rnd()*Math.PI*2,breach:-1,stress:0,vx:0,vz:0,roll:0})
  }
  if(city.map.id==='nyc'){
    for(const [x,z,a,b] of cove){
      const yaw=Math.atan2(a-x,b-z),dx=Math.sin(yaw),dz=Math.cos(yaw)
      const run=Math.hypot(a-x,b-z)
      for(const side of [-1,1]){
        const size=clamp(run/22*(.83+.22*rnd()),.65,1.11)
        const along=run*.55+size*1.6,off=(run<17?4.37:6.28)*side
        add(x+dx*along+dz*off,z+dz*along-dx*off,yaw+(rnd()-.5)*.035,size,rnd()>.52)
        piles.push([a+dz*side*1.31,b-dx*side*1.31])
      }
    }
  }
  if(city.map.id==='sf'){
    // Tied alongside wharves on the Embarcadero.
    for(const [x,z,a,b,side] of [[208,-700,278,-756,1],[302,-770,391,-835,1],[294,-610,440,-716,-1],[335,-519,500,-640,-1]]){
      const yaw=Math.atan2(a-x,b-z),dx=Math.sin(yaw),dz=Math.cos(yaw)
      for(let u=15;u<Math.hypot(a-x,b-z)-13;u+=24+rnd()*5){
        const d=side*(5.7+rnd()*.83)
        add(x+dx*u-dz*d,z+dz*u+dx*d,yaw+Math.PI*Number(rnd()<.44),.76+rnd()*.42,rnd()>.74)
      }
    }
  }
  if(city.map.id==='chicago'){
    // Swing moorings in Monroe Harbor leave clear channels for the launches.
    for(let row=0;row<21;row++){
      for(let col=0;col<9;col++){
        if(rnd()<.39||col===4)continue
        const x=863+col*47+14*rnd()+row*.75,z=487+row*51+rnd()*13+col*4
        add(x,z,1.92+rnd()*.78,.56+rnd()*.48,rnd()>.195)
      }
    }
  }
  return {boats,piles}
}

export function impulse(x:number,z:number,h:Hit){
  const a=x-h.x,b=z-h.z
  if(Math.abs(a)>h.radius*1.2||Math.abs(b)>h.radius*1.2)return 0
  if(h.type==='wave'){
    const dx=h.dx||0,dz=h.dz||0
    return h.energy*Math.max(0,1-Math.abs(a*dx+b*dz)/54)*Math.max(0,1-((a*dz-b*dx)/h.radius)**4)
  }
  const d=(a*a+b*b+h.y*h.y*.43)/(h.radius*h.radius)
  return d>=1?0:h.energy*(1-Math.sqrt(d))
}
export function damageHull(boat:Hull,h:Hit,time:number){
  if(boat.breach>=0||h.type==='burn')return
  const force=impulse(boat.x,boat.z,h)
  if(force<.01)return
  boat.stress+=force*(h.type==='quake'?.38:h.type==='wave'?1.73:1)
  if(boat.stress<.49+boat.size*.24)return
  const d=Math.atan2(boat.x-h.x,boat.z-h.z)
  const u=h.type==='wave'?h.dx??0:Math.sin(d),v=h.type==='wave'?h.dz??0:Math.cos(d)
  const velocity=clamp(force*35,4,21)*(h.type==='singularity'?-1:1)
  boat.breach=time
  boat.vx=u*velocity
  boat.vz=v*velocity
  boat.roll=(Math.cos(boat.yaw)*u-Math.sin(boat.yaw)*v<0?1:-1)*(.73+boat.size*.29)
}
