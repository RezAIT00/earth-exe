import {BoxGeometry,Color,DynamicDrawUsage,Group,InstancedMesh,Matrix4,MeshStandardMaterial,Vector3} from 'three'
import type {Section, XZ} from '../../core/types'
import {clamp,rng} from '../../core/math'

// Apertures are measured at the shared floor, not inferred from total damage.
// When a tower leans as a unit, cladding at the joined floors stays attached.
export function separation(s:Section,other:Section|undefined,x:number,y:number,z:number) {
  if(!other||s.phase==='gone'||s.phase==='intact'&&other.phase==='intact')return 0
  if(other.phase==='gone')return 1
  const a=s.matrix.elements,b=other.matrix.elements
  let dist2=0,twist=0
  for(let i=0;i<3;i++){
    const u=a[i]-b[i],v=a[4+i]-b[4+i],w=a[8+i]-b[8+i]
    const shift=x*u+y*v+z*w+a[12+i]-b[12+i]
    dist2+=shift*shift
    twist+=u*u+w*w
  }
  const t=clamp((Math.sqrt(dist2+121*twist)-.068)*.53,0,1)
  return t*t*(3-2*t)
}

export interface Joint {
  ring:XZ[]
  bottom:Section
  top:Section
  seed:number
  open:number
  ribs?:Member[]
}
interface Member {base:Matrix4; colour:Color; sign:number}

// The cut contour is taken directly from each landmark loft. Members live in
// that building's rest space and are carried by the two distinct slab matrices.
function makeMembers(j:Joint,low:boolean){
  const members:Member[]=[],rand=rng(j.seed)
  const ring=j.ring,n=ring.length
  let x=0,z=0
  for(const p of ring){x+=p[0]/n;z+=p[1]/n}
  const y=j.bottom.y1
  function member(a:Vector3,b:Vector3,w:number,h:number,tone:number,sign:number){
    const forward=b.clone().sub(a)
    const length=forward.length()
    if(length<.05)return
    forward.multiplyScalar(1/length)
    const side=new Vector3(-forward.z,0,forward.x)
    if(side.lengthSq()<1e-6)side.set(1,0,0)
    else side.normalize()
    const vertical=new Vector3().crossVectors(forward,side)
    const base=new Matrix4().makeBasis(side.multiplyScalar(w),vertical.multiplyScalar(h),forward.multiplyScalar(length))
    base.setPosition(a.clone().lerp(b,.5))
    const rust=rand()
    const colour=new Color(tone*(1.06+.26*rust),tone*(.95-.12*rust),tone*(.87-.24*rust))
    members.push({base,colour,sign})
  }
  const size=ring.reduce((d,p)=>Math.max(d,Math.hypot(p[0]-x,p[1]-z)),1)
  const step=low?14:9
  let alongX=1,alongZ=0,longest=0
  for(let i=0;i<n;i++){
    const a=ring[i],b=ring[(i+1)%n]
    const dx=b[0]-a[0],dz=b[1]-a[1],span=Math.hypot(dx,dz)
    if(span>longest){alongX=dx/span;alongZ=dz/span;longest=span}
  }
  // Clip parallel beams to this level's actual plan. Midpoint members
  // break, buckle or pull out of the edge, especially on cantilevered bays.
  function joists(dx:number,dz:number,cy:number,sign:number,pitch:number,deep:boolean){
    const project=(p:XZ)=>(p[1]-z)*dx-(p[0]-x)*dz
    const tangent=(p:XZ)=>(p[0]-x)*dx+(p[1]-z)*dz
    for(let off=-size+pitch*.37;off<size-.4;off+=pitch) {
      const cross:number[]=[]
      for(let i=0;i<n;i++){
        const a=ring[i],b=ring[(i+1)%n],u=project(a),v=project(b)
        if((u>off)===(v>off))continue
        cross.push(tangent(a)+(tangent(b)-tangent(a))*(off-u)/(v-u))
      }
      cross.sort((a,b)=>a-b)
      for(let c=1;c<cross.length;c+=2) {
        const lo=cross[c-1],hi=cross[c],len=hi-lo
        if(len<2.5||rand()<.18)continue
        const f=(q:number,drop=0,slip=0)=>new Vector3(x+(lo+len*q)*dx-(off+slip)*dz,cy+sign*drop,z+(lo+len*q)*dz+(off+slip)*dx)
        const broken=rand()>.51
        const mid=.26+rand()*.44,w=deep?.59:.235,h=deep?.48:.32
        const tint=deep?.16+.129*rand():.046+.051*rand()
        if(broken){
          member(f(.024),f(mid,.39+1.62*rand(),.9-rand()*1.8),w,h,tint,sign)
          if(rand()>.24)member(f(Math.min(.92,mid+.04+rand()*.19),rand()*.61),f(.989),w,h,tint,sign)
        }else member(f(.011),f(.98,.26*rand()),w,h,tint,sign)
      }
    }
  }
  // Concrete cores and tee girders span the actual exposed floor plate.
  for(const sign of [1,-1]) {
    const cy=y+sign*.16
    joists(alongX,alongZ,cy,sign,low?12:7.1,true)
    joists(-alongZ,alongX,cy+.29*sign,sign,low?11.5:5.3,false)
    let distance=0
    for(let i=0;i<n;i++){
      const a=ring[i],b=ring[(i+1)%n]
      const ax=(a[0]-x)*.962+x,az=(a[1]-z)*.962+z
      const bx=(b[0]-x)*.962+x,bz=(b[1]-z)*.962+z
      const len=Math.hypot(bx-ax,bz-az)
      if(len<.035)continue
      const dx=(bx-ax)/len,dz=(bz-az)/len
      if(len>7&&rand()<.83)member(new Vector3(ax,cy,az),new Vector3(bx,cy+sign*rand()*.19,bz),.54,.47,.215,sign)
      for(;distance<len;distance+=step*(.79+.37*rand())){
        const u=ax+dx*distance,v=az+dz*distance
        const p=new Vector3(u,y-sign*.44,v)
        const bend=rand()-.5,exposed=.35+rand()**2*Math.min(4.4,size*.22)
        const end=new Vector3(u+dx*bend*1.88,cy+sign*exposed,v+dz*bend*1.88)
        const metal=rand()>.49
        const width=(metal?.21:.45)+rand()*.28
        member(p,end,width,width*.8,metal?.092:.274,sign)
        if(!low&&rand()>.46){
          const wire=end.clone().add(new Vector3(dx*.18,0,dz*.18))
          member(wire,new Vector3(wire.x+dx*bend*3.22,wire.y+sign*(rand()+.67),wire.z+dz*bend*3.22),.067,.056,.127,sign)
        }
        if(rand()>.47){
          const shift=1.1+rand()*2.2
          const inside=(1.35+rand()*3.4)/size
          member(p,new Vector3(u+dx*shift+(x-u)*inside,cy+sign*(.5+1.94*rand()),v+dz*shift+(z-v)*inside),.29+rand()*.78,.23+rand()*.21,.13+.19*rand(),sign)
        }
      }
      distance-=len
    }
  }
  return members
}

