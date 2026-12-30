import { DataTexture, LinearFilter } from 'three'
import { contains, signedArea } from '../../core/city'
import type { Context, Frame, SimEvent, Building } from '../../core/types'
import type { Plant } from '../canopy/sites'
import type { Site } from '../streets/layout'

// Beyond the small PCF frustum a constant shadow value makes whole blocks
// float. Store standing wall height, crown height, leaf opacity and contact
// occlusion on the ground plane. The sun can move across it without baking
// again. The high resolution street field takes over near the viewer.
interface Source {
  x:number; z:number; w:number; d:number; cs:number; sn:number
  top:number; read:()=>number
  tree:boolean; clip?:Building
  first:number; last:number; left:number; right:number
}
const stride = 32
const present = () => true

export function createDistrictField(ctx:Context, low:boolean) {
  const size = low ? 896 : 1792
  const span = ctx.city.map.radius * 2, pitch = span / size
  const cols = size / stride
  const data = new Uint8Array(size * size * 4)
  const texture = new DataTexture(data,size,size)
  texture.name = 'District skylight and leafy occlusion'
  texture.magFilter = texture.minFilter = LinearFilter
  const cells:Source[][] = Array.from({length:cols*cols},()=>[])
  const stamps:Source[] = []
  const dirty = new Set<number>()
  let ready = false, check = true, next = 0

  function register(x:number,z:number,w:number,d:number,yaw:number,read:()=>number,tree:boolean,clip?:Building) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw)
    const rx = Math.abs(cs)*w+Math.abs(sn)*d+(tree?0:3.5)
    const rz = Math.abs(sn)*w+Math.abs(cs)*d+(tree?0:3.5)
    const index = (v:number)=>Math.floor((v+span*.5)/(pitch*stride))
    const left=Math.max(0,index(x-rx)),right=Math.min(cols-1,index(x+rx))
    const first=Math.max(0,index(z-rz)),last=Math.min(cols-1,index(z+rz))
    if(first>last||left>right)return
    const s:Source = {x,z,w,d,sn,cs,read,top:read(),tree,clip,left,right,first,last}
    stamps.push(s)
    for(let j=first;j<=last;j++)for(let i=left;i<=right;i++) {
      const key = j*cols+i
      cells[key].push(s)
      dirty.add(key)
    }
  }

  function collect() {
    for(const b of ctx.city.buildings) {
      if((b.minHeight??0)>3)continue
      const height=()=>{
        if(b.sections[0]?.phase!=='intact')return 0
        for(let k=b.sections.length-1;k>=0;k--)if(b.sections[k].phase==='intact')return b.sections[k].y1
        return 0
      }
      // Avoid shading a recessed courtyard as a solid roof.
      const clip=Math.abs(signedArea(b.outline))<b.w*b.d*.91?b:undefined
      register(b.x,b.z,b.w*.5,b.d*.5,b.yaw,height,false,clip)
    }
    function plant(x:number,z:number,yaw:number,r:number,h:number) {
      const alive=ctx.props?.at(x,z).find(b=>Math.abs(b.x-x)<.001&&Math.abs(b.z-z)<.001&&b.top>2)?.present??present
      register(x,z,Math.max(2,r*1.24),Math.max(2,r*1.09),yaw,()=>alive()?h:0,true)
    }
    const grove:Plant[]=ctx.root.getObjectByName('canopy')?.userData.sites??[]
    const verge:Site[]=ctx.root.getObjectByName('streets')?.userData.sites??[]
    for(const p of grove)plant(p.x,p.z,p.yaw,p.spread,p.height)
    for(const p of verge)if(p.kind==='tree')plant(p.x,p.z,p.yaw,4.13*p.width,10.46*p.height)
  }
  function stamp(s:Source,x0:number,z0:number) {
    const {x,z,w,d,sn,cs,top,tree,clip}=s
    if(top<=0)return
    const rx=tree?Math.max(w,d):Math.abs(w*cs)+Math.abs(d*sn)+3.5
    const rz=tree?rx:Math.abs(w*sn)+Math.abs(d*cs)+3.5
    const a=Math.max(x0,Math.floor((x-rx+span*.5)/pitch))
    const b=Math.min(x0+stride,Math.ceil((x+rx+span*.5)/pitch))
    const c=Math.max(z0,Math.floor((z-rz+span*.5)/pitch))
    const e=Math.min(z0+stride,Math.ceil((z+rz+span*.5)/pitch))
    const iw=1/(w*w), id=1/(d*d), height=Math.min(255,Math.round(top*5))
    for(let j=c;j<e;j++) {
      const dz=(j+.5)*pitch-span*.5-z
      for(let i=a;i<b;i++){
        const dx=(i+.5)*pitch-span*.5-x
        const u=Math.abs(dx*cs-dz*sn), v=Math.abs(dx*sn+dz*cs)
        const k=(j*size+i)*4
        if(tree){
          const rr=u*u*iw+v*v*id
          if(rr>=1)continue
          // The optical path through the outer twigs is much shorter. Soften
          // the projected edge independently of the 3-D branch LOD.
          const t=1-rr
          data[k+1]=Math.max(data[k+1],Math.round(height*(.68+.32*t)))
          data[k+2]=Math.min(255,data[k+2]+Math.floor(223*t*(1.52-.52*t)))
          const feet=Math.max(0,1-(u*u+v*v)*.14)
          data[k+3]=Math.max(data[k+3],Math.floor(215*feet*feet))
        }else{
          const du=Math.max(0,u-w), dv=Math.max(0,v-d)
          const q=du*du+dv*dv
          if(q>12.25||clip&&!contains(x+dx,z+dz,clip.outline))continue
          if(q===0)data[k]=Math.max(data[k],height)
          const f=1-Math.sqrt(q)/3.5
          data[k+3]=Math.max(data[k+3],Math.floor(255*f*f))
        }
      }
    }
  }
  function refresh() {
    // Limit the number of partial uploads during a large blast. Changes to
    // the CPU copy are always local, even when the upload is coalesced.
    const full=!ready||dirty.size>24||(!uploaded&&!texture.updateRanges.length)
    if(full)texture.clearUpdateRanges()
    for(const key of dirty) {
      const x0=(key%cols)*stride, z0=Math.floor(key/cols)*stride
      for(let j=z0;j<z0+stride;j++){
        const p=(j*size+x0)*4
        if(ready)data.fill(0,p,p+stride*4)
        if(!full)texture.addUpdateRange(p,stride*4)
      }
      for(const s of cells[key])stamp(s,x0,z0)
    }
    dirty.clear()
    uploaded=false
    texture.needsUpdate=true
  }
  let uploaded=false
  texture.onUpdate=()=>{uploaded=true}
  return {
    texture, span,
    onEvent(e:SimEvent) {
      if(e.kind==='break'||e.kind==='settle'||e.kind==='hit')check=true
      if(e.kind==='ui'&&e.action==='reset'){check=true;next=0}
    },
    update(frame:Frame) {
      if(!ready){
        collect()
        refresh()
        ready=true
        check=false
        return
      }
      if(!check||frame.realTime<next)return
      check=false
      next=frame.realTime+(low?.3:.16)
      for(const s of stamps) {
        const top=s.read()
        if(s.top===top)continue
        s.top=top
        for(let j=s.first;j<=s.last;j++)for(let i=s.left;i<=s.right;i++)dirty.add(j*cols+i)
      }
      if(dirty.size)refresh()
    },
    dispose() {
      dirty.clear()
      cells.length=stamps.length=0
      texture.dispose()
    },
  }
}
