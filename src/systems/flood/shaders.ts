// Cell-centred finite volumes become a continuous free surface on the dual
// grid. Average only fluid neighbours at a wall (zero normal gradient), and
// continue a curtain down to the harbour at a draining quay.
export const vertexShader=/* glsl */`
  #include <fog_pars_vertex>
  uniform highp usampler2D previousState, nextState;
  uniform float blend, spacing, offset, seconds;
  attribute vec2 tile;
  varying vec3 point;
  varying vec4 stream;
  varying vec4 relief;
  varying float waterDepth;
  struct Cell {vec4 q; float wet; float depth; float wall;};
  Cell sampleCell(highp usampler2D field, ivec2 ij) {
    uvec4 pack=texelFetch(field,ij,0);
    // Extend the bank level to its rim. The first offshore cell then slopes
    // to sea level instead of exposing a dry strip along the quay.
    if (pack.r==65535u || pack.r==1u) return Cell(vec4(0.),0.,0.,1.);
    if (pack.r==0u) return Cell(vec4(.104,0.,0.,0.),0.,0.,0.);
    float depth=float(pack.a>>8u)/55.;
    return Cell(vec4(float(pack.r)/512.-8.,(vec2(pack.gb)-32768.)/512.,
      float(pack.a&255u)/255.),1.,depth*depth,0.);
  }
  Cell cell(ivec2 ij) {
    Cell a=sampleCell(previousState,ij), b=sampleCell(nextState,ij);
    return Cell(mix(a.q,b.q,blend),mix(a.wet,b.wet,blend),
      mix(a.depth,b.depth,blend),mix(a.wall,b.wall,blend));
  }
  void main(){
    vec2 coord=tile+position.xz;
    ivec2 ij=ivec2(coord);
    Cell a=cell(ij-ivec2(1)), b=cell(ij-ivec2(0,1));
    Cell c=cell(ij-ivec2(1,0)), d=cell(ij);
    float valid=max(.01,4.-a.wall-b.wall-c.wall-d.wall);
    float wet=a.wet+b.wet+c.wet+d.wet;
    vec4 avg=(a.q+b.q+c.q+d.q)/vec4(valid,vec3(max(.01,wet)));
    float level=valid<.02 ? -2.18 : avg.x;
    waterDepth=(a.depth+b.depth+c.depth+d.depth)/valid;
    float rough=avg.w;
    float cover=wet/valid;
    vec2 p=coord*spacing+offset;
    float chop=.056*sin(.38*p.x+.43*p.y-seconds*2.75)
      +.041*sin(.62*p.x-.22*p.y+seconds*2.18);
    level+=chop*min(1.,waterDepth*1.8)*(.32+rough);
    point=vec3(p.x,level,p.y);
    // Velocities at non-fluid samples vanish in the curl stencil. The two
    // opposite signs of the shear layer peel off either side of a corner.
    vec4 dx=(b.q+d.q-a.q-c.q)*.5;
    vec4 dz=(c.q+d.q-a.q-b.q)*.5;
    vec2 walls=vec2(b.wall+d.wall-a.wall-c.wall,c.wall+d.wall-a.wall-b.wall)*.5;
    vec2 gradient=(vec2(dx.x,dz.x)+walls*level)/spacing;
    float curl=(dx.z-dz.y)/spacing;
    float compression=-(dx.y+dz.z)/spacing;
    stream=vec4(avg.yz,rough,cover);
    relief=vec4(clamp(gradient,vec2(-.89),vec2(.89)),curl,compression);
    vec4 mvPosition=viewMatrix*vec4(point,1.);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`

