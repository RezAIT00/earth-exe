import * as T from 'three'
import { floor, surface } from './terrain'

export function crust() {
  const {points,timing,flow,triangles}=surface()
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(points,3))
  geometry.setAttribute('timing',new T.BufferAttribute(timing,2))
  geometry.setAttribute('flow',new T.BufferAttribute(flow,4))
  geometry.setIndex(new T.BufferAttribute(triangles,1))
  geometry.computeVertexNormals()
  geometry.boundingSphere=new T.Sphere(new T.Vector3(0,.21,0),1.13)
  return geometry
}

export const crustVertex=/*glsl*/`
attribute vec2 timing;
attribute vec4 flow;
varying vec3 stone, smoothFace;
varying vec4 bed;
void main(){
  stone=position;
  float progress=smoothstep(timing.x,timing.x+timing.y,age);
  stone.y=mix(${floor},position.y,progress);
  smoothFace=normalize(mix(vec3(0.,1.,0.),normal,progress));
  bed=flow;
  vec4 mvPosition=modelViewMatrix*vec4(stone,1.);
`

export const crustFragment=/*glsl*/`
uniform sampler2D basalt, relief;
varying vec3 stone, smoothFace;
varying vec4 bed;

// Multi-scale breakup in local space keeps the ridges in place through
// uplift. Photographic stone and its normal are projected on the scarp.
void main(){
  vec3 p=stone*radius;
  vec3 n=normalize(mix(normalize(cross(dFdx(p),dFdy(p))),smoothFace,.57));
  if(stone.y<=0.) discard;
  float r=length(stone.xz);
  vec3 dir=vec3(stone.x,0.,stone.z)/max(.001,r);
  vec4 fault=eddy(stone*2.9+phase);
  vec4 cracks=eddy(stone*7.3+.11*fault.rgb);
  vec4 fracture=eddy(stone*23.8+.13*cracks.rgb);
  vec3 w=n*n;
  vec3 uv=p*.164+.052*cracks.xyz;
  vec3 texel=texture2D(basalt,uv.xz).rgb*w.y+texture2D(basalt,uv.zy).rgb*w.x
           +texture2D(basalt,uv.xy).rgb*w.z;
  float grit=dot(texel,vec3(.32,.53,.15));
  #ifndef VENT_LOW
    vec2 a=texture2D(relief,uv.zy).rg-.5;
    vec2 b=texture2D(relief,uv.xz).rg-.5;
    vec2 c=texture2D(relief,uv.xy).rg-.5;
    vec3 slope=vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c,0.)*w.z;
    n=normalize(n+2.16*slope+.34*fracture.rgb);
    grit+=.45*(texture2D(basalt,p.xz*.73+p.y*.41).g-.42);
  #else
    n=normalize(n+.32*fracture.rgb);
  #endif

  // Tilted bedding, cool talus, iron-rich fracture faces and local occlusion.
  float band=p.y*.32+dot(p.xz,vec2(.076,-.119))+fault.b*4.5+cracks.g;
  float layer=.5+.5*sin(band);
  float sunward=max(0.,dot(n,sun));
  float occlusion=.51+.34*max(0.,n.y)+.28*fault.r+.16*cracks.r;
  vec3 basaltColor=mix(vec3(.049,.055,.071),vec3(.148,.105,.084),
      sat(.27+fault.g+cracks.g+.33*layer));
  basaltColor*=clamp(.05+grit*1.99+fracture.g*.88+.23*cracks.b,.19,2.);
  vec3 skylight=mix(vec3(.046,.066,.12),vec3(.41,.48,.62),day);
  vec3 rock=basaltColor*(skylight*occlusion+sunward*vec3(1.17,1.05,.87)*day*(1.-.76*storm));
  rock*=.62+.38*smoothstep(0.,.054,stone.y);

  // Cracks are the creases between uplifted plates. Fade the smallest
  // incandescent seams to their area coverage as the camera pulls back.
  float seam=cracks.r+.38*fault.a+.21*fracture.g;
  float spread=max(.004,fwidth(seam)*.58);
  float slit=1.-smoothstep(.002,.024+spread,abs(seam));
  slit*=.024/(.024+spread);
  float crackHeat=slit*smoothstep(-.08,.22,cracks.b+.31*fracture.b);
  float heat=smoothstep(.14,.85,age)*(1.-.90*smoothstep(14.,19.,age));
  float faceHeat=heat*(1.-smoothstep(.17,.60,r));
  rock+=vec3(1.74,.093,.004)*crackHeat*faceHeat;
  rock+=vec3(.51,.073,.006)*max(0.,-dot(n,dir))*faceHeat*(1.-smoothstep(.11,.29,r));

  // The fronts travel at the speeds encoded by the two arrival clocks.
  // Split rafts slide with the melt, with slower churn under the side crust.
  float front=age-bed.z;
  float nextWave=age-bed.w;
  float surge=exp(-2.1*nextWave*nextWave);
  float leading=exp(-2.7*front*front);
  float pulse=max(leading,surge);
  float shore=bed.x+.46*cracks.a+.31*fracture.r;
  float pond=smoothstep(.22,.94,bed.y+.4*cracks.b);
  float width=1.+motion*.29*pulse;
  float coverage=1.-smoothstep(.76*width,1.23*width,shore);
  float exposed=smoothstep(-.28,.19,front+.31*cracks.g);
  float lava=max(pond,coverage*exposed);
  float bounce=(1.-smoothstep(.71,2.38,shore))*exposed;
  rock+=vec3(.54,.059,.002)*bounce*heat*(.65+.9*pulse);
  vec3 advect=stone;
  advect.xz=dir.xz*(r-.083*age)+.037*dir.zx;
  advect.y=.016*age-.84*r+.092*cracks.g;
  // A polar radius alone would stretch the floating crust radially as the
  // stream advances. Add fixed lateral detail and continuous cross-shear.
  vec3 scroll=vec3(stone.x*4.7,stone.z*4.7,r*7.4-age*.65);
  vec4 raft=eddy(scroll+.13*fracture.rgb+.21*advect);
  vec4 melt=eddy(2.83*scroll+.19*raft.rgb+.12*cracks.rgb);
  float folds=raft.b+.54*melt.r+.28*fracture.g;
  #ifndef VENT_LOW
    // Fine black clinker and bright folds remain visible at street height.
    vec4 clinker=eddy(scroll*8.23+.32*melt.rgb+.14*raft.rgb);
    folds+=.25*clinker.a+.09*(grit-.44);
    melt.b+=.41*clinker.g;
  #endif
  float plates=smoothstep(.012,.15,folds-.083*pond-.062*pulse);
  float intensity=sat(.60+.14*pond+.26*pulse+.69*raft.g+.57*melt.b-.16*shore*(1.-pond));
  intensity*=1.-.97*plates;
  vec3 hot=vec3(2.76,.073,.003)*intensity
          +vec3(4.37,1.22,.013)*intensity*intensity
          +vec3(2.33,2.85,.51)*pow(intensity,6.);
  vec3 radiance=rock*(1.-.51*lava)+hot*lava*heat;
  gl_FragColor=vec4(radiance,1.);
`
