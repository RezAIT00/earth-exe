import {
  BackSide, Color, HalfFloatType, Mesh, NoBlending, RedFormat, Scene, ShaderMaterial,
  Vector2, Vector4, WebGLRenderTarget, type BoxGeometry, type Group,
} from 'three'
import type { Context } from '../../core/types'

type Box = Mesh<BoxGeometry, ShaderMaterial>

// Each cloud occupies a different rectangle. Filtering radiance, opacity and
// view distance with the same weights prevents a dark or near-camera outline
// along a thin strand of condensate. Only the last lookup is full-resolution.
// The GPU tests this reconstructed depth against the original building edges.
const vertexShader = /* glsl */`
varying vec3 vClip;
#ifdef CLOUD_DETAIL
  varying vec3 vWorldRay;
#endif
void main(){
  #ifdef CLOUD_DETAIL
    vWorldRay=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;
  #endif
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  vClip=gl_Position.xyw;
}
`

const resolveShader = (detail:string) => /* glsl */`
varying vec3 vClip;
uniform mat4 projectionMatrix;
uniform vec4 uCell;
uniform vec2 uStep;
uniform sampler2D uRadiance, uDistance;
#ifdef CLOUD_DETAIL
  varying vec3 vWorldRay;
  ${detail}
#endif
void main(){
  vec2 screen=.5+.5*vClip.xy/vClip.z;
  vec2 uv=(uCell.xy+clamp(screen*uCell.zw,vec2(.5),uCell.zw-.5))*uStep;
  vec4 air=texture2D(uRadiance,uv);
  if(air.a<.0005)discard;
  float depth=texture2D(uDistance,uv).r/air.a;
  gl_FragDepth=.5*(1.-projectionMatrix[2].z+projectionMatrix[3].z/max(.01,depth));
  gl_FragColor=vec4(air.rgb/air.a,air.a);
  #ifdef CLOUD_DETAIL
    gl_FragColor=resolveDetail(gl_FragColor,cameraPosition+vWorldRay*(depth/vClip.z),uv);
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

// Size the shared surface once per pixel budget, even as the storm count
// changes. Exact integer tiles at 2, 3, 4 or 5 across prevent edge bleed.
export function stormGrid(width:number,height:number,count:number,small:boolean) {
  const columns=Math.max(2,Math.ceil(Math.sqrt(count)))
  const ratio=Math.min(1,(small?1152:1920)/width,(small?696:1128)/height)
  const w=Math.max(12,12*Math.ceil(width*ratio/12))
  const h=Math.max(12,12*Math.ceil(height*ratio/12))
  return {columns,w,h,cw:Math.floor(w/columns),ch:Math.floor(h/columns)}
}

export function stormDensity(disasters?:Context['frame']['disasters']){
  if(!disasters||disasters.length<3)return 1
  let load=0
  for(const d of disasters){
    if(d.type==='atomic'||d.type==='tornado'||d.type==='volcano'||d.type==='wave')load+=1
    else if(d.type==='hail'||d.type==='sinkhole'||d.type==='singularity'||d.type==='meteor')load+=.57
  }
  return Math.max(.725,1-.079*Math.max(0,load-1.62))
}

export function createStormAtlas(ctx:Context,root:Group,bodies:Box[],small:boolean) {
  const {renderer,camera}=ctx
  if(!renderer?.extensions?.has('EXT_color_buffer_float')||
     renderer.capabilities.logarithmicDepthBuffer||renderer.capabilities.reversedDepthBuffer)return
  const scene=new Scene()
  scene.name='Atmosphere integration'
  scene.fog=ctx.scene.fog
  const target=new WebGLRenderTarget(1,1,{type:HalfFloatType,count:2,depthBuffer:false})
  const [radiance,distance]=target.textures
  radiance.name='Atmosphere / light and opacity'
  distance.name='Atmosphere / weighted distance'
  distance.format=RedFormat
  const step=new Vector2(1,1)
  const background=new Color()
  const entries:{mesh:Box;proxy:Box;cell:Vector4;owner:Group;scale:number}[]=[]
  function attach(mesh:Box,owner:Group,scale=1,detail='') {
    const ray=mesh.material
    const cell=new Vector4()
    const {blending,blendSrc,blendDst,blendSrcAlpha,blendDstAlpha}=ray
    ray.defines.CLOUD_LAYER=1
    ray.depthTest=ray.transparent=ray.toneMapped=false
    ray.blending=NoBlending
    const uniforms={...ray.uniforms,
      uCell:{value:cell},uStep:{value:step},uRadiance:{value:radiance},uDistance:{value:distance}}
    // Keep the samplers out of the ray pass to avoid framebuffer feedback.
    ray.uniforms.uCell=uniforms.uCell
    ray.uniforms.uStep=uniforms.uStep
    const proxy=new Mesh(mesh.geometry,ray)
    proxy.name='Atmosphere / '+mesh.name
    proxy.matrixAutoUpdate=false
    scene.add(proxy)
    mesh.material=new ShaderMaterial({
      name:'Atmosphere resolve / '+mesh.name,uniforms,vertexShader,fragmentShader:resolveShader(detail),
      defines:detail?{CLOUD_DETAIL:1}:{}, 
      side:BackSide,depthWrite:false,transparent:true,blending,blendSrc,blendDst,blendSrcAlpha,blendDstAlpha,
    })
    const entry={mesh,proxy,cell,owner,scale}
    entries.push(entry)
    return ()=>{
      const i=entries.indexOf(entry)
      if(i<0)return
      entries.splice(i,1)
      proxy.removeFromParent()
      proxy.material.dispose()
    }
  }
  for(const mesh of bodies)attach(mesh,root)
  const enabled=(m:Box,owner:Group)=>owner.visible&&m.visible&&!!m.parent?.visible
  return {
    attach,
    compile() {
      scene.fog=ctx.scene.fog
      return ctx.renderer.compileAsync(scene,camera)
    },
    draw() {
      const renderer=ctx.renderer
      let count=0
      for(const entry of entries)if(enabled(entry.mesh,entry.owner))count++
      if(!count)return
      const {columns,w,h,cw,ch}=stormGrid(ctx.canvas.width,ctx.canvas.height,count,small)
      target.setSize(w,h)
      step.set(1/w,1/h)
      scene.fog=ctx.scene.fog
      let k=0
      // The pressure wave and steam can share a coarser integration grid
      // with other active disasters. Preserve per-pixel depth and close
      // eddies on the resolve. The backing textures never need reallocation.
      const pressure=stormDensity(ctx.frame?.disasters)
      for(const {mesh,proxy,cell,owner,scale} of entries) {
        proxy.visible=enabled(mesh,owner)
        if(!proxy.visible)continue
        cell.set(k%columns*cw,Math.floor(k/columns)*ch,Math.ceil(cw*scale*pressure),Math.ceil(ch*scale*pressure))
        mesh.updateWorldMatrix(true,false)
        proxy.matrix.copy(mesh.matrixWorld)
        proxy.matrixWorldNeedsUpdate=true
        k++
      }
      const previous=renderer.getRenderTarget(),alpha=renderer.getClearAlpha()
      const shadows=renderer.shadowMap,auto=shadows.autoUpdate,needs=shadows.needsUpdate
      renderer.getClearColor(background)
      try {
        shadows.autoUpdate=shadows.needsUpdate=false
        renderer.setClearColor(0,0)
        renderer.setRenderTarget(target)
        renderer.render(scene,camera)
      } finally {
        renderer.setRenderTarget(previous)
        renderer.setClearColor(background,alpha)
        shadows.autoUpdate=auto
        shadows.needsUpdate=needs
      }
    },
    dispose() {
      for(const {proxy} of entries)proxy.material.dispose()
      target.dispose()
      entries.length=0
      scene.clear()
    },
  }
}
