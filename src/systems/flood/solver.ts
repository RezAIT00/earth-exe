import { clamp, saturate } from '../../core/math'
import type { Disaster } from '../../core/types'
import { phase } from '../water/surface'
import { GRADE, RUBBLE, SEA, STREET, type Terrain } from './terrain'

function smooth(x:number) {
  const t=saturate(x)
  return t*t*(3-2*t)
}

// Conservative finite volumes. The primary variables are water depth, two
// velocity components and entrained air. Flux registers store *extensive*
// changes (depth, discharge in x/z, and foam per unit area). Every face is
// visited once even as the wet set expands, without scanning dry districts.
export class FloodField {
  readonly h:Float32Array
  readonly u:Float32Array
  readonly v:Float32Array
  readonly air:Float32Array
  private readonly dh:Float32Array
  private readonly du:Float32Array
  private readonly dv:Float32Array
  private readonly da:Float32Array
  private readonly c:Float32Array
  private readonly upstream=new Int32Array(9)
  readonly wet:Uint32Array
  count=0
  constructor(readonly grid:Terrain) {
    const size=grid.n*grid.n
    this.h=new Float32Array(size)
    this.u=new Float32Array(size)
    this.v=new Float32Array(size)
    this.air=new Float32Array(size)
    this.dh=new Float32Array(size)
    this.du=new Float32Array(size)
    this.dv=new Float32Array(size)
    this.da=new Float32Array(size)
    this.c=new Float32Array(size)
    this.wet=new Uint32Array(size)
  }
  // Sample momentum, not an unweighted mean of velocity. Dry banks and
  // closed cells contribute no mass. Do not transport debris through walls.
  flow(x:number,z:number,out:{x:number;z:number}) {
    out.x=out.z=0
    const {n,origin,spacing,solid}=this.grid
    const px=(x-origin)/spacing,pz=(z-origin)/spacing
    if(!(px>=1&&pz>=1&&px<n-1&&pz<n-1)||solid[Math.floor(px)+Math.floor(pz)*n])return 0
    const ix=Math.floor(px-.5),iz=Math.floor(pz-.5)
    const tx=px-.5-ix,tz=pz-.5-iz
    let depth=0
    for(let j=0;j<4;j++) {
      const i=ix+(j&1)+(iz+(j>>1))*n
      if(!this.h[i]||solid[i])continue
      const weight=this.h[i]*(j&1?tx:1-tx)*(j&2?tz:1-tz)
      depth+=weight
      out.x+=weight*this.u[i];out.z+=weight*this.v[i]
    }
    if(depth<.02){out.x=out.z=0;return 0}
    out.x/=depth;out.z/=depth
    return depth
  }
  // External sources mix by volume. The crest and the impact ring supply
  // water only on the falling side, below their analytic surface.
  fill(i:number,depth:number,vx:number,vz:number,air:number) {
    if (this.grid.solid[i] || this.grid.land[i]&SEA || !(depth>this.h[i])) return
    if (!this.h[i]) this.wet[this.count++]=i
    const r=this.h[i]/depth
    this.h[i]=depth
    this.u[i]=r*this.u[i]+(1-r)*vx
    this.v[i]=r*this.v[i]+(1-r)*vz
    this.air[i]=r*this.air[i]+(1-r)*air
    this.c[i]=Math.sqrt(9.81*depth)
  }

  // Sweep only the narrow feed band under the bore. Slice the oriented
  // rectangle along its most transverse axis, including diagonal strikes.
  surge(w:Disaster) {
    const {dx,dz,radius,age,seed,strength}=w
    const gain=(.38+.62*strength)*smooth((w.duration-age)/2.3)
    if (!gain) return
    const {grid:g,upstream}=this,{spacing,n}=g
    const samples=Math.min(upstream.length,Math.ceil(43/spacing))
    for(let k=0;k<samples;k++) {
      upstream[k]=Math.round(dx*(k+1))+n*Math.round(dz*(k+1))
    }
    const width=.78+.22*strength
    const flip=Math.abs(dx)<Math.abs(dz)
    const a=flip?dz:dx, b=flip?dx:dz
    const x=flip?w.z:w.x, z=flip?w.x:w.z
    const half=Math.abs(a)*radius+Math.abs(b)*117
    const stop=Math.min(n-2,g.cell(z+half)),p=phase(seed)
    for (let row=Math.max(1,g.cell(z-half));row<=stop;row++) {
      const rz=g.center(row)-z, middle=x-(rz*b+52)/a
      const left=Math.max(1,g.cell(middle-64/Math.abs(a)))
      const right=Math.min(n-2,g.cell(middle+64/Math.abs(a)))
      let rx=g.center(left)-x
      for (let col=left;col<=right;col++,rx+=spacing) {
        const i=flip?col*n+row:row*n+col
        if (g.solid[i] || g.land[i]&SEA) continue
        const across=(rz*a-rx*b)*(flip?-1:1)
        const q=across/radius
        if (Math.abs(q)>=.98) continue
        const bend=-28*q*q+6*Math.sin(.026*across+.93*age+p)+2.4*Math.sin(.078*across-1.7*age+p)
        const s=(rx*a+rz*b-bend)/width
        if (s> -18 || s< -66) continue
        let pulse=gain*(1-smooth((Math.abs(q)-.68)/.32))*smooth((age+s/95)/1.35)
        // A blocked incident bore sheds a low-pressure wake. Tall upstream
        // walls screen the direct feed, low roofs overtop, then lateral flux
        // fills the lee from both corners. Never wrap a ray across the map.
        if (Math.min(col,row,n-1-col,n-1-row)>samples) {
          for(let k=0;k<samples;k++) {
            const roof=g.roof[i-upstream[k]]
            if (!roof) continue
            pulse*=1-.99*smooth(roof/(11+24*pulse))*(1-smooth(k/samples))
            break
          }
        }
        const roll=Math.sin(.042*across+1.6*age+p)+.6*Math.cos(.108*across-2.53*age+p)
        const depth=(9.3+1.48*roll)*pulse-GRADE*(1-pulse)-g.bed[i]
        if (depth<=.045 || pulse<.027) continue
        const speed=(14.7+1.8*roll)*Math.sqrt(pulse),side=1.35*roll
        this.fill(i,depth,dx*speed-dz*side,dz*speed+dx*side,.44+.09*roll)
      }
    }
  }

