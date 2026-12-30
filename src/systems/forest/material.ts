import {
  DoubleSide, MeshDepthMaterial, MeshLambertMaterial, RGBADepthPacking,
  type Texture, Vector4,
} from 'three'

// The studio retains colour, sky visibility, bent normals and first-hit depth
// for 40 views per specimen. The perspective and shadow cameras choose their
// own azimuth and elevation. Every image is centred on the trunk halfway up.
export const treeRotation=/* glsl */`
  vec3 turnTree(vec4 q,vec3 v){
    return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);
  }
`
const vary=/* glsl */`
  ${treeRotation}
  varying vec3 treeLocal;
  flat varying vec4 treeEye;
  flat varying vec4 treeCell;
  flat varying vec4 treeStyle;
  flat varying vec4 treeClip;
  flat varying vec4 treeSpin;
  flat varying vec2 treeScale;
  uniform vec4 airInTrees;
`
const vertex=/* glsl */`
  attribute vec4 stem;       // x, z, diameter, height
  attribute vec4 orientation;
  attribute vec4 planting;   // yaw, specimen, seed, colour family
  attribute vec4 state;      // draw, damage, soil, scanned trunk
`
const grow=/* glsl */`
  treeSpin=orientation;
  vec3 treeOrigin=vec3(stem.x,state.z,stem.y)+turnTree(treeSpin,vec3(0.,stem.w*.5,0.));
  // The colour passes own disjoint distance ranges. Reject a complete
  // instance before any angle, wind, UV or lighting work. A shadow view
  // still sees every active tree, including off-camera casters.
  float metres=length(cameraPosition-treeOrigin);
  float leaves=isOrthographic||state.w<.5?1.:smoothstep(23.,38.,metres);
  bool absent=state.x<.5||leaves<.0001;
  #ifndef GROVE_DEPTH
    #ifdef GROVE_FAR
      absent=absent||metres<142.+32.*planting.z;
    #else
      absent=absent||metres>=142.+32.*planting.z;
    #endif
  #endif
  if(absent){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 eye=isOrthographic ? vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]) : cameraPosition-treeOrigin;
  vec3 extent=stem.zwz;
  eye=turnTree(vec4(-treeSpin.xyz,treeSpin.w),eye);
  eye/=extent;
  float eyeRange=max(.001,length(eye));
  eye/=eyeRange;
  float yaw=atan(eye.x,eye.z+.000001);
  float tilt=asin(clamp(eye.y,-1.,1.));
  vec3 right=vec3(cos(yaw),0.,-sin(yaw));
  vec3 above=cross(eye,right);
  vec3 rel=(right*position.x+above*position.y)*1.25;
  float reach=smoothstep(-.36,.42,rel.y);
  float gust=sin(planting.z*19.+airInTrees.z*1.81+dot(stem.xy,vec2(.103,.058)));
  vec3 off=turnTree(treeSpin,rel*extent);
  off.xz+=airInTrees.xy*(gust*reach*.008);
  vec3 transformed=treeOrigin+off;
  treeLocal=rel;
  treeEye=vec4(eye,isOrthographic?0.:1./eyeRange);
  treeCell=vec4(yaw*1.27323954+8.,clamp(tilt/.35,-4.,4.),planting.y*40.,planting.z);
  treeScale=stem.zw;
  treeStyle=vec4(planting.w,state.y,leaves,stem.z);
  treeClip=vec4(projectionMatrix[2][2],projectionMatrix[3][2],projectionMatrix[2][3],projectionMatrix[3][3]);
`
const pixels=/* glsl */`
  uniform sampler2D groveColor;
  uniform sampler2D groveRelief;
  uniform sampler2D groveSprays;
  uniform float cellWidth;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS>0
    uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
  #endif
  vec2 groveUV(float tile,vec2 xy) {
    return (vec2(mod(tile,16.),floor(tile/16.))+.5+vec2(.8,-.8)*xy)/vec2(16.,15.);
  }
  mat3 groveBasis(vec2 frame) {
    vec2 a=frame*vec2(.785398163,.35);
    vec2 si=sin(a),co=cos(a);
    vec3 up=vec3(-si.x*si.y,co.y,-co.x*si.y);
    return mat3(vec3(co.x,0.,-si.x),up,vec3(si.x*co.y,si.y,co.x*co.y));
  }
  struct RayHit {vec4 color;vec3 bent;float travel;};
  RayHit groveSample(vec2 index, vec3 ray, float mip) {
    float tile=treeCell.z+mod(index.x,8.)+index.y*8.;
    mat3 rot=groveBasis(index);
    vec3 q=treeLocal*rot;
    vec3 dir=ray*rot;
    // Align the collar even when looking steeply down. Reproject at the
    // measured depth to see the nearer leaves slide across the inner crown.
    float pivot=dot(vec3(0.,-.5,0.)-treeLocal,ray);
    float upper=smoothstep(-.38,-.14,treeLocal.y+ray.y*pivot);
    // A trunk pointing away from the viewer exposes its underside. The
    // opposite hemisphere has the same silhouette with reversed ray depth.
    // Using the grazing side view here stretches leaves to the quad corners.
    float side=dir.z<0.?-1.:1.;
    float inverseZ=side/max(.65,abs(dir.z));
    upper=max(upper,smoothstep(.57,.91,-treeEye.y));
    float guess=mix(pivot,.145*side,upper);
    vec2 sampleXY=q.xy+dir.xy*guess;
    vec2 uv=groveUV(tile,clamp(sampleXY,-.598,.598));
    vec4 detail=textureLod(groveRelief,uv,mip);
    float depth=(.5-detail.a)*1.25;
    float travel=(depth-q.z)*inverseZ;
    float parallax=1.-smoothstep(1.47,3.47,mip);
    sampleXY+=dir.xy*clamp(travel-guess,-.092,.092)*parallax*.51*upper;
    uv=groveUV(tile,clamp(sampleXY,-.597,.597));
    vec4 color=textureLod(groveColor,uv,mip);
    color.a*=1.-smoothstep(.578,.602,max(abs(sampleXY.x),abs(sampleXY.y)));
    if(mip<1.73&&color.a>.0)detail=textureLod(groveRelief,uv,mip);
    travel=((.5-detail.a)*1.25-q.z)*inverseZ;
    return RayHit(color,detail.xyz*2.-1.,mix(pivot+.014,travel,upper));
  }
  RayHit groveMix(RayHit a, RayHit b,float w) {
    float opacity=mix(a.color.a,b.color.a,w);
    float f=b.color.a*w/max(.0001,opacity);
    return RayHit(vec4(mix(a.color.rgb,b.color.rgb,f),opacity),mix(a.bent,b.bent,f),mix(a.travel,b.travel,f));
  }
`
const sample=/* glsl */`
  vec3 groveRay=normalize(treeEye.xyz-treeLocal*treeEye.w);
  float groveMip=clamp(log2(max(.00001,max(length(dFdx(treeLocal)),length(dFdy(treeLocal)))*cellWidth*.8))-.88,
    0.,log2(cellWidth)-3.28);
  float reverseView=smoothstep(1.01,1.77,-treeCell.y);
  vec2 sideView=vec2(treeCell.x,max(0.,treeCell.y));
  vec2 underside=vec2(treeCell.x+4.,-treeCell.y);
  vec2 coord=reverseView>.5?underside:sideView;
  vec2 nearest=floor(coord+.5);
  RayHit tree=groveSample(nearest,groveRay,groveMip);
  #ifndef GROVE_DEPTH
    vec2 stepAngle=coord-nearest;
    vec2 blend=smoothstep(vec2(.275),vec2(.725),abs(stepAngle));
    if(blend.x>.001)tree=groveMix(tree,groveSample(nearest+vec2(sign(stepAngle.x),0.),groveRay,groveMip),blend.x);
    if(blend.y>.001){
      vec2 e=nearest+vec2(0.,sign(stepAngle.y));
      RayHit higher=groveSample(e,groveRay,groveMip);
      if(blend.x>.001)higher=groveMix(higher,groveSample(e+vec2(sign(stepAngle.x),0.),groveRay,groveMip),blend.x);
      tree=groveMix(tree,higher,blend.y);
    }
  #endif
  if(reverseView>.001&&reverseView<.999){
    vec2 other=floor((reverseView>.5?sideView:underside)+.5);
    tree=groveMix(tree,groveSample(other,groveRay,groveMip),min(reverseView,1.-reverseView));
  }
  // Keep derivatives outside the coverage branch. The later alpha
  // threshold is never below .073, even on brightly lit leaf tips.
  float pixel=max(length(dFdx(treeLocal)),length(dFdy(treeLocal)));
  if(tree.color.a<.073)discard;
  vec3 surfaceHit=treeLocal+groveRay*clamp(tree.travel,-.4,.39)*.12;
  // Tri-planar microdetail avoids the sheared streaks at a grazing angle.
  vec3 blendPlane=treeEye.xyz*treeEye.xyz;
  blendPlane*=blendPlane;
  blendPlane/=dot(blendPlane,vec3(1.));
  float sw=treeCell.w*6.28;
  mat2 twist=mat2(cos(sw),sin(sw),-sin(sw),cos(sw))*.314;
  vec2 shift=vec2(treeCell.w,.72*treeCell.w);
  // A separate, supersampled patch of the source tree carries the subpixel
  // twigs and leaf cutouts, even when a phone only holds a 128px view.
  float leafLod=max(.0,log2(pixel*322.)-1.38);
  vec3 branchTip=vec3(0.);
  if(blendPlane.x>.0002)branchTip+=textureLod(groveSprays,twist*surfaceHit.zy+shift,leafLod).rgb*blendPlane.x;
  if(blendPlane.y>.0002)branchTip+=textureLod(groveSprays,twist*surfaceHit.xz+shift,leafLod).rgb*blendPlane.y;
  if(blendPlane.z>.0002)branchTip+=textureLod(groveSprays,twist*surfaceHit.xy+shift,leafLod).rgb*blendPlane.z;
  float fiber=clamp((branchTip.r-.354)*8.98+(branchTip.b-.55)*1.288,-1.,1.);
  float threshold=.516-.163*smoothstep(.42,3.3,groveMip);
  threshold+=.42*(.958-branchTip.g)-.366*fiber;
  #ifdef GROVE_DEPTH
    threshold=.395;
  #endif
  if(treeStyle.y>.01){
    float stripped=smoothstep(.51,.99,treeStyle.y);
    float tip=smoothstep(-.26,-.118,treeLocal.y);
    float deadLeaf=smoothstep(-.003,.091,tree.color.g-tree.color.b);
    threshold+=(treeStyle.y*.52+.308*stripped+.37*deadLeaf*stripped)*tip;
  }
  if(treeStyle.z<.999)threshold+=1.3*(1.-treeStyle.z);
  if(tree.color.a<max(.073,threshold))discard;
  vec3 treeOffset=turnTree(treeSpin,groveRay*tree.travel*treeScale.xyx);
  float groveShift=(viewMatrix*vec4(treeOffset,0.)).z;
`
const color=/* glsl */`
  #ifndef GROVE_FAR
    vec2 treeZW=vec2(treeClip.y-treeClip.x*(vViewPosition.z-groveShift),
                     treeClip.w-treeClip.z*(vViewPosition.z-groveShift));
    gl_FragDepth=.5+.5*treeZW.x/treeZW.y;
  #endif
  float v=treeCell.w-.5;
  vec3 ink=pow(max(vec3(.01),tree.color.rgb),vec3(2.15));
  float leaf=smoothstep(.0,.036,ink.g-ink.b*1.52)*smoothstep(-.016,.013,ink.g-ink.r);
  vec3 dye=vec3(.986+.275*v,.869+.121*v,1.165-.196*v);
  if(treeStyle.x>1.5)dye*=vec3(2.01,.915,2.82);
  else if(treeStyle.x>.5)dye*=vec3(1.48,.59,.71);
  // Sensor response under the canopy. Keep the sky-facing sprays legible
  // while the fine overlaps and deep forks fall into occlusion.
  float tone=.846+.562*smoothstep(.205,.493,tree.color.g);
  tone*=clamp(.946+.861*fiber+.39*fiber*fiber,.26,2.43);
  ink=mix(ink,vec3(dot(ink,vec3(.22,.694,.086))),.195);
  diffuseColor.rgb=ink*mix(vec3(.335),dye*.461,leaf)*tone*mix(vec3(1.),vec3(.604,.279,.129),treeStyle.y);
  vec3 crownN=turnTree(treeSpin,tree.bent);
  crownN=normalize(crownN+vec3(.0001,.164+fiber*.41,.0));
`

