const vertex = /* glsl */ `
  uniform float clockTime;
  varying vec3 vEye;
  #include <fog_pars_vertex>
  void place(vec3 p) {
    vEye = cameraPosition - p;
    vec4 mvPosition = viewMatrix * vec4(p,1.);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`
const fragment = /* glsl */ `
  varying vec3 vEye;
  uniform float clockTime, lightLevel, sparkle, skyLevel;
  uniform vec3 sunlight;
  uniform mat3 skyRotation;
  uniform samplerCube skyMap;
  #include <fog_pars_fragment>
  float grain(vec2 uv) {
    vec3 f = fract(uv.xyx * vec3(.1031,.103,.0973));
    f += dot(f,f.yzx+33.33);
    return fract((f.x+f.y)*f.z);
  }
  vec3 reflection(vec3 dir, float seed) {
    vec3 horizon = mix(vec3(.91,.85,.77),vec3(.27,.53,.81),smoothstep(.0,.65,dir.y));
    if (skyLevel > 0.) {
      vec3 sky = textureLod(skyMap,skyRotation*dir,1.28).rgb * skyLevel;
      horizon = mix(horizon,sky,.82);
    }
    // A dark lower hemisphere gives transparent blades a silhouette as
    // they turn through the skyline. The solar highlight is kept in HDR.
    float skyline = .02+.18*grain(floor(dir.xz*9.));
    float sun = max(0.,dot(dir,sunlight));
    vec3 reflected = mix(vec3(.027,.039,.046)*(.55+seed),horizon,
                         smoothstep(skyline-.024,skyline+.034,dir.y));
    return reflected*lightLevel + vec3(1.,.88,.67)*sparkle*
      (1.84*pow(sun,43.) + 9.*pow(sun,387.));
  }
  void finish(vec3 light, float alpha) {
    if (alpha < .003) discard;
    gl_FragColor = vec4(light,clamp(alpha,.0,1.));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

const seams = /* glsl */ `
  varying vec3 vBary;
  varying vec4 vBreak;
  varying vec2 vLocal;
`
export const webVertex = vertex+seams+/* glsl */ `
  attribute vec3 edgeMask;
  attribute vec4 fracture;
  void main() {
    vBary = edgeMask;
    vBreak = fracture;
    vLocal = uv;
    place(position);
  }
`

export const webFragment = fragment+seams+/* glsl */ `
  void main() {
    vec3 eye = normalize(vEye);
    vec3 n = normalize(cross(dFdx(vEye),dFdy(vEye)));
    float age = clockTime - vBreak.x, seed = abs(vBreak.z);
    float dist = length(vLocal);
    float opened = step(.0,vBreak.y)*step(vBreak.y,age);
    float spread = smoothstep(-.008,.012,age-dist*.053);
    float scale = max(.0001,length(fwidth(vLocal))*.64);
    vec3 widths = max(fwidth(vBary),vec3(.0001));
    vec3 px = vBary/widths;
    float edge = min(px.x,min(px.y,px.z));
    float micro = grain(floor(vLocal*435.));
    float flakes = grain(floor(vLocal*97.));
    float rough = mix(.5,micro,1.-smoothstep(.004,.016,scale));
    float cut = (.0007+.0018*seed+.001*rough)/scale;
    float line = 1.-smoothstep(.0,.76+cut,edge);
    float coverage = clamp(cut*2.1,.055,1.)*(1.-smoothstep(.021,.13,scale));
    if (vBreak.z < .0) {
      // Thin charcoal splits around the crushed aggregate. The centre is
      // matte, with granular highlights on lips facing away from the cut.
      float grit = .43*rough+.42*flakes+.26*seed;
      float pit = 1.-smoothstep(.068,.23,dist+.061*flakes);
      vec3 rock = mix(vec3(.024,.021,.017),vec3(.41,.37,.316),grit*grit);
      float nick = smoothstep(.24,.87,edge)*(1.-smoothstep(.83,2.4,edge));
      rock *= (1.-line*(.87-.72*pit))*(.44+.82*nick)*(1.-.47*opened);
      rock += vec3(.34,.31,.27)*smoothstep(.79,.97,grit)*opened;
      float strength = max(pit,mix(.06+.89*line+.14*nick,.95,opened));
      float fade = 1.-smoothstep(.21,.82,dist+flakes*.125);
      finish(rock*lightLevel,fade*strength*spread);
      return;
    }

    // Back wall of the dark opening, viewed through the missing triangles.
    // The parallax pattern remains continuous across released plate seams.
    if (opened > .5) {
      vec2 room = vLocal-.23*vec2(eye.x+eye.z,eye.y);
      float shade = smoothstep(-.55,.26,-room.y);
      float strip = smoothstep(.15,.21,abs(fract(room.x*.81)-.5));
      vec3 back = vec3(.004,.008,.012)+vec3(.013,.015,.017)*shade*strip;
      finish(back*(.25+.75*lightLevel),.993);
      return;
    }
    vec3 slant = vec3(sin(seed*59.),cos(seed*31.),sin(seed*11.));
    vec3 ray = reflect(-eye,normalize(n+slant*(.055+.11*(1.-vBreak.w))));
    vec3 pane = reflection(ray,seed)*vec3(.62,.86,.91);
    // Each cleave has a dark slit, a bright opposing bevel and tiny crushed
    // islands of white glass. The hairlines lose energy below one pixel.
    float rib = smoothstep(.04,.49+cut*.22,edge)*(1.-smoothstep(.49+cut*.22,1.22+cut,edge));
    // Secondary short, tapered fissures start at a loaded edge and die out
    // inside a plate. Their lengths scale in pane space, not screen pixels.
    float fork = vBary.y+(.16+.4*seed)*vBary.z-.52+.014*flakes;
    float hair = (1.-smoothstep(.0,max(.001,fwidth(fork)),abs(fork)))
                 *(1.-smoothstep(.03,.61,vBary.z))*step(.5,seed);
    float chipping = smoothstep(.65,.94,flakes)*rough*(1.-smoothstep(.0,.014,edge*scale));
    float glint = (.39+.8*seed+.43*rough)*(.43+.57*flakes);
    float spark = 1.-smoothstep(.0,.078,abs(age-.05-dist*.053));
    float lip = (rib+line*.55+hair*.72+chipping*.88)*coverage;
    vec3 rim = vec3(.64,.87,.95)*(glint*lightLevel+spark*sparkle*1.65);
    float weight = max(line*coverage,lip);
    vec3 crack = mix(vec3(.006,.022,.031),rim,clamp(rib+.39*line+hair+chipping,.0,1.));
    float opacity = (.07+.28*seed)*(.94-.61*vBreak.w);
    if (vBreak.y > .0) opacity = .63;
    vec3 color = mix(pane,crack,smoothstep(.02,.51,weight));
    finish(color,spread*max(opacity,weight));
  }
