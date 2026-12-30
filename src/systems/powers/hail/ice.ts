import { fragment, vertex } from './weather'

// site = contact point and radius; flow = wind, signed age since contact,
// seed; state = bounce duration, range, opacity, size class (0, 1 or 2).
const flight = vertex + /* glsl */`
  float heightAbove(float t) {
    if(t<0.)return -t*(82.+29.*state.w+26.*flow.w+4.905*t);
    return max(0.,t*(state.x-t))*8.6;
  }
  vec3 path(float t) {
    float along=t<0.?t*(20.+6.*state.w+7.*flow.w):state.y*clamp(t/max(.001,state.x),0.,1.);
    vec2 xz=site.xz+flow.xy*along;
    return vec3(xz.x,site.y+heightAbove(t),xz.y);
  }
  mat2 spin(float a) {
    float c=cos(a),s=sin(a);
    return mat2(c,s,-s,c);
  }
`

export const bodyVertex = flight + /* glsl */`
  varying vec3 outer, local, worldNormal;
  varying vec2 facet;
  void main() {
    float t=flow.z, seed=flow.w;
    vec3 centre=path(t);
    vec3 n=position;
    // Nonconcentric rime grows fastest on the windward lobes. Keep these
    // variations in object space so the lobes and inclusions roll together.
    vec3 growth=sin(position.zxy*(4.6+seed*3.)+position.yzx*3.1+seed*32.);
    vec3 axes=vec3(.94+.16*seed,.79+.18*fract(seed*5.),1.05-.14*seed);
    if(state.w<0.)axes*=vec3(.72,.75,1.3);
    vec3 p=position*axes*(1.+.07*growth.x+.054*growth.y+.071*growth.z);
    local=p;
    float a=(t*motion*(4.9+seed*6.7)/(1.+.28*state.w))+seed*17.;
    mat2 ry=spin(a), rz=spin(.73*a+seed*39.);
    n=normalize(position/axes);
    p.xz=ry*p.xz; n.xz=ry*n.xz;
    p.xy=rz*p.xy; n.xy=rz*n.xy;
    worldNormal=n;
    float size=site.w;
    centre.y+=.88*size;
    float dist=distance(cameraPosition,centre);
    float alpha=state.z*smoothstep(size*.99,size*1.72+.42,dist);
    if(state.w>=0.)size=max(size,min(1.75,dist/focal*(state.w>.5?1.36:.82)));
    outer=p;
    facet=vec2(seed,alpha);
    projectWorld(centre+p*size);
  }
`

export const bodyFragment = fragment + /* glsl */`
  varying vec3 outer, local, worldNormal;
  varying vec2 facet;
  void main() {
    vec3 V=normalize(eye);
    vec3 flatN=normalize(cross(dFdx(outer),dFdy(outer)));
    vec2 pos=local.xy+.34*local.z+facet.x;
    vec3 coarse=texture2D(grain,.047*pos).rgb-.5;
    vec3 bubbles=texture2D(grain,.17*pos+.013*coarse.rg).rgb-.5;
    vec3 N=normalize(mix(worldNormal,flatN,.42)+.16*bubbles);
    float rim=pow(1.-clamp(dot(N,V),0.,1.),2.4);
    float ring=length(local+vec3(-.22,.18,-.13))+.031*coarse.g+.012*bubbles.b;
    float frost=.5+.5*cos(44.*ring);
    float vein=1.-smoothstep(.01,.075,abs(coarse.g+.12*bubbles.r));
    float rime=smoothstep(.22,.81,.49+.45*coarse.b+.28*bubbles.g+.18*vein+.21*frost);
    float key=max(0.,dot(N,sun));
    vec3 R=reflect(-V,N);
    float spec=pow(max(0.,dot(R,sun)),66.);
    float sky=smoothstep(-.13,.29,R.y);
    float through=pow(max(0.,dot(-V,sun)),3.);
    vec3 tint=mix(vec3(.27,.61,.84),vec3(.95,1.02,1.05),rime);
    vec3 rgb=skyLight()*(tint*(.42+.34*rime+.19*N.y)+.24*sky+.92*rim+.19*vein);
    rgb+=sunlight()*(.62*key+.23*through+2.6*spec+.12*rime);
    finish(rgb,facet.y*(.57+.29*rime+.19*rim));
  }
`

