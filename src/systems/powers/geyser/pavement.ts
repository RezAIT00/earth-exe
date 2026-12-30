import * as T from 'three'
import { containsArea } from '../../../core/city'
import { clamp, rng } from '../../../core/math'
import type { Context, Disaster } from '../../../core/types'
import { gravity, smooth } from '../../hydrants/flow'
import { stump } from '../../hydrants/geometry'
import type { Batch } from './batch'

const tau = Math.PI * 2
export const pavementDetail=(range:number)=>range>460 ? 0 : range>235 ? 1 : range>=200 ? 2 : 3

// Keep just the kerbs within throwing distance. This avoids a second citywide
// road index and keeps resting fragments at the street / sidewalk elevations.
export function substrate(ctx: Context, d: Disaster) {
  const roads: {x:number, z:number, dx:number, dz:number, inv:number, lane:number, kerb:number}[] = []
  for (const road of ctx.city.map.roads) {
    const half = road.width * .5, range = 40 + half
    for (let j=1; j<road.path.length; j++) {
      const [x,z] = road.path[j-1], [u,v] = road.path[j]
      if (d.x < Math.min(x,u)-range || d.x > Math.max(x,u)+range ||
          d.z < Math.min(z,v)-range || d.z > Math.max(z,v)+range) continue
      const foot = /^(pedestrian|footway|path|cycleway|sidewalk|walkway|steps|trail)$/.test(road.kind)
      const width = foot ? 0 : /^(service|living_street)$/.test(road.kind) ? 1.05 :
        /^(motorway|trunk)/.test(road.kind) ? .66 : clamp(.8+half*.36,1.8,3.6)
      const dx=u-x, dz=v-z
      roads.push({x,z,dx,dz,inv:1/(dx*dx+dz*dz || 1),lane:foot ? -1 : half*half,kerb:(half+width)**2})
    }
  }
  const parcel = ctx.city.map.areas.some(a => (a.kind==='park'||a.kind==='plaza') && containsArea(d.x,d.z,a))
  return (x:number, z:number) => {
    const grade = ctx.groundDamage?.(x,z) ?? ctx.soilHeight?.(x,z)
    if (grade !== undefined) return grade
    if (ctx.city.waterAt(x,z)) return -1.8
    let pavement = parcel
    for (const r of roads) {
      const a=x-r.x, b=z-r.z, t=clamp((a*r.dx+b*r.dz)*r.inv,0,1)
      const dist=(a-r.dx*t)**2 + (b-r.dz*t)**2
      if (dist<=r.lane) return .025
      if (dist<=r.kerb) pavement=true
    }
    return pavement ? .16 : 0
  }
}

