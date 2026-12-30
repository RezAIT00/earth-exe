import * as T from 'three'
import { finish } from '../landmarks/model'

export const rubble=finish(0xa8a08e,40,3.38,3.38), grey=finish(0x948e80,40,3,3)
export const red=finish(0x9b5342,41,2.28,2.31), umber=finish(0x865042,41,2.49,2.36)
export const slate=finish(0x59616a,42,4.92,4.72), shale=finish(0x55514e,42,4.92,4.72)
export const lime=finish(0xc7bea9,43,1.9,1.9), base=finish(0x887f73,43,2.59,2.42)
export const timber=finish(0x592d21,44), walnut=finish(0x371f19,44)
export const patina=finish(0x618780,45), copper=finish(0x42645e,45)
export const bronze=finish(0x39342c,46), brass=finish(0xc89349,46), zinc=finish(0x555654,46)
export const lit=finish(0xffe4a8,47), trim=finish(0xe9e3d4,48), shade=finish(0x302d29,49)
export const rose=finish(0xffffff,50), mosaic=finish(0xffffff,51), clear=finish(0xffffff,52)
export const dark=finish(0x242526,55), paint=finish(0xd0c7b6,48), gravel=finish(0x686058,43)
export const shell=finish(0x958a7c,43)
export const plaster=finish(0xbdb6a5,48)
export const clock=finish(0xf0ead9,53)
const varyings=/* glsl */`
varying vec3 vEvanstonUV;
varying vec2 vEvanstonDamage;
varying vec3 vEvanstonPoint;
`