export const fragmentShader=/* glsl */`
  #include <fog_pars_fragment>
  uniform sampler2D waves, district;
  uniform float mapScale, seconds, daylight, dusk, storm, flash;
  uniform vec3 sun, horizon;
  uniform samplerCube sky;
  uniform bool hasSky;
  uniform mat3 skyRotation;
  #ifndef FLOOD_LOW
    uniform sampler2D cityColour;
    uniform mat4 worldClip;
    uniform bool useCityColour;
  #endif
  varying vec3 point;
  varying vec4 stream;
  varying vec4 relief;
  varying float waterDepth;

  // Two half-period-separated pieces of the same material drift with local
  // discharge. Cross-fading at zero weight bounds distortion in rapid shear.
  vec4 drift(vec2 p,vec2 velocity,float t,float phase,mat2 bias,float k) {
    float f=fract(t+phase);
    vec2 r=p-(f-.5)*velocity;
    return texture2D(waves,bias*r*k+phase*vec2(.71,.931),-.68);
  }
  float tower(vec2 uv,vec3 ray,float distance,float width) {
    vec3 roofs=texture2D(district,uv+mapScale*ray.xz*distance).rgb;
    float height=width<.5?roofs.r:width<1.5?roofs.g:roofs.b;
    return smoothstep(0.,5.+distance*.086,height*510.-point.y-ray.y*distance);
  }
  void main(){
    if(waterDepth<.009 || stream.w<.035) discard;
    vec3 view=cameraPosition-point;
    float dist=max(.001,length(view));
    vec3 V=view/dist;
    vec2 p=point.xz;
    vec2 flow=stream.xy;
    float speed=length(flow);
    float curl=clamp(relief.z,-1.8,1.8);
    float foam=stream.z;
    float churn=min(1.,.41*abs(curl)+.47*max(0.,relief.w)+.067*speed);
    float restless=clamp(.73*foam+.84*churn,0.,1.);
    vec2 uv=.5+mapScale*p;
    float canyon=texture2D(district,uv).g;
    vec2 axis=flow/max(.15,speed);
    // Locally stretch capillary streaks along the current. A smooth tensor
    // avoids discontinuities across the +/-pi branch of the flow angle.
    mat2 stretch=mat2(1.)-.54*smoothstep(.6,7.,speed)*outerProduct(axis,axis);
    float t=seconds*.74;
    float alpha=abs(2.*fract(t)-1.);
    vec4 longWave=texture2D(waves,p*.0027+seconds*vec2(.0016,.0024),-.7);
    vec2 eddy=(longWave.rg-.5)*(1.1+3.9*restless);
    vec2 r=p+eddy+curl*vec2(eddy.y,-eddy.x);
    vec2 v=flow*1.29+vec2(.28,.17);
    vec4 roll=mix(drift(r,v,t,0.,mat2(1.),.009),drift(r,v,t,.5,mat2(1.),.009),alpha);
    vec2 twist=(roll.rg-.5)*(.74+restless*1.9);
    // Apply the anisotropy only to local coordinates within a phase. In
    // world space a rotating tensor would sweep distant textures sideways.
    vec2 q=r+stretch*twist;
    vec4 rip=mix(drift(q,v,t,0.,mat2(.8,.6,-.6,.8),.037),
      drift(q,v,t,.5,mat2(.8,.6,-.6,.8),.037),alpha);
    vec4 bubbles=texture2D(waves,(q+.32*rip.rg)*.129-vec2(.011,.024)*seconds,-.68);
    float lace=.5*rip.a+.34*bubbles.a+.16*roll.a;
    float cloud=.49*roll.b+.31*rip.b+.2*bubbles.b;
    float fringe=1.-smoothstep(.025,.32,waterDepth);
    float air=.76*foam+.21*churn+.23*abs(curl)+.23*fringe;
    float white=smoothstep(.4,.94,air+1.29*(cloud-.5)+.73*(lace-.69))
      *smoothstep(.028,.29,air);
    // Thin runoff consists of transparent rivulets and broken rafts of
    // bubbles. Keep dense whitewater in the deep, turbulent leading edge.
    float film=smoothstep(.08,.78,waterDepth);
    float islands=smoothstep(.422,.77,.46*cloud+.39*lace+.15*bubbles.g);
    white*=mix(.106+.44*islands,.73+.27*islands,film);
    vec2 slope=stretch*((roll.rg-.502)*.29+(rip.rg-.502)*.255+(bubbles.rg-.502)*.19);
    #ifndef FLOOD_LOW
      vec4 fine=texture2D(waves,p*.437+(rip.rg-.5)*.124+seconds*.027,-.65);
      slope+=(fine.rg-.502)*.124;
      white*=.87+.19*fine.a;
    #endif
    slope*=.46+.94*restless+.29*storm;
    vec2 tilt=relief.xy-slope;
    vec3 N=normalize(vec3(-tilt.x,1.,-tilt.y));
    if (dot(N,V)<0.) N=-N;
    vec3 R=reflect(-V,N);
    float nv=clamp(dot(N,V),0.,1.);
    float fresnel=.044+.902*pow(1.-nv,4.);
    vec3 reflected=mix(horizon,vec3(.104,.26,.44),sqrt(abs(R.y)));
    if (hasSky) reflected=textureLod(sky,skyRotation*vec3(R.x,abs(R.y),R.z),1.91+restless).rgb;
    reflected=mix(reflected,vec3(.31,.18,.162),.69*dusk);
    reflected=mix(reflected,vec3(.073,.115,.14),.86*storm);
    reflected=mix(vec3(.022,.034,.059),reflected,daylight);
    float light=(.074+.926*daylight)*(1.-.43*storm)+.81*flash;
    vec3 tint=mix(vec3(.39,.58,.91),vec3(1.,.815,.604),smoothstep(.08,.57,daylight));
    tint=mix(tint,vec3(1.,.471,.176),dusk);
    float shadow=tower(uv,sun,14.,0.);
    shadow=max(shadow,tower(uv,sun,36.,1.));
    #ifndef FLOOD_LOW
      shadow=max(shadow,tower(uv,sun,76.,1.));
      shadow=max(shadow,tower(uv,sun,154.,2.));
    #endif
    float access=1.-.84*shadow;
    vec3 ray=normalize(mix(vec3(-V.x,abs(V.y),-V.z),R,.65));
    ray.y=abs(ray.y);
    float travel=9., hit=tower(uv,ray,9.,0.);
    for(int i=0;i<4;i++) {
      float d=i==0?17.:i==1?31.:i==2?55.:94.;
      float next=tower(uv,ray,d,float(i)*.55);
      if(next>hit+.02) {hit=next;travel=d;}
    }
    vec3 facade=point+travel*ray;
    float pane=fract(.155*floor(.241*facade.y)+.713*floor(dot(facade.xz,vec2(.29,.21))));
    float storey=smoothstep(.12,.32,abs(fract(facade.y*.263)-.5));
    float pigment=.5+.32*sin(.108*facade.x+.059*facade.z)+.18*storey;
    vec3 building=mix(vec3(.054,.079,.108),vec3(.16,.147,.131),pigment)*light;
    building+=smoothstep(.77,1.,pane)*vec3(.83,.397,.112)*(1.-daylight)*(1.-storey);
    #ifndef FLOOD_LOW
      if(useCityColour) {
        vec4 clip=worldClip*vec4(facade,1.);
        vec2 coord=.5+.5*clip.xy/max(.001,clip.w);
        vec2 edge=abs(coord-.5);
        float fade=(1.-smoothstep(.41,.496,max(edge.x,edge.y)))*step(.01,clip.w);
        building=mix(building,min(vec3(3.),textureLod(cityColour,coord,0.).rgb),.92*fade);
      }
    #endif
    reflected=mix(reflected,building,.94*hit);
    float facing=max(0.,dot(N,sun));
    float nh=max(0.,dot(N,normalize(V+sun)));
    float rough=.041+.073*restless+.029*storm;
    float a2=rough*rough;
    float div=1.-nh*nh*(1.-a2);
    float glitter=.008*a2/(div*div*max(.19,nv));
    vec3 glint=glitter*tint*access*smoothstep(.1,.68,daylight)*(1.-storm)*smoothstep(.0,.18,facing);
    float silt=clamp(.39+.84*(longWave.b-.5)+.21*fringe,0.,1.);
    vec3 body=mix(vec3(.011,.082,.093),vec3(.066,.079,.059),silt);
    body+=restless*vec3(.008,.052,.057)*(.48+cloud);
    body*=light*(.72+.84*access*facing)*(1.-.23*smoothstep(.01,.23,canyon));
    vec3 water=mix(body,reflected,fresnel)+glint;
    vec3 froth=mix(vec3(.253,.421,.454),vec3(.94,.983,1.),clamp(white+.32*cloud,0.,1.));
    froth*=light*(vec3(.49,.573,.653)+tint*access*(.18+.65*facing))*(.48+.44*cloud+.27*lace);
    // Break up the wet/dry contact line at sub-cell scale. Keep the
    // receding film translucent so kerbs and lane paint re-emerge gradually.
    float capillary=.54*(cloud-.5)+.19*(lace-.68);
    float contact=smoothstep(.14,.58,stream.w+capillary);
    float opacity=smoothstep(.005,.126,waterDepth+.087*capillary);
    opacity*=mix(.43,1.,smoothstep(.052,.81,waterDepth));
    opacity=contact*min(1.,opacity+white*.29);
    if (opacity<.012) discard;
    gl_FragColor=vec4(mix(water,froth,white),opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`
