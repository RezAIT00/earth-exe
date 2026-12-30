import {
  Camera, CubeCamera, CubeTexture, HalfFloatType, LinearMipmapLinearFilter, MathUtils,
  Mesh, Object3D, Vector2, Vector3, WebGLCoordinateSystem, WebGLCubeRenderTarget,
  type Texture,
} from 'three'
import type {Context, System} from '../../core/types'

type DaySky={
  clouds:{value:Texture},loaded:{value:number},azimuth:{value:Vector2},
  drift:{value:Vector2},elevationScale:{value:number}
}

export function windowLight(dome?:DaySky){
  return {
    glazingPlate:dome?.clouds??{value:null as Texture|null},
    glazingExposure:dome?.loaded??{value:0},
    glazingAxis:dome?.azimuth??{value:new Vector2(1,0)},
    glazingDrift:dome?.drift??{value:new Vector2()},
    glazingElevation:dome?.elevationScale??{value:1},
    distantLight:{value:null as CubeTexture|null},
    distantOrigin:{value:new Vector3()},
    distantWeight:{value:0},
  }
}
export type WindowLight=ReturnType<typeof windowLight>
export interface SkylineCapture extends System {capture():void}

// Distant surfaces use a real render of the district. The first 160 metres
// belong to the per-window ray trace, so a near building cannot cover the
// distant panorama. No second set of geometry or external maps is needed.
// Keep one face per frame, never write the texture being sampled, and
// refresh only after a material change in weather or the standing skyline.
const layer=22
export function skylineCapture(ctx:Context):SkylineCapture {
  const {scene,city,windowLight:light}=ctx
  if(!light || ctx.mobile || ctx.tier!=='high'||!city.buildings.some(b=>b.height>=67)||
     !ctx.renderer.extensions.has('EXT_color_buffer_float'))return {capture(){},dispose(){}}
  const subscribed:Object3D[]=[]
  ctx.root.traverse(o=>{
    const mat=(o as Mesh).material
    if((o as Object3D&{isLight?:boolean}).isLight||mat&&!Array.isArray(mat)&&(
      /^(City sky|District facades|Landmarks \/ architectural cladding|Ground \/ )/.test(mat.name)||
      /^(Z only |Facades |Water \| harbor|Skyline sector|Outer tree canopy|Shoreline and retaining walls|Residential ground beyond)/.test(o.name)
    )){
      if(o.layers.isEnabled(layer))return
      o.layers.enable(layer)
      subscribed.push(o)
    }
  })
  const buffers=[0,1].map(i=>{
    const target=new WebGLCubeRenderTarget(384,{type:HalfFloatType,generateMipmaps:true,minFilter:LinearMipmapLinearFilter})
    target.texture.name='Skyline radiance '+i
    return target
  })
  const camera=new CubeCamera(158,11000,buffers[0])
  camera.layers.set(layer)
  camera.coordinateSystem=WebGLCoordinateSystem
  camera.updateCoordinateSystem()
  let face=-1,next=0,stopped=false,dirty=true,earliest=0,captured=0
  // The sampled cube and the cube currently being filled can have different
  // weather. Keep the old one dimmed until all six new faces are coherent.
  let day=-1,storm=-1,plate=false,shootDay=-1,shootStorm=-1,shootPlate=false
  const {distantLight:front,distantOrigin:anchor,distantWeight:strength}=light
  const base=city.buildings.reduce((height,b)=>Math.max(height,Math.min(200,b.height*.5)),104)
  function capture(){
    const renderer=ctx.renderer
    if(stopped||ctx.frame.mode!=='orbit')return
    const {frame}=ctx
    const ready=light!.glazingExposure.value>.93
    if(face>=0&&(Math.abs(shootDay-frame.daylight)>.084||Math.abs(shootStorm-(frame.storm??0))>.21||ready!==shootPlate)){
      face=-1
      dirty=true
    }
    if(face<0) {
      if(!dirty&&Math.abs(day-frame.daylight)<.084&&Math.abs(storm-(frame.storm??0))<.21&&ready===plate)return
      if(front.value && frame.realTime<earliest)return
      shootDay=frame.daylight;shootStorm=frame.storm??0;shootPlate=ready
      dirty=false;face=0
      camera.position.set(0,base,0)
      camera.updateMatrixWorld()
    }
    const prev=renderer.getRenderTarget(),cube=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel()
    const shadows=renderer.shadowMap
    const auto=shadows.autoUpdate,needs=shadows.needsUpdate,w=strength.value
    try{
      // Do not capture the last set of reflected buildings recursively.
      strength.value=0
      shadows.autoUpdate=shadows.needsUpdate=false
      const target=buffers[next]
      target.texture.generateMipmaps=face===5
      renderer.setRenderTarget(target,face)
      renderer.render(scene,camera.children[face] as Camera)
      if(++face===6) {
        const first=!front.value
        front.value=target.texture
        anchor.value.copy(camera.position)
        if(first||Math.abs(day-shootDay)>.13||Math.abs(storm-shootStorm)>.28)captured=frame.realTime
        day=shootDay;storm=shootStorm;plate=shootPlate
        next=1-next;face=-1;earliest=frame.realTime+1.32
      }
    } catch(error) {
      stopped=true;front.value=null
      console.warn('Using analytic skyline reflections',error)
    } finally {
      renderer.setRenderTarget(prev,cube,level)
      strength.value=front.value?w:0
      shadows.autoUpdate=auto;shadows.needsUpdate=needs
    }
  }
  return {
    capture,
    restoreGraphics(){
      face=-1;front.value=null;strength.value=0
      dirty=true;earliest=0
    },
    update(f){
      const change=Math.max(Math.abs(day-f.daylight),Math.abs(storm-(f.storm??0))*.46)
      strength.value=front.value?MathUtils.smoothstep(f.realTime-captured,0,.31)*(1-MathUtils.smoothstep(change,.13,.38)):0
    },
    onEvent(e){
      if(e.kind==='break'&&e.b.height>32)dirty=true
      if(e.kind==='ui'&&e.action==='reset'){dirty=true;face=-1;earliest=0}
    },
    dispose(){
      stopped=true;front.value=null;strength.value=0
      for(const m of subscribed)m.layers.disable(layer)
      for(const t of buffers)t.dispose()
      subscribed.length=0
    },
  }
}