const shader=/* glsl */`
uniform sampler2D chapelStone,chapelGlass,chapelLetters;
uniform vec2 chapelLoaded;
uniform float chapelDay,chapelRain,chapelTime;
float chapelHash(vec2 q) {
  vec3 v=fract(q.xyx*vec3(.1171,.1037,.1093));
  v+=dot(v,v.yxz+28.77);
  return fract((v.x+v.y)*v.z);
}
float chapelJoint(float x,float w,float aa){
  float d=abs(fract(x+.5)-.5);
  return (1.-smoothstep(w-aa,w+aa,d))*min(1.,w/aa);
}
vec3 chapelScan(vec2 p,float layer,float mip){
  vec2 uv=fract(p);
  uv.y=(layer+.03125+uv.y*.9375)*.25;
  return (textureLod(chapelStone,uv,min(mip,5.)).rgb-.5)*chapelLoaded.x;
}
`
const body=/* glsl */`
  vec2 metre=vEvanstonUV.xy;
  float kind=floor(vEvanstonUV.z+.5);
  vec3 point=vEvanstonPoint;
  float day=chapelDay;
  float dusk=(1.-day)*(1.-day);
  vec2 duv=max(vec2(.0001),fwidth(metre)*.51);
  float aa=max(duv.x,duv.y);
  float pixel=max(.0001,length(fwidth(point)));
  float mip=clamp(log2(max(1.,aa*836.)),0.,6.);
  float wet=chapelRain;
  float loss=vEvanstonDamage.x,heat=vEvanstonDamage.y;
  vec3 albedo=diffuseColor.rgb;
  vec3 wear=chapelScan(metre*vec2(.167,.13),3.,max(0.,mip-2.5));
  float stain=.82+.18*smoothstep(.2,1.5,point.y+.3*wear.r);
  float rough=.76,metal=0.;
  vec2 relief=vec2(0.);
  if(kind>=40.&&kind<44.){
    vec3 scan=chapelScan(metre,kind-40.,mip);
    float v=scan.r;
    float stone=kind==42.?0.:1.;
    float grain=chapelScan(metre*4.03,3.,min(6.,mip+2.)).r;
    albedo*=max(.26,1.+v*1.94+grain*.161+wear.r*.69);
    if(kind==41.)albedo=mix(albedo,vec3(.53,.429,.345),smoothstep(.18,.48,v)*.65);
    if(kind==40.)albedo=mix(albedo,albedo*vec3(.82,.91,1.05),smoothstep(.0,.184,wear.r));
    relief=scan.gb*(kind==43.?.85:1.36);
    rough=.58+.22*stone-.17*wet-.18*scan.r;
  }else if(kind==44.){
    float joint=chapelJoint(metre.x*6.7,.033,duv.x*6.7);
    float t=metre.x+.012*sin(metre.y*2.13+metre.x*5.3)+wear.g*.009;
    float grain=chapelScan(vec2(t*3.1,metre.y*.19),3.,min(6.,mip+.8)).r;
    float fibre=sin(t*419.+3.71*grain+1.1*wear.r)*exp(-124.*duv.x);
    float board=.77+.27*chapelHash(vec2(floor(metre.x*6.7),2.));
    albedo*=max(.06,board+grain*1.74-.53*joint+.133*fibre);
    rough=.56-.16*wet+.31*grain;
    relief=vec2(grain*.42+joint*.13+.032*fibre,.0);
  }else if(kind==45.){
    float seam=chapelJoint(metre.x*1.64,.024,duv.x*1.64);
    float drip=chapelScan(metre*vec2(.84,.124),0.,mip).r;
    float copper=clamp(.33+wear.r*2.+drip,0.,1.);
    albedo=mix(albedo*.71,albedo*vec3(1.28,1.6,1.55),copper)*(.92-.47*seam+.23*drip);
    rough=.46+.19*copper-.16*wet;
    metal=.48-.36*copper;relief=vec2(.16*seam,drip*.041);
  }else if(kind==46.){
    metal=.73;rough=.31+wear.r*.35;
    albedo*=.94+.43*wear.r;
  }else if(kind==47.){
    totalEmissiveRadiance+=vec3(1.,.62,.239)*(.19+1.87*dusk);
  }else if(kind==48.){
    albedo*=.966+wear.r*.48;
    rough=.585-.19*wet;
  }else if(kind==49.){
    float louvre=chapelJoint(metre.y*6.41,.21,duv.y*6.41);
    albedo*=.47+.83*louvre;metal=.29;rough=.62;
    relief=vec2(0.,louvre*.23);
  }else if((kind>=50.&&kind<=52.)||kind==57.){
    vec2 p=clamp(metre,.008,.992);
    if(kind==57.)p.x=clamp(fract(metre.x),.008,.992);
    vec2 uv=kind==50.?vec2(p.x,.5-.5*p.y):vec2((kind==52.?.5:0.)+p.x*.5,1.-.5*p.y);
    vec2 scale=vec2(kind==50.?1.:.5,-.5);
    vec3 color=mix(vec3(.045,.096,.12),textureGrad(chapelGlass,uv,dFdx(metre)*scale,dFdy(metre)*scale).rgb,chapelLoaded.y);
    vec3 view=normalize(cameraPosition-point);
    vec3 N=transformDirectionByInverseViewMatrix(normalize(vNormal),viewMatrix);
    float fres=pow(1.-clamp(dot(N,view),0.,1.),4.);
    float rim=smoothstep(.008,.085,min(min(p.x,p.y),min(1.-p.x,1.-p.y)));
    float glass=smoothstep(.009,.069,color.g+color.r*.49);
    float lead=1.-.46*chapelJoint(metre.y*6.,.009,duv.y*6.);
    albedo=vec3(.011,.014,.019)+color*(kind==52.?.28:.214)*lead;
    rough=.215+(.21-.21*glass);metal=.09;
    relief=wear.gb*.047;
    vec3 ray=reflect(-view,N);
    vec3 sky=mix(vec3(.027,.048,.047),vec3(.21,.295,.421),smoothstep(-.19,.2,ray.y));
    #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
      sky=mix(sky,textureLod(envMap,envMapRotation*ray,1.68).rgb,.66);
    #endif
    vec3 transmission=kind==52.?vec3(1.,.78,.51):vec3(1.02,.8,.67);
    totalEmissiveRadiance+=(sky*day*(.072+.184*fres)*glass*(1.-wet*.52)+color*transmission*(.037+dusk*.54)*lead)*(.71+.29*rim);
  }else if(kind==53.){
    vec2 dial=vec2(.375,.75)+vec2(metre.x,1.-metre.y)*.25;
    float ink=texture2D(chapelLetters,dial).r;
    albedo=mix(albedo,vec3(.012,.009,.006),ink);
    totalEmissiveRadiance+=vec3(.31,.221,.123)*dusk*(1.-ink);
    rough=.37;
  }else if(kind==54.||kind==56.){
    bool brick=kind==56.;
    vec2 pitch=brick?vec2(4.61,9.22):vec2(.655);
    vec2 p=metre*pitch;
    if(brick)p.x+=.5*floor(p.y);
    float w=brick?.0038:.008;
    float gap=max(chapelJoint(p.x,w*pitch.x,duv.x*pitch.x),chapelJoint(p.y,w*pitch.y,duv.y*pitch.y));
    float unit=chapelHash(floor(p))-.5;
    vec3 grit=chapelScan(metre*.92,3.,mip);
    albedo*=1.+unit*(brick?.49:.124)+.86*grit.r+.55*wear.r-.6*gap;
    rough=.79-.27*wet;
    relief=grit.gb*.49+gap*.14;
  }else if(kind>=60.){
    float ink=texture2D(chapelLetters,vec2(metre.x,(kind-60.+1.-metre.y)*.125)).r;
    albedo=mix(albedo,vec3(.775,.583,.312),ink);
    metal=.41;rough=.46;
    totalEmissiveRadiance+=vec3(.35,.175,.068)*ink*(.21+.34*dusk);
  }
  if(loss+heat>.001){
    vec3 fire=chapelScan(metre*.357,0.,max(0.,mip-1.5));
    float smoke=smoothstep(.06,.83,(heat*.57+loss*.85)*(.74+fire.r*1.86+wear.r));
    albedo*=1.-smoke*.91;
    totalEmissiveRadiance*=1.-smoke;
    totalEmissiveRadiance+=vec3(1.41,.22,.037)*heat*heat*smoothstep(.12,.45,fire.r+wear.r)*(.73+.24*sin(chapelTime*6.+fire.r*14.));
    metal*=1.-smoke;rough=mix(rough,.9,smoke);
  }
  diffuseColor.rgb=max(vec3(.001),albedo*stain);
  roughnessFactor=clamp(rough,.12,.98);
  metalnessFactor=metal;
`
const normalDetail=/* glsl */`
  vec3 surfaceN=transformDirectionByInverseViewMatrix(normalize(vNormal),viewMatrix);
  vec3 along=abs(surfaceN.y)>.98?vec3(1.,.0,.0):normalize(vec3(-surfaceN.z,0.,surfaceN.x));
  vec3 up=abs(surfaceN.y)>.98?vec3(.0,.0,1.):cross(along,surfaceN);
  vec3 detailN=surfaceN+(along*relief.x+up*relief.y)*(1.-smoothstep(.11,1.31,pixel));
  normal=normalize(mat3(viewMatrix)*detailN);
`

