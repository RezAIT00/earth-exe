import {Box3,DynamicDrawUsage,Frustum,Matrix4,Vector2,Vector3,type BufferGeometry,type PerspectiveCamera} from 'three'
import type {Context} from '../../core/types'
import type {Home,Level} from './contract'

type Indices=Uint16Array|Uint32Array
export interface Parcel {home:Home; start:number; end:number; box:Box3; visible:boolean}

export function parcel(h:Home,start:number,end:number):Parcel{
  const c=Math.abs(Math.cos(h.yaw)),s=Math.abs(Math.sin(h.yaw))
  const halfW=h.w*.5+1.6, halfD=h.d*.5+Math.max(1.6,h.porchDepth+1.23)
  const x=c*halfW+s*halfD,z=s*halfW+c*halfD
  return {home:h,start,end,visible:true,
    box:new Box3(new Vector3(h.x-x,-1,h.z-z),new Vector3(h.x+x,h.ridge+2.6,h.z+z))}
}

// The wall and roof silhouettes are permanent. The two additive passes
// contain short ledges and hardware. The cell behind the eye still exists
// for shadows and for nearby street reflections.
export class DetailView{
  frustum=new Frustum()
  private clip=new Matrix4()
  private size=new Vector2()
  private sun=new Vector3()
  private reach=[Infinity,155,57]
  private sweep=new Box3()
  private cast=new Box3()
  update({renderer,camera,frame}:Pick<Context,'renderer'|'camera'|'frame'>){
    camera.updateWorldMatrix(true,false)
    this.frustum.setFromProjectionMatrix(this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(const plane of this.frustum.planes)plane.constant+=2
    const pp=renderer.getDrawingBufferSize(this.size).y*camera.projectionMatrix.elements[5]*.5
    this.reach[1]=Math.max(64,pp*.194)
    this.reach[2]=Math.max(24,pp*.061)
    this.sun.copy(frame.sun).multiplyScalar(-Math.min(4,1/Math.max(.2,frame.sun.y)))
  }
  visible(o:Parcel,level:Level,camera:PerspectiveCamera){
    if(o.home.b.integrity<1||o.home.b.collapsed)return true
    const distance=o.box.distanceToPoint(camera.position)
    if(distance<18)return true
    if(distance>this.reach[level]+(o.visible?3:0))return false
    if(this.frustum.intersectsBox(o.box))return true
    if(level===2&&distance>32)return false
    const h=o.box.max.y
    const b=this.cast.copy(o.box)
    b.min.addScaledVector(this.sun,h);b.max.addScaledVector(this.sun,h)
    return this.frustum.intersectsBox(this.sweep.copy(o.box).union(b))
  }
}

export function trimVisibility(g:BufferGeometry,lots:Parcel[],level:Level){
  const attr=g.index!,target=attr.array as Indices,source=target.slice()
  attr.setUsage(DynamicDrawUsage)
  return (view:DetailView,camera:PerspectiveCamera)=>{
    let changed=false
    for(const o of lots){
      const visible=view.visible(o,level,camera)
      if(visible!==o.visible){o.visible=visible;changed=true}
    }
    if(!changed)return
    let used=0
    for(const lot of lots)if(lot.visible){
      target.set(source.subarray(lot.start,lot.end),used)
      used+=lot.end-lot.start
    }
    g.setDrawRange(0,used)
    if(used){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,used)
      attr.needsUpdate=true
    }
  }
}
