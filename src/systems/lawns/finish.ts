import {
  DataTexture,DoubleSide,LinearFilter,LinearMipmapLinearFilter,MeshStandardMaterial,RepeatWrapping,
  TextureLoader,Vector4,type Texture,
} from 'three'
import type {City,Frame,SimEvent} from '../../core/types'
import {apertures,emptyApertures,type Landforms} from '../scars/landforms'
import {impactBed} from '../scars/impact'
import {ejecta} from '../scars/ejecta'
import {fieldSpan,type Edges} from './field'

type Uniforms=Record<string,{value:unknown}>
const declarations=/* glsl */`
${ejecta}
${apertures}
varying vec3 lawnWorld;
uniform sampler2D grassPhoto,grassSite,grassSlope,walkStone,lawnDepth;
uniform vec2 lawnCentre;
uniform float gardenStorm;
uniform vec4 gardenCuts[8];
uniform int gardenCount;
uniform float gardenRadius;
float grassHash(vec2 cell){
  vec3 q=fract(cell.xyx*vec3(.1134,.1091,.0983));
  q+=dot(q,q.yzx+29.13);
  return fract(q.x*(q.y+q.z));
}
float groove(float d,float width,float pixel){
  return clamp((width-d)/pixel+.5,0.,1.)-clamp((-width-d)/pixel+.5,0.,1.);
}
`

const impacts=/* glsl */`
#include <clipping_planes_fragment>
if(pitOpen(lawnWorld.xz,false))discard;
float charred=0.;
for(int i=0;i<8;i++){
  if(i>=gardenCount)break;
  charred=max(charred,ashCover(lawnWorld.xz,gardenCuts[i]));
}
if(charred>1.)discard;
`

const field=/* glsl */`
vec2 p=lawnWorld.xz;
float dist=distance(cameraPosition,lawnWorld);
float nearYard=1.-smoothstep(8.,22.,dist);
vec3 site=texture2D(grassSite,p/(2.*gardenRadius)+.5).rgb;
vec3 photo=texture2D(grassPhoto,p*.484).rgb;
vec3 grit=texture2D(grassSlope,p*.484).rgb;
vec3 larger=texture2D(grassSlope,p*.073).rgb;
vec3 patchy=texture2D(grassPhoto,mat2(.057,.093,-.093,.057)*p).rgb;
vec3 field=texture2D(grassSlope,p*.0178).rgb;
float thatch=dot(photo-vec3(.593,.516,.349),vec3(.31,.60,.09));
float clump=dot(patchy-vec3(.593,.516,.349),vec3(.34,.57,.09));
float moist=clamp(.17+.52*site.r+.63*(field.b-.5)+.59*(larger.b-.5)+.98*clump,.0,1.);
float dry=clamp(.93-moist+1.68*(photo.r-photo.g-.075)+.23*site.b,.0,1.);
float mow=sin((p.x+.037*p.y+field.b*.15)*2.64);
float alternate=sin((p.y-.023*p.x+larger.b*.057)*2.785);
float stripe=mix(mow,alternate,smoothstep(.35,.7,field.b));
float metre=max(fwidth(p.x),fwidth(p.y));
float value=.945+.53*(site.g-.5)+.24*(site.r-.5)+.42*(field.b-.5)+.47*(larger.b-.5)
           +.037*stripe*(1.-smoothstep(.21,1.3,metre))+.82*clump;
vec3 summer=mix(vec3(.071,.145,.027),vec3(.184,.222,.051),moist*.34+.37);
vec3 straw=mix(vec3(.233,.224,.058),vec3(.192,.133,.052),smoothstep(.78,1.,dry));
vec3 foliage=mix(summer,straw,dry*dry*.87);
float green=clamp((photo.g-photo.r+.091)*4.1,-.38,.36);
foliage*=vec3(.98-.46*green,1.+.35*green,1.-.24*green);
foliage*=clamp(value,.47,1.38)*clamp(1.+thatch*3.14,.32,1.88);
// Bare earth, dead thatch and the dark concave seam along a slab. The field
// occupies a snapped camera window and fades before the outermost texels.
vec2 delta=p-lawnCentre;
float local=(1.-smoothstep(9.,12.5,max(abs(delta.x),abs(delta.y))))*(1.-smoothstep(9.,13.,dist));
float depth=texture2D(lawnDepth,delta/${fieldSpan.toFixed(1)}+.5).r*3.984375;
depth+=.4*clump+.151*thatch+.119*(grit.b-.5);
float fray=local*(1.-smoothstep(.036,.153,depth));
float shade=local*(1.-smoothstep(.085,.48,depth));
float wear=(1.-smoothstep(.025,.213,moist+.73*thatch))*(1.-smoothstep(.26,.45,site.r));
vec3 soil=vec3(.099,.071,.041)*clamp(.92+3.*thatch+.97*clump,.3,1.6);
vec3 surface=mix(foliage,soil,max(fray,wear*.76));
surface*=1.-.28*shade-.18*gardenStorm;
surface=ashTint(surface,charred,p);
diffuseColor.rgb=surface;
roughnessFactor=clamp(.932-.161*gardenStorm+.23*thatch,.54,1.);
vec3 relief=vec3(grit.r-.5,0.,grit.g-.5)*(.74+.285*nearYard);
`

