import { BufferGeometry, Float32BufferAttribute, Vector3, type Ray } from 'three'
import {clamp, rng} from '../../core/math'
import type {City, Context, Disaster} from '../../core/types'

type Strike=Pick<Disaster,'ox'|'oz'|'dx'|'dz'|'radius'|'seed'|'strength'>
export interface Vent { x:number; z:number; y:number; dx:number; dz:number; at:number; size:number; seed:number }
interface Site {
  city: Pick<City,'waterAt'>
  soilHeight?:Context['soilHeight']
  tier:Context['tier']
}
const grid=4
const key=(x:number,z:number)=>x*65536+z

// Keep the collision mesh and the visible uplift together. The only movement
// is vertical, so the XZ buckets and barycentric weights never need refitting.
// No searches or memory allocations in areas outside a rupture's bounds.
export class Fault {
  private bins=new Map<number,number[]>()
  private points:Float32Array
  private timing:Float32Array
  private indices:Uint16Array|Uint32Array
  private cursor=0
  private high=-Infinity
  private t0=Infinity
  private t1=-Infinity
  constructor(readonly geometry:BufferGeometry, readonly vents:Vent[], private soil?:Site['soilHeight']){
    this.points=geometry.getAttribute('position').array as Float32Array
    this.timing=geometry.getAttribute('rupture').array as Float32Array
    const indices=this.indices=geometry.index!.array as Uint16Array|Uint32Array
    geometry.computeBoundingBox()
    const v=this.points
    for(let n=0;n<indices.length;n+=3){
      const a=indices[n]*3,b=indices[n+1]*3,c=indices[n+2]*3
      const x0=Math.floor(Math.min(v[a],v[b],v[c])/grid),x1=Math.floor(Math.max(v[a],v[b],v[c])/grid)
      const z0=Math.floor(Math.min(v[a+2],v[b+2],v[c+2])/grid),z1=Math.floor(Math.max(v[a+2],v[b+2],v[c+2])/grid)
      // Near-vertical slab sides belong in the render mesh but cannot support a foot.
      if(Math.abs((v[b]-v[a])*(v[c+2]-v[a+2])-(v[c]-v[a])*(v[b+2]-v[a+2]))<1e-6)continue
      for(let i=x0;i<=x1;i++)for(let j=z0;j<=z1;j++){
        const k=key(i,j),bin=this.bins.get(k)
        if(bin)bin.push(n)
        else this.bins.set(k,[n])
      }
    }
    for(let i=0;i<this.timing.length;i+=4) {
      this.t0=Math.min(this.t0,this.timing[i+2]-.045)
      this.t1=Math.max(this.t1,this.timing[i+2]+.285)
    }
    this.high=geometry.boundingBox!.max.y
    vents.sort((a,b)=>a.at-b.at)
  }
  vent(time:number,send:(vent:Vent)=>void){
    while(this.cursor<this.vents.length&&this.vents[this.cursor].at<=time)send(this.vents[this.cursor++])
  }
  // Mirrors the lift in the broken street vertex shader. Each shoulder and
  // plate has its own arrival time and buried height.
  private height(i:number,time:number){
    const y=this.points[i*3+1]
    if(time>=this.t1)return y
    const u=clamp((time-this.timing[4*i+2]+.045)/.33,0,1),base=this.timing[4*i+3]
    return base+(y-base)*u*u*(3-2*u)
  }
  surface(x:number,z:number,time:number){
    const {min,max}=this.geometry.boundingBox!
    if(time<this.t0||x<min.x||x>max.x||z<min.z||z>max.z)return
    const bin=this.bins.get(key(Math.floor(x/grid),Math.floor(z/grid)))
    if(!bin)return
    const v=this.points,index=this.indices
    const grade=Math.max(.16,this.soil?.(x,z)??.16)
    let h=grade
    for(let i=0;i<bin.length;i++) {
      const n=bin[i],a=index[n],b=index[n+1],c=index[n+2]
      const ax=v[3*a],az=v[3*a+2],bx=v[3*b]-ax,bz=v[3*b+2]-az,cx=v[3*c]-ax,cz=v[3*c+2]-az
      const u=x-ax,w=z-az,det=bx*cz-bz*cx
      const p=(u*cz-w*cx)/det
      if(p<0||p>1)continue
      const q=(w*bx-u*bz)/det
      if(q<0||p+q>1)continue
      h=Math.max(h,(1-p-q)*this.height(a,time)+p*this.height(b,time)+q*this.height(c,time))
    }
    return h>grade?h:undefined
  }
  // Aiming over a crest must stop at the near lip. Scan only the few
  // four-metre buckets the ray crosses in the height band of this surface.
  intercept(ray:Ray,limit:number,time:number){
    if(time<this.t0||this.high<=.16)return
    const o=ray.origin,d=ray.direction,{min,max}=this.geometry.boundingBox!
    if(!(limit>0)||!Number.isFinite(o.x+o.y+o.z+d.x+d.y+d.z)||d.lengthSq()<1e-15)return
    let near=0,far=limit
    for(const axis of ['x','y','z'] as const) {
      const lo=axis==='y'?.16:min[axis],hi=max[axis]
      if(Math.abs(d[axis])<1e-9){if(o[axis]<lo||o[axis]>hi)return;continue}
      const t=(lo-o[axis])/d[axis],s=(hi-o[axis])/d[axis]
      near=Math.max(near,Math.min(t,s));far=Math.min(far,Math.max(t,s))
      if(near>far)return
    }
    const v=this.points,index=this.indices
    let best=limit
    const vertex=(n:number,out:Vector3)=>out.set(v[n*3],this.height(n,time),v[n*3+2])
    let i=Math.floor((o.x+near*d.x)/grid),j=Math.floor((o.z+near*d.z)/grid)
    const sx=Math.sign(d.x),sz=Math.sign(d.z)
    const stepX=grid/Math.abs(d.x),stepZ=grid/Math.abs(d.z)
    let tx=sx?((i+Number(sx>0))*grid-o.x)/d.x:Infinity
    let tz=sz?((j+Number(sz>0))*grid-o.z)/d.z:Infinity
    for(;;){
      const bin=this.bins.get(key(i,j))
      if(bin)for(const n of bin){
        if(!ray.intersectTriangle(vertex(index[n],va),vertex(index[n+1],vb),vertex(index[n+2],vc),false,hit)||hit.y<=Math.max(.16,this.soil?.(hit.x,hit.z)??.16))continue
        best=Math.min(best,hit.distanceTo(o))
      }
      if(Math.min(tx,tz)>Math.min(best,far))break
      if(tx<tz){i+=sx;tx+=stepX}
      else{j+=sz;tz+=stepZ}
    }
    return best<limit?best:undefined
  }
}
const va=new Vector3(),vb=new Vector3(),vc=new Vector3(),hit=new Vector3()
const offsets=[-1.01,-.77,-.57,-.353,-.237,-.165,-.121,-.091,0,.061,.124,.179,.261,.437,.62,.78,1.07]
const mound=[-.17,.028,.13,.31,.55,.918,.76,.024,0,.013,.57,.836,.42,.224,.137,.05,-.18]