function plaques(labels:string[],high:boolean){
  if(typeof document==='undefined')return new T.Texture()
  const sheet=document.createElement('canvas'),n=high?1024:512
  sheet.width=n;sheet.height=n
  const g=sheet.getContext('2d',{willReadFrequently:true})
  if(!g)return new T.Texture()
  g.scale(n/1024,n/1024)
  g.fillStyle='#000';g.fillRect(0,0,1024,1024)
  g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle'
  for(let i=0;i<labels.length;i++){
    g.font='bold 59px Georgia, serif'
    g.fillText(labels[i].toUpperCase(),512,i*128+64,957)
    g.strokeStyle='#bbb';g.lineWidth=4;g.strokeRect(9,i*128+10,1006,108)
  }
  // Reserve the bottom two rows for the four porcelain clock dials.
  g.save()
  g.translate(512,896)
  g.strokeStyle='#fff'
  for(const r of [77,104,123]){
    g.lineWidth=r===104?2.1:1.46
    g.beginPath();g.arc(0,0,r,0,2*Math.PI);g.stroke()
  }
  const numerals=['XII','I','II','III','IIII','V','VI','VII','VIII','IX','X','XI']
  g.font='bold 21px Georgia,serif'
  for(let j=0;j<60;j++){
    const major=j%5===0
    g.fillRect(major?-2:-1,-121,major?4:2,major?16:8)
    if(major)g.fillText(numerals[j/5],0,-90,38)
    g.rotate(Math.PI/30)
  }
  g.restore()
  const image=g.getImageData(0,0,n,n).data, pixels=new Uint8Array(n*n)
  for(let i=0;i<pixels.length;i++)pixels[i]=image[i*4]
  const tex=new T.DataTexture(pixels,n,n,T.RedFormat)
  tex.generateMipmaps=true
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
  tex.needsUpdate=true
  return tex
}

export function masonry(labels:string[],high:boolean){
  const loaded=new T.Vector2(),deferred:HTMLImageElement[]=[]
  function read(file:string,slot:number){
    const texture=new T.Texture()
    if(typeof Image!=='undefined'){
      texture.name='Steeples / '+file
      texture.flipY=false
      texture.anisotropy=high?4:2
      texture.wrapS=T.RepeatWrapping
      const image=new Image()
      image.onload=()=>{
        texture.image=image
        texture.needsUpdate=true
        loaded.setComponent(slot,1)
      }
      deferred.push(image)
      image.src=(import.meta.env?.BASE_URL??'/')+'steeples/'+file+'.webp'
    }
    return texture
  }
  const stone=read('masonry',0),glass=read('glass',1),letters=plaques(labels,high)
  glass.colorSpace=T.SRGBColorSpace
  const material=new T.MeshStandardMaterial({vertexColors:true})
  const day={value:1},rain={value:0},time={value:0}
  material.name='Evanston / stone, slate and stained glass'
  material.customProgramCacheKey=()=> 'evanston-stained-glass-1'
  material.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{chapelDay:day,chapelRain:rain,chapelTime:time,chapelLoaded:{value:loaded},
      chapelStone:{value:stone},chapelGlass:{value:glass},chapelLetters:{value:letters}})
    s.vertexShader=s.vertexShader
      .replace('#include <common>','#include <common>\nattribute vec4 panels;attribute vec2 wear;\n'+varyings)
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvEvanstonUV=panels.xyz;vEvanstonDamage=wear;vEvanstonPoint=position;')
    s.fragmentShader=s.fragmentShader
      .replace('void main() {',varyings+shader+'\nvoid main() {')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\n'+body)
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+normalDetail)
  }
  return {material,day,rain,time,dispose(){
    for(const image of deferred)image.onload=null
    stone.dispose();glass.dispose();letters.dispose();material.dispose()
  }}
}
