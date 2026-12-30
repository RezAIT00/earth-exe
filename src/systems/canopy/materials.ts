import * as T from 'three'

type Program=T.WebGLProgramParametersWithUniforms
const deformation=`
  uniform vec4 air;
  uniform vec4 funnel;
  attribute vec4 growth;
  attribute float tag;
  attribute float barkDepth;
  uniform sampler2D relief;
  varying vec3 stem;
  varying vec4 branch;
`
const limbs=`
  #include <begin_vertex>
  float species=floor(growth.x);
  float isOak=1.-step(.5,abs(species-1.));
  float isCherry=step(1.5,species);
  float sway=smoothstep(1.9,11.7,position.y);
  branch=vec4(tag,species,growth.z,sway);
  if(tag>.5) vMapUv.y-=species/3.;
  else vMapUv.y+=growth.y*.629;
  stem=vec3(barkDepth,position.y,.5);
  if(tag<.5 && barkDepth>.003) {
    vec2 coord=vec2((species+.03+.94*fract(vMapUv.x))/3.,vMapUv.y);
    // One fetch per weighted vertex. The atlas covers ~1.7 m in V.
    // Level four averages roughly two centimetres per texel.
    float lod=max(.0,log2(float(textureSize(relief,0).y)*.015625));
    stem.z=textureLod(relief,coord,lod).g;
    transformed+=normal*((stem.z-.5)*.035*barkDepth);
  }
  float heading=growth.y*6.283185;
  float dist=length(position.xz);
  float outer=smoothstep(.33,4.52,dist);
  // Bend the forks, not the roots. Oaks spread their heavier lower limbs
  // horizontally. Cherry sprays droop under the weight of the flowers.
  // A whole distant bough spans several metres. Limit its torsion so it
  // does not fold through itself when the crown is lifted over a roof.
  float twist=sway*(.41*sin(.49*position.y+heading)-.18)*(tag>1.5?.14:1.);
  transformed.xz=mat2(cos(twist),sin(twist),-sin(twist),cos(twist))*transformed.xz;
  vec2 side=vec2(cos(heading),sin(heading));
  float tilt=dot(side,transformed.xz)*.13;
  transformed.y+=tilt*(sway+.4*outer)-.43*outer*isCherry;
  transformed.y+=isOak*(.47*outer-.87*sway);
  // A low umbrella of flowers on a clear stem, with a compressed apex.
  transformed.y+=isCherry*(.62*smoothstep(1.,4.3,position.y)-1.94*smoothstep(6.,13.4,position.y));
  transformed.y+=fract(growth.x)*12.9*smoothstep(.82,3.,position.y)*(1.-smoothstep(5.,12.7,position.y));
  transformed.xz+=side*(.51*sway+.07*sin(position.y*.85)*smoothstep(.71,3.5,position.y));
  transformed.xz*=1.+(.068*isOak-.051*isCherry)*outer-.09*sway*isOak;
  float phase=heading+dot(instanceMatrix[3].xz,vec2(.12,.065));
  float gust=.58+.26*sin(phase+air.z*1.27)+.16*sin(phase*1.56+air.z*.72);
  float shake=sin(dot(position,vec3(2.7,1.36,1.58))+air.z*4.71+phase);
  // Petioles follow their woody attachment. Only the free part bends
  // independently in a gust, including in the corresponding shadow.
  float flutter=tag;
  if(tag>.5 && tag<1.5){
    flutter=uv.x<.2?smoothstep(.11,.83,fract(uv.y*6.))
                    :smoothstep(.02,.48,fract(uv.y*3.));
  }
  float amount=.037*sway*gust+flutter*.003*shake;
  vec2 drift=amount*air.xy;
  if (funnel.w>0.) {
    vec2 v=instanceMatrix[3].xz-funnel.xy;
    float d=max(1.,length(v));
    float strength=(1.-smoothstep(0.,funnel.z,d))*funnel.w;
    drift+=strength*sway*(vec2(-v.y,v.x)-.28*v)/d*(1.48+.31*sin(air.z*5.6+phase));
  }
  drift*=1.-growth.w*.87;
  transformed.xz+=vec2(dot(drift,instanceMatrix[0].xz),dot(drift,instanceMatrix[2].xz));
  transformed.y+=flutter*.002*shake*min(18.,length(air.xy))*(1.-growth.w);
`
// Use the same filtered coverage in the colour and shadow passes. The
// shadow camera can still raise alphaTest when it resolves leaf penumbrae.
const foliage=`
  vec2 sx=dFdx(vMapUv),sy=dFdy(vMapUv);
  vec4 leaf=vec4(1.);
  #ifdef CANOPY_LOW
    const float footprint=.86;
  #else
    const float footprint=.692;
  #endif
  if(branch.x>1.5){
    leaf=textureGrad(boughs,vMapUv,sx*footprint,sy*footprint);
    // Coverage measured on the decoded maps. Keep the interstices at
    // 8–64 pixels per bough, then relax the cutoff for sub-pixel twigs.
    vec2 xStep=sx*vec2(2.,3.),yStep=sy*vec2(2.,3.);
    float area=max(dot(xStep,xStep),dot(yStep,yStep));
    float cut=.536-.137*smoothstep(.012,.064,area);
    #ifdef USE_ALPHATEST
      leaf.a*=min(1.,alphaTest/cut);
    #endif
  } else if(branch.x>.5)leaf=textureGrad(map,vMapUv,sx*.89,sy*.89);
  if(branch.x>.5&&branch.z>.18){
    // Remove the lamina first, leaving scattered leaf veins along the twig.
    float dry=smoothstep(.18,.97,branch.z);
    float thickness=dot(leaf.rgb,vec3(.39,.48,.13));
    leaf.a*=1.-smoothstep(.012,.072,thickness+.089*dry-.096);
  }
`
const surface=`
  ${foliage}
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
  float det=sign(sx.x*sy.y-sx.y*sy.x);
  vec3 U=dx*sy.y-dy*sx.y;
  vec3 V=dy*sx.x-dx*sy.x;
  vec3 T=U*det*inversesqrt(max(1e-18,dot(U,U)));
  vec3 B=V*det*inversesqrt(max(1e-18,dot(V,V)));
  float eyeDistance=length(vViewPosition);
  float transmission=.64;
  float barkShadow=1.;
  vec2 tilt=vec2(0.);
  float tip=0.;
  if(branch.x>.5) {
    float flower=step(1.5,branch.y);
    vec3 axis=cross(dx,dy);
    float grazing=abs(dot(normalize(axis),normalize(vViewPosition)));
    float opacity=smoothstep(.018,.143,grazing);
    if(branch.x>1.5){
      // R and B store the mean signed direction at the tip of each small
      // fork. G contains projected occlusion, venation and thickness.
      tilt=(leaf.rb-.5)*2.38;
      float light=clamp(.536+(leaf.g-.56)*.67,.32,.762);
      tip=smoothstep(.38,.76,light);
      float olive=step(.5,branch.y);
      vec3 shade=mix(vec3(.25,.418,.199),vec3(.27,.412,.178),olive);
      vec3 lit=mix(vec3(.318,.469,.179),vec3(.342,.45,.163),olive);
      vec3 blade=mix(shade,lit,tip);
      // Thin petals retain more fill than the woody inner clusters. Match
      // the near scans so the crown keeps its hue through the LOD changes.
      vec3 petals=mix(vec3(1.85,1.08,1.35),vec3(1.93,1.38,1.62),tip);
      float value=mix(light,.232+.775*light,flower);
      diffuseColor.rgb*=mix(blade,petals,flower)*value*value;
    }else{
      tip=smoothstep(.074,.425,leaf.g);
      if(eyeDistance<56.) {
        vec3 blade=textureGrad(blades,vMapUv,sx,sy).rgb;
        float nearLeaf=1.-smoothstep(16.,56.,eyeDistance);
        transmission=mix(.64,blade.g,nearLeaf);
        tilt=(blade.rb-.5)*2.41*nearLeaf;
      }
      float grey=dot(vec3(.245,.66,.095),leaf.rgb);
      float shoulder=mix(1.02-.184*tip,1.,flower);
      diffuseColor.rgb*=mix(leaf.rgb,vec3(grey),.17)*shoulder;
    }
    diffuseColor.a*=leaf.a*opacity;
  } else {
    // Trace through the measured height field only on nearby woody
    // surfaces. The low frequencies already displace the physical rings.
    vec2 trunkUV=vec2((.03+.94*vMapUv.x+branch.y)/3.,vMapUv.y);
    vec2 trunkU=sx*vec2(.94/3.,1.),trunkV=sy*vec2(.94/3.,1.);
    float close=(1.-smoothstep(4.,13.,eyeDistance))*smoothstep(.07,.57,stem.x);
    float reliefLod=0.;
    vec2 barkTravel=vec2(.00365,.0095);
    if(close>.004) {
      vec3 facing=normalize(vNormal)*(gl_FrontFacing?1.:-1.);
      vec3 eye=vViewPosition/max(.00001,eyeDistance);
      float facingV=max(.28,dot(facing,eye));
      vec2 ray=vec2(dot(eye,T),dot(eye,B))*barkTravel*(close/facingV);
      vec2 dims=vec2(textureSize(relief,0));
      vec2 u=trunkU*dims,v=trunkV*dims;
      reliefLod=clamp(.5*log2(max(1.,max(dot(u,u),dot(v,v)))),0.,6.);
      #ifdef CANOPY_LOW
        const float stride=.25;
        const int steps=4;
      #else
        const float stride=.125;
        const int steps=8;
      #endif
      vec2 hit=trunkUV+(1.-stem.z)*ray;
      float above=1.-textureLod(relief,hit,reliefLod).g;
      for(int i=0;i<steps;i++) {
        hit-=ray*stride;
        float delta=1.-stride*float(i+1)-textureLod(relief,hit,reliefLod).g;
        if(delta<=0.) {
          hit+=ray*stride*clamp(-delta/max(.0001,above-delta),0.,1.);
          break;
        }
        above=delta;
      }
      trunkUV=hit;
    }
    vec3 bark=textureGrad(timber,trunkUV,trunkU,trunkV).rgb;
    vec3 ridges=vec3(.5);
    if(eyeDistance<79.) {
      ridges=textureGrad(relief,trunkUV,trunkU,trunkV).rgb;
      tilt=(ridges.rb-.5)*2.46*(1.-smoothstep(33.,79.,eyeDistance));
    }
    // A second, finer section of the same scan breaks up smooth relief
    // between coarse ridges. Restrict both fetches to the nearby trunk.
    if(close>.006) {
      vec2 fleckUV=vec2((branch.y+.03+.94*fract(3.*vMapUv.x+.33))/3.,vMapUv.y*3.+.276);
      vec3 pore=textureGrad(relief,fleckUV,trunkU*3.,trunkV*3.).rgb;
      float fibre=textureGrad(timber,fleckUV,trunkU*3.,trunkV*3.).g;
      float detailGain=close*(1.-smoothstep(2.4,7.,eyeDistance));
      float pores=clamp(.97+.5*(pore.g-.49)+1.29*(fibre-.094),.61,1.4);
      bark*=mix(1.,pores,detailGain);
      tilt+=detailGain*(pore.rb-.5)*.9;
    }
    float tone=branch.y<.5?.959:(branch.y<1.5?1.17:.676);
    float crack=smoothstep(.085,.47,ridges.g);
    bark*=tone*(.773+.25*crack)*(1.-.38*air.w);
    if(stem.y<2.3 && eyeDistance<22.) {
      // Moss follows the shaded side of the bark and the vertex-painted
      // buttresses. A separate scan gives fine islands of pale lichen.
      vec2 period=vec2(4.,2.);
      vec2 site=vMapUv*period+vec2(.127,.043);
      vec3 carpet=textureGrad(moss,site,sx*period,sy*period).rgb;
      float shelter=.5+.5*sin(6.283185*vMapUv.x+vMapUv.y);
      float mottling=clamp((carpet.g-.109)*6.1+.48,.0,1.);
      float root=1.-smoothstep(.063,1.06+.57*shelter,stem.y);
      float growth=smoothstep(.56,1.26,root*.67+mottling*.56+.2*shelter-.23*ridges.g);
      growth*=1.-smoothstep(11.,22.,eyeDistance);
      vec3 mat=carpet*vec3(.49,.338,.64)+vec3(.009,.008,.008);
      bark=mix(bark,mat*(.35+1.1*ridges.g),growth*.56);
      tilt*=1.-.14*growth;
    }
    diffuseColor.rgb*=bark;
    #if NUM_DIR_LIGHTS == 1
      if(close>.004) {
        vec3 sun=directionalLights[0].direction;
        vec2 stepUV=vec2(dot(sun,T),dot(sun,B))*barkTravel;
        float altitude=max(.0,dot(sun,normalize(vNormal)));
        float occluder=textureLod(relief,trunkUV+.39*stepUV,reliefLod).g;
        float ridge=occluder-ridges.g-.37*altitude;
        barkShadow=1.-.66*close*smoothstep(.025,.25,ridge);
      }
    #endif
  }
  if(branch.x>.5)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.28,.61,.11))),branch.z);
  diffuseColor.rgb*=mix(vec3(1.),vec3(.557,.298,.174),branch.z);
`
const normals=`
  #include <normal_fragment_begin>
  if(branch.x>.5)normal*=faceDirection;
  // Keep both sides of a spray on the same outward, curved crown normal.
  // The tangent directions carry the veins with the bending branch.
  vec3 detail=T*tilt.x+B*tilt.y;
  normal=normalize(normal+detail-normal*dot(normal,detail));
`
const illumination=`
  #include <lights_fragment_end>
  reflectedLight.directDiffuse*=barkShadow;
  if(branch.x>.5) {
    float flower=step(1.5,branch.y);
    float daylight=solar*(1.-.65*air.w)*(1.-branch.z);
    float outer=.49+.31*branch.w+.2*tip;
    vec3 bounce=mix(vec3(.174,.155,.161),vec3(.16,.139,.167),flower);
    reflectedLight.indirectDiffuse+=diffuseColor.rgb*bounce*outer*daylight;
    // Skylight catches the pale undersides of leaves. Return a little
    // neutral radiance to deep greens, stronger on raised terminal buds.
    float value=dot(diffuseColor.rgb,vec3(.262,.652,.086));
    vec3 sky=mix(vec3(.146,.157,.138),vec3(.078,.083,.085),flower);
    reflectedLight.indirectDiffuse+=sky*value*daylight*(.65+.55*tip);
    #if NUM_DIR_LIGHTS == 1
      // The sun colour includes shadow visibility and cloud cover. Bright
      // edges transmit warm light at low angles, interiors absorb it.
      vec3 lightDir=directLight.direction;
      float back=saturate(-dot(lightDir,normal));
      float forward=saturate(-dot(lightDir,geometryViewDir));
      float thin=smoothstep(.15,.82,transmission);
      float gloss=smoothstep(.1,.76,transmission);
      float angular=forward*forward*(.12+.46*forward)+back*.306;
      float glow=.037+angular*(.32+1.04*thin);
      // The narrow vein and centre rib admit less sunlight. A second,
      // wider lobe scatters from the waxy film around the edge.
      glow+=.31*back*forward*thin;
      if(branch.x<1.5)glow+=.091*thin*back;
      vec3 tint=mix(vec3(1.26,1.04,.78),vec3(.91,.79,.87),flower);
      vec3 scatter=diffuseColor.rgb*tint*glow*(.51+.59*tip)*outer;
      float glint=saturate(dot(normal,normalize(lightDir+geometryViewDir)));
      glint*=glint;glint*=glint;glint*=glint;glint*=glint;
      #ifndef CANOPY_LOW
        float wax=glint*glint*glint*(1.+air.w);
        scatter+=vec3(.15,.169,.154)*wax*gloss*outer*(1.-smoothstep(11.,53.,eyeDistance));
      #endif
      scatter+=vec3(.028,.031,.031)*glint*tip*thin;
      reflectedLight.directDiffuse+=scatter*directLight.color*RECIPROCAL_PI*daylight;
    #endif
  }
`

