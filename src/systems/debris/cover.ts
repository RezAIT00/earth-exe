import {
  Box3, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh,
  Quaternion, Ray, Vector3, type BufferGeometry, type Group, type Material,
} from 'three'
import { rayPrism } from '../../core/city'
import { clamp, rng } from '../../core/math'
import type { Building, Context, Section } from '../../core/types'
import { type Batch, type Shadows, configure, upload } from './batch'
import type { Pavement } from './physics'
import { apron, bank, cascade, gravel, joists, tangle } from './wreckage'

const up = new Vector3(0,1,0)
const matrix = new Matrix4(), turn = new Quaternion(), tilt = new Quaternion()
const axis = new Vector3(), p = new Vector3(), size = new Vector3(), tint = new Color()
const tone = [0xe0edef,0xffeed9,0xf1c1a7,0xe5e4df,0xc9d3db,0xf2d7c1,0xedd1be]
export const slopeLimit=(low:boolean)=>low?11:27

// A single batch per prototype. Change the selected instances only on a
// landing, support change or significant camera movement.
class Layer {
  mesh:InstancedMesh
  private pose?:Mesh
  private bounds=new Box3()
  private radius:number
  private pad=0
  constructor(root:Group, name:string, geometry:BufferGeometry, mat:Material, private capacity:number) {
    geometry.name='debris/'+name
    this.mesh=new InstancedMesh(geometry,mat,capacity)
    if(geometry.morphAttributes.position){
      this.pose=new Mesh(geometry,mat)
      // Three sizes the weights texture from mesh.count on first use.
      // Allocate it here, before configure() resets the draw count.
      this.mesh.setMorphAt(0,this.pose)
    }
    this.mesh.instanceColor=new InstancedBufferAttribute(new Float32Array(3*capacity),3).setUsage(DynamicDrawUsage)
    this.mesh.receiveShadow=true
    this.mesh.castShadow=name==='strata'||name==='apron'||name==='cascade'
    configure(root,this.mesh)
    const b=geometry.boundingSphere!
    this.radius=b.center.length()+b.radius
  }
  reset() {
    this.mesh.count=0
    this.pad=0
    this.bounds.makeEmpty()
  }
  get full() { return this.mesh.count >= this.capacity }
  put(m:Matrix4, c:Color,fold=0) {
    if(this.full) return
    const slot=this.mesh.count++
    this.mesh.setMatrixAt(slot,m)
    this.mesh.setColorAt(slot,c)
    if(this.pose){
      this.pose.morphTargetInfluences![0]=fold
      this.mesh.setMorphAt(slot,this.pose)
    }
    this.bounds.expandByPoint(p.setFromMatrixPosition(m))
    this.pad=Math.max(this.pad,this.radius*m.getMaxScaleOnAxis())
  }
  flush() {
    if(!this.mesh.count) return
    this.bounds.getBoundingSphere(this.mesh.boundingSphere!)
    this.mesh.boundingSphere!.radius+=this.pad
    this.mesh.frustumCulled=true
    upload(this.mesh.instanceMatrix,0,this.mesh.count)
    upload(this.mesh.instanceColor!,0,this.mesh.count)
    if(this.mesh.morphTexture)this.mesh.morphTexture.needsUpdate=true
  }
  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.dispose()
  }
}

class Site {
  section?:Section
  revision=0
  x=0; y=0; z=0
  slopeX=0; slopeZ=0
  yaw=0
  width=0; height=0; depth=0
  color=new Color()
  variant=0
  timber=false
  edge=0; outward=0
  zone=0
  block=0
  distance=0
  score=0
}

class Patch {
  bank!:Site
  x=0; z=0; yaw=0
  index=0
  score=0
}

const compare=(a:Site|Patch,b:Site|Patch)=>a.score-b.score

