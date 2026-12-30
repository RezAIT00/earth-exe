// The weather batches instance a collection of streaks or slices once per
// cell. The stone batches instance a single tumbling mass or burst per site.
export const vertex = /* glsl */`
  #include <fog_pars_vertex>
  attribute vec4 site, flow, state;
  uniform float focal, motion;
  varying vec3 eye;
  void projectWorld(vec3 world) {
    eye = cameraPosition - world;
    vec4 mvPosition = viewMatrix * vec4(world,1.);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
  vec3 plane(vec2 delta) {
    return vec3(dot(viewMatrix[0].xy,delta),dot(viewMatrix[1].xy,delta),dot(viewMatrix[2].xy,delta));
  }
  vec3 streak(vec3 pos, vec3 speed, float width, float lengthen) {
    vec2 v = (mat3(viewMatrix)*speed).xy;
    vec2 axis = normalize(v+vec2(.00001,.00001));
    return pos+plane(vec2(axis.y,-axis.x)*position.x*width+
      axis*position.y*(width+length(v)*lengthen));
  }
`

export const fragment = /* glsl */`
  #include <fog_pars_fragment>
  varying vec3 eye;
  uniform sampler2D grain;
  uniform vec3 sun;
  uniform float day, storm;
  vec3 skyLight() {
    return mix(vec3(.073,.113,.21),vec3(.79,.94,1.13),day)*mix(1.,.78,storm);
  }
  vec3 sunlight() {
    return mix(vec3(.13,.22,.44),vec3(1.45,1.36,1.13),day)*(1.-.56*storm);
  }
  void finish(vec3 rgb, float alpha) {
    if(alpha<.003) discard;
    gl_FragColor=vec4(max(rgb,vec3(0.)),min(1.,alpha));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

// Wind-sheared curtains at different depths. The foot is diffuse and wet,
// the upper end dissolves into a turbulent, shaded shelf of scud.
export const curtainVertex = vertex + /* glsl */`
  attribute vec4 detail;
  varying vec4 band;
  varying float weather;
  void main() {
    vec2 right=normalize(vec2(viewMatrix[0].x,viewMatrix[2].x)+vec2(.00001));
    vec2 inward=vec2(right.y,-right.x);
    float seed=fract(detail.y+flow.w);
    float h=.5+.5*position.y;
    float depth=detail.x;
    float w=site.w*(1.48+.45*seed-.19*abs(depth));
    float y=h*site.y*(.87+.13*detail.z)-4.;
    vec2 pos=state.xy+right*(position.x*w+(seed-.5)*site.w*.22)
      +inward*(depth*site.w*.45)-flow.xy*y*(.249+.071*detail.w);
    band=vec4(position.x,h,seed,flow.z);
    weather=state.z;
    projectWorld(vec3(pos.x,y,pos.y));
  }
`

export const curtainFragment = fragment + /* glsl */`
  varying vec4 band;
  varying float weather;
  void main() {
    float h=band.y, t=band.w, seed=band.z;
    vec2 p=vec2(band.x*2.,h);
    vec2 field=p*vec2(.028,.048)+seed+vec2(.0015,.003)*t;
    vec3 base=texture2D(grain,field).rgb-.5;
    vec3 cloud=texture2D(grain,field*3.81+.009*base.rg).rgb-.5;
    float billow=.66*base.g+.34*cloud.r;
    float wing=smoothstep(.19,.76,h+.18*base.r);
    float span=abs(band.x+.098*base.r+.14*(seed-.5)+.045*cloud.b)/(.47+.53*wing);
    float edge=1.-smoothstep(.25,.99,span+.23*billow);
    float line=p.x+.067*base.r+.012*cloud.g;
    vec2 uv=vec2(line,h+t*(.24+.07*seed));
    float veil=texture2D(grain,uv*vec2(.105,.032)+seed).b;
    float stream=texture2D(grain,uv*vec2(.69,.068)+seed).g;
    float fine=texture2D(grain,uv*vec2(3.7,.23)+seed).r;
    float rain=.29+.50*veil+.38*stream+.22*fine;
    float bank=smoothstep(.34,.68,h+.35*billow+.16*span);
    float top=1.-smoothstep(.73,.97,h+.22*billow+.13*span*span);
    float baseMist=1.-smoothstep(.018,.17,h);
    float density=mix(rain*(.072+.089*base.b),.4+.71*billow,bank)+baseMist*.052;
    float side=smoothstep(.05,1.,dot(normalize(eye),-sun));
    vec3 rainLight=skyLight()*(.21+.21*veil+.17*fine+.22*baseMist)+sunlight()*(.045+.09*side);
    vec3 shade=skyLight()*(.125+.33*billow+.09*base.b+.085*cloud.b)+sunlight()*.13*side;
    float dist=length(eye);
    float alpha=top*edge*density*weather*smoothstep(3.,44.,dist)
      *smoothstep(.0,.026,h)*(1.-.74*smoothstep(.52,.95,normalize(eye).y));
    finish(mix(rainLight,shade,bank),alpha);
  }
