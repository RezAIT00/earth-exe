import type {CameraPose} from './orbit'
import type {City} from './types'
import {clamp,saturate} from './math'
import {streetAngle} from './regional'

/** Find a clear, oblique first view of an unfamiliar district. The camera
 * can start over a river but it should not open on the back of a high-rise.
 * All dimensions are relative to that district. A typed pin keeps its aim. */
export function arrival(city:City):CameraPose{
  const {buildings,map}=city,r=map.radius
  const pinned=map.id.startsWith('p')&&map.id.includes('-')
  let best=-1,landmark=buildings[0]
  for(const b of buildings){
    const d=Math.hypot(b.x,b.z)/r
    const width=clamp(Math.sqrt(b.w*b.d)/45,.26,1.15)
    const score=(b.height+7)*(.58+.42*width)*(b.landmark?1.36:1)/(1+d*d*(pinned?30:5.2))
    if(score>best){best=score;landmark=b}
  }
  const shift=pinned||!landmark?0:Math.min(.83,r*.38/Math.max(1,Math.hypot(landmark.x,landmark.z)))
  const x=(landmark?.x??0)*shift,z=(landmark?.z??0)*shift
  let peak=14
  for(const b of buildings){
    const d=Math.hypot(b.x-x,b.z-z)
    peak=Math.max(peak,b.height/(1+(d/(r*.385))**2))
  }
  const high=saturate((peak-48)/146)
  const distance=clamp(230+peak*2.4-Math.max(0,peak-305)*1.35,255,r*1.62)
  const height=clamp(5+peak*(.31+.14*high+.09*saturate((peak-300)/250)),6,550)
  const pitch=.26-.039*high+.035*saturate((64-peak)/45)
  const angle=streetAngle(city)
  let top=-Infinity,yaw=0
  const cp=Math.cos(pitch),sp=Math.sin(pitch)
  const horizon=new Float32Array(13)
  const interest=buildings.filter(b=>b.height>=Math.max(5,peak*.083)&&
    Math.abs(b.x-x)<distance*1.72&&Math.abs(b.z-z)<distance*1.72)
  for(let n=0;n<24;n++){
    const a=n*Math.PI/12-angle+.102,s=Math.sin(a),c=Math.cos(a)
    const sun=-.878*s+.479*c
    let score=1.6*Math.sin(2*(a+angle))**2+2.4*sun-3.6*sun*sun
    const cx=x+distance*cp*s,cz=z+distance*cp*c
    // Keep the camera on the inner side of the cutline where possible.
    score-=Math.max(0,Math.max(Math.abs(cx),Math.abs(cz))/r-.95)*1.8
    for(const k of [.35,.56,.78])if(city.waterAt(x+s*distance*k,z+c*distance*k))score+=.56
    horizon.fill(-.91)
    for(const b of interest){
      const dx=b.x-x,dz=b.z-z
      const front=dx*s+dz*c,side=Math.abs(dx*c-dz*s)
      const depth=distance-front*cp-(b.height-height)*sp
      const width=Math.min(125,(b.w+b.d)*.28)
      if(depth<=0||side>depth*.76+width)continue
      const y=((b.height-height)*cp-front*sp)/(depth*.445)
      if(y<-.89)continue
      const u=(dx*c-dz*s)/(.72*depth),hw=width/(depth*.72)
      const begin=Math.max(0,Math.ceil((u-hw+1)*6)),end=Math.min(12,Math.floor((u+hw+1)*6))
      for(let i=begin;i<=end;i++)horizon[i]=Math.max(horizon[i],y)
      if(front<distance*.22)continue
      const overlap=Math.max(0,side-width)
      if(overlap<depth*.16&&y>-.13)score-=Math.min(9,(y+.13)*9)*(1-overlap/(depth*.16))
      if(front>distance*.7&&y>-.72)score-=Math.min(16,.5+3.5*(y+.72))
    }
    for(let i=0;i<horizon.length;i++){
      const y=horizon[i]
      score+=.53*clamp(y+.65,0,1)-Math.max(0,y-.78)*3
      if(i)score+=Math.min(.23,Math.abs(y-horizon[i-1])*.66)
    }
    if(score>top){top=score;yaw=a}
  }
  return {x,z,height,distance,pitch,yaw}
}
