import * as T from 'three'
import { clamp, saturate } from '../../core/math'
import type { Frame, Hit } from '../../core/types'

// Upper-floor wall strikes can be many storeys above a bed. Use the
// intersection of their pressure sphere with foliage near street level.
function footprint(h:Hit) {
  const dy=h.type==='collapse'||h.type==='burn'?Math.max(0,h.y-1.2):0
  return Math.sqrt(Math.max(0,h.radius*h.radius-dy*dy))
}

// A bounded district damage field survives tile eviction and camera changes.
// Replayed hits use only simulation time. Wave fronts are strips, not disks.
export class Disturbance {
  readonly pressure:Uint8Array
  readonly soot:Uint8Array
  readonly pitch:number
  readonly size:number
  constructor(readonly radius:number) {
    this.pitch=Math.max(3.5,2*radius/1024)
    this.size=Math.ceil(radius*2/this.pitch)+1
    this.pressure=new Uint8Array(this.size*this.size)
    this.soot=new Uint8Array(this.pressure.length)
  }
  id(x:number,z:number){
    return Math.round((x+this.radius)/this.pitch)+this.size*Math.round((z+this.radius)/this.pitch)
  }
  hit(h:Hit){
    const band=h.type==='wave' && h.radius>160 && (h.dx||h.dz)
    const reach=footprint(h)*(h.type==='lightning'?.47:1)
    if(!(reach>0) || !Number.isFinite(h.x+h.z+h.energy+reach))return
    const power=h.energy*(h.type==='quake'?.24:h.type==='wave'?.64:h.type==='tornado'?1.37:
      h.type==='singularity'?.83:h.type==='lightning'?1.26:h.type==='collapse'?.79:1.04)
    const burns=h.type==='meteor'||h.type==='burn'||h.type==='lightning'||h.type==='atomic'||
      h.type==='ignite'||h.type==='volcano'||h.type==='laser'
    const inner2=(h.innerRadius??0)**2,falloff2=(h.reach??reach)**2
    if(power<.01)return
    const {pitch,size,radius}=this
    const u=h.x+radius,v=h.z+radius
    const x0=Math.max(0,Math.floor((u-reach)/pitch)),x1=Math.min(size-1,Math.ceil((u+reach)/pitch))
    const z0=Math.max(0,Math.floor((v-reach)/pitch)),z1=Math.min(size-1,Math.ceil((v+reach)/pitch))
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
      const dx=i*pitch-u,dz=j*pitch-v,along=band?dx*h.dx!+dz*h.dz!:0
      const d2=dx*dx+dz*dz
      if(d2<inner2||d2>=reach*reach)continue
      const falloff=1-d2/falloff2-along*along/(56*56)
      if(falloff<=0)continue
      const slot=j*size+i
      const increment=Math.round(182*power*falloff*falloff)
      this.pressure[slot]=Math.min(255,this.pressure[slot]+increment)
      if(burns)this.soot[slot]=Math.min(255,this.soot[slot]+increment)
    }
  }
  reset(){this.pressure.fill(0);this.soot.fill(0)}
}

