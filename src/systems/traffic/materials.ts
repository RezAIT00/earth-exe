import { MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, Texture, TextureLoader } from 'three'
import { markings } from './markings'

// A compact street reflection probe complements the host's sky-only PMREM.
// Local parallax is approximate. Body orientation bends the reflection and
// passing storefronts shift as the vehicle moves through an urban canyon.
const weatherUniforms=`
  uniform float trafficNight;
  uniform float trafficWet;
  uniform sampler2D trafficStreet;
  uniform sampler2D trafficPrint;
  uniform float trafficReady;
  varying vec4 vCoach;
  varying vec4 vSurface;
  varying vec2 vBearing;
  float fleetHash(vec2 q) {
    vec3 p=fract(q.xyx*.1031);
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float fleetNoise(vec2 q) {
    vec2 p=floor(q), f=fract(q);
    f=f*f*(3.-2.*f);
    return mix(mix(fleetHash(p),fleetHash(p+vec2(1.,0.)),f.x),
      mix(fleetHash(p+vec2(0.,1.)),fleetHash(p+1.),f.x),f.y);
  }
  vec3 streetProbe(vec3 ray, float lod) {
    float azimuth=atan(ray.x,ray.z+.00001)*.159154943;
    vec2 uv=vec2(azimuth+.469+vSurface.w, .503+asin(clamp(ray.y,-1.,1.))*.318309886);
    vec3 enc=textureLod(trafficStreet,uv,lod).rgb;
    vec3 hdr=(exp2(enc*7.96875)-1.)*.035714;
    vec3 tint=mix(vec3(.84,.989,1.19),vec3(.63,.71,.79),trafficWet);
    vec3 sky=mix(vec3(.042,.057,.071),vec3(.74,.88,1.),smoothstep(.05,.62,ray.y));
    return mix(sky,hdr/(1.+hdr*.36),trafficReady)*tint*(1.-.907*trafficNight);
  }
`
const detailSurface=`
  float finishCode=floor(vSurface.x+.5);
  float wear=vCoach.w;
  bool tyre=finishCode==12.;
  bool paint=finishCode==1.;
  bool windowPane=finishCode==11.;
  if (finishCode==16.) {
    vec4 ink=texture2D(trafficPrint,vSurface.yz);
    if(ink.a<.34) discard;
    diffuseColor.rgb=ink.rgb*(1.-.7*wear);
    diffuseColor.a=ink.a;
  }
  vec3 p=vCoach.xyz;
  vec2 skinUV=vec2(p.x+p.z*.791,p.y+p.z*.118);
  float abrasion=0.;
  float waterFilm=0.;
  float grain=0.;
  if(finishCode==13.) {
    // Dark cloth occludes most sky light below the windowsill. Upturned
    // surfaces pick up a little more light near the top of the cabin.
    float nap=fleetHash(floor(skinUV*392.))-.5;
    diffuseColor.rgb*=mix(.44,1.38,smoothstep(-.12,.68,p.y))+.085*nap;
  }
  if (tyre) {
    // Four longitudinal channels and staggered siping. The tread field
    // lives in unrotated wheel space, so the pattern follows each axle.
    float angle=atan(p.z-vSurface.z,p.y-vSurface.y);
    float band=abs(p.x)*21.5;
    float line=abs(fract(band)-.5);
    float ribs=1.-smoothstep(.053,.122,line);
    float sipes=1.-smoothstep(.061,.155,abs(fract(angle*9.55+.56*line+.41*floor(band))-.5));
    float sharp=1.-smoothstep(.18,.86,fwidth(angle*9.55)+fwidth(band));
    float tread=clamp(ribs+.85*sipes,0.,1.)*sharp;
    float wall=smoothstep(.3,.8,abs(dot(inverseTransformDirection(normalize(vNormal),viewMatrix),vec3(vBearing.y,0.,-vBearing.x))));
    diffuseColor.rgb*=mix(1.-.83*tread,.89+.17*sin(length(p.yz-vSurface.yz)*520.),wall);
    roughnessFactor=.68+(.2*tread-.19*trafficWet)*(1.-wall);
  }
  if(paint || windowPane || finishCode==10.) {
    float fine=1.-smoothstep(.012,.056,length(fwidth(skinUV)));
    grain=(fleetHash(floor(skinUV*634.))-.5)*fine;
    float grime=(1.-smoothstep(-.58,-.12,p.y))*(.062+.133*fleetNoise(skinUV*vec2(15.,4.)));
    float dirt=fleetNoise(skinUV*vec2(11.,2.))*.18+.21*grain;
    float film=(1.-smoothstep(-1.36,.21,p.y))*dirt;
    diffuseColor.rgb*=1.-grime+grain*.067-film;
    roughnessFactor+=.46*film;
    if(trafficWet>.008) {
      vec2 drops=skinUV*vec2(92.,65.);
      vec2 q=fract(drops)-.5;
      float seed=fleetHash(floor(drops));
      waterFilm=(1.-smoothstep(.021,.158,length(q-.39*vec2(seed-.5,fract(seed*21.)-.5))))*step(.73,seed)*fine*trafficWet;
      roughnessFactor=max(.082,roughnessFactor-trafficWet*.061);
    }
    if(wear>.01){
      float fold=fleetNoise(skinUV*vec2(9.,15.))*.58+fleetNoise(skinUV*vec2(26.,43.))*.42;
      float scrape=fleetNoise(skinUV*vec2(6.,183.));
      abrasion=smoothstep(.52,.703,fold+scrape*.18+abs(p.z)*.04)*wear;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.114,.107,.091)*(.22+scrape),abrasion);
      roughnessFactor=mix(roughnessFactor,.78,abrasion);
    }
  }
`
const detailLight=`
  if (paint || windowPane || finishCode==2. || finishCode==14. || finishCode==15. || finishCode==10.) {
    vec3 view=normalize(vViewPosition);
    float fresnel=pow(1.-abs(dot(normal,view)),3.);
    vec3 refl=inverseTransformDirection(reflect(-view,normal),viewMatrix);
    if(windowPane){
      // Slight curvature of the laminated windscreen. Keep reflected
      // scenery sharp enough to distinguish a tree from the sky in motion.
      refl=normalize(refl+vec3(vBearing.y*.093*p.x,.045*p.y,-vBearing.x*.093*p.x));
    }
    float cone=windowPane?.24:.74;
    vec3 street=streetProbe(refl,clamp(log2(1.+length(vViewPosition)*.057)+roughnessFactor*2.25+cone,.67,5.5));
    if (windowPane || finishCode==2.) {
      float cracks=0.;
      if(wear>.14){
        vec2 uv=skinUV*vec2(6.,6.);
        float d=abs(fract(length(uv+vec2(-1.3,1.1))+.31*fleetNoise(uv*2.))-.5);
        cracks=(1.-smoothstep(.002,.036,d))*wear;
      }
      outgoingLight=outgoingLight*.213+street*(.153+.372*fresnel)+vec3(.313,.412,.486)*cracks;
      if(windowPane) diffuseColor.a=clamp(.48+.376*fresnel+.106*wear+trafficNight*.171,.48,.962);
    } else {
      float coat=finishCode==14.?.57:finishCode==15.?.265:finishCode==10.?.026:.083;
      float flake=1.+.19*grain;
      outgoingLight+=street*(coat+.36*fresnel+.027*trafficWet)*flake*(1.-wear*.71)*(1.-abrasion);
    }
    outgoingLight+=waterFilm*vec3(.113,.154,.193)*(1.-trafficNight*.78);
  }
`