// Scatter in the *projected* resting prism. Its uppermost face can be a
// side wall, a roof or even the underside of a storey. Inverse-transform an
// unnormalised vertical ray so its parameter remains a world-space distance.
export class Cover {
  private strata:Layer
  private foot:Layer
  private spill:Layer
  private detail:Layer[]
  private chips:Layer
  private layers:Layer[]
  private inverse = new Matrix4()
  private ray = new Ray()
  private sites:Site[]
  private revision:Uint32Array
  private visible:Site[]=[]
  private slopes:Site[]=[]
  private top=new Map<number,Site>()
  private coverage=new Map<number,Site>()
  private supports=new Set<number>()
  private apronCells=new Set<number>()
  private candidates:Patch[]
  private patches:Patch[]=[]
  private cursor=0
  private count=0
  private dirty=false
  private next=0
  private looseRevision=0
  private eye=new Vector3()
  private forward=new Vector3()
  private loose:Batch[]
  private readonly houses:boolean

  constructor(private ctx:Context, root:Group, private ground:Pavement, mat:Material, private low:boolean,
    loose: Batch[], private shadows:Shadows) {
    this.loose=loose
    this.houses=ctx.city.map.id==='evanston'
    this.revision=new Uint32Array(ctx.city.sections.length)
    this.sites=Array.from({length:low?1024:4096},()=>new Site())
    this.candidates=Array.from({length:low?160:432},()=>new Patch())
    this.strata=new Layer(root,'strata',bank(low),mat,low?74:196)
    this.foot=new Layer(root,'apron',apron(low),mat,low?52:109)
    this.spill=new Layer(root,'cascade',cascade(low),mat,low?28:82)
    this.detail=Array.from({length:4},(_,i)=>this.houses&&i>=2
      ?new Layer(root,'salvage-'+i,joists(i-2,low),mat,low?7:21)
      :new Layer(root,'salvage-'+i,tangle(i,low),mat,low?3:10))
    this.chips=new Layer(root,'spall',gravel(low),mat,low?64:168)
    this.layers=[this.strata,this.foot,this.spill,...this.detail,this.chips]
  }

  invalidate() { this.dirty=true }
  release(s:Section) {
    this.revision[s.id]++
    this.dirty=true
  }

  private elevation(x:number,z:number, b:Building,s:Section) {
    const ray=this.ray
    ray.origin.set(x,2048,z).applyMatrix4(this.inverse)
    const hit=rayPrism(ray,s.plan??b.outline,s.y0,s.y1,Infinity)
    return hit===Infinity ? -Infinity : 2048-hit
  }

  private current(a:Site) {
    return a.section?.phase==='settled' && a.revision===this.revision[a.section.id]
  }

  // Give the highest surviving sample of each wider area a second chance
  // when the ring wraps. A late tower dropping many overlapping floors
  // should not erase the opposite side of the street. Limit the search
  // even when every slot belongs to a different area.
  private acquire(x:number,y:number,z:number) {
    let item=this.sites[this.cursor]
    for(let i=0;i<8;i++){
      item=this.sites[this.cursor]
      this.cursor=(this.cursor+1)%this.sites.length
      if(!this.current(item)||this.coverage.get(item.block)!==item)break
    }
    this.count=Math.min(this.count+1,this.sites.length)
    if(this.coverage.get(item.block)===item)this.coverage.delete(item.block)
    const pitch=this.low?10.8:8.8
    item.block=Math.floor(x/pitch)*65536+Math.floor(z/pitch)
    const old=this.coverage.get(item.block)
    if(!old||!this.current(old)||old.y<y)this.coverage.set(item.block,item)
    return item
  }

