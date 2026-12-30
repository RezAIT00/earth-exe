import {
  DepthTexture,DirectionalLight,LessEqualCompare,LinearFilter,Mesh,RedFormat,Scene,UnsignedIntType,
  Vector3,Vector4,WebGLRenderTarget,
} from 'three'
import type {Context,Frame,SimEvent} from '../../core/types'

// A second, district-sized orthographic view shares the original depth
// shaders, including the deforming floor transforms and the foliage atlas.
// It is independent of the player, so a dolly through town costs no
// additional scene draws until the sun or a casting building moves.
export function districtSun(ctx:Context,low:boolean){
  let r=ctx.renderer
  if(!r?.render||!ctx.city?.map?.radius||!r.capabilities.maxTextures||r.capabilities.maxTextures<16)return
  if(low || (import.meta.env?.DEV&&new URLSearchParams(location.search).has('localshadows')))return
  const extent=ctx.city.map.radius*1.347
  const residential=ctx.city.map.id==='evanston'
  const side=Math.min(r.capabilities.maxTextureSize,3072)
  const height=Math.round(side*2/3)
  const depth=new DepthTexture(side,height,UnsignedIntType)
  depth.compareFunction=LessEqualCompare
  depth.minFilter=depth.magFilter=LinearFilter
  depth.name='District / sunlight'
  const buffer=new WebGLRenderTarget(side,height,{format:RedFormat,depthTexture:depth,depthBuffer:true})
  const light=new DirectionalLight(),sun=light.shadow
  const camera=sun.camera
  camera.near=2;camera.far=8200
  camera.left=-extent;camera.right=extent
  light.target.position.y=residential?10:121
  light.target.updateMatrixWorld()
  const scene=new Scene(),loaded=new Vector3(0,-1,0)
  const shape=new Vector4(1/side,1/height,0,0)
  let ready=false,dirty=true,next=0,stop=0,lastTime=-1
  function populate(){
    ctx.root.traverse(o=>{
      if(!(o instanceof Mesh)||!o.castShadow||!o.customDepthMaterial)return
      // Custom landmark shells replace ordinary building faces. Without
      // them distant streets lose the tower's shadow outside the near map.
      if(o.userData.buildingId===undefined&&!/^(Facades \d+|Homes survey|Woodland \/ crown survey)$/.test(o.name))return
      const m=new Mesh(o.geometry,o.customDepthMaterial)
      m.name='District shade / '+o.name
      m.matrixAutoUpdate=false
      m.matrix.copy(o.matrixWorld)
      m.frustumCulled=false
      scene.add(m)
    })
    ready=true
  }
  return {
    uniforms:{ cityReachMap:{value:depth}, cityReachMatrix:{value:sun.matrix}, cityReachShape:{value:shape} },
    restoreGraphics(){
      r=ctx.renderer
      loaded.set(0,-1,0)
      shape.w=0
      dirty=true;lastTime=-1;next=0
    },
    onEvent(e:SimEvent){
      if(e.kind==='ui'&&e.action==='reset'){dirty=true;lastTime=-1;next=stop=0;return}
      if(e.kind==='hit'&&e.hit.type!=='burn'){
        stop=ctx.frame.time+1.8
        dirty=true
      }
      if(e.kind==='break'||e.kind==='settle')dirty=true
    },
    update(f:Frame){
      if(!ready)populate()
      if(!scene.children.length)return
      const shifted=loaded.distanceToSquared(f.sun)>.000002
      if(!shifted&&(!dirty||f.realTime<next||(f.paused&&lastTime===f.time)))return
      lastTime=f.time
      loaded.copy(f.sun)
      light.position.copy(f.sun).multiplyScalar(4100).add(light.target.position)
      light.updateMatrixWorld()
      const v=extent*Math.abs(f.sun.y)+(residential?61:527)
      camera.top=v;camera.bottom=-v
      camera.updateProjectionMatrix()
      sun.updateMatrices(light)
      shape.z=Math.max(1.1,extent/side*2.9)/camera.far
      shape.w=1
      const previous=r.getRenderTarget(),face=r.getActiveCubeFace(),level=r.getActiveMipmapLevel()
      const pending=r.shadowMap.needsUpdate
      try{
        r.setRenderTarget(buffer)
        r.render(scene,camera)
      }finally{
        r.setRenderTarget(previous,face,level)
        r.shadowMap.needsUpdate=pending
      }
      next=f.realTime+.28
      dirty=f.time<stop
    },
    dispose(){scene.clear();buffer.dispose();light.dispose()},
  }
}
export const wideSun=/* glsl */`
  uniform highp sampler2DShadow cityReachMap;
  uniform mat4 cityReachMatrix;
  uniform vec4 cityReachShape;
  float districtLight(vec3 p) {
    vec3 coord=(cityReachMatrix*vec4(p,1.)).xyz;
    vec2 edge=min(coord.xy,1.-coord.xy);
    float zone=smoothstep(.0,.022,min(edge.x,edge.y))*cityReachShape.w;
    if(zone<=.0)return .78;
    coord.z-=cityReachShape.z;
    vec2 tap=cityReachShape.xy;
    vec3 x=vec3(.728*tap.x,.252*tap.y,0.);
    vec3 y=vec3(-.252*tap.x,.728*tap.y,0.);
    float lit=texture(cityReachMap,coord);
    lit=(lit*2.+texture(cityReachMap,coord+x)+texture(cityReachMap,coord-x)
         +texture(cityReachMap,coord+y)+texture(cityReachMap,coord-y))*(1./6.);
    return mix(.78,.115+.87*lit,zone);
  }
`