`

// Streaks use a short exposure in metres with a pixel coverage floor for
// distant views. A lower layer skips over the road under the main fall.
export const sleetVertex = vertex + /* glsl */`
  attribute vec4 detail;
  varying vec2 p;
  varying vec4 grainInfo;
  void main() {
    vec4 r=fract(detail+flow.w*vec4(1.,4.3,2.7,3.17));
    float t=flow.z;
    float a=6.283185*r.x, radial=pow(r.y,.68);
    float category=fract(71.*r.w+3.*r.x);
    bool hail=category<.43;
    bool low=category>.77 || category<.135;
    float speed=(hail?68.:45.)*(.8+.48*r.w);
    float h=low?29.+r.w*22.:site.y*.89;
    float delay=h/speed;
    float skip=hail?.42+.26*r.y:0.;
    float phase=fract(r.z+t/(delay+skip))*(delay+skip);
    float time=phase-delay;
    float loft=max(0.,time);
    float rise=loft*(skip-loft)*12.;
    float y=max(0.,-time*speed)+rise;
    vec2 side=vec2(-flow.y,flow.x);
    float gust=sin(r.y*11.+t*1.5+r.z*5.);
    vec2 drift=flow.xy*(.153+.137*r.w)+side*(.082*gust);
    vec2 xz=state.xy+site.w*radial*(flow.xy*cos(a)*.51+side*sin(a)*.71)
      +side*(2.4*gust)-drift*y-flow.xy*loft*state.w*.68;
    float fade=state.z*(1.-smoothstep(low?.58:.49,1.,y/h))*smoothstep(.0,.07,phase);
    fade*=1.-.89*smoothstep(.57,1.02,radial);
    fade*=1.-smoothstep(.89,1.,length(xz+drift*y-site.xz)/site.w);
    if(time>0.)fade*=1.-smoothstep(.54,1.,loft/skip);
    vec3 pos=vec3(xz.x,y+.16,xz.y);
    float dist=distance(pos,cameraPosition);
    float pixel=dist/focal;
    float mass=fract(r.w*71.85+r.y*3.6);
    float realR=hail?.047+.36*mass*mass*mass:.008+.014*mass;
    float width=max(realR,pixel*(hail?(.61+.55*mass):.61));
    float exposure=hail?.005+.006*r.x:.022+.052*r.y;
    vec2 dx=flow.xy*state.w+drift*speed;
    vec3 velocity=time>0.?vec3(dx.x*.25,12.*(skip-2.*time),dx.y*.25):vec3(dx.x,-speed,dx.y);
    fade*=smoothstep(.45,3.6,dist)*mix(.55,1.,motion);
    float density=hail?(.35+.41*mass)*mix(1.,.38,smoothstep(.13,.95,pixel)):.15+.16*mass;
    grainInfo=vec4(fade*density,hail?1.:0.,mass,flow.z*(3.+r.w*6.)+r.z*27.);
    p=position.xy;
    projectWorld(streak(pos,velocity,width,exposure));
  }
`

export const sleetFragment = fragment + /* glsl */`
  varying vec2 p;
  varying vec4 grainInfo;
  void main() {
    float d=dot(p,p);
    float mask=1.-smoothstep(.035,1.,d);
    float glint=.5+.5*sin(grainInfo.w+p.x*2.4+p.y*3.2);
    float core=grainInfo.y*(.69+.54*glint*glint+.32*grainInfo.z);
    vec3 light=skyLight()*(.8+core)+sunlight()*(.23+core*.48);
    finish(light,mask*grainInfo.x);
  }
`