  settle(b:Building,s:Section,m:Matrix4,seed:number,force:number) {
    if(s.phase!=='settled' || Math.abs(m.determinant())<1e-10) return
    const outline=s.plan??b.outline
    if(outline.length<3) return
    this.release(s)
    this.inverse.copy(m).invert()
    const e=m.elements, inv=this.inverse.elements
    this.ray.direction.set(-inv[4],-inv[5],-inv[6])
    // Find a footprint axis in world XZ after roll, yaw and squash.
    let u=1, v=0, best=0
    for(let i=0,j=outline.length-1;i<outline.length;j=i++) {
      const x=outline[j][0]-outline[i][0], z=outline[j][1]-outline[i][1]
      const dx=e[0]*x+e[8]*z, dz=e[2]*x+e[10]*z
      const len=dx*dx+dz*dz
      if(len>best) { best=len; u=dx/Math.sqrt(len); v=dz/Math.sqrt(len) }
    }
    let x0=Infinity, x1=-Infinity, z0=Infinity, z1=-Infinity
    for(const point of outline) {
      const x=e[0]*point[0]+e[8]*point[1]+e[12], z=e[2]*point[0]+e[10]*point[1]+e[14]
      for(let i=0;i<2;i++) {
        const y=i?s.y1:s.y0, a=x+e[4]*y, c=z+e[6]*y
        const dx=u*a+v*c, dz=u*c-v*a
        x0=Math.min(x0,dx); x1=Math.max(x1,dx); z0=Math.min(z0,dz); z1=Math.max(z1,dz)
      }
    }
    const w=x1-x0,d=z1-z0
    if(!(w>.1 && d>.1)) return
    const pitch=Math.max(7.3,Math.sqrt(w*d/36))
    const nx=clamp(Math.round(w/pitch),1,12), nz=clamp(Math.round(d/pitch),1,12)
    const cellX=w/nx, cellZ=d/nz, heading=-Math.atan2(v,u)
    const random=rng(seed^0x5fd287)
    for(let i=0;i<nx;i++) for(let j=0;j<nz;j++) {
      const a=x0+(i+.5+(random()-.5)*.52)*cellX
      const c=z0+(j+.5+(random()-.5)*.52)*cellZ
      const x=u*a-v*c, z=u*c+v*a
      const y=this.elevation(x,z,b,s)
      if(!Number.isFinite(y) || this.ctx.city.waterAt(x,z)) continue
      const item=this.acquire(x,y,z)
      item.section=s
      item.revision=this.revision[s.id]
      item.x=x; item.y=y; item.z=z
      // A roof sample owns just one short stretch of the nearest free
      // perimeter. Its bank and every spill follow the same floor bearing.
      item.zone=Math.floor(x/6.3)*65536+Math.floor(z/6.3)
      item.edge=Math.min(a-x0,x1-a,c-z0,z1-c)
      item.outward=heading+(item.edge===a-x0?-Math.PI*.5:item.edge===x1-a?Math.PI*.5:item.edge===c-z0?Math.PI:0)
      // Probe the edge of the actual prism when the bounding rectangle
      // bridges a step, inside corner or a narrow overturned wall.
      const ox=Math.sin(item.outward),oz=Math.cos(item.outward)
      let limit=Math.min(item.edge,8.5)
      while(limit>.66&&!Number.isFinite(this.elevation(x+limit*ox,z+limit*oz,b,s)))limit*=.67
      item.edge=item.edge>8.5&&limit===8.5?Infinity:limit
      const aY=this.elevation(x+.72,z,b,s), bY=this.elevation(x,z+.72,b,s)
      item.slopeX=Number.isFinite(aY)?clamp((y-aY)/.72,-.32,.32):0
      item.slopeZ=Number.isFinite(bY)?clamp((y-bY)/.72,-.32,.32):0
      item.yaw=item.outward+(random()-.5)*1.04+(random()<.28?Math.PI:0)
      item.width=clamp(cellX*.129,.47,1.47)*(.85+random()*.43)
      item.depth=clamp(cellZ*.151,.5,1.53)*(.79+random()*.41)
      item.height=(.68+random()*.69)*(.85+.21*force)*Math.sqrt(Math.min(1.4,item.width,item.depth))
      const dust=random()
      item.timber=this.houses&&b.landmark==='residence'
      item.color.setHex(tone[b.style]??0xe3d9d1).lerp(tint.setHex(0xf1ede6),dust*.77)
        .multiplyScalar((.78+.54*random())*(1-.33*clamp(s.heat,0,1)))
      item.variant=Math.floor(random()*(this.houses?2:4))+(item.timber?2:0)
    }
  }

