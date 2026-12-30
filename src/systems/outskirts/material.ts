import { airPathGLSL, clarityGLSL } from '../../core/air'
import { Color, FogExp2, MathUtils, ShaderMaterial, Vector3 } from 'three'
import type { Context, Frame } from '../../core/types'

// Linear reflectances for stone, concrete, brick, black metal, bronze,
// glass families, plant enclosures, steel, floodlit crowns and aerials.
const reflectance=[
  [.52,.418,.322],[.56,.551,.515],[.322,.166,.116],[.103,.096,.094],
  [.233,.162,.102],[.144,.224,.285],[.328,.371,.396],[.158,.274,.262],
  [.294,.295,.282],[.416,.445,.454],[.64,.624,.572],[.437,.081,.048],[.67,.65,.61],
  [.496,.435,.344],[.534,.52,.475]
].map(([r,g,b])=>new Color(r,g,b))

const vertex=/* glsl */`
  uniform vec3 uPalette[15];
  uniform float uLate;
  attribute vec2 aFace;
  attribute vec4 aProfile;
  varying vec3 vPosition;
  varying vec4 vWall;
  varying vec4 vTint;
  varying vec2 vAerial;

  void main(){
    vPosition=position;
    float seed=aProfile.y/255.;
    // Vertex interpolation yields both normalized wall height and the
    // signed distance to the baked shadow line across each tier.
    float line=mix(aProfile.z,aProfile.w,uLate)/255.;
    vWall=vec4(aFace,aFace.y-line,seed);
    vec3 base=uPalette[int(aProfile.x)]*(.74+.42*seed);
    #ifdef RESIDENTIAL_ROOFS
    if(aProfile.x>12.5){
      float finish=fract(seed*9.28);
      if(finish<.22)base=vec3(.333,.147,.084);
      else if(finish<.41)base=vec3(.254,.321,.36);
      else if(finish<.54)base=vec3(.321,.324,.213);
      else if(finish<.87)base=vec3(.68,.667,.606);
      base*=.75+.34*seed;
    }
    #endif
    vTint=vec4(base,aProfile.x);
    vec4 eye=modelViewMatrix*vec4(position,1.);
    float y=position.y;
    #ifdef SLOPING_GROUND
      vec2 p=position.xz;
      float ramp=smoothstep(1600.,2480.,max(-p.x,p.y))*clamp((-p.x-1200.)*.001,0.,1.);
      vec2 r=p-vec2(-5100.,3700.);
      y-=ramp*(34.+29.*cos(dot(p,vec2(.0031,.0013)))+24.*sin(p.y*.0037)+130.*exp(-dot(r,r)/3900000.));
    #endif
    vAerial=vec2(-eye.z,y);
    gl_Position=projectionMatrix*eye;
  }
`
const fragment=/* glsl */`
  uniform vec3 uSun;
  uniform vec3 uBeam;
  uniform vec3 uFill;
  uniform vec3 uAir;
  uniform float uDensity;
  uniform float uDay;
  uniform float uLate;
  uniform float uWeather;
  varying vec3 vPosition;
  varying vec4 vWall;
  varying vec4 vTint;
  varying vec2 vAerial;

  float pick(vec2 p){
    vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  // Average a rectangular window over the screen footprint. Past the
  // Nyquist limit use its open area so muntins never sparkle on rotation.
  vec2 opening(vec2 cell,vec2 halfSpan,vec2 px){
    vec2 a=abs(fract(cell)-.5);
    vec2 mask=1.-smoothstep(halfSpan-px*.48,halfSpan+px*.48,a);
    return mix(mask,2.*halfSpan,smoothstep(vec2(.35),vec2(1.04),px));
  }

  void main(){
    vec3 eye=vPosition-cameraPosition;
    float dist=length(eye);
    vec3 ray=eye/max(1.,dist);
    vec3 N=normalize(cross(dFdx(vPosition),dFdy(vPosition)));
    float kind=floor(vTint.w+.5);
    float seed=vWall.w;
    float t=vWall.y;
    float glass=step(4.5,kind)*(1.-step(7.5,kind));
    float stone=1.-glass;
    float shadow=mix(.13,1.,smoothstep(-.085,.055,vWall.z));
    float sky=.49+.33*t+.18*smoothstep(4.,86.,vPosition.y);
    float beam=max(0.,dot(uSun,N))*shadow;
    float dusk=1.-smoothstep(.014,.72,uDay);
    vec3 light=uFill*sky+beam*uBeam;
    vec3 albedo=vTint.rgb;
    vec3 rgb=albedo*light;
    vec3 emission=vec3(0.);
    vec2 cell=vec2(vWall.x,vPosition.y)/vec2(mix(2.84,1.91,glass)+seed*.34,3.22+.52*seed+.36*glass);
    vec2 px=clamp(fwidth(cell),vec2(.016),vec2(3.));
    float tierWidth=max(.0003,fwidth(t));

    #ifdef RESIDENTIAL_ROOFS
    if(kind>=13.){
      if(N.y>.27){
        // Mineral shingles. Ridge, eave and staggered rows are all in metres.
        float slope=length(N.xz);
        vec2 slopeDir=N.xz/max(.001,slope);
        float row=vPosition.y/(.205*max(.15,slope));
        float along=dot(vPosition.xz,vec2(slopeDir.y,-slopeDir.x))/.415;
        float key=fract(seed*6.14);
        vec3 slate=mix(vec3(.057,.064,.071),vec3(.225,.222,.204),key);
        if(seed<.19)slate*=vec3(1.24,.83,.62);
        float granules=pick(vec2(floor(along+floor(row)*.51),floor(row)));
        float sheet=pick(floor(vec2(along*.23,row*.19)));
        float resolve=1.-smoothstep(.4,2.,max(px.x,px.y)*8.);
        float fleck=mix(.94,.81+.26*granules,resolve);
        rgb=slate*light*fleck*(.828+.32*sheet);
      }else{
        vec2 bay=vec2(vWall.x*.355,(vPosition.y-.08)*.327);
        vec2 w=opening(bay,vec2(.19,.255),px);
        vec2 casing=opening(bay,vec2(.233,.294),px);
        float pane=w.x*w.y*(1.-smoothstep(.97,1.,t));
        float border=max(0.,casing.x*casing.y-w.x*w.y);
        rgb=mix(rgb,light*.72,border);
        rgb=mix(rgb,vec3(.034,.066,.103)*(.1+.9*uDay)+uAir*.083,pane);
        float lit=step(.776,pick(floor(bay)+seed*39.));
        emission=vec3(1.,.551,.22)*pane*dusk*mix(lit,.158,smoothstep(.37,1.43,max(px.x,px.y)));
        float gutter=1.-smoothstep(.009,.024+min(.045,tierWidth),abs(1.-t));
        rgb=mix(rgb,light*.8,gutter*.71);
        rgb*=.68+.32*smoothstep(.1,.73,t);
      }
    }else
    #endif
    if(N.y>.78){
      // Dark membrane roofs, gravel fields and a bright parapet.
      vec2 uv=vPosition.xz*.116+seed;
      float gravel=pick(floor(uv));
      float gravelBank=pick(floor(uv*.49));
      vec3 tar=mix(vec3(.102,.107,.113),vec3(.297,.292,.281),seed);
      rgb=mix(tar,albedo*.72,kind>7.5?.84:.16)*light*(.66+.32*gravel+.31*gravelBank);
    }else if(kind<7.5){
      vec2 halfSpan=mix(vec2(.302,.32),vec2(.452,.398),glass);
      vec2 win=opening(cell,halfSpan,px);
      float cover=win.x*win.y;
      float band=pick(vec2(floor(cell.y*.194),seed*173.));
      float level=pick(vec2(floor(cell.y),seed*167.));
      vec3 R=reflect(ray,N);
      float facing=clamp(-dot(ray,N),0.,1.);
      float fresnel=pow(1.-facing,3.);
      float skyline=smoothstep(-.31,.054,R.y+(t-.55)*.137+.046*(seed-.5));
      vec3 reflection=mix(vec3(.031,.041,.053),vec3(.179,.243,.348),skyline);
      reflection=mix(reflection,reflection*albedo*3.1,.49*glass);
      reflection*=mix(.078,1.,uDay)*(.89+.22*sky)*(1.-uWeather*.52);
      reflection=mix(reflection,uAir*(.28+.47*skyline),.58*fresnel+.22*uLate);
      float shine=max(0.,dot(R,uSun));
      reflection+=uBeam*shadow*(.039+.16*pow(shine,22.)+.53*pow(shine,175.));
      #ifndef COMPACT_SKYLINE
        // Broad vertical changes in the reflected city, interrupted by
        // individual spandrels, blinds and banks of windows.
        float lane=pick(vec2(floor(cell.x*.22),seed*153.));
        float slat=pick(floor(cell)+vec2(seed*41.,0.));
        float detail=1.-smoothstep(.24,1.5,max(px.x,px.y));
        reflection*=.621+.41*lane+.21*band+(.55*(slat-.5)+.39*(level-.5))*detail;
        vec2 broad=cell*vec2(.25,.34);
        vec2 rib=opening(broad,vec2(.429,.45),px*vec2(.25,.34));
        float blinds=pick(floor(broad*1.5)+vec2(0.,seed*173.));
        float louvers=step(.838,blinds)*(.75+.25*level);
        reflection=mix(reflection,light*albedo*.79,louvers*.46);
        rgb*=.53+.29*rib.x+.18*rib.y;
        cover*=(.675+.325*rib.x)*(.86+.14*rib.y);
      #endif
      rgb=mix(rgb,reflection*(.61+.26*glass+.12*band),cover);
      rgb*=.77+.19*smoothstep(.0,.62,t)+.13*smoothstep(6.,72.,vPosition.y);
      // Offices remain legible at distance as softly lit groups of floors
      // instead of independent white noise when a pane is under one pixel.
      float lit=pick(floor(cell*vec2(.62,1.))+vec2(0.,seed*253.));
      float offices=pick(floor(cell*vec2(.32,.52))+vec2(162.,seed*89.));
      float suite=pick(floor(cell*vec2(.19,.31))+vec2(seed*191.,114.));
      float occupation=.068+.125*fract(3.43*seed)+.025*glass;
      float local=step(1.-occupation,lit)*(.5+.49*offices);
      float cluster=occupation*(.114+1.31*step(.74,offices)+.88*step(.82,suite))*(.3+band);
      float avg=mix(local,cluster,smoothstep(.59,1.72,max(px.x,px.y)));
      float colorID=fract(seed*11.2+suite*.41+lit*.123);
      vec3 warmth=mix(vec3(1.,.506,.196),vec3(.761,.904,1.),smoothstep(.47,.94,colorID));
      emission=warmth*mix(cover,.39,.41)*avg*(1.08+.51*seed)*dusk*(.57+.43*sky);
      // Thin cornices separate the stepped masonry crowns.
      float trim=smoothstep(1.-tierWidth*1.21,1.,t)*(1.-smoothstep(.14,.5,tierWidth));
      rgb+=light*trim*(.072+.066*stone);
    }else{
      if(kind==10.)emission=vec3(.96,.635,.314)*dusk*(.32+.67*t);
      if(kind==12.)emission=vec3(2.8,.26,.067)*dusk*smoothstep(.79,1.,t);
    }
    // Haze thickens near the ground. Optical depth remains continuous with
    // the district fog close by, then lifts above the rooftop inversion so
    // the distant high-rise ridge remains legible against the horizon.
    float altitude=smoothstep(11.,305.,vAerial.y);
    float range=smoothstep(550.,5070.,dist);
    float tau=uDensity*dist*mix(.40,.882,range)*${clarityGLSL('dist','uDensity','altitude')};
    float depth=tau*mix(tau,.831,smoothstep(.54,1.19,tau))*(1.-.294*altitude*range);
    float groundFog=uDensity*${airPathGLSL('vAerial.x','uDensity')};
    float maritime=smoothstep(3050.,5610.,dist)*(1.-smoothstep(-32.,216.,vAerial.y));
    float trans=exp(-mix(depth*(1.+.35*uWeather),groundFog*groundFog,maritime));
    vec3 air=uAir*(1.-range*(.082+.099*altitude)*(1.-maritime));
    rgb=mix(air,rgb,trans)+emission*pow(trans,.75);
    gl_FragColor=vec4(rgb,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function skylineMaterial(low:boolean,hills:boolean,residential=false){
  return new ShaderMaterial({
    name:'Outer skyline · atmosphere and curtain walls',
    vertexShader:vertex,fragmentShader:fragment,
    defines:{...(low?{COMPACT_SKYLINE:1}:{}),...(hills?{SLOPING_GROUND:1}:{}),
      ...(residential?{RESIDENTIAL_ROOFS:1}:{})},
    uniforms:{
      uPalette:{value:reflectance},uSun:{value:new Vector3()},uBeam:{value:new Color()},
      uFill:{value:new Color()},uAir:{value:new Color()},uDensity:{value:.00032},
      uDay:{value:1},uLate:{value:0},uWeather:{value:0}
    }
  })
}

const night=new Color(.098,.148,.26)
const afternoon=new Color(1,.767,.512)
const sunset=new Color(1,.374,.128)
const cool=new Color(.52,.66,.86)
export function lighting(mat:ShaderMaterial,ctx:Context,f:Frame){
  const u=mat.uniforms
  const fog=ctx.scene.fog
  const d=MathUtils.clamp(f.daylight,0,1),storm=MathUtils.clamp(f.storm??0,0,1)
  const late=MathUtils.smoothstep(d,.095,.526)*(1-MathUtils.smoothstep(d,.586,.94))
  if(fog)u.uAir.value.copy(fog.color)
  else u.uAir.value.setRGB(.474,.614,.761)
  u.uDensity.value=fog instanceof FogExp2?fog.density:.00032
  u.uSun.value.copy(f.sun).normalize()
  u.uDay.value=d
  u.uLate.value=late
  u.uWeather.value=storm
  u.uBeam.value.lerpColors(night,afternoon,MathUtils.smoothstep(d,.12,.57)).lerp(sunset,late*.88)
    .lerp(cool,storm*.88).multiplyScalar((.086+1.87*MathUtils.smoothstep(d,.04,1))*(1-.911*storm))
  u.uFill.value.setRGB(.032+.285*d,.044+.304*d,.072+.28*d).multiplyScalar(1-.41*storm)
}
