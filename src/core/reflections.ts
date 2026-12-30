import {
  Camera, CubeCamera, CubeTexture, HalfFloatType, LinearMipmapLinearFilter, Material, Mesh,
  Object3D, Vector3, WebGLCoordinateSystem, WebGLCubeRenderTarget,
} from 'three'
import type {Context,System} from './types'
import {saturate} from './math'

export interface ReflectionSystem extends System {capture():void}
const layer=21
const header=`
  uniform samplerCube blockLight;
  uniform vec3 blockOrigin;
  uniform float blockWeight;
  vec3 districtImage(vec3 p, vec3 dir, float lod, vec3 base, float amount) {
    if(blockWeight<.002)return base;
    // Parallax correction against the local street volume. Approximate the
    // opposing wall and bound the offset in the last few metres of the blend.
    vec3 delta=p-blockOrigin;
    float range=dot(delta,delta);
    float fade=1.-smoothstep(280.,2116.,range);
    if(fade<.002)return base;
    float along=dot(delta,dir);
    float k=max(5.,sqrt(max(1.,1024.-range+along*along))-along);
    vec3 ray=normalize(delta+dir*k);
    vec3 c=textureLod(blockLight,ray,lod).rgb;
    c=c/(1.+.18*c);
    return mix(base,c,fade*amount*blockWeight);
  }
`