  // Loose trails of spall reach beyond the last surviving course. Each
  // cluster samples its own support because the talus can cross a crater lip.
  private scatter(a:Site,x:number,z:number,yaw:number,scale:number,count:number) {
    const u=Math.cos(yaw),v=Math.sin(yaw)
    for(let j=0;j<count&&!this.chips.full;j++){
      const hash=Math.sin(a.x*7.74+a.z*2.6+j*7.873)
      const spread=hash*(2.04+j*.72)
      const d=(1.9+j*2.45+Math.sin(a.yaw*9.6+j*3.87)*1.42)*scale
      const px=x+u*spread+v*d,pz=z-v*spread+u*d
      const base=this.ground.level(px,pz)
      if(this.ground.water(base,px,pz)||this.ctx.city.at(px,pz,base+.33))continue
      const k=(1.29-.17*j)*(.84+hash*.23)*scale
      this.ground.normal(px,pz,3.4*k,axis)
      turn.setFromAxisAngle(up,yaw+hash*2.33).premultiply(tilt.setFromUnitVectors(up,axis))
      p.set(px,base-.026,pz)
      this.chips.put(matrix.compose(p,turn,size.set(4.15*k,2.38*k,3.13*k)),a.color)
    }
  }

  private house(a:Site) {
    const detail=this.detail[a.variant]
    if(detail.full||!Number.isFinite(a.edge)||a.distance>(this.low?171**2:322**2))return
    const d=a.edge+.74+Math.sin(a.yaw*32.17)*1.37
    const x=a.x+Math.sin(a.outward)*d,z=a.z+Math.cos(a.outward)*d
    const floor=this.ground.level(x,z)
    if(a.y-floor>8||this.ground.water(floor,x,z)||this.ctx.city.at(x,z,floor+.57))return
    const k=clamp(.69+.36*a.width,.71,1.18)
    this.ground.normal(x,z,5,axis)
    turn.setFromAxisAngle(up,a.yaw).premultiply(tilt.setFromUnitVectors(up,axis))
    p.set(x,floor-.053,z)
    detail.put(matrix.compose(p,turn,size.set(k,a.height,k)),a.color)
    this.scatter(a,x,z,a.outward,k,this.low?2:4)
  }