`

const blades = /* glsl */ `
  varying vec3 vEdge;
  varying vec4 vBlade;
`
export const shardVertex = vertex+blades+/* glsl */ `
  attribute vec3 cornerA,cornerB,cornerC,velocity;
  attribute vec4 spin,launch;
  vec3 rotateAxis(vec3 p,vec3 axis,float a) {
    float c = cos(a);
    return p*c + cross(axis,p)*sin(a) + axis*dot(axis,p)*(1.-c);
  }
  void main() {
    float t = clockTime-launch.x, seed = abs(launch.z);
    vec3 pivot = (cornerA+cornerB+cornerC)/3.;
    vec3 n = normalize(cross(cornerB-cornerA,cornerC-cornerA));
    vec3 p = position.x<.5 ? cornerA : (position.x<1.5 ? cornerB : cornerC);
    vEdge = vec3(float(position.x<.5),float(position.x==1.),float(position.x>1.5));
    float stone = float(launch.z<0.);
    float radius = max(length(cornerA-pivot),max(length(cornerB-pivot),length(cornerC-pivot)));
    float thickness = min(mix(.0032,.012+.022*seed,stone),radius*.29);
    float taper = stone*step(.0,position.y)*(.15+.49*fract(seed*15.+position.x*.37));
    vec3 local = (p-pivot)*(.994-.18*stone-taper)+n*thickness*position.y;
    float ground = launch.y+thickness+.004;
    float fall = sqrt(velocity.y*velocity.y+19.62*max(0.,pivot.y-ground));
    float touch = (velocity.y+fall)/9.81;
    float t1 = clamp(t,.0,touch), t2 = max(.0,t-touch);
    float bounce = min(2.1,fall*(.13+.13*seed));
    float airborne = min(t2,2.*bounce/9.81), rest = max(.0,t2-airborne);
    vec3 centre = pivot+velocity*t1;
    centre.y = max(ground,centre.y-4.905*t1*t1)+airborne*(bounce-4.905*airborne);
    centre.xz += velocity.xz*(.44*airborne+.044*(1.-exp(-rest*4.6)));
    float alpha = step(0.,t)*(1.-smoothstep(2.+.27*seed,2.71,clockTime-launch.w));
    vBlade = vec4(launch.z,alpha,position.z,0.);
    float distanceToFloor = centre.y-ground;
    if (position.z>1.5) {
      // Project a soft contact shadow only in the last few centimetres.
      vBlade.w = 1.-smoothstep(.025,.42,distanceToFloor);
      vec2 xy = position.x<.5 ? vec2(-1.42,-.93) : (position.x<1.5 ? vec2(1.42,-.93) : vec2(0.,1.75));
      place(vec3(centre.x,launch.y+.003,centre.z)+vec3(xy.x,0.,xy.y)*radius);
    } else {
      float a = spin.w*(t1+.32*airborne);
      vec3 flying = rotateAxis(local,spin.xyz,a);
      // Fold the final orientation onto the pavement while retaining yaw.
      vec3 axis = normalize(cornerB-cornerA);
      vec3 landed = vec3(dot(local,axis),dot(local,n),dot(local,cross(n,axis)));
      landed = rotateAxis(landed,vec3(0.,1.,0.),seed*28.);
      vec3 rel = mix(flying,landed,smoothstep(.0,.11,rest));
      vec3 result = centre + rel;
      result.y = max(launch.y+.005,result.y);
      place(result);
    }
  }
