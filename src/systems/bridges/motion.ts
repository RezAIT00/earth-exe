import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Hit } from '../../core/types'
import { at, type Axis } from './sites'
import { OUTAGE, type Run } from './model'

const point=new Vector3(),spin=new Quaternion(),mat=new Matrix4()
const tilt=new Vector3()
const uniformScale=new Vector3(1,1,1)
export type Unit='tower'|'span'|'leaf'|'skyway'

/** Geometry remains in one draw until and after a break. Only moving
 * members need a copy of their original positions for replay/reset. */
export class Member {
  runs:Run[]=[]
  x:number
  z:number
  strain=0
  failed=false
  private moving=false
  private touched=false
  private start=0
  private side=1
  private speed=0
  constructor(readonly axis:Axis, readonly station:number,readonly y:number,
    readonly length:number,readonly width:number,readonly kind:Unit) {
    ;[this.x,this.z]=at(axis,station)
  }
  hit(h:Hit,t:number) {
    if(this.failed || h.type==='burn'||h.type==='wave'||h.type==='lightning')return
    const {dx,dz}=this.axis
    const rx=h.x-this.x,rz=h.z-this.z
    const a=Math.max(0,Math.abs(rx*dx+rz*dz)-.5*this.length)
    const b=Math.max(0,Math.abs(rz*dx-rx*dz)-.5*this.width)
    const c=h.type==='quake'||h.type==='tornado'?0:
      this.kind==='tower'?Math.max(0,Math.abs(h.y-this.y)-this.y*.64):Math.abs(h.y-this.y)*.55
    const distance=Math.sqrt(a*a+b*b+c*c)
    if(distance>=h.radius)return
    const energy=h.energy*(1-distance/h.radius)**1.42
    this.strain+=energy*(h.type==='tornado'?.16:h.type==='collapse'?.3:1)
    const limit=this.kind==='tower'?1.73:this.kind==='leaf'?1.35:1.12
    if(this.strain>=limit)this.breakAt(t+distance*.002,h.seed)
  }
  breakAt(time:number,seed:number){
    if(this.failed)return
    this.touched=false
    this.failed=this.moving=true
    this.start=time
    const id=Math.imul(17573,Math.round(this.station*10))^seed
    this.side=(id&8)?1:-1
    this.speed=.82+((id>>>8)&255)*.00125
  }
  update(time:number){
    if(!this.moving || time<this.start)return
    const age=(time-this.start)*this.speed
    const fall=4.905*age*age
    const landing=this.kind==='skyway'?this.y-.832:this.kind==='tower'?this.y+11:this.kind==='leaf'?3.4:this.y+2.3
    const distance=Math.min(landing,fall)
    const u=distance/landing
    const {dx,dz}=this.axis
    const pitch=this.kind==='skyway'?.103:this.kind==='tower'?1.18:this.kind==='leaf'?.13:.32
    tilt.set(-dz+dx*.5,0,dx+dz*.5).normalize()
    spin.setFromAxisAngle(tilt,u*pitch*this.side)
    point.set(-this.x,-this.y,-this.z).applyQuaternion(spin)
    point.x+=this.x-dz*u*this.side*1.36
    point.y+=this.y-distance
    point.z+=this.z+dx*u*this.side*1.36
    mat.compose(point,spin,uniformScale)
    this.apply(mat)
    if(fall>=landing)this.moving=false
  }
  entersWater(time:number){
    if(this.kind==='skyway'||!this.failed||this.touched||time<this.start)return false
    const age=(time-this.start)*this.speed
    const immersion=this.kind==='leaf'?2.12:this.y+1.65
    if(4.905*age*age<immersion)return false
    this.touched=true
    return true
  }
  reset(){
    if(this.failed)this.apply(null)
    this.strain=0;this.failed=false;this.moving=false;this.touched=false
  }
  private apply(matrix:Matrix4|null){
    for(const r of this.runs) {
      const p=r.position.array,n=r.normal.array
      const count=r.end-r.start
      if(!r.backup){
        if(!matrix)continue
        // Disconnect only the failed member. The rest of the span stays lit.
        for(let j=r.start/3;j<r.end/3;j++)r.finish.array[j]|=OUTAGE
        r.finish.needsUpdate=true
        r.backup=new Float32Array(count*2)
        r.backup.set(p.subarray(r.start,r.end))
        r.backup.set(n.subarray(r.start,r.end),count)
      }
      const src=r.backup
      if(matrix){
        const m=matrix.elements
        for(let j=r.start,i=0;j<r.end;j+=3,i+=3){
          const x=src[i],y=src[i+1],z=src[i+2],a=src[count+i],b=src[count+i+1],c=src[count+i+2]
          p[j]=m[0]*x+m[4]*y+m[8]*z+m[12];n[j]=m[0]*a+m[4]*b+m[8]*c
          p[j+1]=m[1]*x+m[5]*y+m[9]*z+m[13];n[j+1]=m[1]*a+m[5]*b+m[9]*c
          p[j+2]=m[2]*x+m[6]*y+m[10]*z+m[14];n[j+2]=m[2]*a+m[6]*b+m[10]*c
        }
      }else{
        p.set(src.subarray(0,count),r.start)
        n.set(src.subarray(count),r.start)
        for(let j=r.start/3;j<r.end/3;j++)r.finish.array[j]&=~OUTAGE
        r.finish.needsUpdate=true
        r.backup=undefined
      }
      r.position.needsUpdate=r.normal.needsUpdate=true
    }
  }
}