  // Street-level facade fragments form a broken line along the perimeter.
  // Rank the exposed toe itself so a nearby street gets the detail budget
  // even when its parent floor is behind the camera.
  private dressEdges() {
    const eye=this.eye,dir=this.forward,range=this.low?176:328
    const patches=this.patches
    patches.length=0
    this.apronCells.clear()
    for(const a of this.slopes){
      if(a.distance>range*range||!Number.isFinite(a.edge))continue
      const n=a.width>1.25?2:1
      for(let i=0;i<n;i++){
        const spread=n===2?(i?2.45:-2.45):0
        const face=a.outward,sy=Math.sin(face),cy=Math.cos(face)
        const d=a.edge+(i?2.44:2.17)
        const x=a.x+d*sy+spread*cy,z=a.z+d*cy-spread*sy
        const dx=x-eye.x,dz=z-eye.z,dy=a.y-eye.y
        const front=dx*dir.x+dy*dir.y+dz*dir.z
        if(front< -6)continue
        const patch=this.candidates[patches.length]
        patch.bank=a
        patch.x=x;patch.z=z
        patch.index=i
        patch.yaw=face+Math.sin(a.yaw*23+i*73)*.48
        patch.score=(dx*dx+dz*dz+dy*dy-.71*front*front)*(front<0?3:1)
        patches.push(patch)
      }
    }
    patches.sort(compare)
    let toes=0,hero=0
    for(const patch of patches){
      if(this.spill.full)break
      const {bank:a,x,z,yaw,index}=patch
      const key=Math.floor(x/5.6)*65536+Math.floor(z/5.6)
      if(this.apronCells.has(key))continue
      const floor=this.ground.level(x,z)
      if(this.ground.water(floor,x,z)||this.ctx.city.at(x,z,floor+.7))continue
      this.apronCells.add(key)
      const k=Math.sin(a.yaw*9.107+index*5.67)
      const scale=clamp(.71+.38*a.width+.21*k,.59,1.42)
      const depth=clamp(.71+.44*a.depth-.26*k,.57,1.53)
      const height=clamp(.79+.36*k+.17*a.height,.51,1.42)
      this.ground.normal(x,z,6,axis)
      tilt.setFromUnitVectors(up,axis)
      turn.setFromAxisAngle(up,yaw).premultiply(tilt)
      p.set(x,floor-.108,z)
      this.spill.put(matrix.compose(p,turn,size.set(scale,height,depth)),a.color)
      if(toes<slopeLimit(this.low)){
        this.shadows.slope(x,floor,z,turn,.87*scale)
        toes++
      }
      this.scatter(a,x,z,yaw,scale,patch.score<61**2?(this.low?3:5):2)
      // Reserve some of the close detail for otherwise empty floor tops.
      const variant=this.detail[(a.variant+index)%(this.houses?2:4)]
      if(variant.full||hero>=(this.low?6:21)||patch.score>(this.low?37**2:81**2))continue
      const px=x+Math.sin(yaw)*2.08*depth,pz=z+Math.cos(yaw)*2.08*depth
      const base=this.ground.level(px,pz)
      if(this.ground.water(base,px,pz)||this.ctx.city.at(px,pz,base+.5))continue
      this.ground.normal(px,pz,4.2,axis)
      turn.setFromAxisAngle(up,yaw+k*1.72).premultiply(tilt.setFromUnitVectors(up,axis))
      p.set(px,base+.008,pz)
      variant.put(matrix.compose(p,turn,size.set(scale,.78*height,.85*depth)),tint.copy(a.color).multiplyScalar(1.1))
      hero++
    }
  }