export function materials(district='nyc') {
  const night={value:0},wet={value:0},ready={value:0}
  let disposed=false
  const probe=typeof document==='undefined'?new Texture():new TextureLoader().load(
    import.meta.env.BASE_URL+'traffic/street.webp',t=>{ if(disposed)t.dispose(); else ready.value=1 })
  probe.wrapS=RepeatWrapping
  const print=markings(district)
  function finish(close:boolean) {
    const mat=new MeshStandardMaterial({color:0xffffff,roughness:1,metalness:1,envMapIntensity:1.17,transparent:close,depthWrite:true})
    mat.name=close?'Street coachwork and laminated glass':'Fleet paint, glass and lamps'
    mat.customProgramCacheKey=()=>close?'traffic-near-7':'traffic-fleet-7'
    mat.onBeforeCompile=shader=>{
      shader.uniforms.trafficNight=night
      shader.uniforms.trafficWet=wet
      shader.uniforms.trafficReady=ready
      shader.uniforms.trafficStreet={value:probe}
      shader.uniforms.trafficPrint={value:print}
      shader.vertexShader=`
        attribute vec4 livery;
        attribute vec2 axle;
        attribute vec4 coat;
        attribute vec4 motion;
        uniform float trafficNight;
        varying vec3 vehicleColor;
        varying vec3 vehicleLight;
        varying vec2 vehicleSurface;
        ${close?'attribute vec4 ride; varying vec4 vCoach; varying vec4 vSurface; varying vec2 vBearing;':''}
      `+shader.vertexShader
      shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        mat2 rollWheel=mat2(1.);
        bool wheelVertex=axle.y!=0. && livery.a!=16.;
        if(wheelVertex) {
          float c=cos(max(motion.x,0.)), s=sin(max(motion.x,0.));
          rollWheel=mat2(c,s,-s,c);
          objectNormal.yz=rollWheel*objectNormal.yz;
        }
        ${close?`
          bool sprung=ride.w>0.;
          bool steering=sprung && wheelVertex && axle.y>0.;
          mat2 steerWheel=mat2(1.);
          if(steering) {
            float c=cos(ride.z), s=sin(ride.z);
            steerWheel=mat2(c,-s,s,c);
            objectNormal.xz=steerWheel*objectNormal.xz;
          }
          // Small deflections of the sprung mass (under two degrees).
          if(sprung && !wheelVertex) {
            objectNormal.yz+=vec2(-objectNormal.z,objectNormal.y)*ride.x;
            objectNormal.xy+=vec2(-objectNormal.y,objectNormal.x)*ride.y;
          }
        `:''}
      `).replace('#include <begin_vertex>',`
        #include <begin_vertex>
        if(wheelVertex) transformed.yz=axle+rollWheel*(position.yz-axle);
        ${close?`
          if(steering) {
            vec2 centre=vec2(sign(position.x)*(.104+1.97*ride.w),axle.y);
            transformed.xz=centre+steerWheel*(transformed.xz-centre);
          }
          if(sprung && wheelVertex) {
            // Vehicle origin sits 22 mm lower under load. The tyre flattens
            // against asphalt and bulges slightly just above the contact.
            float rest=axle.x-ride.w+.015;
            float load=1.-smoothstep(rest,rest+.059,transformed.y);
            transformed.x+=sign(position.x)*.006*load;
            transformed.y=max(transformed.y,rest);
          }
          if(sprung && !wheelVertex) {
            transformed.yz+=vec2(-transformed.z,transformed.y)*ride.x;
            transformed.xy+=vec2(-transformed.y,transformed.x)*ride.y;
          }
        `:''}
        float wear=motion.y;
        if (wear>0.) {
          float collapse=smoothstep(.61,2.35,position.z);
          float crush=smoothstep(-.32,.57,position.y);
          transformed.z-=wear*(.052*position.z+.472*collapse);
          transformed.y+=wear*(-.223*crush+.137*collapse*sin(12.6*position.z+position.x*2.8));
          transformed.x+=wear*(.124*collapse*sin(10.4*position.y)+.069*crush*cos(position.z*6.4));
        }
        bool emergency=abs(motion.z)>0. && abs(motion.z)<1.5;
        if(livery.a>=32. && !emergency) transformed=vec3(0.);
        int finishId=int(mod(livery.a,32.));
        ${close?`
          vCoach=vec4(position,wear);
          vBearing=normalize(instanceMatrix[2].xz+vec2(.00001));
          vSurface=vec4(float(finishId),axle,dot(instanceMatrix[3].xz,vec2(.0026,.0031)));
          if(finishId==16 && axle.y>.875)vSurface.y+=.25*floor(fract(motion.w)*8.+.5);
        `:''}
        vehicleColor=livery.rgb;
        vehicleLight=vec3(0.);
        vehicleSurface=vec2(.71,.019);
        if(finishId==1){
          vehicleColor*=coat.rgb;
          vehicleSurface=vec2(.234,.149);
        } else if(finishId==2 || finishId==11){
          vehicleSurface=vec2(.092,.278);
          vehicleColor+=vec3(.043,.058,.067)*clamp(position.y,0.,1.);
        } else if(finishId==3 || finishId==14){
          vehicleSurface=vec2(finishId==14?.162:.287,.842);
        } else if(finishId==13){
          vehicleColor*=.38;
          vehicleSurface=vec2(.876,.012);
        } else if(finishId==12){
          vehicleSurface=vec2(.68,.02);
        } else if (finishId>=4) {
          vehicleSurface=vec2(.231,.106);
          if(finishId==4) vehicleLight=vec3(1.,.974,.938)*(.318+4.2*trafficNight);
          if(finishId==5) vehicleLight=vec3(1.,.018,.005)*(.065+.47*trafficNight+2.8*coat.a);
          if(finishId==6) vehicleLight=vec3(8.8,.037,.009)*max(0.,motion.z);
          if(finishId==7) vehicleLight=vec3(.025,.758,12.)*max(0.,-motion.z);
          if(finishId==8) vehicleLight=vec3(2.1,.48,.009)*(.021+.26*trafficNight+floor(motion.w));
          if(finishId==9) vehicleLight=livery.rgb*(.088+trafficNight*1.53);
        }
        float charred=clamp(-motion.x,0.,1.);
        if(charred>0.){
          float pitting=.5+.5*sin(6.71*position.z+2.1*position.y)*cos(7.23*position.x-1.65*position.y);
          float oxide=smoothstep(.02,.94,charred+.088*pitting);
          vehicleColor=mix(vehicleColor,(.53+.96*pitting)*vec3(.047,.035,.03),oxide);
          vehicleSurface=mix(vehicleSurface,vec2(.81,.16),oxide);
          vehicleLight*=max(0.,1.-charred*2.);
        }
        vehicleColor*=1.-.6*wear;
        vehicleSurface.x+=wear*.11;
        vehicleLight*=coat.a<0.?0.:1.-wear*.93;
      `)
      shader.fragmentShader=`
        varying vec3 vehicleColor;
        varying vec3 vehicleLight;
        varying vec2 vehicleSurface;
        ${close?weatherUniforms:''}
      `+shader.fragmentShader
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <color_fragment>','diffuseColor.rgb *= vehicleColor;')
        .replace('#include <roughnessmap_fragment>','float roughnessFactor=vehicleSurface.x;')
        .replace('#include <metalnessmap_fragment>','float metalnessFactor=vehicleSurface.y;'+(close?detailSurface:''))
        .replace('#include <emissivemap_fragment>','totalEmissiveRadiance += vehicleLight;')
        .replace('#include <opaque_fragment>',(close?detailLight:'')+'\n#include <opaque_fragment>')
    }
    return mat
  }
  const shell=finish(false), hero=finish(true)
  // Single road-facing transparent batch. Night beams are confined to the
  // tarmac beneath the car, so the fleet needs no global lights or shadow maps.
  const contact=new MeshBasicMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  contact.name='Traffic contact and roadway light'
  contact.customProgramCacheKey=()=> 'traffic-contact-2'
  contact.onBeforeCompile=shader=>{
    shader.uniforms.trafficNight=night
    shader.vertexShader=`
      attribute vec4 spill;
      attribute vec4 patches;
      varying vec4 vSpill;
      varying vec4 vPatches;
      varying vec2 roadPoint;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vSpill=spill;
      vPatches=patches;
      roadPoint=position.xz;
    `)
    shader.fragmentShader=`
      uniform float trafficNight;
      varying vec4 vSpill;
      varying vec4 vPatches;
      varying vec2 roadPoint;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 p=roadPoint;
      float dist=length(max(abs(p)-vec2(.349,.311),vec2(0.0))*vec2(.89,1.47));
      vec2 hub=p.y>0.?vPatches.wy:vPatches.zx;
      float footprint=length((abs(p)-hub)*vec2(5.38,10.1));
      float shade=(1.-smoothstep(.018,.416,dist))*.84;
      shade=max(shade,.986*(1.-smoothstep(.36,1.09,footprint)));
      vec3 ink=vec3(.001,.0014,.002);
      if (p.y>0.42) {
        float d=p.y-0.42;
        float width=0.218+d*0.255;
        float u=(abs(p.x)-0.316)/width;
        float beam=trafficNight*exp(-u*u-d*d*1.43)*vSpill.y*smoothstep(0.,.247,d);
        ink=mix(ink,vec3(.44,.403,.333),min(1.,2.4*beam));
        shade=max(shade,beam*0.67);
      } else if (p.y< -0.46) {
        vec2 q=vec2((abs(p.x)-0.314)*3.49,(p.y+0.472)*3.69);
        float rear=trafficNight*(0.16+0.372*vSpill.z)*exp(-dot(q,q))*smoothstep(.46,.55,-p.y);
        ink+=vec3(0.511,0.008,0.002)*rear;
        shade=max(shade,rear);
      }
      if (vSpill.w!=0.0) {
        float glow=abs(vSpill.w)*exp(-1.7*dot(p,p))*(.074+.52*trafficNight)*smoothstep(.03,.34,dist);
        ink+=(vSpill.w>0.0 ? vec3(0.69,0.012,0.012):vec3(0.01,0.099,0.995))*glow;
        shade=max(shade,glow*0.65);
      }
      diffuseColor=vec4(ink,shade*vSpill.x);
    `)
  }
  return {night,wet,shell,hero,contact,dispose(){ disposed=true; shell.dispose(); hero.dispose(); contact.dispose(); probe.dispose(); print.dispose() }}
}
