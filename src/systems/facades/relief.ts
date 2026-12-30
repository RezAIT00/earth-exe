import { DynamicDrawUsage, Frustum, InstancedBufferAttribute, Matrix4, Mesh, Quaternion, Sphere, Vector3,
  type InstancedBufferGeometry } from 'three'
import type { Building, Context, Section } from '../../core/types'
import { moduleSize, panelFor, ring } from './geometry'
import { bayCount, hasCondenser, measured } from './layout'
import type { facadeMaterials } from './material'
import { beltKit, condenserKit, corniceKit, landingKit, pierKit, stairKit, windowKit } from './profiles'
import { trimMaterials } from './trimMaterial'
import { towerRelief, type Run } from './towerRelief'

type Materials = ReturnType<typeof trimMaterials>
type Edge = Run & {
  perpendicular2:number; along:number; platform:number; balcony:boolean
}

// Along-wall offset per metre of projection at a shared corner. Clamp
// spikes at acute survey cuts where adjacent profiles would cross over.
function miter(tx:number,tz:number,width:number,dx:number,dz:number){
  const length=Math.hypot(dx,dz)
  const limit=Math.min(1.72,Math.min(length,width)*.72)
  const denom=length+tx*dx+tz*dz
  return denom<.001?0:Math.max(-limit,Math.min(limit,(dz*tx-dx*tz)/denom))
}

function edges(b:Building) {
  const result:Edge[]=[]
  const {level,levels}=moduleSize(b)
  const packed=panelFor(b),layer=Math.floor(packed/16)
  for(let first=0;first<b.sections.length;){
    let end=first+1
    while(end<b.sections.length && b.sections[end].plan===b.sections[first].plan)end++
    const plan=ring(b.sections[first].plan??b.outline)
    const y0=b.sections[first].y0,y1=b.sections[end-1].y1
    for(let i=0;i<plan.length;i++){
      const [x,z]=plan[i], [u,v]=plan[(i+1)%plan.length]
      const width=Math.hypot(u-x,v-z)
      if(width<1.24)continue
      const tx=(u-x)/width,tz=(v-z)/width,columns=bayCount(width,packed)
      const prev=plan[(i+plan.length-1)%plan.length],next=plan[(i+2)%plan.length]
      const left=miter(tx,tz,width,x-prev[0],z-prev[1])
      const right=miter(tx,tz,width,next[0]-u,next[1]-v)
      const eligible=layer!==8 && (b.style===2||b.style===5)
      const balcony=layer!==1 && layer!==3
      // Group two bays. Leave a return at either side and skip long party walls.
      const col=1+((b.seed>>>4)+i*19)%Math.max(1,columns-3)
      const platform=eligible && first===0 && width>7.8 && columns>=3 &&
        (!balcony || (b.seed+i)%3!==0) ? Math.min(columns-1,col+1)*width/columns : 0
      result.push({b,layer,columns,level,levelCount:levels,x,z,tx,tz,width,start:first,end,
                   y0,y1,perpendicular2:0,along:0,platform,balcony,left,right})
    }
    first=end
  }
  return result
}

class Batch {
  mesh:Mesh<InstancedBufferGeometry>
  origin:InstancedBufferAttribute
  axis:InstancedBufferAttribute
  joint?:InstancedBufferAttribute
  fade:InstancedBufferAttribute
  limit:number
  triangles:number
  count=0