// One bounded draw for all landmarks. There is no allocation during normal
// play and no collision proxy for the light ornamental fragments.
export function createGirderBatch(root:Group,low:boolean){
  const capacity=low?1230:3340
  let batch:InstancedMesh<BoxGeometry,MeshStandardMaterial>|undefined
  let count=0
  const t=new Matrix4(),vertical=new Matrix4(),transform=new Matrix4()
  function ensure(){
    if(batch)return batch
    const geometry=new BoxGeometry()
    const material=new MeshStandardMaterial({roughness:.84,metalness:.16})
    batch=new InstancedMesh(geometry,material,capacity)
    batch.name='Exposed frame / severed landmark girders'
    batch.count=0
    batch.frustumCulled=false
    batch.instanceMatrix.setUsage(DynamicDrawUsage)
    batch.castShadow=batch.receiveShadow=true
    root.add(batch)
    return batch
  }
  function append(j:Joint){
    if(j.open<.015||count>=capacity)return
    const mesh=ensure()
    const members=j.ribs??(j.ribs=makeMembers(j,low))
    const y=j.bottom.y1
    // Extrude out of the new gap only. An internal web cannot poke through
    // the adjacent slab while the two sections are still in contact.
    vertical.makeScale(1,j.open,1).setPosition(0,(1-j.open)*y,0)
    for(const m of members){
      const s=m.sign>0?j.bottom:j.top
      if(s.phase==='gone')continue
      t.multiplyMatrices(vertical,m.base)
      transform.multiplyMatrices(s.matrix,t)
      mesh.setMatrixAt(count,transform)
      mesh.setColorAt(count,m.colour)
      if(++count===capacity)return
    }
  }
  return {
    update(towers:ReadonlyArray<{joints:Joint[]}>){
      count=0
      for(const tower of towers)for(const j of tower.joints)if(j.open>.0)append(j)
      if(!batch)return
      batch.count=count
      batch.visible=count>0
      if(count){
        for(const buffer of [batch.instanceMatrix,batch.instanceColor!]){
          buffer.clearUpdateRanges()
          buffer.addUpdateRange(0,count*buffer.itemSize)
          buffer.needsUpdate=true
        }
      }
    },
    dispose(){
      if(!batch)return
      batch.removeFromParent()
      batch.geometry.dispose()
      batch.material.dispose()
      batch.dispose()
      batch=undefined
    }
  }
}
