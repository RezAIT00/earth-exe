import * as T from 'three'

// Both meshes use the main camera distance even in the sun shadow pass.
// Coverage changes one branch at a time, with complementary masks for
// the very short interval when both versions of a limb are present.
export const transitions=[[21,26],[62,74],[155,183]] as const
const fade=`
  #include <alphatest_fragment>
  if(abs(canopy.w)>.5) {
    float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float blend=abs(canopy.w)-1.;
    if((noise<blend)==(canopy.w>0.))discard;
  }
`
const vertexHeader=`
  uniform vec3 breeze;
  uniform vec4 viewer;
  uniform sampler2D barkRelief;
  uniform vec4 vortex;
  attribute vec2 junction;
  attribute float tag;
  attribute float bough;
  varying vec4 canopy;
`
const vertexBody=`
  #include <begin_vertex>
  float burned=step(1.5,junction.x);
  float variant=junction.x-3.*burned;
  float variety=step(0.,variant);
  // The crown loses whole shoots. Use the same bough id in the depth
  // pass and in both neighbouring meshes, leaving a stable skeleton.
  if(tag>.5&&burned>.5&&fract(31.77*bough+variant*8.6)<.937){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  // The integer of junction.y identifies the LOD pair, the fraction
  // remains the same individual tree's growth variation on either side.
  float band=floor(junction.y+.5);
  vec2 seed=vec2(variant,junction.y-band);
  float flex=smoothstep(1.8,8.65,position.y);
  canopy=vec4(tag*(1.+burned),variety,flex,0.);
  if(abs(band)>.5) {
    float d=distance(viewer.xyz,vec3(instanceMatrix[3].x,4.,instanceMatrix[3].z))*viewer.w;
    vec2 range=abs(band)<1.5 ? vec2(${transitions[0]}) :
      (abs(band)<2.5 ? vec2(${transitions[1]}) : vec2(${transitions[2]}));
    float locus=clamp((d-range.x)/(range.y-range.x),0.,1.);
    float duration=tag>.5?.072:.013;
    float share=smoothstep(bough-duration,bough+duration,locus);
    if((band>0.&&share>=1.) || (band<0.&&share<=0.)) {
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    canopy.w=sign(band)*(1.+share);
  }
  if(tag>.5) vMapUv.y-=.5*variety;
  float phase=dot(instanceMatrix[3].xz,vec2(.078,.113));
  float age=position.y*.49;
  vec2 twist=vec2(sin(age+phase),cos(age*1.36-phase));
  // The layout owns the spread of the tree. Give open-grown limbs
  // a gentle upward sweep, or a pendant outer skirt on broader trees.
  float broad=1.-smoothstep(-.43,.27,seed.y);
  float habit=.956+.12*broad-.038*variety;
  float angle=.22*flex*sin(phase+age);
  transformed.xz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*transformed.xz;
  transformed.xz*=mix(1.,habit,smoothstep(1.95,4.35,position.y));
  transformed.xz+=seed*flex*.81+twist*flex*.22;
  // Curl back the longest distal twigs into the measured 3.92 m
  // planting envelope. Keep branch attachments and shadow in sync.
  float radius=length(transformed.xz);
  if(radius>3.32) transformed.xz*=(3.92-.36/(radius-2.72))/radius;
  float branch=smoothstep(.13,2.9,length(position.xz));
  transformed.y+=branch*(dot(twist,position.xz)*.073+.29-.43*broad);
  transformed.y+=flex*(dot(seed.yx,position.xz)*.22+.35*(variety-.5));
  transformed.y-=smoothstep(7.,10.35,position.y)*broad*.68;
  if(tag<.5 && position.y<4.25) {
    vec2 uvBark=vec2(.001+variety*.5+vMapUv.x*.498,vMapUv.y);
    float raised=texture2D(barkRelief,uvBark).b-.5;
    float taper=1.-smoothstep(1.6,4.25,position.y);
    transformed+=normal*raised*taper*.026;
  }
  float clock=breeze.z;
  float gust=.58*sin(clock*1.12+phase)+.42*sin(clock*.73+phase*1.4);
  float sway=flex*(.012+.017*gust+.004*sin(clock*2.37+position.y));
  float flutter=sin(phase+dot(position,vec3(3.61,.85,1.43))+clock*4.39);
  float tipFlex=tag*smoothstep(.045,.76,fract(vMapUv.y*(vMapUv.x<.2?4.:2.)));
  sway+=tipFlex*.0025*flutter;
  vec2 drift=breeze.xy*sway;
  if(vortex.w>.0) {
    vec2 r=instanceMatrix[3].xz-vortex.xy;
    float dist=max(1.,length(r));
    float force=(1.-smoothstep(0.,vortex.z,dist))*vortex.w;
    drift+=flex*force*(vec2(-r.y,r.x)-.46*r)/dist*(1.11+.37*sin(4.2*clock+phase));
  }
  transformed.xz+=vec2(dot(drift,instanceMatrix[0].xz),dot(drift,instanceMatrix[2].xz));
  transformed.y+=tipFlex*.0019*flutter*min(17.,length(breeze.xy));
`
const fragmentHeader=`
  varying vec4 canopy;
  uniform sampler2D barkColor;
  uniform sampler2D leafRelief;
  uniform sampler2D barkRelief;
  uniform vec2 skyWet;
`
const sample=`
  vec2 woodUv=vec2(.001+canopy.y*.5+vMapUv.x*.498,vMapUv.y);
  if(canopy.x>.5) {
    vec4 leaf=texture2D(map,vMapUv,-.54);
    float detail=smoothstep(.21,.89,leaf.a);
    vec3 edge=mix(vec3(.064,.087,.031),vec3(.081,.106,.056),smoothstep(95.,380.,vViewPosition.z));
    vec3 albedo=mix(edge,min(leaf.rgb,vec3(.43,.52,.29)),.54+.46*detail);
    diffuseColor.rgb*=mix(albedo,vec3(dot(albedo,vec3(.24,.66,.10))),.253);
    vec3 axis=cross(dFdx(vViewPosition),dFdy(vViewPosition));
    float facing=abs(dot(normalize(axis),normalize(vViewPosition)));
    if(canopy.x>1.5)diffuseColor.rgb=vec3(dot(diffuseColor.rgb,vec3(.47,.41,.12)))*vec3(1.3,.721,.418);
    diffuseColor.a*=leaf.a*smoothstep(.083,.356,facing);
  } else {
    diffuseColor.rgb*=texture2D(barkColor,woodUv).rgb*(1.09-.37*skyWet.y);
  }
`
const relief=`
  #include <normal_fragment_begin>
  // Use the texture frame rather than a screen-space gradient. This
  // preserves the vein direction across mirrored blades and tilted trunks.
  vec2 tex=canopy.x>.5?vMapUv:woodUv;
  vec3 a=dFdx(-vViewPosition), b=dFdy(-vViewPosition);
  vec2 s=dFdx(tex), t=dFdy(tex);
  vec3 p=cross(b,normal), q=cross(normal,a);
  vec3 U=p*s.x+q*t.x, V=p*s.y+q*t.y;
  float inv=inversesqrt(max(1e-13,max(dot(U,U),dot(V,V))));
  if(canopy.x>.5) {
    normal*=faceDirection;
    if(vViewPosition.z<87.) {
      vec3 veins=texture2D(leafRelief,vMapUv,-.49).rgb*2.-1.;
      float amount=1.-smoothstep(53.,87.,vViewPosition.z);
      normal=normalize(normal+faceDirection*amount*.91*inv*(U*veins.x+V*veins.y));
      diffuseColor.rgb*=1.+.38*veins.z*amount;
    }
  } else {
    vec3 bark=texture2D(barkRelief,woodUv).rgb*2.-1.;
    if(vViewPosition.z<11.) {
      vec2 detail=vec2(.001+canopy.y*.5+.498*fract(vMapUv.x*3.),vMapUv.y*3.);
      vec3 ridges=texture2D(barkRelief,detail).rgb*2.-1.;
      float grain=1.-smoothstep(4.,11.,vViewPosition.z);
      bark.xy+=ridges.xy*.33*grain;
      diffuseColor.rgb*=1.+grain*(.32*bark.z+.26*ridges.z);
    }
    normal=normalize(normal+1.26*inv*(U*bark.x+V*bark.y));
  }
`
// Transmitted skylight around the thin edges of a blade. Directional
// highlights take their intensity from the shadowed Three lighting result.
const scatter=`
  #include <lights_fragment_end>
  if(canopy.x>.5) {
    float thin=smoothstep(.038,.26,diffuseColor.g);
    float sky=skyWet.x*(1.-.61*skyWet.y);
    vec3 transmission=vec3(.19,.154,.092)*sky*(.55+canopy.z*.45);
    reflectedLight.indirectDiffuse+=diffuseColor.rgb*transmission*(.74+thin);
    reflectedLight.directDiffuse*=vec3(.93,.864,.79)+vec3(.166,.15,.13)*thin;
    // The scene's one directional key is the last direct light in
    // Three's light loop. Reuse its PCF visibility for transmitted sun.
    #if NUM_DIR_LIGHTS == 1
      vec3 L=directLight.direction;
      float back=saturate(-dot(L,normal));
      float through=saturate(-dot(L,geometryViewDir));
      float glow=through*through*(.18+.48*through)+back*.29+.049;
      vec3 H=normalize(L+geometryViewDir);
      float wax=pow(saturate(dot(H,normal)),22.);
      reflectedLight.directDiffuse+=directLight.color*vec3(.046,.05,.038)*wax*thin*sky;
      vec3 tint=diffuseColor.rgb*vec3(1.44,1.11,.78)+diffuseColor.g*vec3(.24,.07,.043);
      reflectedLight.directDiffuse+=tint*directLight.color*RECIPROCAL_PI
        *glow*(.59+.51*thin)*sky*(1.-smoothstep(73.,192.,vViewPosition.z));
    #endif
  }
`

