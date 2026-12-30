/** All four batches shade in linear HDR. The post stack owns bloom and exposure. */
const vertex = /* glsl */`
  attribute vec4 origin, motion, detail;
  uniform float pitch;
  varying vec4 local, state;
  #include <fog_pars_vertex>

  float metrePerPixel(float z) { return pitch * max(.1, -z) / projectionMatrix[1][1]; }
  vec2 projected(vec3 p, vec3 axis) {
    vec2 v = axis.xy * -p.z + axis.z * p.xy;
    return dot(v,v) < 1e-9 ? vec2(0.,1.) : normalize(v);
  }
`
const fragment = /* glsl */`
  varying vec4 local, state;
  uniform sampler2D field;
  #include <fog_pars_fragment>

  float glow(float x) { return exp2(-x*x); }
  float transmission() {
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        return exp(-.58*fogDensity*fogDensity*vFogDepth*vFogDepth);
      #else
        return 1.-smoothstep(fogNear,fogFar,vFogDepth);
      #endif
    #else
      return 1.;
    #endif
  }
`
const finish = /* glsl */`
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// A single projected line, broadened only to the footprint of a pixel in
// distant views. The tilted wavefront and the lens scatter share a focus.
export const beamVertex = vertex + /* glsl */`
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(origin.xyz,1.);
    float scale = motion.z;
    float pixel = metrePerPixel(mvPosition.z);
    float nearFade = smoothstep(.6,8.,-mvPosition.z);
    vec2 q = vec2(position.x,2.*position.y-1.);
    if (detail.x > .5) {
      // Move slightly toward the eye to clear the picked wall or roof.
      mvPosition.xyz *= 1.-min(.09,.78/max(.01,length(mvPosition.xyz)));
      mvPosition.xy += q * max(vec2(23.,12.)*scale,vec2(20.,10.4)*pixel);
      local = vec4(q,0.,0.);
    } else {
      vec3 axis = mat3(modelViewMatrix) * vec3(-motion.y*.115-.04*motion.x,1.,motion.x*.115-.04*motion.y);
      vec2 along = projected(mvPosition.xyz,axis);
      float height = position.y * 5200.;
      mvPosition.xyz += axis * height;
      // Interpolate signed transverse distance in metres. The altitude
      // falloff therefore stays put when the camera orbits or changes FOV.
      float side = q.x * max(9.*scale,10.*pixel);
      mvPosition.xy += vec2(along.y,-along.x)*side;
      local = vec4(side,height,-pitch*mvPosition.z/projectionMatrix[1][1],scale);
      nearFade = 1.;
    }
    state = vec4(detail.x,motion.w*nearFade,origin.w,detail.y);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`
export const beamFragment = fragment + /* glsl */`
  void main() {
    float t = state.z, seed = state.w;
    vec3 light;
    if (state.x > .5) {
      vec2 p = local.xy * vec2(1.92,1.);
      float r = length(p);
      float core = glow(length(p*vec2(13.8,19.)));
      // A hot, ragged crescent of vapour peels back from the cut.
      vec2 q = p*vec2(1.,1.61) + vec2(0.,.085);
      vec2 boil = texture2D(field,q*.103+vec2(seed,-.14*t)).xy-.5;
      float edge = length(q)-.312-.078*boil.x;
      float rim = glow(edge*39.) * smoothstep(.0,.21,q.y);
      float vapour = glow((edge+.02)*10.) * smoothstep(-.04,.2,q.y)*(.57+boil.y);
      float veil = glow(r*2.38) * (1.-smoothstep(.67,1.,r));
      float blade = glow(p.y*64.)*glow(p.x*1.93);
      light = vec3(21.,20.,17.)*core + vec3(8.3,5.1,2.8)*rim
            + vec3(1.9,.74,.22)*vapour + vec3(.63,.29,.14)*veil
            + vec3(.81,.96,1.16)*blade;
    } else {
      float height = local.y;
      float spread = max(.285*local.w,.61*local.z);
      float x = abs(local.x)/spread;
      float low = exp(-height*.033);
      // Slowly drifting particulate strata alter the scattered light, never
      // the straight, continuous axis of the beam.
      vec2 uv = vec2(seed+local.x*.0026,height*.00046-.025*t);
      vec2 mist = texture2D(field,uv).rg;
      vec2 eddy = texture2D(field,uv*4.7+.013*mist+.017*t).ra;
      float gas = .22+.57*mist.x+.36*mist.y+.83*eddy.x*eddy.y;
      float core = glow(1.43*x);
      float sheath = glow(.56*x);
      float haze = glow(.112*x)*(1.-smoothstep(7.4,13.,x));
      light = vec3(12.,13.,14.)*core
            + vec3(1.19,.98,.78)*sheath
            + gas*(vec3(.115,.137,.165)+vec3(.53,.24,.11)*low)*haze;
      light *= (.75+.28*exp(-height*.0016))*(1.-smoothstep(1800.,5150.,height));
    }
    gl_FragColor = vec4(light*state.y*transmission(),1.);
` + finish

// A strip follows each uninterrupted piece of the cut. The hot interior
// retreats between beads of crust, exposing an irregular carbonised fringe.
export const seamVertex = vertex + /* glsl */`
  attribute vec4 edge;
  void main() {
    float s = position.y;
    vec4 point = mix(origin,motion,s);
    vec4 mvPosition = modelViewMatrix * vec4(point.xyz+edge.xyz*position.x,1.);
    local = vec4(position.x,point.w,mix(detail.x,detail.y,s),detail.w);
    state = vec4(edge.w,detail.z,metrePerPixel(mvPosition.z),0.);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`
export const seamFragment = fragment + /* glsl */`
  void main() {
    float age = local.y;
    vec2 p = vec2(local.x,local.z);
    vec4 slag = texture2D(field,p*vec2(.047,.0039)+local.w);
    vec4 grit = texture2D(field,p*vec2(.31,.029)-local.w);
    float x = abs(p.x+.12*(slag.x-.5)+.052*(grit.y-.5));
    float width = max(.149,.116*min(2.,state.z)/state.y);
    float crag = x-.20*slag.z-.18*grit.x;
    float charred = 1.-smoothstep(.085,.59,crag);
    float melt = glow(x/width)*(.54+.72*slag.y+.38*grit.w);
    float flecks = smoothstep(.57,.86,grit.y)*glow(x*3.)*slag.z;
    float heat = exp(-age*(.47+slag.w*.71));
    vec3 glowLine = vec3(5.6,.46,.016)*(melt+flecks)*heat
                  + vec3(6.8,3.1,.51)*melt*melt*heat*heat*heat
                  + vec3(.72,.128,.013)*glow(x*3.)*heat;
    vec3 crust = vec3(.015,.011,.009)*(.58+grit.x);
    float opacity = max(.70*charred,.82*glow(x*4.));
    gl_FragColor = vec4(crust+glowLine,opacity*state.x*transmission());
` + finish

export const sparkVertex = vertex + /* glsl */`
  void main() {
    float t = origin.w;
    // Closed form with linear drag. The streak follows projected velocity,
    // including the turn at the apex, even when paused or in slow motion.
    float drag = exp(-.7*t), stepTime = (1.-drag)/.7;
    vec3 down = vec3(0.,-9.81/.7,0.);
    vec3 travel = (motion.xyz-down)*stepTime + down*t;
    vec3 velocity = (motion.xyz-down)*drag+down;
    vec4 mvPosition = modelViewMatrix * vec4(origin.xyz+travel,1.);
    vec3 v = mat3(modelViewMatrix)*velocity;
    vec2 along = projected(mvPosition.xyz,v);
    float pixel = metrePerPixel(mvPosition.z);
    float width = clamp(detail.x,.48*pixel,max(.019,1.24*pixel));
    float len = max(width*.97,length(v.xy)*detail.y);
    mvPosition.xy += vec2(-along.y,along.x)*position.x*width*2.6
                   + along*(position.y-.73)*(len+width*2.2);
    local = vec4(position.x,position.y,t/motion.w,detail.w);
    float above = smoothstep(-.08,.21,origin.y+travel.y-detail.z);
    state = vec4(min(1.,detail.x/width*2.6)*above,0.,0.,0.);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`
export const sparkFragment = fragment + /* glsl */`
  void main() {
    float s = local.y;
    float streak = glow(local.x*(4.2-.72*s))*glow((s-.68)*2.)*smoothstep(.0,.21,s)*(1.-smoothstep(.72,1.,s));
    float hot = 1.-local.z;
    vec3 light = mix(vec3(5.6,.39,.012),vec3(14.,8.9,2.8),hot*hot*s);
    gl_FragColor = vec4(light*streak*smoothstep(0.,.55,hot)*local.w*state.x*transmission(),1.);
` + finish

export const smokeVertex = vertex + /* glsl */`
  uniform vec2 wind;
  uniform vec3 sun;
  varying vec3 illumination;
  void main() {
    float age = origin.w, key = motion.w;
    float f = age / detail.x;
    float slip = 1.-exp(-1.35*age);
    vec3 drift = motion.xyz*slip;
    drift.xz += wind*(age-.74*slip)*.82;
    drift.y += age*(3.5+key*3.6);
    float radius = detail.y * (1.+slip*1.74+.56*age);
    vec4 mvPosition = modelViewMatrix * vec4(origin.xyz+drift,1.);
    float angle = (key-.5)*(.96+1.32*slip);
    vec2 p = vec2(position.x,2.*position.y-1.);
    vec2 plane = mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p;
    mvPosition.xy += plane*vec2(1.,1.16)*radius;
    vec3 keyLight = mat3(viewMatrix)*sun;
    illumination = vec3(dot(keyLight.xy,plane),dot(viewMatrix[1].xy,plane),keyLight.z);
    float alpha = smoothstep(.0,.13,age)*(1.-smoothstep(.41,1.,f))*detail.z;
    local = vec4(p,age,key);
    state = vec4(alpha*smoothstep(.54,2.1,-mvPosition.z/radius),detail.w,0.,0.);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`
export const smokeFragment = fragment + /* glsl */`
  uniform float daylight;
  varying vec3 illumination;
  void main() {
    vec2 p = local.xy;
    float t = local.z, seed = local.w;
    float r2 = dot(p,p);
    if(r2 >= 1.) discard;
    vec2 st = p*.030 + vec2(seed,seed*.61-.023*t);
    vec4 curl = texture2D(field,st);
    vec2 flow = st*2.47+.015*(curl.xy-.5)+vec2(.021*t,seed);
    vec4 billow = texture2D(field,flow);
    vec2 fine = texture2D(field,flow*2.93+.019*billow.gb).rb;
    float n = .54*curl.z+.30*billow.x+.16*fine.x;
    float density = smoothstep(.09,.68,n+.17-.62*r2)*(1.-smoothstep(.57,1.,r2));
    float light = clamp(.45+.34*illumination.x+.31*illumination.y+.22*illumination.z
                       +.47*(billow.w-.5)+.28*(fine.y-.5),.0,1.);
    vec3 color = vec3(.012,.015,.021)+daylight*mix(vec3(.025,.024,.024),vec3(.266,.248,.224),light);
    color += vec3(.84,.19,.028)*exp(-t*2.4)*(.81-.39*illumination.y)*billow.y;
    color = mix(color,vec3(.13,.145,.164)+daylight*(.24+.54*light),state.y);
    gl_FragColor = vec4(color,density*state.x);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`