// The first graze fans off chips. At the next contact the surviving core
// breaks up into a wider, wind-biased fan. Fine spindrift slows before the
// heavier shards and hangs in the wake of the burst.
export const sprayVertex = flight + /* glsl */`
  attribute vec4 detail;
  varying vec2 p;
  varying vec4 spray;
  void main() {
    vec4 r=fract(detail+flow.w*vec4(1.9,3.6,7.1,1.));
    bool dust=detail.w<.105;
    bool endBurst=state.x>.001 && r.x>.36;
    float start=endBurst?state.x:0.;
    float elapsed=flow.z-start;
    float t=max(0.,elapsed);
    float size=site.w;
    vec3 origin=path(start);
    float angle=6.283185*r.z;
    vec2 scatter=vec2(cos(angle),sin(angle));
    float strength=(endBurst?1.25:.94)*sqrt(size);
    float speed=strength*(4.+15.*r.w);
    float lift=strength*(1.5+8.4*r.y);
    vec2 drift=flow.xy*strength;
    float drag=dust?4.2:1.5;
    float v=exp(-t*drag);
    float dt=(1.-v)/drag;
    vec2 lateral=drift*(dust?3.7:1.4)*t+scatter*speed*dt;
    float y=dust?dt*lift*.67:lift*dt-4.905*t*t;
    vec3 center=origin+vec3(lateral.x,max(0.,y)+.07,lateral.y);
    float dist=distance(center,cameraPosition);
    float width=size*(.022+.116*pow(r.x,4.));
    float alpha=elapsed<0.?0.:state.z;
    if(dust) {
      width=size*(.62+dt*(4.+r.w*3.))+t*1.08;
      alpha*=.51*(1.-smoothstep(.03,1.15,t))*smoothstep(0.,.068,t);
      projectWorld(center+plane(position.xy*width));
    } else {
      width=max(width,min(1.2,dist/focal*(.53+.49*r.y)));
      alpha*=mix(1.,.58,smoothstep(.21,1.19,dist/focal));
      alpha*=(1.-smoothstep(.58,1.53,t))*smoothstep(-.06,.1,y);
      vec3 velocity=vec3(scatter.x*speed*v,lift*v-9.81*t,scatter.y*speed*v);
      projectWorld(streak(center,velocity,width,.012));
    }
    p=position.xy;
    spray=vec4(alpha*smoothstep(.6,2.5,dist),dust?1.:0.,r.y,t);
  }
`

export const sprayFragment = fragment + /* glsl */`
  varying vec2 p;
  varying vec4 spray;
  void main() {
    float q=dot(p,p);
    float alpha=spray.x;
    vec3 rgb=skyLight();
    if(spray.y>.5) {
      vec2 g=p*.042+spray.z+spray.w*.016;
      vec3 mist=texture2D(grain,g).rgb;
      vec3 fine=texture2D(grain,3.7*g+.013*mist.rg).rgb;
      float foam=.71*mist.b+.38*fine.r;
      alpha*=(1.-smoothstep(.01,.91,q))*smoothstep(.01,.93,foam);
      rgb=rgb*(.58+.48*foam)+sunlight()*.13;
    } else {
      float cut=max(abs(p.y),abs(p.x+.39*p.y));
      alpha*=1.-smoothstep(.39,.98,cut);
      float sparkle=max(0.,cos(13.*spray.w+31.*spray.z+p.x));
      rgb=rgb*(1.1+.46*p.y+.6*spray.z)+sunlight()*(.18+.86*sparkle);
    }
    finish(rgb,alpha);
  }
`

export const slushVertex = flight + /* glsl */`
  varying vec2 p;
  varying vec4 slush;
  varying vec2 contact;
  varying float coating;
  void main() {
    float t=flow.z;
    float size=site.w;
    // Keep the contact shadow underneath the falling body. The two
    // deposits remain fixed at the first and second contacts.
    float range=state.y/size;
    vec2 side=vec2(-flow.y,flow.x);
    p=position.xy*vec2(2.86+range*.5,3.17)+vec2(range*.5,0.);
    float travel=t<0.?t*(20.+6.*state.w+7.*flow.w):state.y*clamp(t/max(.001,state.x),0.,1.);
    contact=vec2(travel/size,heightAbove(t)/size);
    slush=vec4(t,range,flow.w,state.x);
    coating=state.z;
    vec2 xz=site.xz+size*(p.x*flow.xy+p.y*side);
    projectWorld(vec3(xz.x,site.y+.055,xz.y));
  }
`

export const slushFragment = fragment + /* glsl */`
  varying vec2 p;
  varying vec4 slush;
  varying vec2 contact;
  varying float coating;
  void main() {
    float t=slush.x, seed=slush.z;
    float skip=t-slush.w;
    float shadow=1.-smoothstep(.13,1.61,length(p-vec2(contact.x,0.)));
    shadow*=.76*(1.-smoothstep(.0,4.7,contact.y))*(1.-smoothstep(.0,.16,skip));
    vec2 pos=.018*p+seed;
    vec3 field=texture2D(grain,pos).rgb;
    vec3 detail=texture2D(grain,.132*p+seed+field.xy*.019).rgb;
    float noise=.67*field.r+.41*detail.g;
    float base=length(p*vec2(1.,1.13));
    float end=length((p-vec2(slush.y,0.))*vec2(.94,1.27));
    float wet=min(base+2.4*(1.-smoothstep(0.,.20,t)),end+2.6*(1.-smoothstep(.0,.21,skip)));
    float slushEdge=wet-1.24*noise-.56*field.g;
    float slop=(1.-smoothstep(-.18,.99,slushEdge))*smoothstep(.0,.08,t);
    float chip=smoothstep(.29,.62,detail.g+.23*field.b);
    float ice=slop*chip;
    float damp=(1.-smoothstep(.21,1.34,slushEdge))*smoothstep(.0,.11,t);
    vec3 frost=skyLight()*(.53+.72*detail.r+.19*field.g)+sunlight()*.13;
    vec3 rgb=mix(vec3(.014,.029,.048),frost,ice);
    finish(rgb,coating*max(shadow,.43*damp+.55*ice));
  }
`