// High tier only. Two small cube targets alternate so the material never
// samples the framebuffer being written. Each face uses the real district,
// light, depth and shadows. Never re-render the moving cars or the hydrants'
// spray into their own reflections. One face at most per displayed frame.
export function reflections(ctx:Context):ReflectionSystem {
  const {scene,camera}=ctx
  if(ctx.mobile||ctx.tier!=='high'||!ctx.renderer.extensions.has('EXT_color_buffer_float'))
    return {capture(){},dispose(){}}
  const front={value:null as CubeTexture|null},origin={value:new Vector3()},weight={value:0}
  const buffers=[0,1].map(i=>{
    const t=new WebGLCubeRenderTarget(224,{type:HalfFloatType,generateMipmaps:true,minFilter:LinearMipmapLinearFilter})
    t.texture.name='Street radiance '+i
    return t
  })
  const probe=new CubeCamera(.46,490,buffers[0])
  probe.layers.set(layer)
  probe.coordinateSystem=WebGLCoordinateSystem
  probe.updateCoordinateSystem()
  const subscribed:Object3D[]=[]
  const installed=new Map<Material,()=>void>()
  function decorate(mat:Material){
    if(installed.has(mat))return
    const type=mat.name
    const vehicle=type==='Street coachwork and laminated glass'||type==='Coachwork clearcoat, optics and trim'
    const port=type==='Marine finishes',shop=type==='Shops / physical street frontage'
    const home=type==='Evanston / residential finishes'
    if(!vehicle&&!port&&!shop&&!home)return
    const old=mat.onBeforeCompile,key=mat.customProgramCacheKey
    const variant=key.call(mat)+'/local-light-v1'
    mat.customProgramCacheKey=()=>variant
    mat.onBeforeCompile=function(s,r) {
      old.call(this,s,r)
      if(s.fragmentShader.includes('uniform samplerCube blockLight;'))return
      s.uniforms.blockLight=front
      s.uniforms.blockOrigin=origin
      s.uniforms.blockWeight=weight
      let fragment=header+s.fragmentShader
      if(vehicle)fragment=fragment.replace(
        'if (windowPane || finishCode==2.) {',
        `vec3 coachPosition=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
        street=districtImage(coachPosition,refl,windowPane?.43:1.41,street,.89);
        if (windowPane || finishCode==2.) {`
      )
      if(port)fragment=fragment.replace('diffuseColor.rgb*=vec3(.15,.274,.40)',`
        vec3 glazingPosition=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
        portHDR=districtImage(glazingPosition,reflection,.46,portHDR*portSun,.88)/max(.17,portSun);
        diffuseColor.rgb*=vec3(.15,.274,.40)`)
      if(home)fragment=fragment.replace(
        'float reflectance=.09+.47*fresnel+.027*turn;',
        `vec3 panePosition=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
        reflection=districtImage(panePosition,worldRay,.46+fogged*2.1,reflection,.91);
        float reflectance=.115+.52*fresnel+.027*turn;`
      )
      if(shop)fragment=fragment.replace(
        'vec3 street = shopReflection(reflect(-eye,glassN), shopNight, shopStorm);',
        `vec3 shopRay=reflect(-eye,glassN);
        vec3 street=districtImage(vShopWorld,shopRay,.86,shopReflection(shopRay,shopNight,shopStorm),.79);`
      )
      s.fragmentShader=fragment
    }
    mat.needsUpdate=true
    installed.set(mat,()=>{mat.customProgramCacheKey=key;mat.onBeforeCompile=old})
  }
  ctx.root.traverse(o=>{
    const m=o as Mesh
    const mat=m.material
    if(mat&&!Array.isArray(mat))decorate(mat)
    if((o as Object3D & {isLight?:boolean}).isLight||(!Array.isArray(mat)&&mat&&(
      /^(City sky|District facades|Landmarks \/ architectural cladding|Ground \/ |Shops \/ physical)/.test(mat.name)||
      /^(Z only |Facades |Homes |streets\/|botany\/|Street shops|Facade detail |canopy\/|Woodland \/|gardens\/|Garden \/ |Distribution poles|Catenaries|Lawns \/ (clipped turf|garden paving))/.test(o.name)
    ))){
      if(!o.layers.isEnabled(layer)){o.layers.enable(layer);subscribed.push(o)}
    }
  })
  const group=ctx.root.getObjectByName('Moving traffic')
  // Porches and nearby houses are streamed after the base geometry. Do not
  // retain their old meshes in the subscription list as the camera moves.
  const homes=ctx.root.getObjectByName('Residential neighbourhood')
  let next=0,face=-1,day=-2,storm=0,urgent=false,due=0,captured=0
  let stopped=false
  function capture(){
    const renderer=ctx.renderer
    if(stopped||ctx.frame.mode!=='street'||ctx.frame.paused)return
    const now=ctx.frame.realTime
    const c=camera.position
    const distance=c.distanceToSquared(origin.value)
    if(face<0){
      if(front.value&&distance<9**2&&!urgent&&Math.abs(day-ctx.frame.daylight)<.083&&Math.abs(storm-(ctx.frame.storm??0))<.18)return
      if(now<due&&distance<32**2)return
      if(homes)for(const mesh of homes.children)mesh.layers.enable(layer)
      probe.position.copy(c)
      probe.updateMatrixWorld()
      day=ctx.frame.daylight;storm=ctx.frame.storm??0
      urgent=false;face=0
    }
    const prev=renderer.getRenderTarget(),cube=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel()
    const shadows=renderer.shadowMap
    const auto=shadows.autoUpdate,needs=shadows.needsUpdate,oldWeight=weight.value
    try {
      shadows.autoUpdate=shadows.needsUpdate=false
      weight.value=0
      const target=buffers[next]
      target.texture.generateMipmaps=face===5
      renderer.setRenderTarget(target,face)
      renderer.render(scene,probe.children[face] as Camera)
      if(++face===6){
        front.value=target.texture;next=1-next
        captured=now;origin.value.copy(probe.position)
        face=-1;due=now+.31
      }
    } catch(error){
      stopped=true;front.value=null
      console.warn('Local reflections disabled',error)
    } finally {
      renderer.setRenderTarget(prev,cube,level)
      weight.value=front.value?oldWeight:0
      shadows.autoUpdate=auto;shadows.needsUpdate=needs
    }
  }
  return {
    capture,
    restoreGraphics(){
      face=-1;front.value=null;weight.value=0;due=0
    },
    update(f){
      if(group && installed.size<6){
        for(const m of group.children)if(m instanceof Mesh&&!Array.isArray(m.material))decorate(m.material)
      }
      if(stopped||f.mode!=='street'){weight.value=0;face=-1;return}
      const d=camera.position.distanceTo(origin.value)
      weight.value=front.value?saturate((f.realTime-captured)/.25)*saturate(2-d/11):0
    },
    onEvent(e){
      if(e.kind==='ui'&&e.action==='reset'){
        face=-1;front.value=null;weight.value=0;due=0
      }
      if(e.kind==='break'&&Math.hypot(camera.position.x-e.x,camera.position.z-e.z)<85)urgent=true
    },
    dispose(){
      stopped=true
      if(homes)for(const mesh of homes.children)mesh.layers.disable(layer)
      for(const obj of subscribed)obj.layers.disable(layer)
      for(const undo of installed.values())undo()
      front.value=null
      for(const t of buffers)t.dispose()
      installed.clear();subscribed.length=0
    }
  }
}