const path=/* glsl */`
vec2 p=lawnWorld.xz;
vec2 uv=gardenUV.xy;
float halfWidth=gardenUV.z;
float style=floor(gardenUV.w+.000001);
float seed=fract(gardenUV.w)*10.;
bool brick=style==1.;
bool drive=style==2.;
bool apron=style==3.;
bool court=style==5.;
vec2 pixel=max(fwidth(uv),vec2(.0005));
vec3 fine=texture2D(walkStone,p*.66).rgb-.5;
vec3 wash=texture2D(walkStone,mat2(.108,.061,-.061,.108)*p).rgb-.5;
vec3 stain=texture2D(walkStone,p*.247).rgb-.5;
float lengthS=drive?mix(2.48,3.58,seed):mix(.941,1.56,seed);
lengthS=apron?2.6:lengthS;
vec2 size=vec2(2.*halfWidth,lengthS);
vec2 slabPt=uv+vec2(halfWidth,0.);
if(drive&&halfWidth>1.83)size.x=halfWidth;
if(court)size=vec2(1.53+.25*seed,1.38+.29*seed);
if(brick){
  size=vec2(.2583333,.128);
  slabPt.x+=mod(floor(uv.y/size.y),2.)*size.x*.5;
}
size=max(size,vec2(.01));
vec2 cell=floor(slabPt/size);
float block=grassHash(cell+seed*17.)-.5;
vec2 edge=abs(fract(slabPt/size+.5)-.5)*size;
float chip=smoothstep(.18,.45,stain.r+.71*fine.g+.39*wash.b);
edge+=fine.g*.006+stain.b*.009-chip*(brick?.003:.021);
float gap=brick?.0044:.007;
float joint=max(groove(edge.x,gap,pixel.x),groove(edge.y,gap,pixel.y));
float closest=min(edge.x,edge.y);
float rounded=1.-smoothstep(.009,brick?.019:.037,closest);
float bevel=groove(closest-.012,.005,max(pixel.x,pixel.y));
float wet=clamp(.29+wash.r+.68*stain.b+gardenStorm*.76,.0,1.);
float border=1.-smoothstep(.0,.21,abs(halfWidth-abs(uv.x))+.12*wash.g);
if(court)border=0.;
float tyres=drive?(1.-smoothstep(.04,.42,abs(abs(uv.x)-.82)+stain.r*.22)):0.;
if(drive&&halfWidth<.7)tyres=1.-smoothstep(.09,.47,abs(uv.x));
float oil=tyres*(.23+.42*wash.g+.43*stain.b);
vec3 concrete=mix(vec3(.274,.251,.205),vec3(.332,.318,.292),seed);
if(brick)concrete=mix(vec3(.189,.058,.029),vec3(.316,.146,.077),block+.5);
if(apron)concrete=vec3(.205,.198,.168);
if(style==4.)concrete=vec3(.093,.061,.034);
if(court)concrete=mix(vec3(.247,.238,.214),vec3(.279,.269,.249),seed);
float contrast=clamp(1.+.87*fine.g+.32*stain.g+.25*wash.b+block*.185-.16*wet-.29*border-oil,.32,1.47);
vec3 cement=concrete*contrast;
cement*=1.-.21*rounded+.098*bevel;
vec3 fill=brick?vec3(.151,.123,.092):mix(vec3(.056,.044,.025),vec3(.069,.091,.025),chip);
cement=mix(cement,fill*(1.+fine.r),joint*.95);
diffuseColor.rgb=ashTint(cement,charred,lawnWorld.xz);
roughnessFactor=clamp(.861+.2*fine.r-.33*wet-.19*oil,.33,.98);
vec3 relief=vec3(fine.r,0.,fine.b)*.31;
vec2 gx=dFdx(p),gz=dFdy(p);
float h=.002*bevel-.002*rounded-.006*joint-.002*chip;
float det=gx.x*gz.y-gx.y*gz.x;
vec2 gradient=vec2(dFdx(h)*gz.y-dFdy(h)*gx.y,dFdy(h)*gx.x-dFdx(h)*gz.x);
relief.xz-=clamp(gradient*sign(det)/max(.00000001,abs(det)),-.37,.37);
`

