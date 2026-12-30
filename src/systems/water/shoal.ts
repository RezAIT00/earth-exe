import {DataTexture,FloatType,RGBAFormat} from 'three'
import {clamp,lerp} from '../../core/math'
import type {City} from '../../core/types'
import {beachStrips,sectionAt} from '../lakeshore/sites'

// Alongshore samples at 1 m intervals. 32 KiB, built from the same profiles
// used to place the beach and support a person walking into the water.
// R is the waterline x, GB the unit offshore normal, A the exposure to swell.
const half=1024
const ramp=(x:number)=>{const u=clamp(x,0,1);return u*u*(3-2*u)}
export function beachSurvey(city:City,low:boolean) {
  if(city.map.id!=='evanston')return
  const strips=beachStrips(city,low).filter(s=>!s.dry)
  if(!strips.length)return
  const data=new Float32Array(half*2*4)
  for(const strip of strips) {
    const a=strip.rows[0].z,b=strip.rows.at(-1)!.z
    function edge(z:number) {
      const row=sectionAt(strip,clamp(z,a,b))
      return row.east+row.width
    }
    for(let z=Math.ceil(a);z<=b;z++) {
      const i=4*(z+half)
      const slope=(edge(z+4)-edge(z-4))*.125
      const inv=1/Math.hypot(1,slope)
      const row=sectionAt(strip,z)
      data[i]=edge(z)
      data[i+1]=inv
      data[i+2]=-slope*inv
      // Fade at groynes. An isolated sample beside the map edge must never
      // form an interpolated ramp crossing the land.
      data[i+3]=ramp((Math.min(z-a,b-z)-1.5)/13)*ramp((row.width-2.3)/5)
    }
  }
  const texture=new DataTexture(data,2*half,1,RGBAFormat,FloatType)
  texture.name='Lake Michigan / beach normals and breaker line'
  texture.needsUpdate=true

  // A compact train of crests. As the bottom rises, crest speed decreases,
  // wavelengths compress, and a second harmonic pitches the face shoreward.
  // The sea surface and swash use the same prescription on the GPU.
  function height(x:number,z:number,time:number,storm:number) {
    if(x<190||x>790||z< -half||z>=half-1)return 0
    const j=Math.floor(z),i=(j+half)*4,f=z-j
    const exposure=lerp(data[i+3],data[i+7],f)
    if(exposure<=0)return 0
    const d=(x-lerp(data[i],data[i+4],f))*lerp(data[i+1],data[i+5],f)
    if(d<=-3||d>=33)return 0
    const run=Math.max(0,d)
    const group=.78+.22*Math.sin(.048*z+.41*time+.097*run)
    const bend=.54*Math.sin(z*.092+.286*time)+.20*Math.sin(z*.287-.48*time)
    const phase=.445*d+2.78*(1-Math.exp(-run*.119))+1.71*time+.028*z+bend
    const amplitude=(.25+.112*storm)*group*exposure*ramp((d+3)/6)*(1-ramp((d-12)/21))
    return amplitude*(Math.cos(phase)+.29*Math.cos(2*phase-.78))
  }
  return {texture,height}
}

export const shoaling=/* glsl */`
  uniform highp sampler2D beachSurvey;
  // Returns displacement, xz perturbation of the normal and entrained air.
  vec4 shoal(vec2 xz,float t,float weatherState) {
    if(xz.x<190.||xz.x>790.||abs(xz.y)>=1023.)return vec4(0.);
    int j=int(floor(xz.y))+1024;
    vec4 site=mix(texelFetch(beachSurvey,ivec2(j,0),0),
                  texelFetch(beachSurvey,ivec2(j+1,0),0),fract(xz.y));
    float d=(xz.x-site.x)*site.y;
    if(site.w<=0.||d<=-3.||d>=33.)return vec4(0.);
    float run=max(d,0.);
    float z=xz.y;
    float packet=.78+.22*sin(.048*z+.41*t+.097*run);
    float bend=.54*sin(z*.092+.286*t)+.20*sin(z*.287-.48*t);
    float shallow=exp(-run*.119);
    float a=.445*d+2.78*(1.-shallow)+1.71*t+.028*z+bend;
    float b=2.*a-.78;
    float strength=packet*site.w*smoothstep(-3.,3.,d)*(1.-smoothstep(12.,33.,d));
    float amplitude=(.25+.112*weatherState)*strength;
    float rise=amplitude*(cos(a)+.29*cos(b));
    float slope=amplitude*(sin(a)+.58*sin(b))*(.445+.33082*shallow);
    // The wake behind a crest stays aerated after the front has advanced.
    float sheet=smoothstep(.795,.995,cos(a-.16));
    float spill=smoothstep(.08,.96,cos(a-1.15));
    // A crest topples first where it is steepest. Longshore variation
    // in the arriving packet leaves windows of green water between spills.
    float overturn=smoothstep(.68,1.19,packet+.15*sin(.40*z-.8*t)+.28*weatherState);
    float white=((.74+.46*overturn)*sheet+.39*spill)*strength*(1.-smoothstep(5.,15.+5.*weatherState,d));
    return vec4(rise,slope*site.yz,white);
  }
`