export function materials(low:boolean) {
  const atlas=typeof document==='undefined'?new T.Texture():
    new T.TextureLoader().load(import.meta.env.BASE_URL+'botany/beds.webp')
  atlas.colorSpace=T.SRGBColorSpace
  atlas.anisotropy=low?2:4
  atlas.name='Horticulture / perennial beds'
  const mat=new T.MeshLambertMaterial({map:atlas,side:T.DoubleSide,vertexColors:true,alphaTest:.31})
  const depth=new T.MeshDepthMaterial({map:atlas,side:T.DoubleSide,alphaTest:.31,depthPacking:T.RGBADepthPacking})
  const contact=new T.MeshBasicMaterial({color:0x100f08,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  const breeze={value:new T.Vector4()},front={value:new T.Vector4()},swirl={value:new T.Vector4()}
  const weather={value:new T.Vector3()}
  function bend(shader:T.WebGLProgramParametersWithUniforms){
    Object.assign(shader.uniforms,{breeze,front,swirl,weather})
    shader.vertexShader='attribute vec2 folium; uniform vec4 breeze,front,swirl; uniform vec3 weather; varying float organic;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        organic=folium.y;
        if(folium.x>0.) {
          vec2 root=instanceMatrix[3].xz;
          float t=breeze.z;
          float phase=dot(root,vec2(.319,.267));
          float along=sin(t*1.7-phase)+.54*sin(.78*t+phase*.47);
          float rustle=sin(t*5.68-dot(position.xz,vec2(6.9,10.2))+.53*phase);
          float h=clamp(folium.x,0.,1.4);
          vec2 drift=breeze.xy*(.0026+.0028*along+.0017*organic*rustle);
          if(front.w>0.) {
            vec2 spread=root-front.xy;
            float r=length(spread);
            float force=front.w*(1.-smoothstep(.0,front.z,r));
            drift+=spread/max(1.,r)*force;
          }
          if(swirl.w>0.) {
            vec2 v=root-swirl.xy;
            float r=length(v);
            float force=swirl.w*(1.-smoothstep(.0,swirl.z,r));
            drift+=(vec2(-v.y,v.x)-v*.42)*force/max(1.,r);
          }
          vec2 shift=h*h*drift;
          vec2 dir=normalize(instanceMatrix[0].xz);
          transformed.xz+=vec2(dot(shift,dir),dot(shift,vec2(-dir.y,dir.x)));
          transformed.y-=min(.61,length(shift)*.54)*position.y;
        }
      `)
  }
  depth.onBeforeCompile=bend
  mat.onBeforeCompile=shader=>{
    bend(shader)
    shader.fragmentShader='varying float organic; uniform vec3 weather;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        // The atlas has colour-extended gutters. Only distant mip levels
        // need compensation for transparent neighbours.
        if(organic>.01) {
          float farMip=smoothstep(12.,60.,length(vViewPosition));
          diffuseColor.rgb/=mix(1.,max(.65,diffuseColor.a),farMip);
          float grey=dot(diffuseColor.rgb,vec3(.25,.66,.09));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(grey)*vec3(1.03,.99,.86),.24);
        }
      `)
      .replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        if(organic>.1)normal*=faceDirection;
      `)
      .replace('#include <opaque_fragment>',`
        // Subtle two-sided skylight along thin leaves and a cool wet sheen.
        vec3 indirect=reflectedLight.indirectDiffuse;
        float grazing=pow(max(0.,1.-abs(dot(normalize(vViewPosition),normal))),3.);
        float sky=weather.y*(1.-weather.x*.79);
        // Preserve the actual canopy's shadow mask in directDiffuse. Young
        // leaf tips transmit a little more yellow-green than the dark stems.
        float thin=smoothstep(.045,.26,diffuseColor.g);
        vec3 scatter=vec3(.127,.148,.076)*diffuseColor.rgb*(.63+thin);
        outgoingLight+=organic*(indirect*(.24+grazing*.32)+sky*scatter);
        outgoingLight+=organic*reflectedLight.directDiffuse*vec3(.24,.18,.04)*(thin+grazing);
        outgoingLight=mix(outgoingLight,outgoingLight*.83+weather.y*grazing*vec3(.012,.019,.021),weather.x);
        #include <opaque_fragment>
      `)
  }
  contact.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 gardenFoot;\n'+shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n gardenFoot=uv*2.-1.;')
    shader.fragmentShader='varying vec2 gardenFoot;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        float d=length(gardenFoot);
        float dither=.035*sin(gardenFoot.x*17.)*cos(gardenFoot.y*13.);
        diffuseColor.a*=1.-smoothstep(.06,1.,d+dither);
      `)
  }
  let last=-10,amplitude=0
  function blast(h:Hit,time:number){
    const radius=footprint(h)
    if(!(radius>0))return
    const strength=Math.min(.5,h.energy*(h.type==='quake'?.49:.84))
    if(strength<amplitude*Math.exp(-4*(time-last)))return
    amplitude=strength
    last=time
    front.value.set(h.x,h.z,radius,strength)
  }
  function update(f:Frame){
    const motion=f.reducedMotion?0:1,storm=saturate(f.storm??0)
    const amount=motion*(1+storm*.57)
    breeze.value.set(f.wind.x*amount,f.wind.y*amount,f.time,0)
    const age=Math.max(0,f.time-last)
    front.value.w=motion*amplitude*Math.exp(-age*3.4)*(.78+.22*Math.cos(age*17))
    swirl.value.w=0
    for(const d of f.disasters){
      if(d.type!=='tornado'&&d.type!=='singularity')continue
      swirl.value.set(d.x,d.z,d.radius*1.28,clamp(d.age,0,1)*motion*d.strength*.54)
      break
    }
    weather.value.set(storm,f.daylight,motion)
    contact.opacity=.47+.15*f.daylight-.11*storm
  }
  function dispose(){atlas.dispose();mat.dispose();depth.dispose();contact.dispose()}
  return {mat,depth,contact,blast,update,dispose,reset(){last=-10;amplitude=0;front.value.w=0}}
}