// Two banks of upthrust soil with a seam of pulverised aggregate. Chunks
// settle at different angles along each bank. All are part of one draw.
export function makeFault(site:Site,d:Strike,stamp:number){
  const low=site.tier==='low',p:number[]=[],uv:number[]=[],data:number[]=[],idx:number[]=[],vents:Vent[]=[]
  const clast=rng(d.seed^0xab1df38e)
  const path=rng(d.seed),chip=rng(d.seed^0x22af1271),dust=rng(d.seed^0x02da5411)
  const direction=Math.atan2(d.dz,d.dx)+.16*(path()-.5)
  const grade=(x:number,z:number)=>Math.max(.14,site.soilHeight?.(x,z)??.14)
  const vertex=(x:number,y:number,z:number,f:number,value:number,at:number,base:number)=>{
    p.push(x,y,z);uv.push(x*.177+z*.042,z*.177-x*.042)
    data.push(Math.max(.001,Math.abs(f)),value,at,base-.27)
  }
  function plate(x:number,y:number,z:number,a:number,r:number,at:number,base:number,side:number) {
    const h=chip()*.67+.47,b=chip()*.42+.41,thick=.08+r*(.19+.21*chip())
    const tilt=(.01+chip()*.65)*side,skew=(chip()-.5)*.75,angle=a+skew
    const ca=Math.cos(angle),sa=Math.sin(angle)
    const start=p.length/3,n=chip()<.63?5:4,value=.18+.77*chip()
    for(let k=0;k<n;k++){
      const theta=2*Math.PI*(k+.35*chip())/n
      const u=r*Math.cos(theta)*(.68+chip()*.48),v=r*Math.sin(theta)*b
      const px=x+ca*u+sa*v,pz=z+sa*u-ca*v,py=y+thick*h-v*tilt+u*skew
      vertex(px,py,pz,.53,value+2,at,base)
    }
    for(let k=1;k<n-1;k++)idx.push(start,start+k,start+k+1)
    // A sheared slab leaves an irregular, undercut edge. Neighbouring
    // sides reuse the same foot so no daylight leaks through the seam.
    const toeOffset=(l:number)=>{
      const depth=p[l+1]-Math.min(base-.042,p[l+1]-thick)
      const bias=.085*Math.sin(p[l]*4.32+p[l+2]*3.08)
      const reach=1-Math.min(.41,.24*depth/Math.max(.05,r))+bias
      return [x+(p[l]-x)*reach+sa*side*depth*.16,z+(p[l+2]-z)*reach-ca*side*depth*.16]
    }
    for(let k=0;k<n;k++) {
      const i=(start+k)*3,j=(start+(k+1)%n)*3,a=p.length/3
      // Unroll each exposed face along its actual edge. Top-down UVs on
      // a vertical fracture would sample one texel for its entire depth.
      const len=Math.hypot(p[j]-p[i],p[j+2]-p[i+2])
      for(const l of [i,j]){
        const left=(p[i]+(l===j?len:0))*.328
        const v=(p[l+1]+p[i+2])*.328
        const toe=Math.min(base-.042,p[l+1]-thick)
        vertex(p[l],p[l+1],p[l+2],.34,1+value,at,base)
        uv[uv.length-2]=left;uv[uv.length-1]=v
        const [tx,tz]=toeOffset(l)
        vertex(tx,toe,tz,.16,1+value,at,base)
        uv[uv.length-2]=left;uv[uv.length-1]=v+(toe-p[l+1])*.328
      }
      idx.push(a,a+1,a+2,a+2,a+1,a+3)
    }
  }
  // Small crushed material sits on the actual sloped triangles. Bury the
  // bottom of each shard rather than placing pebbles on an assumed grade.
  function scatter(i:number,j:number,k:number,r:number,at:number,base:number){
    const u=clast(),v=clast()*(1-u),w=1-u-v
    const x=p[3*i]*u+p[3*j]*v+p[3*k]*w,y=p[3*i+1]*u+p[3*j+1]*v+p[3*k+1]*w
    const z=p[3*i+2]*u+p[3*j+2]*v+p[3*k+2]*w
    if(y<base)return
    const n=p.length/3,phase=clast()*6.28
    for(let t=0;t<3;t++){
      const a=phase+2.094*t+.65*clast(),s=r*(.67+.54*clast())
      vertex(x+Math.sin(a)*s,y-r*(.22+.4*clast()),z+Math.cos(a)*s,.18,1.1+.87*clast(),at,base)
    }
    vertex(x+r*(clast()-.5),y+(.15+.7*clast())*r,z+r*(clast()-.5),.4,1.43+.52*clast(),at,base)
    idx.push(n,n+1,n+3,n+1,n+2,n+3,n+2,n,n+3,n,n+2,n+1)
  }
  function run(ax:number,az:number,a:number,length:number,width:number,main:boolean,start:number){
    const c=Math.cos(a),s=Math.sin(a),count=2*Math.ceil(.5*length/(main?2.04:2.39))
    const phase=path()*6.28
    let previous=-1,wander=0
    const forks:{x:number,z:number,a:number,at:number}[]=[]
    for(let i=0;i<=count;i++){
      const f=i/count,dist=f*length,travel=main?Math.abs(dist-length*.5):dist
      const edge=Math.min(1,(main?Math.min(f,1-f):1-f)*7)
      const weight=(main?1-.79*Math.abs(f-.5):1-.57*f)*Math.sqrt(edge)
      const shape=width*weight
      const sway=main?Math.sin((f-.5)*15)*width*.67:0
      wander=wander*.82+(path()-.5)*(main?2.72:1.64)
      const bend=sway+wander*Math.min(1,travel/14)+Math.sin((f-.5)*79)*shape*.13*(main?1:Math.min(1,travel/6))
      const x=ax+dist*c+bend*s,z=az+dist*s-bend*c
      const at=stamp+start+travel/237+path()*.02
      const span=shape*(.53+.19*Math.sin(dist*.24+phase)+.39*path())
      // Always break the strip at the shore. Only connect stations on the
      // same branch, regardless of how many chips or forks went in between.
      if(site.city.waterAt(x,z)||site.city.waterAt(x-s*span,z+c*span)||site.city.waterAt(x+s*span,z-c*span)){
        previous=-1;continue
      }
      const startIndex=p.length/3,peaks=[.67+path()*.79,.55+path()*.74]
      const heave=shape*(.054+.094*path())
      const base=grade(x,z)
      let unfolded=-span
      for(let k=0;k<offsets.length;k++){
        const off=offsets[k]*(.90+.21*path())
        const u=x+off*span*s,v=z-off*span*c,soil=grade(u,v)
        const uplift=mound[k]
        const rise=uplift<0?-.26:.051+heave*uplift*peaks[Number(off>0)]*(.63+.79*path())
        const back=p.length-3
        if(k)unfolded+=Math.hypot(u-p[back],v-p[back+2],soil+rise-p[back+1])
        vertex(u,soil+rise,v,off,path(),at,soil)
        uv[uv.length-2]=dist*.253
        uv[uv.length-1]=unfolded*.253
      }
      if(previous>=0)for(let k=0;k<offsets.length-1;k++){
        const q=previous+k,m=startIndex+k
        idx.push(q,m,q+1,q+1,m,m+1)
        if(span>.85&&clast()<(main?(low?.168:.52):(low?.064:.18))){
          scatter(q,m,q+1,.067+clast()**2*(main?.54:.27),at,base)
        }
      }
      previous=startIndex
      if(main&&i>count*.09&&i<count*.93&&i%Math.ceil(count/7)===0){
        forks.push({x,z,a:a+(forks.length%2?1:-1)*(.43+.69*path()),at:at-stamp})
      }
      if(span<.42)continue
      const hasJet=dust()<(main?.32:.117),jetSeed=dust()*0x7fffffff|0
      if(hasJet&&(!low||(jetSeed&3)===0))vents.push({x,z,y:base,dx:s,dz:-c,at:at+.048,seed:jetSeed,size:shape})
      const pieces=main?(low?1:2):(low?0:Number(chip()>.69))
      for(let k=0;k<pieces;k++){
        const side=chip()<.5?-1:1
        const shoulder=side*(.128+chip()*.515),along=1.46*(chip()-.5)
        const px=x+span*shoulder*s+along*c,pz=z-span*shoulder*c+along*s
        const radius=Math.min(1.51,.26+span*(.044+.213*chip()**2))
        if(site.city.waterAt(px,pz))continue
        const h=base+.052+heave*peaks[Number(side>0)]*.69*(1-Math.min(.98,(Math.abs(shoulder)-.138)*2))
        plate(px,h,pz,a,radius,at+.03,base,side)
      }
    }
    for(const branch of forks){
      run(branch.x,branch.z,branch.a,length*(.067+.106*path()),width*(.25+.33*path()),false,branch.at)
    }
  }
  const half=d.radius*.68,scale=clamp(3.6+4.27*d.strength,3.8,10.5)
  run(d.ox-half*Math.cos(direction),d.oz-half*Math.sin(direction),direction,half*2,scale,true,.045)
  const geo=new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(p,3))
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2))
  geo.setAttribute('rupture',new Float32BufferAttribute(data,4))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return new Fault(geo,vents,site.soilHeight)
}
