import * as T from 'three'
import { clamp, rng } from '../../core/math'
import type { Context, System } from '../../core/types'
import { SEA } from '../water/surface'
import { fragment, vertex } from './shaders'
import { radial, simulation } from './simulation'

type Layer='SHEET'|'CLOUD'|'DROP'

function geometry(layer:Layer,low:boolean) {
  const g=new T.InstancedBufferGeometry()
  const vertices:number[]=[], details:number[]=[], indices:number[]=[]
  if(layer==='SHEET') {
    const cols=low?14:32, rows=low?5:9
    for(let y=0;y<=rows;y++) for(let x=0;x<=cols;x++) {
      const i=vertices.length/3
      vertices.push(2*x/cols-1,y/rows,0)
      if(x<cols && y<rows) indices.push(i,i+1,i+cols+1,i+cols+1,i+1,i+cols+2)
    }
  } else {
    const random=rng(93501)
    const count=layer==='CLOUD'?(low?9:18):(low?62:154)
    for(let i=0;i<count;i++) {
      const a=random(),b=random(),c=random(),d=random()
      for(let j=0;j<4;j++) {
        vertices.push(j&1?1:-1,j&2?1:-1,0)
        details.push(a,b,c,d)
      }
      const k=4*i
      indices.push(k,k+1,k+2,k+2,k+1,k+3)
    }
    g.setAttribute('detail',new T.Float32BufferAttribute(details,4))
  }
  g.setIndex(indices)
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.instanceCount=0
  return g
}

export default function spindrift(ctx:Context):System {
  const low=ctx.tier==='low'||ctx.mobile
  const sim=simulation(ctx,low)
  const group=new T.Group()
  group.name='Spindrift'
  const random=rng(2792), n=low?16:32
  const voxels=Uint8Array.from({length:4*n*n*n},()=>random()*256)
  const texture=new T.Data3DTexture(voxels,n,n,n)
  texture.name='Spindrift | turbulence'
  texture.wrapS=texture.wrapT=texture.wrapR=T.RepeatWrapping
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.magFilter=T.LinearFilter
  texture.generateMipmaps=true
  texture.needsUpdate=true
  const shared={
    eddies:{value:texture},wind:{value:new T.Vector2()},sun:{value:new T.Vector3()},
    daylight:{value:1},storm:{value:0},flash:{value:0},motion:{value:1},focal:{value:800},seconds:{value:0}
  }
  const attribute=()=>new T.InstancedBufferAttribute(new Float32Array(sim.capacity*4),4).setUsage(T.DynamicDrawUsage)
  const base=attribute(),flow=attribute(),timing=attribute(),kind=attribute()
  const meshes:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>[]=[]
  // Spray nearest the observer scatters light from the fireball (order 12).
  // Restrict the far-side fan in the shader when the core hides it.
  for(const [layer,order] of [['SHEET',12.1],['CLOUD',12.2],['DROP',12.3]] as const) {
    const g=geometry(layer,low)
    g.setAttribute('base',base)
    g.setAttribute('flow',flow)
    g.setAttribute('timing',timing)
    g.setAttribute('kind',kind)
    const name='Spindrift | '+layer.toLowerCase()
    const material=new T.ShaderMaterial({
      name,vertexShader:vertex,fragmentShader:fragment,
      uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),...shared},
      defines:{[layer]:1,...(low?{SMALL:1}:{})},fog:true,
      transparent:true,depthWrite:false,forceSinglePass:true,
      side:layer==='SHEET'?T.DoubleSide:T.FrontSide
    })
    const mesh=new T.Mesh(g,material)
    mesh.name=name
    mesh.matrixAutoUpdate=false
    mesh.raycast=()=>{}
    mesh.renderOrder=order
    mesh.frustumCulled=false
    meshes.push(mesh)
    group.add(mesh)
  }
  ctx.root.add(group)
  let strike=-Infinity, height=ctx.canvas?.height||800, disposed=false
  const frustum=new T.Frustum(), projection=new T.Matrix4(), bounds=new T.Sphere()
  function commit(n:number) {
    for(const mesh of meshes) mesh.geometry.instanceCount=n
    if(n) for(const a of [base,flow,timing,kind]) {
      a.clearUpdateRanges();a.addUpdateRange(0,n*4)
      a.needsUpdate=true
    }
  }
  return {
    step:sim.step,
    onEvent(e) {
      sim.onEvent(e)
      if(e.kind==='hit' && e.hit.type==='lightning') strike=ctx.frame.time
      if(e.kind==='ui' && e.action==='reset') {strike=-Infinity;commit(0)}
    },
    resize(_w,h,ratio) {height=h*ratio},
    update(f) {
      group.visible=f.mode!=='globe'
      if(!group.visible || !sim.bursts.length) {commit(0);return}
      shared.wind.value.copy(f.wind)
      shared.seconds.value=f.time
      shared.sun.value.copy(f.sun)
      shared.daylight.value=f.daylight
      shared.storm.value=clamp(f.storm??0,0,1)
      shared.flash.value=f.reducedMotion?0:Math.exp(-13.3*Math.max(0,f.time-strike))
      shared.motion.value=f.reducedMotion?.55:1
      const camera=ctx.camera, eye=camera.position
      shared.focal.value=height*.5*camera.projectionMatrix.elements[5]
      camera.updateMatrixWorld()
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      let count=0
      for(const b of sim.bursts) {
        const age=f.time-b.start
        bounds.center.set(b.x,b.y,b.z)
        bounds.radius=b.width+Math.min(age,2.8)*(b.up*1.35+b.out+Math.abs(b.slide))+12*age
        if(!frustum.intersectsSphere(bounds) ||
          eye.distanceToSquared(bounds.center)>(bounds.radius+Math.min(low?1640:2900,(b.width+b.up)*57))**2) continue
        base.setXYZW(count,b.x,b.y,b.z,b.width)
        flow.setXYZW(count,b.nx,b.nz,b.up,b.out)
        timing.setXYZW(count,age,b.life,(b.seed&65535)*Math.PI/32768,b.slide)
        kind.setXYZW(count,Number(b.source==='shore'),Number(b.source==='meteor'),Number(radial(b.source)),
          Number(b.source==='return' && Math.abs(b.y-SEA)<.3))
        count++
      }
      commit(count)
    },
    dispose() {
      if(disposed) return
      disposed=true
      sim.reset()
      group.removeFromParent()
      for(const mesh of meshes) {mesh.geometry.dispose();mesh.material.dispose()}
      texture.dispose()
      group.clear()
    }
  }
}