export const glazing=/* glsl */`
  uniform sampler2D glazingPlate;
  uniform float glazingExposure,glazingElevation;
  uniform vec2 glazingAxis,glazingDrift;
  #if defined(LAND_HIGH) || defined(FACADE_HIGH)
    uniform highp samplerCube distantLight;
    uniform vec3 distantOrigin;
    uniform float distantWeight;
  #endif

  // Dome and glass sample the same logarithmic radiance image, sun bearing
  // and wind phase. Keep a little blur to integrate panel roughness and
  // limit sparkle on distant mullions. The horizon goes to the city probe.
  vec3 glazingClouds(vec3 ray,vec3 sun,float footprint){
    float mu=max(0.,dot(ray,sun));
    float y=max(0.,ray.y);
    vec3 result=mix(vec3(.72,.833,.935),vec3(.111,.278,.543),sqrt(y));
    if(glazingExposure>.001&&ray.y>-.086){
      vec2 heading=ray.xz-glazingDrift*y*(1.-smoothstep(.90,.999,mu));
      float cs=dot(heading,glazingAxis);
      float sn=dot(heading,vec2(-glazingAxis.y,glazingAxis.x));
      float height=max(.001,ray.y*1.12+.063*(1.-smoothstep(.1,.54,y)));
      vec2 st=vec2(.5+atan(sn,cs+1e-7)*.1591549431,atan(height*glazingElevation,max(.00001,length(heading)))*.6366197724);
      float level=clamp(.72+log2(1.+footprint*1.31),.86,4.6);
      vec3 code=textureLod(glazingPlate,st,level).rgb;
      vec3 clouds=(exp2(code*6.)-1.)*.125;
      float edge=smoothstep(.51,.935,clouds.r/max(.001,clouds.b));
      clouds*=mix(vec3(.47,.818,1.12),vec3(.99,.962,.904),edge);
      clouds*=1.08/(1.+.48*pow(mu,4.)+.061*clouds.g);
      result=mix(result,clouds,glazingExposure*smoothstep(-.086,.033,ray.y));
    }
    return result;
  }
  vec3 glazingCity(vec3 pos,vec3 ray,vec3 env,float pixel) {
    vec3 result=env;
    #if defined(LAND_HIGH) || defined(FACADE_HIGH)
      // Intersect a cylindrical envelope around the district. Unlike a
      // camera-centred reflection map this accounts for the height of each
      // floor and moves the reflected horizon across a sloping facade.
      vec3 delta=pos-distantOrigin;
      float facing=dot(delta.xz,ray.xz);
      float horizontal=max(.01,dot(ray.xz,ray.xz));
      float d2=dot(delta.xz,delta.xz);
      float weight=distantWeight*(1.-smoothstep(245000.,990000.,d2));
      if(weight>.001 && ray.y<.45){
        float distanceToBlocks=(sqrt(max(1.,facing*facing+(1090000.-d2)*horizontal))-facing)/horizontal;
        #ifdef LAND_HIGH
          // Stop a downward ray where it meets the street. Projecting it
          // through the ground makes the opposite roof slide up the glass.
          if(ray.y<-.001)distanceToBlocks=min(distanceToBlocks,max(0.,pos.y)/-ray.y);
        #endif
        vec3 probe=normalize(delta+distanceToBlocks*ray);
        float lod=min(3.8,.18+log2(1.+pixel*.32));
        vec3 image=textureLod(distantLight,probe,lod).rgb;
        float highCloud=1.-smoothstep(.075,.298,ray.y);
        #ifdef LAND_HIGH
          // At the skyline the probe contains the same sky as the plate.
          // Prefer the higher resolution plate above the distant rooftops.
          float belt=1.-smoothstep(.0,.143,probe.y);
          result=mix(env,image,weight*highCloud*(.14+.73*belt));
        #else
          float fade=1.-smoothstep(.024,.235,probe.y);
          result=mix(env,image,weight*highCloud*(.29+.65*fade));
        #endif
      }
    #endif
    return result;
  }
`