  constructor(ctx:Context,materials:Materials,geometry:InstancedBufferGeometry,capacity:number,label:string,
              readonly range:number,full:number) {
    const dynamic=()=>new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage)
    this.origin=dynamic()
    this.axis=dynamic()
    this.triangles=geometry.index!.count/3
    geometry.setAttribute('iOrigin',this.origin)
    geometry.setAttribute('iAxis',this.axis)
    if(label==='band'||label==='coping'||label==='crown'){
      this.joint=new InstancedBufferAttribute(new Float32Array(capacity*2),2).setUsage(DynamicDrawUsage)
      geometry.setAttribute('iJoint',this.joint)
    }else geometry.setAttribute('iJoint',new InstancedBufferAttribute(new Int8Array(capacity*2),2))
    // One range, full-detail ratio and continuous-profile flag per template.
    this.limit=range
    const envelope=new Float32Array([range,full,this.joint?1:0])
    this.fade=new InstancedBufferAttribute(envelope,3,false,capacity).setUsage(DynamicDrawUsage)
    geometry.setAttribute('iFade',this.fade)
    const mesh=this.mesh=new Mesh(geometry,materials.standard)
    mesh.name='Facade detail '+label
    mesh.customDepthMaterial=materials.depth
    mesh.customDistanceMaterial=materials.distance
    // The solid wall and sky must be present behind a fading silhouette.
    // Write the fitting depth before translucent weather, smoke and glass.
    mesh.renderOrder=-500
    mesh.frustumCulled=false
    mesh.castShadow=mesh.receiveShadow=true
    mesh.visible=mesh.matrixAutoUpdate=false
    ctx.root.add(mesh)
  }

  emit(e:Edge,s:Section,u:number,y:number,width:number,height:number) {
    if(this.count>=this.origin.count)return 0
    this.origin.setXYZW(this.count,e.x+u*e.tx,y,e.z+u*e.tz,s.id)
    this.axis.setXYZW(this.count,e.tx,e.tz,width,height)
    this.joint?.setXY(this.count,e.left,e.right)
    this.count++
    return this.triangles
  }

  upload(){
    this.limit=Math.max(0,this.limit)
    this.mesh.geometry.instanceCount=this.count
    this.mesh.visible=this.count>0
    if(this.fade.getX(0)!==this.limit){
      this.fade.setX(0,this.limit)
      this.fade.needsUpdate=true
    }
    if(this.count)for(const a of [this.origin,this.axis,this.joint]){
      if(!a)continue
      a.clearUpdateRanges()
      a.addUpdateRange(0,this.count*a.itemSize)
      a.needsUpdate=true
    }
  }
  dispose(){
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
  }
}

function owner(e:Edge,y:number) {
  const sections=e.b.sections
  for(let i=e.start;i<e.end-1;i++)if(sections[i].y1>y)return sections[i]
  return sections[e.end-1]
}

/** Near-camera pass. The merged surface, intact depth hull and real fracture
 * topology stay independent of the camera. Only eight floats per fitting are
 * streamed on a change of view. All meshes reuse one lit/shadow program set. */
