import { clamp, rng, saturate } from '../../core/math'
import { Form, vec, white, type Model } from './form'
import type { Clearance, Yard } from './layout'
import type { Disturbance } from '../botany/weather'
import type { Context } from '../../core/types'

/** Grow the footprint of each border on a common grid. The shoulder between
 * two roots is accepted only when a disk fits along the entire connecting run.
 * The resulting continuous grade also supplies ambient occlusion under crowns. */
export function mulch(yard:Yard,clear:Clearance,low:boolean):Model {
  const roots=yard.rows.filter(p=>p.kind==='bark')
  const m=new Form(yard.home.seed)
  if(!roots.length)return {verts:new Float32Array(),ids:new Uint16Array()}
  const pitch=low?.239:.166
  // Only the cultivated borders raise the ground. A loose shrub at the
  // rear wall shouldn't force sampling underneath the whole house.
  let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity
  for(const p of roots){
    x0=Math.min(x0,p.x-p.radius-.54);x1=Math.max(x1,p.x+p.radius+.58)
    z0=Math.min(z0,p.z-p.radius-.54);z1=Math.max(z1,p.z+p.radius+.58)
  }
  const w=Math.ceil((x1-x0)/pitch),d=Math.ceil((z1-z0)/pitch)
  const grid=new Float32Array(w*d).fill(-1),ao=new Float32Array(w*d)
  const rand=rng(yard.home.seed^73901)
  const idx=new Int32Array(w*d).fill(-1)
  function stain(x:number,z:number,r:number,root=false){
    const a=(x-x0)/pitch,b=(z-z0)/pitch,limit=Math.ceil(r/pitch)+1
    const l=Math.min(w-1,Math.ceil(a)+limit),t=Math.min(d-1,Math.ceil(b)+limit)
    for(let j=Math.max(0,Math.floor(b)-limit);j<=t;j++)
    for(let i=Math.max(0,Math.floor(a)-limit);i<=l;i++){
      const k=j*w+i,distance=Math.sqrt((a-i)**2+(b-j)**2)*pitch
      const u=r-distance
      if(u>grid[k])grid[k]=u
      if(root)ao[k]=Math.max(ao[k],saturate(1-distance/r))
    }
  }
  for(const a of roots){
    let connected=false
    for(const b of roots){
      if(a===b)continue
      const dx=b.x-a.x,dz=b.z-a.z,reach=a.radius+b.radius+.82
      if(Math.abs(dx)>reach||Math.abs(dz)>reach)continue
      const dist=Math.hypot(dx,dz)
      if(dist>reach)continue
      connected=true
      if(a.seed>b.seed || dist<Math.min(a.radius,b.radius)*.72)continue
      const n=Math.ceil(dist/.39)
      for(let i=1;i<n;i++){
        const t=i/n,r=(a.radius+(b.radius-a.radius)*t)*.953
        const x=a.x+dx*t,z=a.z+dz*t
        if(clear.open(x,z,r+.085))stain(x,z,r)
      }
    }
    if(connected||a.radius>.56)stain(a.x,a.z,a.radius,true)
  }
  // Reflect the material at tile boundaries. This preserves the texel scale
  // across adjacent crowns and keeps the soil inside its own atlas tile.
  const mirror=(t:number)=>Math.abs(t-2*Math.floor(t*.5)-1)
  const vertex=(id:number)=>{
    if(idx[id]>=0)return idx[id]
    const i=id%w,j=Math.floor(id/w),x=x0+i*pitch,z=z0+j*pitch
    const v=grid[id]
    const top=.277+.009*Math.sin(x*8-z*4)+rand()*.018
    // Continue the slope below turf so the visible outline interpolates
    // between samples even on the coarser mobile grid.
    const y=clamp(.166+(v-.082)*.65,.025,top)
    const dark=1-.79*Math.sqrt(ao[id])
    const lift=clamp((grid[id-1]-grid[id+1])*.27,-.2,.2)
    const normal=vec(lift,1,clamp((grid[id-w]-grid[id+w])*.27,-.2,.2)).normalize()
    idx[id]=m.count
    m.vertex(vec(x,y,z),normal,15,mirror(i/(low?6:8)),mirror(j/(low?6:8)),white(dark*(.382+.125*rand())))
    return idx[id]
  }
  for(let j=1;j<d-2;j++)for(let i=1;i<w-2;i++){
    const t=j*w+i
    if(Math.max(grid[t],grid[t+1],grid[t+w],grid[t+w+1])<.042)continue
    m.face(vertex(t),vertex(t+w),vertex(t+w+1),vertex(t+1))
  }
  return m.raw()
}

// Keep craters open and scorch the underlying wood chips where the plants
// were burned away. The grid stays immutable, including during replay.
export function surface(ctx:Context,damage:Disturbance,x:number,z:number){
  if(ctx.groundDamage?.(x,z)!==undefined)return 0
  const k=damage.id(x,z)
  return 1-(damage.soot[k]*.91+damage.pressure[k]*.064)/255
}