const farSample=/* glsl */`
  float pixel=max(length(dFdx(treeLocal)),length(dFdy(treeLocal)));
  float mip=clamp(log2(max(.001,pixel*cellWidth*.8))-.86,0.,log2(cellWidth)-3.28);
  bool reverseView=treeCell.y< -1.37;
  vec2 frame=floor((reverseView?vec2(treeCell.x+4.,-treeCell.y):vec2(treeCell.x,max(0.,treeCell.y)))+.5);
  float tile=treeCell.z+mod(frame.x,8.)+frame.y*8.;
  mat3 axis=groveBasis(frame);
  vec3 q=treeLocal*axis;
  vec3 direction=treeEye.xyz*axis;
  float side=reverseView?-1.:1.;
  float guess=mix(dot(vec3(0.,-.5,0.)-treeLocal,treeEye.xyz),.128*side,max(smoothstep(.57,.91,-treeEye.y),smoothstep(-.39,-.21,treeLocal.y)));
  vec2 xy=q.xy+direction.xy*guess;
  vec2 coord=groveUV(tile,clamp(xy,-.598,.598));
  vec4 albedo=textureLod(groveColor,coord,mip);
  if(albedo.a<.139||max(abs(xy.x),abs(xy.y))>.597)discard;
  vec3 foliageTip=textureLod(groveSprays,xy*.314+treeCell.ww,max(.0,log2(pixel*322.)-1.38)).rgb;
  float fiber=clamp((foliageTip.r-.354)*6.51+(foliageTip.b-.55)*1.037,-.9,.95);
  float cutoff=.513-.173*smoothstep(.41,3.42,mip)+.39*(.958-foliageTip.g)-.31*fiber;
  if(treeStyle.y>.01)cutoff+=treeStyle.y*.81*smoothstep(-.29,-.118,treeLocal.y);
  if(albedo.a<cutoff)discard;
  vec4 data=textureLod(groveRelief,coord,mip);
  RayHit tree=RayHit(albedo,data.rgb*2.-1.,0.);
  vec3 treeOffset=turnTree(treeSpin,treeEye.xyz*clamp(((.5-data.a)*1.25-q.z)*side/max(.65,abs(direction.z)),-.53,.6)*treeScale.xyx);
`
export function treeMaterials(images:Texture[],size:number) {
  const airInTrees={value:new Vector4()}
  const uniforms={groveColor:{value:images[0]},groveRelief:{value:images[1]},groveSprays:{value:images[2]},airInTrees,cellWidth:{value:size}}
  const surface=new MeshLambertMaterial({side:DoubleSide})
  const distant=new MeshLambertMaterial({side:DoubleSide})
  const depth=new MeshDepthMaterial({side:DoubleSide,depthPacking:RGBADepthPacking})
  surface.name='Woodland / illuminated foliage'
  distant.name='Woodland / distant canopy'
  for(const mat of [surface,depth,distant]){
    const z=mat===depth,far=mat===distant
    const flag=z?'#define GROVE_DEPTH\n':far?'#define GROVE_SHADE\n#define GROVE_FAR\n':'#define GROVE_SHADE\n'
    mat.customProgramCacheKey=()=>z?'forest/depth-v2':far?'forest/color-far-v2':'forest/color-v2'
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms)
      shader.vertexShader=flag+vary+vertex+shader.vertexShader.replace('#include <begin_vertex>',grow)
      if(!z)shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>','vec3 objectNormal=vec3(0.,1.,0.);')
      shader.fragmentShader=flag+vary+
        shader.fragmentShader.replace('void main() {',pixels+'\nvoid main() {')
          .replace('#include <map_fragment>',(far?farSample:sample)+(z?'':color))
      if(!z)shader.fragmentShader=shader.fragmentShader
        .replace('#include <normal_fragment_maps>', 'normal=normalize(mat3(viewMatrix)*crownN);')
        .replace('#include <lights_fragment_end>',`
          #include <lights_fragment_end>
          reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.203,.158,.126)*airInTrees.w;
          #if NUM_DIR_LIGHTS == 1
            float through=clamp(-dot(directLight.direction,geometryViewDir),.0,1.);
            float tip=smoothstep(.27,.49,tree.color.g)*leaf;
            reflectedLight.directDiffuse+=tip*diffuseColor.rgb*directLight.color*
              vec3(1.1,1.,.52)*(.016+.115*through*through);
          #endif
        `)
      else shader.fragmentShader=shader.fragmentShader.replace('#include <logdepthbuf_fragment>',`
        #include <logdepthbuf_fragment>
        vec2 projected=vHighPrecisionZW+treeClip.xz*groveShift;
        gl_FragDepth=.5+.5*projected.x/projected.y;
      `).replace('0.5 * vHighPrecisionZW[ 0 ] / vHighPrecisionZW[ 1 ] + 0.5','gl_FragDepth')
    }
  }
  return {surface,distant,depth,airInTrees}
}