export function relief(ctx:Context,uniforms:ReturnType<typeof facadeMaterials>['uniforms']) {
  const {city,camera}=ctx
  const high=ctx.tier==='high'&&!ctx.mobile, range=high?92:49
  const materials=trimMaterials(uniforms)
  const cache=new WeakMap<Building,Edge[]>()
  function runs(b:Building){
    let sides=cache.get(b)
    if(!sides)cache.set(b,sides=edges(b))
    return sides
  }
  const towers=towerRelief(ctx,materials,runs)
  const list:Batch[]=[]
  // Stop drawing before a cached placement can cross the search boundary.
  // Broad profiles remain legible farther away than individual muntins.
  const outer=range-2,unitRange=high?53:28,ironRange=range*.88
  function batch(geo:InstancedBufferGeometry,n:number,name:string,full=.67,far=outer){
    const b=new Batch(ctx,materials,geo,n,name,Math.floor(far),full)
    list.push(b)
    return b
  }
  const windows=measured.map((_,i)=>batch(windowKit(i),high?1152:312,'surround '+i))
  windows.push(batch(windowKit(8),high?192:72,'shutters'))
  const cornice=batch(corniceKit(false),80,'crown',.77), coping=batch(corniceKit(true),80,'coping',.77)
  const belts=batch(beltKit(),high?264:80,'band',.72)
  const pier=batch(pierKit(),high?196:56,'pilaster')
  const units=batch(condenserKit(),high?52:12,'condenser',.64,unitRange-3)
  const balcony=batch(landingKit(true),high?24:6,'balcony',.7,ironRange-2)
  const landing=batch(landingKit(false),high?32:8,'landing',.7,ironRange-2)
  const stair=[batch(stairKit(false),high?20:5,'stair up',.7,ironRange-2),
               batch(stairKit(true),high?20:5,'stair down',.7,ironRange-2)]
  const last=new Vector3(Infinity,0,0), rotation=new Quaternion()
  const candidates:Edge[]=[],bounds=new Sphere(),frustum=new Frustum(),projection=new Matrix4()
  let lens=0,aspect=0,active=false,probeDistance=0
  const eye=camera.position
  const visible=(e:Edge,u:number,y:number,pad:number)=>{
    bounds.center.set(e.x+u*e.tx,y,e.z+u*e.tz)
    const d2=bounds.center.distanceToSquared(eye)
    if(d2>(range+pad)**2)return false
    probeDistance=Math.sqrt(d2)
    bounds.radius=pad+probeDistance*.135+2
    return frustum.intersectsSphere(bounds)
  }

  function gather(){
    candidates.length=0
    for(const b of city.nearby(eye.x,eye.z,range+6)){
      if(b.landmark||!b.sections.length||b.height<eye.y-range-4||b.height<6.7)continue
      for(const e of runs(b)){
        const dx=eye.x-e.x,dz=eye.z-e.z
        const perp=dx*e.tz-dz*e.tx
        if(perp < -2.6 || perp>range)continue
        e.along=dx*e.tx+dz*e.tz
        const over=Math.max(-e.along,e.along-e.width,0)
        const dh=Math.max(e.y0-eye.y,eye.y-e.y1,0)
        e.perpendicular2=perp*perp
        if(e.perpendicular2+over*over+dh*dh>range*range)continue
        const halfY=(e.y1-e.y0)/2
        if(!visible(e,e.width/2,e.y0+halfY,Math.hypot(e.width/2,halfY)))continue
        candidates.push(e)
      }
    }
  }

  function landings(e:Edge,distance:number) {
    const u=e.platform
    if(u<2.52 || e.width-u<2.52)return
    const {b,level}=e,base=b.sections[0].y0
    const start=Math.max(2,Math.ceil((6.15-base)/level))
    const end=Math.min(e.levelCount,Math.floor((e.y1-base-.36)/level)+1, e.balcony?16:10)
    if(end<=start+1)return
    for(const along of [u-2.24,u,u+2.24]){
      const block=city.at(e.x+e.tx*along+e.tz*1.36,e.z+e.tz*along-e.tx*1.36,base+start*level)
      if(block)return
    }
    const template=e.balcony?balcony:landing
    const floors=end-start
    const first=stair[start%2],second=stair[1-start%2]
    if(template.origin.count-template.count<floors ||
       (!e.balcony&&(first.count+Math.floor(floors/2)>first.origin.count||
                     second.count+Math.floor((floors-1)/2)>second.origin.count))){
      template.limit=Math.min(template.limit,distance-2)
      return
    }
    // The stringers, guardrail returns and platforms form one complete
    // stack. Never truncate a flight when nearing the geometry budget.
    for(let i=start;i<end;i++){
      const y=base+i*level,s=owner(e,y)
      template.emit(e,s,u,y,4.6,level)
      if(!e.balcony&&i+1<end)stair[i%2].emit(e,s,u,y,4.6,level)
    }
  }

  // Order individual bays by distance, rather than filling a whole street
  // wall from its first row. A budget boundary can then fade through the
  // last few metres of fittings, including when a nearer wall takes priority.
  // Each triple is an edge index, floor and column (or a continuous profile).
  const crown=-1,band=-2,platform=-3
  const rings=Array.from({length:range+4},()=>[] as number[])
  function collect(){
    gather()
    for(const ring of rings)ring.length=0
    for(let index=0;index<candidates.length;index++){
      const e=candidates[index]
      const {b,width,layer,columns,level}=e
      const modern=layer===4||layer===6||layer===7
      const wall=e.perpendicular2+Math.max(-e.along,e.along-width,0)**2
      if(e.y1>7 && visible(e,width/2,e.y1,width*.5+1)) {
        const distance=Math.sqrt(wall+(eye.y-e.y1)**2)
        if(distance<=range)rings[Math.floor(distance)].push(index,0,crown)
      }
      if(e.platform){
        const lateral=Math.max(0,Math.abs(e.along-e.platform)-2.3)
        const vertical=Math.max(0,e.y0-eye.y,eye.y-e.y1)
        const distance=Math.sqrt(e.perpendicular2+lateral*lateral+vertical*vertical)
        if(distance<=ironRange)rings[Math.floor(distance)].push(index,0,platform)
      }
      const step=width/columns, base=b.sections[0].y0
      if(step<(layer===8?2.65:1.42))continue
      const [xs,ys]=measured[layer===8?1:layer]
      const low=Math.max(0,Math.floor((Math.max(e.y0,6,eye.y-range)-base)/level))
      const highRow=Math.min(e.levelCount-1,Math.floor((Math.min(e.y1,eye.y+range)-base)/level))
      const first=Math.max(0,Math.floor((e.along-range)/step))
      const end=Math.min(columns,Math.ceil((e.along+range)/step))
      for(let i=low;i<=highRow;i++){
        const y=base+i*level
        if(!modern && layer!==5 && layer!==8 && y>=6.25 && y>e.y0+.37 && y<e.y1-1 &&
           (i===2 || (i>2 && i%(layer===2?2:5)===0)) && visible(e,width/2,y,width*.5)){
          const distance=Math.sqrt(wall+(eye.y-y)**2)
          if(distance<=range)rings[Math.floor(distance)].push(index,i,band)
        }
        const row=ys[i%ys.length]
        const bottom=modern?y:y+row.start*level, h=modern?level:row.size*level
        if(bottom<Math.max(6,e.y0-.001)||bottom+h>e.y1+.001)continue
        for(let j=first;j<end;j++){
          const col=xs[j%xs.length]
          const u=(j+(modern?.5:col.center))*step
          if(visible(e,u,bottom+h*.5,3))
            rings[Math.floor(probeDistance)].push(index,i,j)
        }
      }
    }
  }

  function rebuild(){
    collect()
    let remaining=high?104000:26000
    let windowLimit=range
    for(let d=0;d<rings.length;d++){
      const ring=rings[d]
      for(let k=0;k<ring.length;k+=3){
        const e=candidates[ring[k]],i=ring[k+1],j=ring[k+2]
        const {b,width,layer,level}=e
        const modern=layer===4||layer===6||layer===7
        const y=b.sections[0].y0+i*level
        if(j===platform){landings(e,d);continue}
        if(j===band||j===crown){
          const kit=j===band?belts:modern||layer===8?coping:cornice
          const at=j===crown?e.y1:y
          if(!kit.emit(e,owner(e,at),width*.5,at,width,1))kit.limit=Math.min(kit.limit,d-2)
          continue
        }
        if(d>windowLimit+4)continue
        const kit=windows[layer]
        if(remaining<kit.triangles){
          windowLimit=Math.min(windowLimit,d-4)
          continue
        }
        const [xs,ys]=measured[layer===8?1:layer]
        const row=ys[i%ys.length],col=xs[j%xs.length],step=width/e.columns
        const bottom=modern?y:y+row.start*level,h=modern?level:row.size*level
        const s=owner(e,bottom+h*.5),u=(j+(modern?.5:col.center))*step
        const count=kit.emit(e,s,u,bottom,modern?step:step*col.size,h)
        if(!count){kit.limit=Math.min(kit.limit,d-4);continue}
        remaining-=count
        if(layer===0&&j>0&&y>e.y0-.001&&y+level<e.y1+.001){
          const last=xs[(j-1)%xs.length],gap=1+col.start-last.end
          if(gap*step>.72){
            const used=remaining>=pier.triangles?pier.emit(e,s,(j+col.start-gap*.5)*step,y,.54,level):0
            if(!used)pier.limit=Math.min(pier.limit,d-5)
            remaining-=used
          }
        }
        if(layer===1&&d<unitRange&&hasCondenser(i,j)&&step*col.size>1.02){
          const used=remaining>=units.triangles?units.emit(e,s,u,bottom+.058,Math.min(1,step*col.size*.616),.545):0
          if(!used)units.limit=Math.min(units.limit,d-4)
          remaining-=used
        }
      }
    }
    for(const kit of windows)kit.limit=Math.min(kit.limit,windowLimit)
    units.limit=Math.min(units.limit,windows[1].limit)
    pier.limit=Math.min(pier.limit,windows[0].limit)
    for(const kit of stair)kit.limit=landing.limit
  }

  return {
    update(show:boolean) {
      towers?.update(show)
      if(!show){
        if(active)for(const b of list)b.mesh.visible=false
        active=false
        return
      }
      // Recompute the projected scale even between sparse placement updates.
      // The reference is the normal 48 degree drone lens. Wider views lose
      // the thinnest fitted details earlier without extending the search.
      const focal=camera.projectionMatrix.elements[5]
      const scale=Math.max(.74,Math.min(1,Math.sqrt(focal*Math.tan(Math.PI*24/180))))
      materials.observer.set(eye.x,eye.y,eye.z,scale)
      if(active&&eye.distanceToSquared(last)<1.96&&Math.abs(rotation.dot(camera.quaternion))>.9988&&
          lens===focal&&aspect===camera.aspect)return
      last.copy(eye)
      rotation.copy(camera.quaternion)
      lens=focal
      aspect=camera.aspect
      active=true
      camera.updateMatrixWorld()
      projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(projection)
      for(const b of list){b.count=0;b.limit=b.range}
      rebuild()
      for(const b of list)b.upload()
    },
    dispose(){
      towers?.dispose()
      for(const b of list)b.dispose()
      materials.dispose()
    },
  }
}