`

export const shardFragment = fragment+blades+/* glsl */ `
  void main() {
    float seed = abs(vBlade.x), alpha = vBlade.y;
    if (vBlade.z > 1.5) {
      float radial = dot(vEdge-vec3(.3333),vEdge-vec3(.3333));
      finish(vec3(.012,.011,.009),alpha*vBlade.w*.51*exp(-radial*14.));
      return;
    }
    vec3 n = normalize(cross(dFdx(vEye),dFdy(vEye)));
    vec3 eye = normalize(vEye);
    float cosI = abs(dot(n,eye));
    vec3 edge = vEdge/max(fwidth(vEdge),vec3(.0001));
    float pixels = min(edge.x,min(edge.y,edge.z));
    float rim = 1.-smoothstep(.0,.94,pixels);
    float side = vBlade.z;
    float facing = max(0.,dot(n,sunlight));
    if (vBlade.x<0.) {
      vec3 p = cameraPosition-vEye;
      float grit = grain(floor((p.xy+p.z*vec2(.68,.94))*171.));
      vec3 stone = mix(vec3(.036,.029,.023),vec3(.46,.419,.35),seed*.63+grit*.37);
      stone *= (.33+.22*n.y+.72*facing+.14*rim)*lightLevel*(1.-.47*side);
      finish(stone,alpha);
      return;
    }
    vec3 ray = reflect(-eye,n);
    float fr = pow(1.-clamp(cosI,0.,1.),4.);
    vec3 sky = reflection(ray,seed);
    vec3 color = sky*vec3(.7,.95,1.)*(.68+.94*fr);
    color += vec3(.033,.077,.073)*lightLevel;
    vec3 edgeColor = vec3(.33,.65,.67)*(.17+seed+facing)*lightLevel + sky*.67;
    color = mix(color,edgeColor,max(side*.87,rim*.84));
    float opacity = .43+.46*fr+.36*rim+.31*side;
    finish(color,alpha*min(.96,opacity));
  }
`

const flecks = /* glsl */ `
  varying vec2 vUv;
  varying vec4 vSpray;
`
export const sprayVertex = vertex+flecks+/* glsl */ `
  uniform vec2 breeze;
  uniform float sparkle;
  attribute vec3 startAt,drift;
  attribute vec4 mote;
  void main() {
    float t = max(0.,clockTime-mote.x), seed = abs(mote.y), dust = mote.z;
    float drag = mix(.95,2.5,dust), along = (1.-exp(-drag*t))/drag;
    vec3 centre = startAt + drift*along;
    centre.y -= mix(9.81,.92,dust)*(t-along)/drag;
    centre.xz += (t-along)*(.087*breeze+vec2(sin(7.*t+seed*13.),cos(4.*t+seed*16.))*.18);
    float life = mix(.52+.86*seed,1.03+.91*seed,dust);
    float alpha = step(mote.x,clockTime)*(1.-smoothstep(.27*life,life,t));
    if (dust>.5) centre.y=max(centre.y,mote.w+.047);
    else alpha *= smoothstep(mote.w,mote.w+.047,centre.y);
    float size = mix(.012+.032*seed*seed,.095+t*(.23+seed*.17),dust);
    float a = seed*41.+t*(2.+seed*9.);
    vec2 q = mat2(cos(a),-sin(a),sin(a),cos(a))*position.xy;
    float flash = pow(.5+.5*cos(a*2.7),19.)*(1.-dust)*step(.0,mote.y)*step(.001,sparkle);
    q *= size*(1.+flash*2.75);
    vUv = position.xy;
    vSpray = vec4(mote.y,alpha,dust,flash);
    place(centre + vec3(q,0.)*mat3(viewMatrix));
  }
`
export const sprayFragment = fragment+flecks+/* glsl */ `
  void main() {
    bool glass = vSpray.x>0.;
    float seed = abs(vSpray.x), alpha=vSpray.y;
    vec2 q = vUv;
    if (vSpray.z>.5) {
      float noise = grain(floor(q*9.+seed*19.));
      float d = dot(q,q);
      float puff = (1.-smoothstep(.03,.96,d))*(.77+.23*noise);
      vec3 dust = glass ? vec3(.57,.72,.78) : vec3(.45,.388,.321);
      finish(dust*lightLevel,alpha*puff*(glass?.087:.226));
      return;
    }
    float flare = vSpray.w*sparkle;
    float len = abs(q.x)+abs(q.y)*2.2;
    float chip = 1.-smoothstep(.16,.36+seed*.34,len);
    float star = exp(-abs(q.x)*2.8-abs(q.y)*27.)+.45*exp(-abs(q.y)*5.-abs(q.x)*26.);
    vec3 tint = glass ? vec3(.66,.93,1.) : vec3(.55,.47,.36);
    vec3 rgb = tint*(.25+.68*seed)*lightLevel;
    if (glass) rgb += vec3(1.,.951,.85)*flare*4.7;
    finish(rgb,alpha*min(1.,chip*.86+(glass?star*flare:.0)));
  }
`