  // Overtopping from a water impact is driven by the same expanding,
  // decaying packet as water/surface. Only seed land touching open water;
  // higher blocks inland must be reached by flux through the street graph.
  overtopping(x:number,z:number,size:number,t:number) {
    const {grid:g}=this,{n,land}=g
    const radius=(.24+3.3*t)*size, reach=radius+size*.1
    const amp=.088*size*smooth(t/.06)*(1-t)*(1-t)
    if (amp<1.9) return
    const right=Math.min(n-2,g.cell(x+reach)),end=Math.min(n-2,g.cell(z+reach))
    for (let row=Math.max(1,g.cell(z-reach));row<=end;row++) {
      const dz=g.center(row)-z
      for (let col=Math.max(1,g.cell(x-reach));col<=right;col++) {
        const i=row*n+col
        if (g.solid[i] || land[i]&SEA || !((land[i-1]|land[i+1]|land[i-n]|land[i+n])&SEA)) continue
        const dx=g.center(col)-x, d=Math.sqrt(dx*dx+dz*dz)
        const trailing=(radius-d)/size
        if (trailing<0 || trailing>.22 || d<1) continue
        const h=amp*(1-smooth(trailing/.26))-1.8-g.bed[i]
        if (h<.05) continue
        const speed=Math.sqrt(15*h)/d
        this.fill(i,h,dx*speed,dz*speed,.82)
      }
    }
  }

  // A main break feeds a shallow radial sheet. The aperture is at least one
  // cell wide on coarse devices so a pick on a cell boundary still supplies it.
  jet(x:number,z:number,radius:number,head:number,dt:number) {
    if(!(head>0&&dt>0))return
    const g=this.grid,n=g.n,r=Math.max(radius*.28,1.18*g.spacing)
    const left=Math.max(1,g.cell(x-r)),top=Math.max(1,g.cell(z-r))
    const right=Math.min(n-2,g.cell(x+r)),end=Math.min(n-2,g.cell(z+r))
    // Integrate a discharge rate in cubic metres per second. Normalising
    // over unobstructed cells keeps the same water budget on both grids.
    let weight=0
    for(let j=top;j<=end;j++)for(let i=left;i<=right;i++){
      const k=j*n+i
      if(g.solid[k]||g.land[k]&SEA)continue
      const u=g.center(i)-x,v=g.center(j)-z
      weight+=Math.max(0,1-(u*u+v*v)/(r*r))
    }
    if(weight<.0001)return
    const volume=(32+.56*radius)*head*dt/(g.spacing*g.spacing*weight)
    for(let j=top;j<=end;j++)for(let i=left;i<=right;i++){
      const u=g.center(i)-x,v=g.center(j)-z,d=Math.hypot(u,v)
      if(d>=r)continue
      const k=j*n+i,w=1-d*d/(r*r)
      const velocity=(4.7+3.1*head)*Math.sqrt(w)/Math.max(.65,d)
      this.fill(k,Math.min(.91+.76*head,this.h[k]+volume*w),u*velocity,v*velocity,.31+.48*w)
    }
  }

  // A submerged collision is an impulse, never another water source.
  kick(x:number,z:number,r:number,energy:number) {
    const {grid:g,h}=this, {n}=g
    const right=Math.min(n-2,g.cell(x+r)),end=Math.min(n-2,g.cell(z+r))
    for (let row=Math.max(1,g.cell(z-r));row<=end;row++) {
      for (let col=Math.max(1,g.cell(x-r));col<=right;col++) {
        const i=row*n+col
        if (h[i]<.06) continue
        const dx=g.center(col)-x,dz=g.center(row)-z
        const d=Math.sqrt(dx*dx+dz*dz)
        if (d>=r) continue
        const pulse=energy*(1-d/r)
        this.air[i]=Math.min(1,this.air[i]+.28*pulse)
        this.u[i]+=pulse*dx/Math.max(.5,d)
        this.v[i]+=pulse*dz/Math.max(.5,d)
      }
    }
  }

