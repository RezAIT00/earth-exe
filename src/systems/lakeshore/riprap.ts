import * as T from 'three'
import { rng } from '../../core/math'
import type { City } from '../../core/types'
import { reaches, sandY, sectionAt, shoreLimit, tau } from './sites'
import type { Body, Motion } from './motion'

// Cropped, squarish blocks with broken corners, rather than a pile of spheres.
// Clip the same radial hull at both resolutions. The triplanar stone scan then
// follows individual cleaved faces without stretching over a pole.
export function block(detail:number) {
  const g=new T.IcosahedronGeometry(1,detail)
  const p=g.getAttribute('position') as T.BufferAttribute
  const v=new T.Vector3(),smooth:number[]=[],ao:number[]=[]
  const planes=[
    [1,.13,.08,.77],[-1,.15,-.26,.93],[.12,1,.15,.81],
    [-.11,-1,-.03,.63],[.18,.07,-1,.73],[-.09,-.06,1,.91],
    [.52,.63,-.65,.81],[-.69,.6,.41,.78],[.68,-.37,.43,.74]
  ]
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i)
    let scale=1
    for(const [x,y,z,t] of planes)scale=Math.max(scale,(v.x*x+v.y*y+v.z*z)/t)
    smooth.push(v.x,v.y,v.z)
    v.multiplyScalar((1+.103*Math.sin(v.z*9+v.x*3)*Math.sin(v.y*5-.7*v.z))/scale)
    p.setXYZ(i,v.x,v.y,v.z)
    const shade=.74+.31*v.y+.041*Math.cos(v.x*13.+v.y*17)
    ao.push(shade,shade,shade)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(ao,3))
  g.computeVertexNormals()
  const norm=g.getAttribute('normal')
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(norm,i)
    v.x+=.55*smooth[3*i];v.y+=.55*smooth[3*i+1];v.z+=.55*smooth[3*i+2]
    v.normalize();norm.setXYZ(i,v.x,v.y,v.z)
  }
  g.computeBoundingSphere()
  return g
}