export function foliage(texture:T.Texture,bark:T.Texture,normal:T.Texture,veins:T.Texture) {
  const material=new T.MeshLambertMaterial({map:texture,vertexColors:true,side:T.DoubleSide,alphaTest:.36})
  const depth=new T.MeshDepthMaterial({map:texture,side:T.DoubleSide,alphaTest:.39,depthPacking:T.RGBADepthPacking})
  const viewer={value:new T.Vector4()}
  const breeze={value:new T.Vector3()},vortex={value:new T.Vector4()},skyWet={value:new T.Vector2(1,0)}
  const bend=(shader:T.WebGLProgramParametersWithUniforms)=>{
    shader.uniforms.barkRelief={value:normal}
    shader.uniforms.viewer=viewer
    shader.uniforms.breeze=breeze
    shader.uniforms.vortex=vortex
    shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',fade)
    shader.vertexShader=vertexHeader+shader.vertexShader.replace('#include <begin_vertex>',vertexBody)
  }
  depth.onBeforeCompile=shader=>{
    bend(shader)
    shader.fragmentShader='varying vec4 canopy;\n'+shader.fragmentShader.replace('#include <map_fragment>',
      'if(canopy.x>.5) diffuseColor.a*=texture2D(map,vMapUv,-.54).a;')
  }
  material.onBeforeCompile=shader=>{
    bend(shader)
    shader.uniforms.barkColor={value:bark}
    shader.uniforms.leafRelief={value:veins}
    shader.uniforms.skyWet=skyWet
    shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      if(tag<.5) {
        float wood=mix(instanceColor.g,min(.97,dot(instanceColor,vec3(.34,.47,.26))),.7);
        vColor.rgb=color*wood;
      }
    `)
    shader.fragmentShader=fragmentHeader+shader.fragmentShader.replace('#include <map_fragment>',sample)
      .replace('#include <normal_fragment_begin>',relief).replace('#include <lights_fragment_end>',scatter)
  }
  return {material,depth,breeze,vortex,skyWet,viewer}
}
