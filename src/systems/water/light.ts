import {Vector3,Vector4} from 'three'
import type {Context} from '../../core/types'
import {SEA} from './surface'

// The sky lamps and the fire simulation already rank sources by solid angle.
// Share that selection so the river goes dark on exactly the same frame as
// the shore. Radii here describe luminous gas, not the reach of its light.
export function waterLights(ctx:Context,low:boolean){
  const slots=low?2:5
  const sources=Array.from({length:slots},()=>new Vector4())
  const colors=Array.from({length:slots},()=>new Vector3())
  const uniforms={waterSources:{value:sources},waterFlux:{value:colors},waterCount:{value:0}}
  function update(){
    let n=0
    if(ctx.impactLights)for(const light of ctx.impactLights){
      if(!(light.intensity>0&&light.distance>0&&light.visible))continue
      const {x,y,z}=light.position,{r,g,b}=light.color
      const span=light.distance
      if(y<SEA-span*.07)continue
      const q=light.intensity/(span*span)
      const strength=Math.min(7,3.4*q)
      sources[n].set(x,y,z,span*(.112+.076*Math.min(q,1)))
      colors[n++].set(r*strength,g*strength,b*strength)
      if(n===slots)break
    }
    const fire=ctx.fireTransfer?.uniforms
    if(fire&&n<slots){
      // Keep the strongest visible clusters, even if an older, fading fire
      // still occupies one of the low indices in the stable lamp set.
      const first=n
      for(let i=0;i<fire.citySmoke.value.x;i++){
        const volume=fire.cityEmbers.value[i]
        const q=fire.cityEnergy.value.getComponent(i)
        if(!volume||volume.w<=0||q<.002||volume.y<SEA)continue
        let next=n
        if(n===slots){
          next=first
          for(let k=first+1;k<n;k++)if(colors[k].x<colors[next].x)next=k
          if(q*2.45<=colors[next].x)continue
        }else n++
        const heat=q*2.45
        sources[next].copy(volume)
        sources[next].w=Math.max(.42,(volume.w-3.1)*.202)
        colors[next].set(heat,heat*.213,heat*.031)
      }
    }
    uniforms.waterCount.value=n
  }
  return {uniforms,update}
}

export const lampFields=/* glsl */`
  #ifdef WATER_LOW
    #define WATER_LIGHTS 2
  #else
    #define WATER_LIGHTS 5
  #endif
  uniform int waterCount;
  uniform vec4 waterSources[WATER_LIGHTS];
  uniform vec3 waterFlux[WATER_LIGHTS];
`

// A finite disc lights more facets as it swells. The reflection broadens
// horizontally with the subtended angle, and stretches towards the eye on
// steep capillary slopes. The spray and white water scatter incident light.
export const reflectedFlame=/* glsl */`
    for(int i=0;i<WATER_LIGHTS;i++){
      if(i>=waterCount)break;
      vec3 delta=waterSources[i].xyz-vPoint;
      float radius=waterSources[i].w;
      float d2=max(.001,dot(delta,delta));
      float r2=radius*radius;
      if(d2>22000.*r2)continue;
      float omega=r2/(r2+d2);
      vec3 incoming=delta*inversesqrt(d2);
      float face=clamp(dot(N,incoming),0.,1.);
      float width=.00094+rough*rough*2.7+omega*.29;
      float miss=max(0.,1.-dot(R,incoming));
      float echo=omega/(2.*width)*exp2(-1.64*miss/width);
      float scatter=omega*(.28+.72*face);
      if(echo+scatter<.0005)continue;
      vec3 tint=waterFlux[i];
      #ifndef WATER_LOW
        // Reject light behind a waterfront block. Two taps on the existing
        // district chart, stopping short of the source building itself.
        vec2 ray=delta.xz*mapScale;
        float rise=max(0.,delta.y+.3*radius);
        float cut=max(obstruction(uv,ray,rise,.37,0.),obstruction(uv,ray,rise,.71,0.));
        tint*=1.-.91*cut;
      #endif
      float reflectance=(.022+1.11*fresnel)*smoothstep(.0,.089,face);
      float streak=smoothstep(.39,.79,.61*cloud+.39*chop.r-.93*dot(slope,V.xz));
      vec3 filament=mix(tint,sqrt(tint*max(tint.r,tint.b)),.52*streak);
      water+=(filament*echo*reflectance*(.36+2.1*streak)+tint*scatter*(.011+.08*bore))*(1.-hullShade);
      froth+=tint*scatter*(.45+.57*cloud);
    }
`