interface Stone { x:number;y:number;z:number;size:number;matrix:T.Matrix4;color:T.Color;anchor?:Body }
const shades=[0x9e9b92,0x726f6e,0x80796b,0xb0a79a,0x8b8c87,0x585856,0x9b9487,0x807c77]
const shingle=[0xb59a78,0x9d8f85,0x685953,0x69584d,0xcbc3b6,0xd6c0a1,0x616463]
export interface CoastEdge {x:number;z:number;x1:number;z1:number;nx:number;nz:number;length:number}
export function armoredEdges(city:City) {
  const edges:CoastEdge[]=[]
  for(const area of city.map.areas){
    if(area.kind!=='water')continue
    const ring=area.outline
    for(let i=0,k=ring.length-1;i<ring.length;k=i++){
      const [x,z]=ring[k],[x1,z1]=ring[i]
      const dz=z1-z,dx=x1-x,length=Math.hypot(dx,dz)
      const mx=(x+x1)/2,mz=(z+z1)/2
      if(length<.01||Math.max(Math.abs(mx),Math.abs(mz))>city.map.radius-.01)continue
      const pier=z>=-743&&z1<=-681&&mx>456
      if(!pier&&dz>0&&reaches.some(([lo,hi])=>mz>lo&&mz<hi))continue
      const side=city.waterAt(mx+dz*.18/length,mz-dx*.18/length)?1:-1
      edges.push({x,z,x1,z1,nx:side*dz/length,nz:-side*dx/length,length})
    }
  }
  return edges
}
export function riprap(motion:Motion,material:T.Material,low:boolean) {
  const city=motion.ctx.city
  const stones:Stone[]=[],random=rng(11339)
  const position=new T.Vector3(),quaternion=new T.Quaternion(),scale=new T.Vector3(),turn=new T.Euler()
  function add(x:number,y:number,z:number,size:number,pebble:boolean,anchor?:Body){
    const colors=pebble?shingle:shades
    const color=new T.Color(colors[Math.floor(random()*colors.length)]).multiplyScalar(.74+.57*random())
    position.set(x-(anchor?.x??0),y-(anchor?.y??0),z-(anchor?.z??0))
    quaternion.setFromEuler(turn.set((random()-.5)*(pebble?.3:1.68),random()*tau,(random()-.5)*(pebble?.23:1.57)))
    scale.set(size*(.97+.54*random()),size*(pebble?.37:.51+random()*.44),size*(.57+.52*random()))
    stones.push({x,y,z,anchor,size,color,matrix:new T.Matrix4().compose(position,quaternion,scale)})
  }
  // Continuous aggregate fill under the interlocking boulders. The submerged
  // toe covers the vertical exposed earth at sharp inlet and groyne bends.
  const pos:number[]=[],colors:number[]=[],indices:number[]=[]
  for(const edge of armoredEdges(city)){
    const {x,z,x1,z1,nx,nz,length}=edge
    const n=Math.ceil(length/(low?2.5:1.85))
    const narrow=z< -679&&x>451
    const broad=(z>=393&&z<550)
    const width=narrow?2.1:broad?3.14:4.06
    for(let i=0;i<=n;i++){
      const t=i/n,xp=x+(x1-x)*t,zp=z+(z1-z)*t
      const at=pos.length/3
      const start=narrow?-.21:.0
      const toe=width*(.89+.18*random())
      pos.push(xp+nx*start,.186,zp+nz*start,
        xp+nx*toe*.28,-.36,zp+nz*toe*.28,xp+nx*toe,-2.39,zp+nz*toe)
      colors.push(.084,.077,.062,.098,.092,.08,.048,.041,.03)
      if(i)for(let j=0;j<2;j++) {
        const a=at+j;indices.push(a-3,a,a-2,a-2,a,a+1)
      }
      if(i===n)continue
      const anchor=motion.body(xp,-.6,zp,0,1.19+random()*.79)
      const count=low?3:5
      for(let k=0;k<count;k++){
        const u=(k+.1+random()*.65)/count
        const d=width*u
        const s=(i+random()*.96)/n
        const radius=(.75+.53*random())*(narrow?.67:1)
        add(x+(x1-x)*s+nx*d,.04-1.88*u-.16*random(),z+(z1-z)*s+nz*d,radius,false,anchor)
      }
      for(let k=0;k<(low?1:3);k++){
        const s=(i+random())/n
        const u=k===0?.02:.19+.72*random()
        add(x+(x1-x)*s+nx*width*u,.14-1.88*u,z+(z1-z)*s+nz*width*u,.26+.38*random(),false,anchor)
      }
    }
  }
  const count=stones.length
  // Gravel is deposited in irregular patches on both sides of the wrack line.
  for(const s of motion.strips){
    if(s.dry)continue
    for(const row of s.rows){
      if(random()>.6)continue
      const t=random()<.84?.72+random()*.32:random()*.26
      const n=low?7:19
      for(let k=0;k<n;k++){
        const x=row.east+row.width*t+(random()+random()-1)*1.52
        const z=row.z+(random()+random()-1)*2.71
        const size=.012+random()**3*.131
        if(z<=s.rows[0].z||z>=s.rows[s.rows.length-1].z||x>=shoreLimit(s,z))continue
        const y=sandY(sectionAt(s,z),x)-.006
        add(x,y,z,size,true)
      }
    }
  }
  const base=new T.BufferGeometry()
  base.setIndex(indices)
  base.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  base.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  base.computeVertexNormals()
  const bed=new T.Mesh(base,material)
  bed.name='Lakeshore | submerged revetment'
  bed.receiveShadow=true
  const near=new T.InstancedMesh(block(low?1:2),material,low?230:645)
  const far=new T.InstancedMesh(block(0),material,low?1200:2770)
  const pebbles=new T.InstancedMesh(block(low?0:1),material,low?440:1480)
  const meshes=[near,far,pebbles]
  for(const [i,m] of meshes.entries()){
    m.name='Lakeshore | '+['limestone blocks','outer armor','gravel'][i]
    m.frustumCulled=false;m.castShadow=i===0||(i===2&&!low);m.receiveShadow=true
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    m.setColorAt(0,new T.Color())
    m.instanceColor!.setUsage(T.DynamicDrawUsage)
    m.count=0;m.raycast=()=>{}
  }
  const last=new T.Vector3(Infinity,0,0),combined=new T.Matrix4()
  function update(camera:T.Vector3,change:boolean){
    if(!change&&camera.distanceToSquared(last)<6.25)return
    last.copy(camera)
    for(const m of meshes)m.count=0
    const close=(low?31:53)**2,limit=(low?298:550)**2
    const visibleGravel=(low?18:32)**2
    for(let j=0;j<stones.length;j++){
      const s=stones[j],body=s.anchor
      const d=(camera.x-s.x)**2+(camera.y-s.y)**2+(camera.z-s.z)**2
      if(d>limit||body?.removed||d>close&&s.size<.65&&j<count)continue
      const gravel=j>=count
      if(gravel&&(d>visibleGravel||d>(s.size*424)**2||motion.ctx.groundDamage?.(s.x,s.z)!==undefined))continue
      let m=gravel?pebbles:d<close?near:far
      if(m===near&&m.count>=m.instanceMatrix.count)m=far
      if(m.count>=m.instanceMatrix.count)continue
      m.setMatrixAt(m.count,body?combined.multiplyMatrices(body.pose,s.matrix):s.matrix)
      m.setColorAt(m.count++,s.color)
    }
    for(const m of meshes){
      m.visible=m.count>0
      if(m.visible){
        for(const attribute of [m.instanceMatrix,m.instanceColor!]){
          attribute.clearUpdateRanges()
          attribute.addUpdateRange(0,m.count*attribute.itemSize)
          attribute.needsUpdate=true
        }
      }
    }
  }
  return {meshes:[bed,...meshes],update,dispose(){
    bed.geometry.dispose()
    for(const m of meshes){m.dispose();m.geometry.dispose()}
    stones.length=0
  }}
}
