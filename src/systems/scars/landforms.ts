import { Vector4, type Ray } from 'three'
import type { Context, Disaster, SimEvent, System } from '../../core/types'
import { floorAt, opening } from '../powers/sinkhole/pulse'
import { moundAt } from '../powers/volcano/pulse'

// Keep the four aperture radii on the same simulation clock as the cliff
// meshes. A sinkhole opened through a body of water still has a water surface.
export const apertures = /* glsl */`
  uniform vec4 pitRings[4];
  uniform int pitCount;
  bool pitOpen(vec2 pos,bool dryOnly){
    for(int i=0;i<4;++i){
      if(i>=pitCount)break;
      vec4 p=pitRings[i];
      vec2 delta=pos-p.xy;
      if((!dryOnly||p.w>.5)&&dot(delta,delta)<p.z)return true;
    }
    return false;
  }
`

export function emptyApertures() {
  return {
    pitRings:{value:Array.from({length:4},()=>new Vector4())},
    pitCount:{value:0},
  }
}

function interval(ray:Ray,d:Disaster,radius:number,limit:number) {
  const {origin:o,direction:v}=ray
  const dx=o.x-d.x,dz=o.z-d.z
  const a=v.x*v.x+v.z*v.z,b=v.x*dx+v.z*dz,c=dx*dx+dz*dz-radius*radius
  if(a<1e-12)return c<0?[0,limit]:undefined
  const disc=b*b-a*c
  if(disc<=0)return
  const t=Math.sqrt(disc)
  const near=Math.max(0,(-b-t)/a),far=Math.min(limit,(-b+t)/a)
  if(near<far)return [near,far]
}

export class Landforms implements System {
  private holes:{d:Disaster;dry:boolean}[]=[]
  private vents:Disaster[]=[]
  readonly uniforms=emptyApertures()
  constructor(private readonly city:Pick<Context['city'],'waterAt'>){}
  onEvent(e:SimEvent){
    if(e.kind==='ui'&&e.action==='reset'){this.dispose();return}
    if(e.kind!=='start')return
    const d=e.disaster
    if(d.type==='sinkhole'){
      if(this.holes.length===4)this.holes.shift()
      this.holes.push({d,dry:!this.city.waterAt(d.x,d.z)})
    }
    if(d.type==='volcano'){
      this.vents.push(d)
      this.prune()
    }
  }
  private prune(){
    // All live vents have a visible cone. Three cooled sites persist.
    while(this.vents.length>3&&this.vents[0].age>=this.vents[0].duration)this.vents.shift()
  }
  update(){
    this.prune()
    this.uniforms.pitCount.value=this.holes.length
    for(let i=0;i<this.holes.length;i++){
      const {d,dry}=this.holes[i]
      this.uniforms.pitRings.value[i].set(d.x,d.z,opening(d)**2,Number(dry))
    }
  }
  dispose(){
    this.vents.length=this.holes.length=this.uniforms.pitCount.value=0
  }
  sink(x:number,z:number,dryOnly=false) {
    let y:number|undefined
    for(let i=0;i<this.holes.length;i++){
      const {d,dry}=this.holes[i]
      if(dryOnly&&!dry)continue
      if(Math.abs(x-d.x)>d.radius||Math.abs(z-d.z)>d.radius)continue
      const r2=(x-d.x)**2+(z-d.z)**2
      if(r2<opening(d)**2) {
        const bed=floorAt(d,Math.sqrt(r2))
        if(y===undefined||bed<y)y=bed
      }
    }
    return y
  }
  height(x:number,z:number,base?:number){
    let h=this.sink(x,z)??base
    for(let i=0;i<this.vents.length;i++){
      const y=moundAt(this.vents[i],x,z)
      if(y!==undefined&&(h===undefined||y>h))h=y
    }
    return h
  }
  intercept(ray:Ray,max:number,terrain?:number) {
    if(!this.vents.length&&!this.holes.length)return terrain
    const {origin:o,direction:v}=ray
    if(!(max>0)||!Number.isFinite(o.x+o.y+o.z+v.x+v.y+v.z)||v.lengthSq()<1e-12)return terrain
    if(!Number.isFinite(max))max=1e7
    const ground=v.y<-.00001&&o.y>=0?-o.y/v.y:Infinity
    // When looking through a cut, walk the ray to its first wall or floor
    // intersection, even if it passes beyond the former street elevation.
    let best=terrain??Math.min(max,ground),modified=false
    const start=o.y<0?0:ground
    const obstacle=terrain!==undefined&&terrain<start&&this.sink(o.x+terrain*v.x,o.z+terrain*v.z)===undefined
    if(!obstacle&&start<max){
      // A single line of sight may pass below the lip of a second hole.
      // Follow their union until the ray hits an exposed (not shared) face.
      const crossed=new Set<Disaster>()
      let end=start
      for(let pass=0;pass<this.holes.length;pass++){
        const before=end
        for(const {d,dry} of this.holes){
          if(!dry||crossed.has(d))continue
          const open=opening(d)
          if(open<.001)continue
          const band=interval(ray,d,open,max)
          if(!band||band[0]>end+1e-6||band[1]<=end)continue
          const above=(t:number)=>o.y+v.y*t-floorAt(d,Math.hypot(o.x+v.x*t-d.x,o.z+v.z*t-d.z))
          if(above(end)<-.00001)continue
          crossed.add(d)
          let a=end,b=band[1]
          if(o.y+b*v.y>0)continue
          if(above(b)<0){
            if(v.y<-.00001)b=Math.min(b,(-.65*open-o.y)/v.y)
            for(let i=0;i<23;i++){
              const t=(a+b)*.5
              if(above(t)>0)a=t
              else b=t
            }
          }
          end=b
        }
        if(end===before)break
      }
      if(end>start){best=end;modified=true}
    }
    for(const d of this.vents){
      const band=interval(ray,d,1.18*d.radius,best)
      if(!band||d.age<.1)continue
      let [start,end]=band
      const ceiling=d.radius*1.6
      if(v.y<-.00001)start=Math.max(start,(ceiling-o.y)/v.y)
      if(v.y>.00001)end=Math.min(end,(ceiling-o.y)/v.y)
      if(start>=end)continue
      const buried=(t:number)=>{
        const y=moundAt(d,o.x+t*v.x,o.z+t*v.z)
        return y!==undefined&&o.y+t*v.y<=y
      }
      let last=start
      for(let i=0;i<=64;i++){
        let to=start+(end-start)*i/64
        if(!buried(to)){last=to;continue}
        for(let j=0;j<10;j++){
          const mid=(last+to)*.5
          if(buried(mid))to=mid
          else last=mid
        }
        best=to
        modified=true
        break
      }
    }
    return modified&&best<max?best:terrain
  }
}