  update() {
    const {camera,frame}=this.ctx
    const eye=camera.position,dir=camera.getWorldDirection(axis)
    const moved=this.eye.distanceToSquared(eye)>9||this.forward.dot(dir)<.956
    if(!this.dirty&&!moved&&frame.time<this.next)return
    this.next=frame.time+.25
    let changes=0
    for(const batch of this.loose)changes+=batch.revision
    if(changes!==this.looseRevision)this.dirty=true
    this.looseRevision=changes
    if(!this.dirty&&!moved){
      for(let i=0;i<this.count;i++){
        const a=this.sites[i]
        if(a.section&&a.section.phase!=='settled'){this.dirty=true;break}
      }
      if(!this.dirty)return
    }
    this.dirty=false
    this.eye.copy(eye)
    this.forward.copy(dir)
    for(const layer of this.layers)layer.reset()
    this.top.clear()
    this.supports.clear()
    const list=this.visible
    list.length=0
    // A tall tower may leave a dozen slabs over the same stretch of road.
    // Keep the exposed face in each bay. Buried floors must not multiply
    // the width of the pile or consume every visible instance.
    const vf=Math.tan(camera.fov*Math.PI/360)
    const limit=1/(1+vf*vf*(camera.aspect*camera.aspect+1))
    for(let i=0;i<this.count;i++){
      const a=this.sites[i]
      if(!this.current(a)){
        a.section=undefined
        continue
      }
      const dx=a.x-eye.x,dy=a.y-eye.y,dz=a.z-eye.z
      a.distance=dx*dx+dy*dy+dz*dz
      if(a.distance>2500000)continue
      const front=dx*dir.x+dy*dir.y+dz*dir.z
      if(front< -16)continue
      const penalty=(front+9)**2<a.distance*limit?8:1
      a.score=(a.distance-.54*front*front)*penalty
      const prev=this.top.get(a.zone)
      if(!prev||prev.y<a.y)this.top.set(a.zone,a)
    }
    // Restore protection to the newly exposed floor after support loss.
    for(const site of this.top.values()){
      const old=this.coverage.get(site.block)
      if(!old||!this.current(old)||old.y<site.y)this.coverage.set(site.block,site)
      list.push(site)
    }
    for(const site of list){
      if(this.coverage.get(site.block)===site)site.score*=.65
    }
    list.sort(compare)
    // Seat fine rubble around loose pieces in the immediate foreground
    // before the large heaps claim the remaining detail budget.
    const reserve=this.low?10:28
    for(const batch of this.loose) {
      const matrices=batch.mesh.instanceMatrix.array
      for(let i=0;i<batch.restingCount&&this.chips.mesh.count<reserve;i++){
        const j=i*16
        const d2=(matrices[j+12]-eye.x)**2+(matrices[j+13]-eye.y)**2+(matrices[j+14]-eye.z)**2
        if(d2>(this.low?22**2:38**2))continue
        this.chips.put(batch.footing(i,matrix),tint.setHex(0xcfc4b8))
      }
    }
    this.slopes.length=0
    for(const a of list){
      if(a.timber){this.house(a);continue}
      if(this.strata.full) {
        if(!this.houses)break
        continue
      }
      const terrain=this.ground.damage(a.x,a.z)
      const y=Math.max(a.y-.16,terrain??-Infinity)
      axis.set(a.slopeX,1,a.slopeZ).normalize()
      turn.setFromAxisAngle(up,a.yaw).premultiply(tilt.setFromUnitVectors(up,axis))
      matrix.compose(p.set(a.x,y,a.z),turn,size.set(a.width,a.height,a.depth))
      const fold=.5+.5*Math.sin(a.x*7.41+a.z*13.327)
      this.strata.put(matrix,a.color,fold)
      const floor=terrain??this.ground.paving(a.x,a.z)
      const h=y-floor+.28
      if(h>24||this.ground.water(floor,a.x,a.z)||this.ctx.city.at(a.x,a.z,floor+.55))continue
      this.slopes.push(a)
      if(h<.33)continue
      const key=Math.floor(a.x/7.1)*65536+Math.floor(a.z/7.1)
      if(this.supports.has(key)||this.foot.full)continue
      this.supports.add(key)
      this.ground.normal(a.x,a.z,5,axis)
      const swing=Math.sin(a.yaw*8.36)*.81
      turn.setFromAxisAngle(up,a.yaw+swing).premultiply(tilt.setFromUnitVectors(up,axis))
      // Avoid scaling a concrete floor's thickness by the entire height of
      // a stack. Beyond two levels the original settled sections show through.
      size.set(.68+.49*a.width,clamp(h/3.67,.46,2.19),.69+.46*a.depth)
      matrix.compose(p.set(a.x,floor-.08,a.z),turn,size)
      this.foot.put(matrix,tint.copy(a.color).multiplyScalar(.84))
    }
    this.shadows.clearSlopes()
    this.dressEdges()
    for(const a of list){
      if(a.timber)continue
      const variant=this.detail[a.variant]
      if(!variant.full&&a.distance<(this.low?67**2:158**2)){
        const y=Math.max(a.y-.16,this.ground.damage(a.x,a.z)??-Infinity)
        axis.set(a.slopeX,1,a.slopeZ).normalize()
        turn.setFromAxisAngle(up,a.yaw+Math.sin(a.yaw*17.7)*.85).premultiply(tilt.setFromUnitVectors(up,axis))
        matrix.compose(p.set(a.x,y+.15,a.z),turn,size.set(a.width,.93*a.height,a.depth))
        variant.put(matrix,tint.copy(a.color).multiplyScalar(1.09))
      }
    }
    for(const layer of this.layers) layer.flush()
  }

  reset() {
    for(let i=0;i<this.count;i++) this.sites[i].section=undefined
    this.coverage.clear()
    this.top.clear()
    this.supports.clear()
    this.apronCells.clear()
    this.revision.fill(0)
    this.visible.length=this.slopes.length=this.patches.length=0
    this.count=this.cursor=this.next=this.looseRevision=0
    this.dirty=false
    for(const layer of this.layers) layer.reset()
  }
  dispose() { for(const layer of this.layers) layer.dispose() }
}

