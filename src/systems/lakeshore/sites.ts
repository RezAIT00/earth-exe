import type { City, XZ } from '../../core/types'
import { clamp } from '../../core/math'

// The four lake-facing reaches follow the mapped high-water line. The central
// beach has a short shear at the timber breakwater and a narrow southern cove.
export const reaches = [
  [-953.3,-682.8,.16],[-266.3,-33.4,.16],[-33.4,151.1,0],[716.6,919.7,.16]
] as const
// Dry sand continues behind the north revetment and the end of both piers.
const behindStone=[[-1110,-953.3,.16],[-682.8,-649.1,.16],[919.7,953.4,.16]] as const
export interface Reach {
  west:number; east:number; z:number; top:number; width:number
}
export interface Strip { rows:Reach[]; band:number; dry:boolean }
// Inner side of the south groyne from (665, 920) to (709, 875).
export const shoreLimit=(s:Strip,z:number)=>s.band===3?664.96+(920-z)*44/45:Infinity
export const tau=Math.PI*2
export function lerp(a:number,b:number,t:number){return a+t*(b-a)}

function cut(ring:XZ[],z:number){
  let left=Infinity,right=-Infinity
  for(let i=0,k=ring.length-1;i<ring.length;k=i++){
    const [a,b]=ring[k],[c,d]=ring[i]
    if((b>z)===(d>z))continue
    const x=lerp(a,c,(z-b)/(d-b))
    left=Math.min(left,x)
    right=Math.max(right,x)
  }
  return {left,right}
}

export function beachStrips(city:City, low:boolean){
  const lake=city.map.areas.find(a=>a.kind==='water')
  const sand=city.map.areas.filter(a=>a.kind==='sand')
  const strips:Strip[]=[]
  if(!lake||!sand.length)return strips
  for(const [band,[z0,z1,ground]] of [...reaches,...behindStone].entries()){
    const dry=band>=reaches.length
    const area=sand.find(a=>Number.isFinite(cut(a.outline,(z0+z1)/2).left))
    if(!area)continue
    const stops=[...new Set([z0,z1,...lake.outline,...area.outline].map(v=>typeof v==='number'?v:v[1])
      .filter(z=>z>=z0&&z<=z1))].sort((a,b)=>a-b)
    const rows:Reach[]=[]
    for(let i=1;i<stops.length;i++){
      const count=Math.ceil((stops[i]-stops[i-1])/(low?3.15:1.55))
      for(let j=i===1?0:1;j<=count;j++){
        const z=lerp(stops[i-1],stops[i],j/count)
        const depth=clamp(z,z0+.0001,z1-.0001)
        const {left,right}=cut(area.outline,depth)
        const line=cut(lake.outline,depth).left
        const east=dry?Math.min(line,right):line
        const west=Number.isFinite(left)?Math.min(left,east-.3):east-1
        const reachEnd=band===0?z1-z:Infinity
        const f=clamp(Math.min(z-z0,reachEnd)/23,0,1)
        const taper=band===2||dry?1:.21+.79*f*f*(3-2*f)
        const drift=.83*Math.sin(z*.079)+1.05*Math.sin(z*.029)+.28*Math.sin(z*.31)
        // On the southern diagonal the distance along X is considerably
        // longer than the slope normal. Let the groyne close off the toe.
        const width=band===3?Math.min(.17+2.57*(z1-z),taper*(14+drift+4*clamp((z-758)/108,0,1))):
          taper*((band===2?9.3:13.8)+drift)
        if(Number.isFinite(east))rows.push({west,east,z,top:ground+.058,width})
      }
    }
    if(rows.length>=2)strips.push({band,rows,dry})
  }
  return strips
}

// The visible foreshore, prop collision steps, beached wood and pebbles all
// use this profile. Values beyond its toe continue below the minimum swell.
export function sandY(row:Reach,x:number) {
  const d=(x-row.east)/row.width
  if(d<0){
    const k=clamp((x-row.west)/Math.max(.2,row.east-row.west),0,1)
    return row.top-.027*(1-k)+Math.min(1,-d*3)*k*(.039+.033*Math.sin(.27*x+.31*row.z)+.041*Math.cos(.21*row.z-.53*x))
  }
  return row.top-(1.8+row.top)*d+.034*Math.sin(d*12.5+row.z*.44)*Math.min(1,d*3)
}

export function sectionAt(s:Strip,z:number):Reach {
  const rows=s.rows
  let a=0,b=rows.length-1
  while(b-a>1){
    const mid=(a+b)>>1
    if(rows[mid].z<z)a=mid
    else b=mid
  }
  const p=rows[a],q=rows[b],u=clamp((z-p.z)/(q.z-p.z),0,1)
  return {z,west:lerp(p.west,q.west,u),east:lerp(p.east,q.east,u),top:p.top,width:lerp(p.width,q.width,u)}
}

export function beachFloor(strips:Strip[],x:number,z:number){
  for(const strip of strips){
    if(z<strip.rows[0].z || z>strip.rows[strip.rows.length-1].z) continue
    const row=sectionAt(strip,z)
    if(x>=row.west&&x<row.east+(strip.dry?0:row.width*1.5)&&x<shoreLimit(strip,z))return sandY(row,x)
  }
  return undefined
}