export class Finish {
  private uniforms:Uniforms={}
  private textures:{value:Texture}[]=[]
  private closed=false
  private cuts=Array.from({length:8},()=>new Vector4())
  private cursor=0
  private count={value:0}
  private storm={value:0}
  private time={value:0}
  readonly lawn:MeshStandardMaterial
  readonly paving:MeshStandardMaterial
  constructor(private city:City,edges:Edges,lite:boolean,landforms?:Landforms){
    const loader=new TextureLoader()
    const data=(file:string)=>{
      const blank=new DataTexture(new Uint8Array([128,128,128,255]),1,1)
      blank.needsUpdate=true
      const slot={value:blank as Texture}
      this.textures.push(slot)
      if(typeof document!=='undefined')loader.load(import.meta.env.BASE_URL+'lawns/'+file+'.webp',tex=>{
        if(this.closed){tex.dispose();return}
        tex.name='Lawns / '+file
        tex.wrapS=tex.wrapT=RepeatWrapping
        tex.flipY=file!=='site'
        tex.magFilter=LinearFilter
        tex.minFilter=LinearMipmapLinearFilter
        tex.anisotropy=lite?2:5
        tex.needsUpdate=true
        slot.value=tex
        blank.dispose()
      })
      return slot
    }
    this.uniforms={...(landforms?.uniforms??emptyApertures()),grassSite:data('site'),grassPhoto:data('bentgrass'),walkStone:data('aggregate'),
      grassSlope:data('sward'),lawnDepth:{value:edges.texture},lawnCentre:{value:edges.centre},
      gardenRadius:{value:city.map.radius},gardenCuts:{value:this.cuts},gardenCount:this.count,
      gardenStorm:this.storm,gardenTime:this.time}
    if(!lite)this.uniforms.gardenStems=data('filaments')
    this.lawn=this.surface(true)
    this.paving=this.surface(false)
  }
  private surface(grass:boolean){
    const mat=new MeshStandardMaterial({roughness:.87})
    if(!grass)mat.side=DoubleSide
    mat.name=grass?'Lawns / clipped turf':'Lawns / garden paving'
    mat.customProgramCacheKey=()=>grass?'lawn-v1':'footpath-v1'
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,this.uniforms)
      const varying=grass?'':'varying vec4 gardenUV;'
      shader.vertexShader='varying vec3 lawnWorld;'+varying+(grass?'':'attribute vec4 yardUV;')+'\n'+
        shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlawnWorld=position;'+
          (grass?'':'gardenUV=yardUV/vec4(512.,512.,512.,4096.);'))
      if(grass)shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>','vec3 objectNormal=vec3(0.,1.,0.);')
      shader.fragmentShader=declarations+varying+'\n'+shader.fragmentShader
        .replace('#include <clipping_planes_fragment>',impacts)
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+(grass?field:path))
        .replace('#include <normal_fragment_maps>','normal=normalize(normal+(viewMatrix*vec4(relief,0.)).xyz);')
    }
    return mat
  }
  bladeMaterial(vertexHead:string,normal:string,displace:string,key:string,tufts:boolean){
    const mat=new MeshStandardMaterial({side:DoubleSide,roughness:.95})
    mat.name='Lawns / '+key
    mat.customProgramCacheKey=()=>key
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,this.uniforms)
      shader.vertexShader=vertexHead+shader.vertexShader
        .replace('#include <beginnormal_vertex>',normal)
        .replace('#include <begin_vertex>','#include <begin_vertex>\n'+displace)
      shader.fragmentShader=declarations+'varying vec3 stemColor;\n'+
        (tufts?'varying vec2 tipUV;uniform sampler2D gardenStems;\n':'')+shader.fragmentShader
        .replace('#include <clipping_planes_fragment>',impacts)
        .replace('#include <color_fragment>',`
          if(charred>.16)discard;
          diffuseColor.rgb=stemColor;
          ${tufts?`
            vec3 tuft=texture2D(gardenStems,tipUV,-.84).rgb;
            float keep=.363-.086*smoothstep(3.,12.,vViewPosition.z);
            if(tuft.g<keep)discard;
            diffuseColor.rgb*=vec3(.67+.585*tuft.r+.172*tuft.b,.68+.49*tuft.r+.15*tuft.b,.85+.292*tuft.b);
          `:''}
        `)
        // Keep the response of a thin, transmitting blade independent of winding.
        .replace('#include <normal_fragment_maps>','normal*=faceDirection;')
    }
    return mat
  }
  // Same eight-slot ring and water-limited profile as scars. This surface can
  // load after that system has already installed hooks on the original ground.
  event(e:SimEvent){
    if(e.kind==='ui'&&e.action==='reset'){this.cursor=this.count.value=0;return}
    if(e.kind!=='hit')return
    const h=e.hit,bed=impactBed(this.city,h)
    if(!bed)return
    this.cuts[this.cursor].set(h.x,h.z,bed.hole,bed.inverse)
    this.cursor=(this.cursor+1)%8
    this.count.value=Math.min(8,this.count.value+1)
  }
  update(f:Frame){
    this.time.value=f.time
    this.storm.value=f.storm??0
  }
  dispose(){
    this.closed=true
    this.lawn.dispose()
    this.paving.dispose()
    for(const slot of this.textures)slot.value.dispose()
  }
}
