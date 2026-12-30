import * as T from 'three'
import { clamp, rng } from '../../core/math'
import type { Context, Frame, Hit, System } from '../../core/types'
import { layout as streetLayout, type Site } from '../streets/layout'
import { planting, type Plant } from './sites'
import { crown } from './crown'
import { materials } from './materials'
import { petals } from './petals'
import { bed } from './bed'

interface Fall {
  time:number; duration:number; dx:number; dz:number; angle:number; lift:number; travel:number
}
interface Tree {
  p:Plant; color:T.Color; variation:number; stress:number; scorch:number
  gone:boolean; timber?:boolean; fall?:Fall; distance:number; detail:number; size:number; upright:T.Matrix4
}
const ground=.16
const cellSize=64
function damage(tree:Tree,h:Hit,frame:Frame,terrain:Context['groundDamage']){
  const p=tree.p,x=p.x-h.x,z=p.z-h.z
  const d2=x*x+z*z
  if(tree.gone||d2>=h.radius*h.radius||h.type==='shatter'||d2<(h.innerRadius??0)**2)return false
  if(h.type==='sinkhole'&&d2<h.radius*h.radius*.95){tree.gone=true;return true}
  const meteor=h.type==='meteor'&&h.energy>.42
  if((meteor&&d2<h.radius*h.radius*.39||h.type==='atomic'&&d2<(h.reach??h.radius)**2*.45)&&terrain?.(p.x,p.z)!==undefined){
    tree.gone=true
    return true
  }
  const liftForce=h.type==='singularity'||h.type==='tornado'
  const dy=Math.max(0,h.y-p.height)*(liftForce?.16:.7)
  const exposure=1-Math.sqrt(d2+dy*dy)/(h.reach??h.radius)
  if(exposure<=0)return false
  const force=h.energy*exposure
  const old=tree.scorch
  if(meteor||h.type==='burn'||h.type==='lightning'||h.type==='atomic'||h.type==='ignite'||h.type==='laser'||h.type==='volcano')tree.scorch=clamp(old+force*(meteor?1.37:.85),0,1)
  if(tree.fall)return old!==tree.scorch
  const resistance=(p.species===2?.27:.45)*(.77+.39*tree.variation)
  tree.stress+=force*(h.type==='burn'?.27:h.type==='quake'?.65:1)/resistance
  if(tree.stress<1)return old!==tree.scorch
  const rand=rng(p.seed^h.seed)
  let direction=Math.atan2(z,x)
  if(h.type==='wave'&&h.dx!==undefined&&h.dz!==undefined)direction=Math.atan2(h.dz,h.dx)
  if(h.type==='singularity')direction+=Math.PI
  if(h.type==='tornado')direction+=2.1
  direction+=(rand()-.5)*(h.type==='quake'?3.72:.49)
  const launch=liftForce&&force>.49&&!frame.reducedMotion
  tree.fall={time:frame.time,duration:.98+rand()*.48+p.height*.022,
    dx:Math.cos(direction),dz:Math.sin(direction),
    angle:Math.atan2(p.height*.59,p.spread*.83),lift:launch?1.4+rand()*4.62:0,
    travel:launch?4.5+rand()*11.4:.041}
  return true
}

function pose(t:Tree,now:number,terrain:Context['groundDamage'],out:T.Matrix4,axis:T.Vector3,turn:T.Matrix4){
  const {p,fall}=t
  out.copy(t.upright)
  if(!fall)return 0
  const elapsed=clamp((now-fall.time)/fall.duration,0,1.31)
  const f=Math.min(1,elapsed),settle=(elapsed-f)/.31
  const bounce=4*settle*(1-settle)
  const rotation=fall.angle*(f*(.14+.86*f)-.057*bounce)
  const x=p.x+fall.travel*fall.dx*f,z=p.z+fall.travel*fall.dz*f
  out.premultiply(turn.makeRotationAxis(axis.set(fall.dz,0,-fall.dx),rotation))
  const height=(terrain?.(x,z)??ground)+.22*f*p.spread/5.83+fall.lift*(4*f*(1-f)+.13*bounce)
  out.setPosition(x,height,z)
  return f
}

