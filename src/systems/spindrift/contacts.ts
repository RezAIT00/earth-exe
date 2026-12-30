import { signedArea } from '../../core/city'
import { clamp, rng } from '../../core/math'
import type { Building, City, Context, Disaster, XZ } from '../../core/types'
import { waveLevel } from '../water/surface'

export type Source = 'wall' | 'shore' | 'vehicle' | 'slab' | 'meteor' | 'return'
export interface Jet {
  source:Source
  x:number; y:number; z:number
  nx:number; nz:number // normal out of the wall, or the axis of a spray fan
  width:number; up:number; out:number; slide:number
  seed:number
}
export type Launch = (jet:Jet)=>void

interface Face {
  x:number; z:number; nx:number; nz:number; width:number; incidence:number
  along:number; seed:number; owner?:Building; toe:boolean
}

// Only surveyed, upstream-facing edges can redirect water. Sort in the
// wave's rest frame so each tick only checks the narrow strip at the front.
export function sweep(city:City, wave:Disaster, low:boolean) {
  const {ox,oz,dx,dz,radius}=wave
  const spacing=low ? 33 : 22
  const lipHeight=25*(.38+.62*wave.strength)
  const samples=new Map<number,Face>()
  const from=-(wave.upstream??radius*.8)-42, to=from+95*wave.duration+133
  let serial=0
  function edges(ring:XZ[], owner?:Building, hole=false, floor=0) {
    const side=Math.sign(signedArea(ring))*(owner || hole ? 1 : -1)
    for(let i=0,j=ring.length-1; i<ring.length; j=i++) {
      const [ax,az]=ring[j], vx=ring[i][0]-ax, vz=ring[i][1]-az
      const length=Math.sqrt(vx*vx+vz*vz)
      if(length<1.25) continue
      const nx=side*vz/length, nz=-side*vx/length
      const incidence=-(nx*dx+nz*dz)
      if(incidence<.21) continue
      const n=Math.ceil(length/(spacing*1.42)), width=length/n
      for(let k=0; k<n; k++) {
        const seed=wave.seed^Math.imul(++serial,0x9e3779b1)
        const t=(k+.35+.3*((seed&65535)/65536))/n
        const x=ax+vx*t, z=az+vz*t
        const along=(x-ox)*dx+(z-oz)*dz, across=(z-oz)*dx-(x-ox)*dz
        if(along<from || along>to || Math.abs(across)>radius*.975) continue
        // Reject tile borders and internal polygon seams. Normals on holes
        // point out of the island, back toward the incoming water.
        if(!owner && (Math.max(Math.abs(x),Math.abs(z))>=city.map.radius-.5 ||
          !city.waterAt(x+nx*.45,z+nz*.45) || city.waterAt(x-nx*.45,z-nz*.45))) continue
        // A podium and a recessed tower can occupy the same horizontal
        // cell. Keep both candidates until we know the contact elevation.
        const key=floor*268435456+Math.floor(along/spacing)*16384+Math.floor(across/spacing)
        const prev=samples.get(key)
        if(prev && prev.incidence*prev.width>=incidence*width) continue
        samples.set(key,{x,z,nx,nz,width,incidence,along,seed,owner,toe:false})
      }
    }
  }
  for(const b of city.buildings) {
    const margin=(b.w+b.d)*.5, x=b.x-ox, z=b.z-oz, along=x*dx+z*dz
    if(b.collapsed || along<from-margin || along>to+margin || Math.abs(z*dx-x*dz)>radius+margin) continue
    edges(b.outline,b)
    let prev=b.outline
    for(const s of b.sections) {
      if(s.y0>140) break
      const plan=s.plan??b.outline
      if(plan!==prev) edges(plan,b,false,s.index)
      prev=plan
    }
  }
  for(const a of city.map.areas) if(a.kind==='water') {
    edges(a.outline)
    for(const hole of a.holes??[]) edges(hole,undefined,true)
  }
  const sorted=[...samples.values()].sort((a,b)=>a.along-b.along)
  let first=0
  return (ctx:Context, launch:Launch)=>{
    const front=(wave.x-ox)*dx+(wave.z-oz)*dz
    while(first<sorted.length && sorted[first].along<front-42) first++
    for(let i=first; i<sorted.length; i++) {
      const f=sorted[i]
      if(f.along>front+87) break
      if(f.owner?.collapsed || !f.width) continue
      const {x,z,nx,nz,incidence,owner}=f
      const rise=waveLevel(wave,x,z)
      // A low surge reaches the wall just before the steep face of the curl.
      // Do not launch two jets if the sampling interval skips the low surge.
      const lip=rise>lipHeight
      if(rise<7 || !lip && f.toe) continue
      const width=f.width
      f.toe=true
      if(lip) f.width=0
      const level=ctx.waterHeight(x,z)
      if(level<.2 || level>rise+2) continue
      const y=owner ? Math.min(level,owner.height-.1) : level
      if(owner) {
        if(y<level*.45 || city.at(x-nx*.28,z-nz*.28,y)!==owner ||
          city.at(x+nx*.55,z+nz*.55,y)) continue
      }
      const seed=f.seed^(lip ? 0x76bc42 : 0), random=rng(seed)
      // Redirect the normal component upward. Grazing flow retains more
      // tangential momentum. The low seawall sheds much less than a tower.
      const head=Math.min(rise,y+3)
      const speed=Math.sqrt(2*9.81*head)*(.54+.7*incidence)*(.78+.44*random())
        *(owner ? 1.19 : .77)
      launch({source:owner?'wall':'shore',x:x+nx*.38,z:z+nz*.38,y:y-.55,nx,nz,
        width:clamp(width*(.65+.5*random()),3,32),up:speed,
        out:speed*(.13+.26*random()),slide:speed*((dz*nx-dx*nz)*.48+.2*(random()-.5)),seed})
    }
  }
}
