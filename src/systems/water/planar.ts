import {
  Color, DirectionalLight, Frustum, HalfFloatType, HemisphereLight, LinearFilter, Matrix4,
  Mesh, PerspectiveCamera, Plane, PointLight, Scene, Vector3, Vector4, WebGLRenderTarget,
  type Texture
} from 'three'
import type {Context} from '../../core/types'
import {SEA} from './surface'

// Retain the real deck and tower vertices. A low bank or an open truss
// cannot be reconstructed from the district's height field alone.
export function reflectCamera(source:PerspectiveCamera,eye:PerspectiveCamera,
  water:Plane,clip:Vector4,q:Vector4,look:Vector3){
  source.updateMatrixWorld()
  eye.position.copy(source.position)
  eye.position.y=2*SEA-source.position.y
  source.getWorldDirection(look)
  look.y*=-1
  eye.up.set(0,1,0).applyQuaternion(source.quaternion)
  eye.up.y*=-1
  eye.lookAt(look.add(eye.position))
  eye.updateMatrixWorld()
  eye.near=source.near
  eye.far=source.far
  const p=eye.projectionMatrix.copy(source.projectionMatrix).elements
  // Guard band for rays deflected by surface waves.
  p[0]*=.85;p[5]*=.85
  // Move the near clip onto the waterline. Submerged piles, sunk decking,
  // fallen stonework and the ship's keel must not appear above the water.
  water.normal.set(0,1,0)
  water.constant=-SEA
  water.applyMatrix4(eye.matrixWorldInverse)
  clip.set(water.normal.x,water.normal.y,water.normal.z,water.constant)
  q.set((Math.sign(clip.x)+p[8])/p[0],(Math.sign(clip.y)+p[9])/p[5],-1,(1+p[10])/p[14])
  const dot=clip.dot(q)
  if(dot<=.00001)return false
  clip.multiplyScalar(2/dot)
  p[2]=clip.x;p[6]=clip.y;p[10]=clip.z+1;p[14]=clip.w
  eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
  return true
}