export function materials(low:boolean,scanned=false) {
  // Upload half-sized atlases on phones. Every tile boundary is even so
  // the downsample keeps each species on its own side of the UV seam.
  function downsample(t:T.Texture){
    const bitmap=t.image as HTMLImageElement
    const canvas=document.createElement('canvas')
    canvas.width=bitmap.width/2
    canvas.height=bitmap.height/2
    const ctx=canvas.getContext('2d')
    if(!ctx)return
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
    t.image=canvas
  }
  function read(name:string){
    const t=typeof document==='undefined'||(scanned&&name!=='mulch')?new T.Texture():
      new T.TextureLoader().load(import.meta.env.BASE_URL+'canopy/'+name+'.webp',low?downsample:undefined)
    t.anisotropy=low?2:4
    if(name!=='relief'&&name!=='boughs'&&name!=='blades')t.colorSpace=T.SRGBColorSpace
    if(name==='bark'||name==='relief'||name==='moss')t.wrapT=T.RepeatWrapping
    if(name==='moss')t.wrapS=T.RepeatWrapping
    return t
  }
  const shoots=read('shoots'),bark=read('bark'),normal=read('relief'),mulch=read('mulch'),boughs=read('boughs')
  const blades=read('blades'),moss=read('moss')
  const green=new T.MeshLambertMaterial({map:shoots,side:T.DoubleSide,vertexColors:true,alphaTest:.404})
  const depth=new T.MeshDepthMaterial({map:shoots,side:T.DoubleSide,alphaTest:.404,depthPacking:T.RGBADepthPacking})
  const air={value:new T.Vector4()},funnel={value:new T.Vector4()},solar={value:1}
  const variant=low?'lite':'full'
  green.customProgramCacheKey=()=>'canopy/crown/'+variant
  depth.customProgramCacheKey=()=>'canopy/sun/'+variant
  function bend(shader:Program){
    shader.uniforms.air=air
    shader.uniforms.relief={value:normal}
    shader.uniforms.funnel=funnel
    shader.uniforms.boughs={value:boughs}
    shader.fragmentShader=(low?'#define CANOPY_LOW\n':'')+'uniform sampler2D boughs;\n'+shader.fragmentShader
    shader.vertexShader=deformation+shader.vertexShader.replace('#include <begin_vertex>',limbs)
  }
  green.onBeforeCompile=shader=>{
    bend(shader)
    shader.uniforms.timber={value:bark}
    shader.uniforms.blades={value:blades}
    shader.uniforms.moss={value:moss}
    shader.uniforms.solar=solar
    shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      if(tag<.5)vColor.rgb=mix(color,vec3(dot(color,vec3(.33,.44,.23))),.235)*(.91+.24*growth.y);
      else if(growth.x<1.5)vColor.rgb=mix(vColor.rgb,color*(.71+.108*growth.y),.41);
    `)
    shader.fragmentShader='varying vec4 branch; uniform vec4 air; uniform float solar; varying vec3 stem; uniform sampler2D timber,relief,blades,moss;\n'+
      shader.fragmentShader.replace('#include <map_fragment>',surface)
        .replace('#include <normal_fragment_begin>',normals)
        .replace('#include <lights_fragment_end>',illumination)
  }
  depth.onBeforeCompile=shader=>{
    bend(shader)
    shader.fragmentShader='varying vec4 branch;\n'+shader.fragmentShader.replace('#include <map_fragment>',
      foliage+'\n diffuseColor.a*=leaf.a;')
  }
  const contact=new T.MeshBasicMaterial({depthWrite:false,transparent:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  contact.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 base;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n base=uv*2.-1.;')
    shader.fragmentShader='varying vec2 base;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      float d=length(base);
      float edge=1.-smoothstep(.03,1.,d);
      float soil=1.-smoothstep(.05,.255,d);
      diffuseColor=vec4(.022,.019,.011,.32*edge*edge+.47*soil);
    `)
  }
  return {green,depth,contact,air,solar,funnel,mulch,dispose(){
    green.dispose();depth.dispose();contact.dispose();shoots.dispose();bark.dispose();normal.dispose();mulch.dispose();boughs.dispose()
    blades.dispose();moss.dispose()
  }}
}
