import * as T from 'three'
import { rng } from '../../core/math'
import type { Palette } from './materials'
import type { Motion } from './motion'
import { tau, sectionAt, sandY } from './sites'
import { Builder, raw, metal, type P } from './batch'
import { walks } from './timber'

// Long arching blades in several ochre and green tones. Bend varies by blade
// height. Sparse flower heads carry the pale late-summer seed colour.
function clump(low:boolean) {
  const random=rng(1662)
  const g=new Builder(low)
  for(let j=0;j<(low?23:48);j++){
    const phi=tau*random(),dx=Math.sin(phi),dz=Math.cos(phi)
    const r=random()*.19
    const h=(.52+random()*.46)*(1-1.62*r)
    const w=.009+random()*.015
    const ink=random()<.23?0xc3ac70:random()<.5?0x96a149:0x78833a
    const joint=(k:number,s:number):P=>{
      const reach=r+k*k*(.07+r*2.38)
      const t=w*s*(1-k*k)
      return [dx*reach+dz*t,h*(k-.09*k*k)-.076,dz*reach-dx*t]
    }
    const n=low?2:3
    for(let i=0;i<n;i++){
      const a=i/n,b=(i+1)/n
      g.panel(joint(a,-1),joint(a,1),joint(b,1),joint(b,-1),ink,3,.2,b,.19*b*b,.19*a*a)
    }
    if(j%9===0){
      const p=joint(1,0)
      g.panel([p[0]-.01,p[1]-.045,p[2]],[p[0]+.014,p[1]-.045,p[2]],
        [p[0]+.035,p[1]+.104,p[2]+.07],[p[0]+.026,p[1]+.104,p[2]+.07],0xe1c27c,3,.2,1,.224,.19)
    }
  }
  const model=new T.BufferGeometry()
  model.setIndex(g.index)
  model.setAttribute('position',new T.Float32BufferAttribute(g.pos,3))
  model.setAttribute('color',new T.Float32BufferAttribute(g.rgb,3))
  model.setAttribute('surfaceCode',new T.Float32BufferAttribute(g.finish,2))
  model.setAttribute('uv',new T.Float32BufferAttribute(g.uv,2))
  model.computeVertexNormals()
  return model
}

export function dunes(motion:Motion,wood:Builder,palette:Palette,low:boolean){
  const random=rng(4103),ctx=motion.ctx
  const spots:{x:number;z:number;matrix:T.Matrix4;color:T.Color}[]=[]
  const growth=(x:number,y:number,z:number,size:number)=>{
    const m=new T.Matrix4().makeRotationY(random()*tau)
    m.scale(new T.Vector3(size,.62*size+.1+random()*.25,size))
    m.setPosition(x,y,z)
    spots.push({x,z,matrix:m,color:new T.Color().setRGB(.73+random()*.44,.79+random()*.38,.64+random()*.38)})
  }
  for(const s of motion.strips){
    const start=s.rows[0].z,end=s.rows.at(-1)!.z
    for(let z=start+2;z<end-2;z+=.17+random()*.49){
      if(walks.some(([[,a]])=>Math.abs(z-a)<3.7))continue
      const row=sectionAt(s,z)
      const width=row.east-row.west
      if(width<3.5)continue
      const band=1.26+.62*Math.cos(z*.148)+.8*Math.sin(z*.431)
      const x=row.west+random()*band*1.86
      growth(x,sandY(row,x)-.025,z,.51+.53*random())
      if(!low&&random()>.35)growth(x+.23,sandY(row,x)-.026,z+.157,.49+random()*.53)
    }
    // Sections of wired sand fence sit on the dune line. Leave the access
    // mats and mapped paths clear. Each storm-detachable panel has two wires.
    for(let z=start+21;z<end-4;z+=37+random()*44){
      const a=sectionAt(s,z),b=sectionAt(s,z+4)
      if(a.east-a.west<11||b.east-b.west<11||Math.abs(a.west-b.west)>4.2)continue
      if(walks.some(([[,p]])=>Math.abs(z-p)<10))continue
      for(let i=0;i<3;i++){
        const p=sectionAt(s,z-4+i*3.2),q=sectionAt(s,z-.8+i*3.2)
        const dx=q.west-p.west,len=Math.hypot(dx,3.2)
        if(len>5.16)continue
        const x=(p.west+q.west)*.5+1.72
        const post=motion.body(x,p.top,z-2.4+i*3.2,-Math.atan2(3.2,dx),.31,[len,.12,.88])
        wood.begin(post,low?83:177)
        for(let k=0;k<22;k++){
          const at=(k/22-.5)*len
          const h=.81+.173*random()
          wood.beam([at,-.133,0],[at+random()*.064,h,-.066],.043,.071,
            k%4===0?0x83634d:0xb59879,raw)
        }
        for(const h of [.21,.61])wood.tube([-len*.5,h,-.037],[len*.5,h,-.037],.006,0x766c64,metal,4,.006,false)
        wood.tube([-len/2,-.16,.047],[-len/2,1,.001],.051,0x786857,raw,6)
      }
    }
  }
  // Discontinuous tufts on the green verge above the stone pitching.
  const ring=ctx.city.map.areas.find(a=>a.kind==='water')!.outline
  for(let j=1;j<ring.length;j++){
    const [x,z]=ring[j-1],[a,b]=ring[j]
    if(!((z>=-649&&b<=-266)||(z>=151&&b<=392)||(z>550&&b<=714)))continue
    for(let t=z+.1;t<b;t+=.47+random()*.48){
      if(Math.sin(t*.21)+Math.cos(.089*t)<-.72)continue
      const u=x+(a-x)*(t-z)/(b-z)-random()*1.3-.28
      growth(u,.135,t,.46+random()*.76)
    }
  }
  const m=new T.InstancedMesh(clump(low),palette.standard('grass'),low?230:436)
  m.name='Lakeshore | marram'
  m.frustumCulled=false;m.receiveShadow=true;m.castShadow=!low
  m.raycast=()=>{}
  m.instanceMatrix.setUsage(T.DynamicDrawUsage)
  m.setColorAt(0,new T.Color())
  m.instanceColor!.setUsage(T.DynamicDrawUsage)
  m.count=0
  const last=new T.Vector3(Infinity,0,0)
  function update(camera:T.Vector3,change:boolean){
    if(!change&&last.distanceToSquared(camera)<6.25)return
    last.copy(camera)
    m.count=0
    const limit=(low?46:79)**2
    for(const p of spots){
      if((p.x-camera.x)**2+(p.z-camera.z)**2+camera.y**2>limit)continue
      if(ctx.groundDamage?.(p.x,p.z)!==undefined)continue
      m.setMatrixAt(m.count,p.matrix)
      m.setColorAt(m.count++,p.color)
      if(m.count===m.instanceMatrix.count)break
    }
    m.visible=m.count>0
    if(m.visible)m.instanceMatrix.needsUpdate=m.instanceColor!.needsUpdate=true
  }
  return {mesh:m,update,dispose(){spots.length=0;m.geometry.dispose();m.material.dispose();m.dispose()}}
}