function revision(m:Mesh){
  const p=m.geometry.attributes.position
  return 'version' in p?p.version:p.data.version
}
interface Instance {source:Mesh;copy:Mesh;version:number}
export function waterfront(ctx:Context,low:boolean,visible:(cam:PerspectiveCamera)=>boolean){
  const uniforms={
    harborPlate:{value:null as Texture|null},harborProject:{value:new Matrix4()},harborReady:{value:0}
  }
  const {camera}=ctx
  const scene=new Scene(),eye=new PerspectiveCamera()
  const water=new Plane(),clip=new Vector4(),q=new Vector4(),look=new Vector3()
  const sky=new HemisphereLight(),sun=new DirectionalLight()
  const sources:Instance[]=[]
  const sparks:PointLight[]=[]
  const oldColor=new Color(),clipView=new Matrix4(),frustum=new Frustum()
  let sourceSky:HemisphereLight|undefined,sourceSun:DirectionalLight|undefined
  let reflectsMotion=false
  let ready=false,last=-1,day=-1,weather=-1,stamp=-1
  const lastEye=new Vector3(),lastDirection=new Vector3(),direction=new Vector3()
  let buffer:WebGLRenderTarget|undefined
  function scan(){
    ctx.root.traverse(o=>{
      if(o instanceof DirectionalLight&&(!sourceSun||o.intensity>sourceSun.intensity))sourceSun=o
      if(o instanceof HemisphereLight)sourceSky=o
      if(!(o instanceof Mesh)||!o.userData.harborReflection)return
      if(o.userData.harborMotion)reflectsMotion=true
      const copy=new Mesh(o.geometry,o.material)
      copy.name='Harbor reflection / '+o.name
      copy.matrixAutoUpdate=false
      copy.matrix.copy(o.matrixWorld)
      scene.add(copy)
      sources.push({source:o,copy,version:-1})
    })
    // Keep exactly the lighting layout of the main city view. A missing
    // shadow or point light would force the driver to compile another
    // variant of each glass and masonry shader on the first trip to water.
    sun.castShadow=sourceSun?.castShadow??false
    for(const _ of ctx.impactLights??[])sparks.push(new PointLight())
    scene.add(sky,sun,sun.target,...sparks)
    ready=true
  }
  function render(){
    const r=ctx.renderer
    uniforms.harborReady.value=0
    if(low||!r?.render||!r.capabilities?.isWebGL2||!r.extensions.has('EXT_color_buffer_float'))return
    if(!ready)scan()
    if(!sources.length||!visible(camera))return
    // A comparison sampler needs a real depth texture, even if no mesh is
    // receiving shadows yet. The first main pass allocates it.
    if(sourceSun?.castShadow&&!sourceSun.shadow.map)return
    const f=ctx.frame
    camera.getWorldDirection(direction)
    const move=lastEye.distanceToSquared(camera.position),turn=lastDirection.distanceToSquared(direction)
    const moving=move>.0025||turn>.0000002
    const changing=day!==f.daylight||weather!==(f.storm??0)||stamp>f.time
    const changed=sources.some(o=>o.source.visible!==o.copy.visible||revision(o.source)!==o.version)
    // A static photo may accumulate dozens of frames. The optical image
    // remains fixed until the lights, eye or geometry change. Ripples still
    // use the live simulation clock on every main pass.
    const elapsed=f.realTime-last
    // Reprojection hides larger lateral translations high above the bay.
    // A close pier keeps a tight parallax budget. Light changes, falling
    // sections and camera cuts always bypass the interval.
    const budget=Math.min(7.5,Math.max(1.5,(camera.position.y-SEA)*.036))
    const waterShow=reflectsMotion&&stamp!==f.time
    const interval=moving?(budget>3?.062:.041):waterShow?.075:.22
    if(buffer&&!changing&&!changed&&move<budget*budget&&turn<.00024&&elapsed>=0&&elapsed<interval){
      uniforms.harborReady.value=1
      return
    }
    if(!reflectCamera(camera,eye,water,clip,q,look))return
    clipView.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse)
    frustum.setFromProjectionMatrix(clipView)
    let count=0
    for(const e of sources){
      const m=e.source
      e.copy.visible=m.visible
      e.copy.receiveShadow=m.receiveShadow&&!!sourceSun?.shadow.map
      e.version=revision(m)
      if(!m.visible)continue
      e.copy.matrix.copy(m.matrixWorld)
      e.copy.matrixWorldNeedsUpdate=true
      if(frustum.intersectsObject(m))count++
    }
    if(count===0){last=-1;return}
    if(!buffer){
      const width=ctx.canvas.width>1400?768:544
      buffer=new WebGLRenderTarget(width,Math.round(width*.58),{
        type:HalfFloatType,minFilter:LinearFilter,magFilter:LinearFilter,generateMipmaps:false
      })
      buffer.texture.name='Water | under-bridge view'
      uniforms.harborPlate.value=buffer.texture
    }
    sky.color.copy(sourceSky?.color??sky.color)
    if(sourceSky)sky.groundColor.copy(sourceSky.groundColor)
    sky.intensity=sourceSky?.intensity??.94
    if(sourceSun)sun.color.copy(sourceSun.color)
    sun.position.copy(f.sun).multiplyScalar(2000)
    for(let i=0;i<sparks.length;i++){
      const impact=ctx.impactLights![i],copy=sparks[i]
      copy.position.copy(impact.position)
      copy.color.copy(impact.color)
      copy.intensity=impact.intensity
      copy.distance=impact.distance
      copy.decay=impact.decay
    }
    sun.intensity=sourceSun?.intensity??2.6*f.daylight
    scene.environment=ctx.scene.environment
    scene.environmentIntensity=ctx.scene.environmentIntensity
    scene.environmentRotation.copy(ctx.scene.environmentRotation)
    scene.fog=ctx.scene.fog
    const prev=r.getRenderTarget(),face=r.getActiveCubeFace(),mip=r.getActiveMipmapLevel()
    const color=r.getClearColor(oldColor),alpha=r.getClearAlpha(),clear=r.autoClear
    const shadow=r.shadowMap.needsUpdate,auto=r.shadowMap.autoUpdate,own=sun.shadow
    try{
      // A reflection may read the most recent city shadow, but must never
      // clear it or consume a pending update before the full scene draws.
      if(sourceSun)sun.shadow=sourceSun.shadow
      r.shadowMap.needsUpdate=r.shadowMap.autoUpdate=false
      r.setRenderTarget(buffer)
      r.setClearColor(0,0)
      r.autoClear=false
      r.clear()
      r.render(scene,eye)
    }finally{
      sun.shadow=own
      r.shadowMap.autoUpdate=auto
      r.setRenderTarget(prev,face,mip)
      r.setClearColor(color,alpha)
      r.autoClear=clear
      r.shadowMap.needsUpdate=shadow
    }
    uniforms.harborProject.value.copy(clipView)
    uniforms.harborReady.value=1
    lastEye.copy(camera.position);lastDirection.copy(direction)
    last=f.realTime;stamp=f.time;day=f.daylight;weather=f.storm??0
  }
  function restoreGraphics(){
    last=day=stamp=-1
    uniforms.harborReady.value=0
  }
  return {uniforms,render,restoreGraphics,dispose(){
    buffer?.dispose()
    uniforms.harborPlate.value=null
    uniforms.harborReady.value=0
    buffer=undefined
    scene.environment=null
    scene.clear()
    sources.length=0
    for(const copy of sparks)copy.dispose()
    sparks.length=0
    sky.dispose();sun.dispose()
  }}
}

export const harborCode=/* glsl */`
  uniform sampler2D harborPlate;
  uniform mat4 harborProject;
  uniform float harborReady;
  vec3 mirrorHarbor(vec3 delta,vec3 original,float daylight){
    if(harborReady<.5)return original;
    // Reproject the point on the water, so a camera pan between captures
    // moves the reflection with the pier, including when zooming.
    vec4 clip=harborProject*vec4(vec3(vPoint.x,${SEA},vPoint.z)+delta,1.);
    vec2 pos=.5+.5*clip.xy/max(.001,clip.w);
    float edge=max(abs(pos.x-.5),abs(pos.y-.5));
    if(edge>.5||clip.w<.01)return original;
    vec4 glow=textureLod(harborPlate,pos,0.);
    // Fractional alpha is the projected coverage at a cable or pier edge.
    // The texture is premultiplied by linear filtering against clear black.
    float coverage=.946*(1.-smoothstep(.454,.5,edge));
    return original*(1.-coverage*glow.a)+min(glow.rgb,vec3(4.))*coverage*mix(1.76,.94,daylight);
  }
`