// Chipped bituminous wearing course, lighter fractured aggregate, dark
// underside. The three bands have different profiles and share no normals.
function plate() {
  const xyz:number[]=[], color:number[]=[], uv:number[]=[]
  const random=rng(88346)
  const points = [[-.48,-.36],[-.06,-.49],[.25,-.37],[.54,-.39],[.43,.09],
    [.48,.31],[.19,.49],[-.11,.37],[-.52,.43],[-.4,.13]]
  const tiers = [
    points.map(([x,z])=>[x,.5,z]),
    points.map(([x,z])=>[x*1.04,.23-random()*.2,z*1.04]),
    points.map(([x,z])=>[x*(.95+random()*.21),-.39+random()*.22,z*(.96+random()*.18)]),
    points.map(([x,z])=>[x*.89,-.5,z*.89]),
  ]
  const shade=new T.Color()
  function face(a:number[],b:number[],c:number[],hex:number,side=false) {
    shade.setHex(hex).multiplyScalar(side ? .67+random()*.54 : 1)
    for (const p of [a,b,c]) {
      xyz.push(...p)
      color.push(shade.r,shade.g,shade.b)
      uv.push(side ? Math.atan2(p[0],p[2])*.17 : p[0],side ? .29*p[1] : p[2])
    }
  }
  for (let i=0; i<points.length; i++) {
    const j=(i+1)%points.length
    face([0,.5,0],tiers[0][j],tiers[0][i],0x68717a)
    face([0,-.5,0],tiers[3][i],tiers[3][j],0x443c35)
    for (let k=0;k<3;k++) {
      const above=tiers[k], below=tiers[k+1]
      const tint=[0x565352,0xa89d90,0x574e45][k]
      face(above[i],above[j],below[i],tint,true)
      face(below[i],above[j],below[j],tint,true)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(color,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.computeVertexNormals()
  return geometry
}

export function pavement(ctx:Context, root:T.Group, capacity:number, low:boolean, foam:T.Texture) {
  // Borrow the district's rubble scans. Their lifetime belongs to scars.
  const rock=ctx.root.getObjectByName('Impact ejecta') as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial> | undefined
  const mat=new T.MeshStandardMaterial({
    vertexColors:true, roughness:.49,
    ...(rock?.material.map ? {map:rock.material.map,normalMap:rock.material.normalMap,normalScale:new T.Vector2(.54,.54)}
      : {bumpMap:foam,bumpScale:.034}),
  })
  const count=low ? 36 : 77
  const slabs=new T.InstancedMesh(plate(),mat,capacity*count)
  const bore=new T.InstancedMesh(stump(low),new T.MeshStandardMaterial({
    vertexColors:true,roughness:.39,metalness:.58,
  }),capacity)
  slabs.name='Geyser / Asphalt'
  bore.name='Geyser / Ruptured main'
  const meshes=[slabs,bore]
  for (const mesh of meshes) {
    mesh.count=0
    mesh.receiveShadow=true
    mesh.frustumCulled=false
    mesh.matrixAutoUpdate=false
    mesh.raycast=()=>{}
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    root.add(mesh)
  }
  const matrix=new T.Matrix4(), q=new T.Quaternion(), rotation=new T.Euler()
  const size=new T.Vector3(), pos=new T.Vector3()
  function add(d:Disaster, floor:ReturnType<typeof substrate>, t:number, scale:number, detail:number, film:Batch, calm:boolean) {
    const bed=floor(d.x,d.z)
    const random=rng(d.seed^0x48b137), angle=random()*tau
    const lift=smooth((t+.13)/.28)
    film.write(d.x,bed+.012,d.z,scale, ctx.frame.time-t,angle,0,lift, 0,0,0,0)
    if (!detail || lift<=0) return
    if (t>=0) {
      const s=5.3*scale
      pos.set(d.x,bed+s*(-.115+.058*lift),d.z)
      q.setFromEuler(rotation.set(.087,angle,.065))
      bore.setMatrixAt(bore.count++,matrix.compose(pos,q,size.setScalar(s)))
    }
    const lip=low ? 10 : 15
    const n=detail===1 ? lip+6 : count
    for (let i=0; i<n; i++) {
      const rim=i<lip
      const a=angle + (rim ? i*tau/lip : i*2.4) + (random()-.5)*(rim ? .14 : .73)
      const c=Math.cos(a), s=Math.sin(a)
      const width=scale*(rim ? .66+1.84*random() : i<lip+7 ? .72+1.04*random() : .091+random()**3*.68)
      const length=rim ? scale*(.52+random()*.81)*(15/lip) : width*(.39+.63*random())
      const thick=clamp(width*(.172+.21*random()),.048,.45*scale)
      let r=scale*(rim ? 1.26+1.07*random() : .27+1.14*random())
      let h=0, yaw=-a, tilt=0, roll=0
      if (rim) {
        // Outer end is still pinned down. Cant the inner edge upward and
        // let the broken plate recoil as the pressure punches through.
        const kick=t<0 || t>3 ? 0 : Math.sin(15*t)*Math.exp(-4.1*t)
        yaw+=.72*Math.sin(38*a)
        tilt=-(.08+.72*random())*lift*(1+(calm ? .18 : .53)*kick)
        roll=(random()-.5)*.52*lift
        h=width*Math.abs(Math.sin(tilt))*.24+thick*(lift-.72)
      } else {
        const age=t-random()*.087
        const up=(6+random()*14)*Math.sqrt(scale)*(calm ? .61 : 1)
        const travel=(1.05+random()*5.8)*Math.sqrt(scale)
        const flight=2*up/gravity, bounce=.178*flight
        const time=clamp(age,0,flight), second=clamp(age-flight,0,bounce)
        const spin=time+.44*second
        h=.5*gravity*(time*(flight-time)+second*(bounce-second))+.42*thick
        r+=travel*(time+.48*second+.077*smooth((age-flight-bounce)/.37))
        yaw+=spin*(random()-.5)*6
        // Dampen the last bounce toward the closest flat face, retaining
        // completed revolutions so a landing cannot unwind a long tumble.
        const settle=smooth((age-flight)/bounce), end=flight+.44*bounce
        const pitchRate=(random()-.5)*13, cant=(random()-.5)*.15, rollRate=1+random()*4
        tilt=(1-settle)*spin*pitchRate+settle*(Math.round(end*pitchRate/Math.PI)*Math.PI+cant)
        roll=(1-settle)*spin*rollRate+settle*Math.round(end*rollRate/Math.PI)*Math.PI
        if (age<=0 || (calm && i>lip+16)) continue
      }
      const x=d.x+r*c, z=d.z+r*s
      const y=floor(x,z)
      if (y===-1.8 && h<thick) continue
      pos.set(x,y+h+(bed-y)*smooth((h-thick)/1.5),z)
      q.setFromEuler(rotation.set(roll,yaw,tilt,'YXZ'))
      slabs.setMatrixAt(slabs.count++,matrix.compose(pos,q,size.set(width,thick,length)))
      if (h<width && detail===3) {
        film.write(x,y+.009,z,width, t,yaw,1,.68*(1-smooth(h/width)),length,0,0,0)
      }
    }
  }
  return {
    add,
    clear() {for(const m of meshes) {m.count=0; m.visible=false}},
    upload() {
      for (const m of meshes) if (m.count) {
        m.visible=true
        m.instanceMatrix.clearUpdateRanges()
        m.instanceMatrix.addUpdateRange(0,m.count*16)
        m.instanceMatrix.needsUpdate=true
      }
    },
    dispose() {
      for (const m of meshes) {
        m.dispose()
        m.geometry.dispose()
        m.material.dispose()
      }
    },
  }
}