  // Local Lax-Friedrichs normal flux with hydrostatic reconstruction on
  // both sides of a bed step. The pressure correction balances a lake at
  // rest exactly. Tangential momentum and foam ride the upwind mass flux.
  private face(i:number,j:number,xAxis:boolean,sign:number,k:number) {
    const {h,u,v,c,air,dh,du,dv,da,grid:g}=this
    const vel=xAxis?u:v,delta=xAxis?du:dv
    const left=h[i], vi=vel[i]*sign
    if (g.solid[j]) {
      // Reflect normal momentum at an impermeable wall. A breaking
      // stagnation wave and along-wall shear both entrain air.
      const incoming=Math.max(0,vi)
      delta[i]-=sign*k*left*vi*(c[i]+2*incoming)
      da[i]+=k*left*(incoming*.84+.42*Math.abs(xAxis?v[i]:u[i]))
      return
    }
    const sea=g.land[j]&SEA
    const right=h[j], vj=vel[j]*sign
    const dz=sea?0:g.bed[j]-g.bed[i]
    const a=Math.max(0,left-Math.max(0,dz))
    const b=Math.max(0,right+Math.min(0,dz))
    if (a+b<=0) return
    const speed=Math.max(c[i]+Math.abs(vi),c[j]+Math.abs(vj))
    // Each outgoing donor gives at most 1/4 of its depth to a face,
    // protecting the dry limit even after multiple simultaneous impacts.
    const f=clamp(k*.5*(a*vi+b*vj+speed*(a-b)),-.249*right,.249*left)
    const source=f>0?i:j
    const fx=f*u[source], fz=f*v[source],fa=f*air[source]
    const pressure=sign*.25*9.81*k*(a*a-b*b)
    const shear=.5*k*(speed+(f>0?-vj:vi))*(f>0?b:a)*(vi-vj)*sign
    const mix=.5*k*Math.min(a,b)*Math.max(0,vi-vj-.35)
    dh[i]-=f
    du[i]-=fx
    dv[i]-=fz
    delta[i]+=pressure-shear
    da[i]+=mix-fa
    if (sea) return
    if (!right && !dh[j] && f>0) this.wet[this.count++]=j
    dh[j]+=f
    du[j]+=fx
    dv[j]+=fz
    delta[j]+=pressure+shear
    da[j]+=mix+fa
  }

  step(dt:number,drainage=true) {
    const {h,u,v,air,c,dh,du,dv,da,wet,grid:g}=this
    const {n,land}=g,k=dt/g.spacing, count=this.count
    for (let p=0;p<count;p++) {
      const i=wet[p]
      this.face(i,i+1,true,1,k)
      this.face(i,i+n,false,1,k)
      if (!h[i-1]) this.face(i,i-1,true,-1,k)
      if (!h[i-n]) this.face(i,i-n,false,-1,k)
    }
    let keep=0
    for (let p=0;p<this.count;p++) {
      const i=wet[p], prev=h[i],depth=prev+dh[i]
      const road=land[i]&STREET,rubble=land[i]&RUBBLE
      // Faster drawdown on connected paved streets. Depressions below
      // street grade retain ponded water and lose it only by infiltration.
      const exposed=Math.max(0,depth+Math.min(0,g.bed[i]-GRADE))
      const loss=drainage ? dt*(.006+(road ? .175 : rubble ? .079 : .093)*exposed) : 0
      const next=depth-loss
      // Keep even the no-drain reference case above Float32 underflow.
      // Otherwise two fluxes can register the same subnormal dry cell.
      if (next>(drainage ? .012 : 1e-12)) {
        const inv=1/depth
        const ux=(u[i]*prev+du[i])*inv, vz=(v[i]*prev+dv[i])*inv
        const speed=Math.sqrt(ux*ux+vz*vz)
        const rough=rubble ? .089 : road ? .009 : .021
        const drag=Math.min(1/(1+dt*(.039+rough*speed/(.32+Math.min(1,depth)))),22/Math.max(.01,speed))
        u[i]=ux*drag
        v[i]=vz*drag
        h[i]=next
        c[i]=Math.sqrt(9.81*next)
        const jump=Math.abs(dh[i])*inv
        const wake=Math.min(.22,jump*.46)+dt*(rubble ? .17 : .055)*speed
        air[i]=saturate((air[i]*prev+da[i])*inv*(1-.64*dt)+wake)
        wet[keep++]=i
      } else {
        h[i]=u[i]=v[i]=air[i]=c[i]=0
      }
      dh[i]=du[i]=dv[i]=da[i]=0
    }
    this.count=keep
  }
}
