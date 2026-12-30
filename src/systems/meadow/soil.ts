import {BufferGeometry,Float32BufferAttribute,MeshStandardMaterial,Mesh} from 'three'
import type {Context} from '../../core/types'
import {surfaceCulling} from '../../core/surfaceCulling'
import type {Bank} from './atlas'
import {bounds,ground,footway,clearing,planting} from './trail'

const header=/* glsl */`
  varying vec3 trailPos;
  varying vec3 forest;
`
const surface=/* glsl */`
  uniform sampler2D pathPhoto;
  uniform sampler2D pathHeight;
  uniform float wetGround;
  vec3 litter(sampler2D atlas,vec2 p,vec2 field) {
    vec2 uv=(field+mix(vec2(.003),vec2(.997),fract(p)))*.5;
    return textureGrad(atlas,uv,.5*dFdx(p),.5*dFdy(p)).rgb;
  }
`
const shade=/* glsl */`
  vec2 p=trailPos.xz;
  // Native ground falls away into the mown grass at an irregular margin.
  // Stable coverage leaves the underlying city's terrain in the gaps.
  vec2 rim=min(p-vec2(${bounds.left}.,${bounds.north}.),vec2(${bounds.right}.,${bounds.south}.)-p);
  float margin=min(rim.x,rim.y);
  float fringe=margin+.98*sin(.65*p.x+.27*p.y)+.57*sin(1.41*p.y-.32*p.x)+.27*cos(2.9*p.x-2.97*p.y);
  float grassEdge=smoothstep(.61,8.31,fringe)*smoothstep(.0,1.,margin);
  if(grassEdge<1.){
    vec2 grit=floor(p*22.);
    float speckle=fract(52.9829189*fract(dot(grit,vec2(.06711056,.00583715))));
    if(speckle>=grassEdge)discard;
  }
  float span=length(vViewPosition);
  float closeup=1.-smoothstep(6.,29.,span);
  vec3 whisper=litter(pathHeight,p/16.,vec2(1.,0.));
  vec2 curve=p+vec2(.17*sin(p.x*.31+p.y*.19),.27*sin(p.y*.219-p.x*.26));
  vec2 coarse=mat2(.77,.63,-.63,.77)*curve*.324+.013*(whisper.xy-.5);
  float variation=dot(whisper-.5,vec3(.23,.17,.65));
  vec3 soil=litter(pathPhoto,coarse,vec2(0.));
  vec3 grass=litter(pathPhoto,curve*.5,vec2(1.,0.));
  vec3 leaves=litter(pathPhoto,p*.426,vec2(0.,1.));
  vec3 moss=litter(pathPhoto,p*.48,vec2(1.,1.));
  vec3 stony=litter(pathHeight,coarse,vec2(0.));
  vec3 soft=litter(pathHeight,curve*.5,vec2(1.,0.));
  vec3 curled=litter(pathHeight,p*.426,vec2(0.,1.));
  float track=forest.x+.62*variation+.26*(soft.b-stony.b);
  float trail=1.-smoothstep(.57,1.31,track);
  float mulch=smoothstep(.53,1.,forest.z+.92*variation+.66*(curled.b-.51));
  mulch*=1.-.82*forest.y;
  float shade=smoothstep(.015,.89,forest.z+.57*variation);
  grass*=mix(vec3(.42,.67,.376),vec3(.933,.891,.55),forest.y);
  leaves*=vec3(1.34,1.39,1.24);
  moss*=vec3(.89,1.64,.77);
  vec3 floorLeaf=mix(grass,moss,.51*shade);
  floorLeaf=mix(floorLeaf,leaves,mulch);
  vec3 earth=mix(floorLeaf,soil,trail);
  earth*=1.+.8*variation+.48*(mix(soft.b,stony.b,trail)-.54);
  earth*=1.-.18*shade-.29*wetGround;
  float broad=.96+.118*sin(p.x*.28+.37*sin(p.y*.6))*cos(.173*p.y)+.086*sin(dot(p,vec2(.356,.063)));
  earth*=broad;
  earth=mix(min(earth*vec3(1.31,1.79,1.13),vec3(.23,.259,.121)),earth,smoothstep(2.,11.,margin));
  diffuseColor.rgb=earth;
  vec2 facet=mix(mix(soft.rg,curled.rg,mulch),stony.rg,trail)-.5;
  vec3 relief=vec3(facet.x,0.,-facet.y)*(1.06+closeup*.76);
  normal=normalize(normal+mat3(viewMatrix)*relief);
  roughnessFactor=.938-.31*wetGround;
`

export function soil(ctx:Context,bank:Bank) {
  const small=ctx.mobile||ctx.tier==='low'
  const wet={value:0}
  const mat=new MeshStandardMaterial({roughness:.93})
  mat.name='Grove / forest floor'
  mat.onBeforeCompile=s=>{
    s.uniforms.pathPhoto={value:bank.textures[0]}
    s.uniforms.pathHeight={value:bank.textures[1]}
    s.uniforms.wetGround=wet
    s.vertexShader=header+'attribute vec3 growth;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      trailPos=position;
      forest=growth;
    `)
    s.fragmentShader=header+surface+s.fragmentShader
      .replace('#include <normal_fragment_maps>',shade)
  }
  ctx.cutGround?.(mat)
  const {left,right,north,south}=bounds
  const nx=small?95:153,nz=small?173:284
  const points=[],leaf=[],ids=[]
  for(let v=0;v<=nz;v++)for(let u=0;u<=nx;u++){
    const x=left+(right-left)*u/nx,z=north+(south-north)*v/nz
    points.push(x,ground(x,z),z)
    leaf.push(Math.min(5,footway(x,z)),clearing(x,z),planting(x,z))
    if(!u||!v)continue
    const i=v*(nx+1)+u
    ids.push(i-1,i,i-nx-1,i-1,i-nx-1,i-nx-2)
  }
  const geo=new BufferGeometry()
  geo.setIndex(ids)
  geo.setAttribute('position',new Float32BufferAttribute(points,3))
  geo.setAttribute('growth',new Float32BufferAttribute(leaf,3))
  geo.computeVertexNormals()
  const mesh=new Mesh(geo,mat)
  mesh.name=mat.name
  mesh.receiveShadow=true
  mesh.renderOrder=-1
  const cull=surfaceCulling(ctx.camera,[geo],11,8)
  return {mesh,wet,cull,dispose(){geo.dispose();mat.dispose()}}
}
