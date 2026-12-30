import type {City,Hit} from '../../core/types'
import {SEA} from './surface'
import {clamp} from '../../core/math'

// Positions are in local east/south metres on the shipped lake, independent
// of the resolution of the water patch. The two bows are quadratic splines.
export const rings=[
  [-29,211,25,24],[14,181,17,18],[57,155,21,22],[109,123,30,32],[177,128,24,26]
] as const
export const bows=[
  [-53,191,16,125,94,86,38],
  [99,85,177,58,235,159,42]
] as const
export const circuits=rings.length+bows.length
export type Nozzle={x:number;z:number;bank:number;angle:number;s:number;row:number}
export function hardware(low=false){
  const out:Nozzle[]=[]
  const count=(n:number)=>low?Math.ceil(n/2):n
  for(let bank=0;bank<rings.length;bank++){
    const [x,z,r,n]=rings[bank]
    for(let row=0;row<3;row++){
      const radius=row===0?r:row===1?r*.595:1.6
      const total=count(row===0?n:row===1?Math.ceil(n*.56):bank===3?8:5)
      for(let i=0;i<total;i++){
        const s=i/total,angle=s*2*Math.PI+bank*.932+row*.45
        out.push({x:x+radius*Math.cos(angle),z:z+radius*Math.sin(angle),bank,s,row,angle})
      }
    }
  }
  for(let j=0;j<bows.length;j++){
    const [x,z,bx,bz,ex,ez,n]=bows[j]
    const total=count(n)
    for(let i=0;i<total;i++){
      const t=i/(total-1),u=1-t
      out.push({x:x*u*u+2*bx*u*t+ex*t*t,z:z*u*u+2*bz*u*t+ez*t*t,
        bank:j+rings.length,row:3,s:(j+t)/2,angle:Math.atan2((bz-z)*u+(ez-bz)*t,(bx-x)*u+(ex-bx)*t)+Math.PI*.5})
    }
  }
  return out
}
const pumps=hardware()
export function canInstall(city:City){
  return city.map.id==='g292223'&&pumps.every(p=>city.waterAt(p.x,p.z))
}

// Use the complete layout for impact testing on either tier. Hitting a
// nozzle shorts its own supply. The pressure front can move through more
// than one supply but never reaches an undamaged bank through the holes.
const bankPumps=Array.from({length:circuits},(_,i)=>pumps.filter(p=>p.bank===i))
export class FountainControl{
  readonly broken=new Uint8Array(circuits)
  readonly since=new Float64Array(circuits)
  readonly until=new Float64Array(circuits)
  readonly overtopped=new Uint8Array(circuits)
  constructor(){this.reset()}
  reset(){
    this.broken.fill(0)
    this.overtopped.fill(0)
    this.since.fill(-1000)
    this.until.fill(-1000)
  }
  private pause(i:number,t:number){
    if(this.until[i]<=t)this.since[i]=t
    this.until[i]=1e8
  }
  strike(h:Hit,t:number){
    const {x,y,z,type,radius,energy}=h
    if(type==='wave'||type==='shatter'||type==='burn'||type==='ignite'||type==='hail'||energy<.095)return
    const force=type==='quake'?.63:type==='tornado'?.33:1
    const reach=radius*clamp(energy*force*1.74,.07,1)
    const vertical=Math.max(0,y-SEA-4)
    if(vertical>=reach)return
    const outer=reach*reach,inner=(h.innerRadius??0)**2
    if(inner>=outer)return
    for(let i=0;i<circuits;i++){
      if(this.broken[i])continue
      for(const a of bankPumps[i]){
        const d=(a.x-x)**2+(a.z-z)**2+vertical*vertical
        if(d<=outer&&d>=inner){
          this.broken[i]=1
          this.pause(i,t)
          break
        }
      }
    }
  }
  // A tidal bore closes the check valves. Leave enough hysteresis for the
  // falling edge of the breaker and let pressure build again on dry-out.
  step(t:number,rise:(x:number,z:number)=>number){
    for(let i=0;i<circuits;i++){
      if(this.broken[i])continue
      const ps=bankPumps[i]
      let high=0
      for(let j=0;j<ps.length;j+=9)high=Math.max(high,rise(ps[j].x,ps[j].z))
      if(high>1.34){
        this.overtopped[i]=1
        this.pause(i,t)
      }else if(this.overtopped[i]&&high<.36){
        this.overtopped[i]=0
        this.until[i]=t+.47
      }
    }
  }
}