export default function create(ctx:Context):System {
  if(ctx.city.map.id!=='evanston')return {dispose(){}}
  const streetSites=ctx.root.getObjectByName('streets')?.userData.sites as Site[]|undefined
  const sites=planting(ctx.city,streetSites??streetLayout(ctx.city),ctx.props)
  const group=new T.Group()
  group.name='canopy'
  group.userData.sites=sites
  ctx.root.add(group)
  const low=ctx.mobile||ctx.tier==='low'
  const mats=materials(low,ctx.scannedTrees),fallingPetals=petals(mats.air)
  const batches:T.InstancedMesh[]=[]
  const make=(name:string,geo:T.BufferGeometry,limit:number,mat:T.Material,caster=false)=>{
    const mesh=new T.InstancedMesh(geo,mat,limit)
    mesh.name='canopy/'+name
    mesh.frustumCulled=false;mesh.castShadow=caster;mesh.receiveShadow=true
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    if(mat===mats.green){
      mesh.customDepthMaterial=mats.depth
      mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(limit*3),3).setUsage(T.DynamicDrawUsage)
      geo.setAttribute('growth',new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage))
    }
    mesh.count=0
    group.add(mesh)
    batches.push(mesh)
    return mesh
  }
  const budget=low?[2,7,24,119]:[4,16,65,324]
  const model=(name:string,level:0|1|2|3,broad=false,cherry=false)=>
    make(name,crown(level,cherry,broad),budget[level],mats.green,level<3||!low)
  const hero=ctx.scannedTrees?[]:[model('mature',0),model('oak',0,true),model('blossom',0,true,true)]
  const near=ctx.scannedTrees?[]:[model('near',1),model('spreading',1,true)]
  const mid=ctx.scannedTrees?[]:[model('middle',2),model('broad',2,true)]
  const far=ctx.scannedTrees?undefined:model('distant',3)
  const outerLimit=low?1760:4640
  const horizon=ctx.scannedTrees?undefined:make('horizon',crown(4),outerLimit,mats.green,!low)
  const contact=make('root shade',new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),low?48:142,mats.contact)
  const shed=make('petals',fallingPetals.geometry,low?2:7,fallingPetals.material)
  const grass=bed(mats.mulch,low)
  const beds=make('tree well',grass.geometry,low?4:12,grass.material)
  let disposed=false
  const cells=new Map<number,Tree[]>(),trees:Tree[]=[]
  for(const p of sites){
    const rand=rng(p.seed^69219),variation=rand()
    const color=p.species===2?
      new T.Color().setRGB(.93+.2*rand(),.75+.38*rand(),.85+.27*rand()):
      p.species===0?new T.Color().setRGB(.36+.4*rand(),.48+.32*rand(),.54+.42*rand()):
      new T.Color().setRGB(.58+.43*rand(),.61+.29*rand(),.48+.48*rand())
    const width=p.spread/5.83
    const upright=new T.Matrix4().makeRotationY(p.yaw)
      .scale(new T.Vector3(width*(.81+.22*rand()),p.height/12.9,width*(.86+.18*rand()))).setPosition(p.x,ground,p.z)
    const size=clamp((p.height*.56+p.spread)/17,.71,1.29)
    const t:Tree={p,variation,color,stress:0,scorch:0,gone:false,distance:0,detail:0,size,upright}
    trees.push(t)
    const r=(p.species===2?.34:.405)*p.spread/5.83
    ctx.props?.put(p.x,p.z,p.yaw,r,r,Math.min(3.7,.56*p.height),()=>!disposed&&!t.gone&&!t.fall)
    const key=Math.floor(p.x/cellSize)*65536+Math.floor(p.z/cellSize)
    let bin=cells.get(key)
    if(!bin){bin=[];cells.set(key,bin)}
    bin.push(t)
  }
  const previous=new T.Vector3(),heading=new T.Quaternion(),frustum=new T.Frustum()
  const matrix=new T.Matrix4(),turn=new T.Matrix4(),axis=new T.Vector3(),sphere=new T.Sphere()
  const active:Tree[]=[]
  const distant=Array.from({length:96},()=>[] as Tree[])
  let dirty=true,lastTime=-1,animatedUntil=-1,aspect=0,fov=0

  let field=ctx.treeField
  function refresh(now:number){
    const c=ctx.camera
    c.updateWorldMatrix(true,false)
    previous.copy(c.position);heading.copy(c.quaternion)
    aspect=c.aspect;fov=c.fov
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
    active.length=0
    for(const bin of distant)bin.length=0
    const range=Math.min(2850,(low?327:604)+Math.max(c.position.y,0)*4.9)
    const binScale=distant.length/(range*1.33)
    const scale=low?.71:1
    const lens=clamp(Math.tan(fov*Math.PI/360)/.445,.68,1.36)
    for(const t of trees){
      if(t.gone)continue
      const p=t.p
      sphere.center.set(p.x,ground+p.height*.52,p.z)
      const d2=sphere.center.distanceToSquared(previous)
      if(d2>range*range)continue
      t.distance=Math.sqrt(d2)
      sphere.radius=p.height*.75+(t.fall?21:2)+t.distance*.064
      if(t.distance>18&&!frustum.intersectsSphere(sphere))continue
      // Prioritize apparent size. A large leader above a roof remains
      // visible from much further away than a small flowering tree.
      t.detail=t.distance*lens/(t.size*scale)
      if(t.detail<=405)active.push(t)
      else distant[Math.floor(t.distance*(.37+.95*t.variation)*binScale)].push(t)
    }
    active.sort((a,b)=>a.detail-b.detail)
    const limit=active.length+outerLimit
    for(const bin of distant){
      for(const t of bin)active.push(t)
      if(active.length>=limit)break
    }
    ctx.treeField?.restart('grove')
    for(const b of batches)b.count=0
    let closeCount=0,nearCount=0,midCount=0
    for(const t of active){
      const p=t.p,bloom=p.species===2,broad=p.species===0?0:1
      if(t.timber)continue
      if(!t.fall&&ctx.treeField?.use(p,t.distance,t.scorch)||!far||!horizon){
        // Keep local contact shadows, flowers and ironwork when the survey
        // supplies just the visible trunk and canopy.
        dress(t,p,bloom,t.distance/scale)
        continue
      }
      const d=t.distance/scale
      let b:T.InstancedMesh
      // Preserve fine wood at street level on both tiers. Scale only the
      // outer levels back on small screens. Close views remain capped.
      if((t.distance<20||t.detail<24)&&closeCount<budget[0]){b=hero[p.species];closeCount++}
      else if((t.distance<70||t.detail<74)&&nearCount<budget[1]){b=near[broad];nearCount++}
      else if(t.detail<173&&midCount<budget[2]){b=mid[broad];midCount++}
      else if(t.detail<=405&&far.count<budget[3])b=far
      else if(horizon.count<horizon.instanceMatrix.count)b=horizon
      else break
      const progress=pose(t,now,ctx.groundDamage,matrix,axis,turn)
      const i=b.count++
      b.setMatrixAt(i,matrix);b.setColorAt(i,t.color)
      // Integer part selects the scan, fractional part raises the first
      // scaffold where that tree overhangs an adjoining low roof.
      b.geometry.getAttribute('growth').setXYZW(i,p.species+p.lift,t.variation,t.scorch,progress)
      dress(t,p,bloom,d)
    }
    function dress(t:Tree,p:Plant,bloom:boolean,d:number){
      const verge=p.zone==='verge'
      if(p.bedYaw!==undefined&&d<57&&beds.count<beds.instanceMatrix.count)
        beds.setMatrixAt(beds.count++,matrix.makeRotationY(p.bedYaw).setPosition(p.x,ground+.004,p.z))
      if(t.fall)return
      if(d<143&&contact.count<contact.instanceMatrix.count){
        const width=Math.min(p.spread*1.29,verge?1.76:6.9)
        contact.setMatrixAt(contact.count++,matrix.makeScale(width,1,width).setPosition(p.x,verge?.186:.178,p.z))
      }
      if(bloom&&d<40&&shed.count<shed.instanceMatrix.count&&t.scorch<.4)
        shed.setMatrixAt(shed.count++,matrix.makeRotationY(p.yaw).setPosition(p.x,ground,p.z))
    }
    for(const b of batches){
      b.visible=b.count>0
      if(!b.visible)continue
      for(const a of [b.instanceMatrix,b.instanceColor,b.geometry.getAttribute('growth') as T.InstancedBufferAttribute]){
        if(!a)continue
        a.clearUpdateRanges();a.addUpdateRange(0,a.itemSize*b.count);a.needsUpdate=true
      }
    }
    dirty=false;lastTime=now
  }
  function update(frame:Frame){
    group.visible=frame.mode!=='globe'
    if(!group.visible)return
    const c=ctx.camera,wet=frame.storm??0,wind=frame.reducedMotion?.11:1
    const speed=wind*(1+.38*wet)
    mats.air.value.set(frame.wind.x*speed,frame.wind.y*speed,frame.time,wet)
    mats.solar.value=frame.daylight
    mats.funnel.value.w=0
    for(const d of frame.disasters)if(d.type==='tornado'){
      const f=clamp(Math.min(d.age,d.duration-d.age),0,1)
      mats.funnel.value.set(d.x,d.z,1.42*d.radius,f*d.strength*wind);break
    }
    if(field!==ctx.treeField){field=ctx.treeField;dirty=true}
    if(dirty||lastTime<animatedUntil&&frame.time!==lastTime||previous.distanceToSquared(c.position)>Math.max(2.2,c.position.y*.015)**2||
       1-Math.abs(heading.dot(c.quaternion))>.00026||aspect!==c.aspect||Math.abs(fov-c.fov)>.52)refresh(frame.time)
  }
  update(ctx.frame)
  return {
    update,
    onEvent(e){
      if(e.kind==='ui'&&e.action==='reset'){
        for(const t of trees){t.stress=t.scorch=0;t.gone=false;t.timber=false;t.fall=undefined}
        dirty=true;animatedUntil=-1
      }
      if(e.kind!=='hit')return
      const h=e.hit,r=h.radius
      if(!(r>0)||!(h.energy>0)||!Number.isFinite(h.x+h.y+h.z+r+h.energy))return
      const limit=Math.ceil(ctx.city.map.radius/cellSize)+1
      const cell=(v:number)=>clamp(Math.floor(v/cellSize),-limit,limit)
      for(let i=cell(h.x-r);i<=cell(h.x+r);i++)for(let j=cell(h.z-r);j<=cell(h.z+r);j++){
        const list=cells.get(i*65536+j)
        if(!list)continue
        for(const t of list)if(damage(t,h,ctx.frame,ctx.groundDamage)){
          dirty=true
          if(t.gone){ctx.treeField?.remove?.(t.p);continue}
          ctx.treeField?.scorch?.(t.p,t.scorch)
          if(t.fall&&!t.timber){
            const until=t.fall.time+t.fall.duration*1.31
            t.timber=!!ctx.treeField?.move?.(t.p,t.scorch,until,(out,time)=>pose(t,time,ctx.groundDamage,out,axis,turn))
            if(!t.timber)animatedUntil=Math.max(animatedUntil,until)
          }
        }
      }
    },
    dispose(){
      disposed=true
      group.removeFromParent();group.clear()
      for(const b of batches){b.dispose();b.geometry.dispose()}
      mats.dispose();fallingPetals.material.dispose();grass.material.dispose()
      cells.clear();trees.length=active.length=0
    }
  }
}
