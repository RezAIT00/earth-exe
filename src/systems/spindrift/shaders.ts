import { drag, gravity } from './simulation'
import { SEA } from '../water/surface'
import { waves } from '../water/vertices'

// Sheets and entrained droplets use one family of trajectories. Position.x
// on a sheet is the position along a wall (azimuth for radial impacts), y is
// the discharge time. Mist has much more wind coupling than liquid water.
export const vertex=waves+/* glsl */`
  attribute vec4 base, flow, timing, detail, kind;
  uniform vec2 wind;
  uniform float focal;
  varying vec4 vState;
  varying vec2 vUV;
  varying vec3 vView;
  varying float vHeat;
  #ifdef SHEET
    varying float vRing;
    varying vec2 vRadial;
  #endif
  #ifdef CLOUD
    varying vec4 vAxis;
  #endif
  #include <fog_pars_vertex>
  void main() {
    float width=base.w, up=flow.z;
    float age=timing.x, progress=age/timing.y, seed=timing.z;
    float pulse=clamp(.018*up,.15,1.15);
    bool radial=kind.z>.5;
    #ifdef SHEET
      float u=position.x, delay=position.y;
      vec4 r=vec4(.5);
    #else
      vec4 r=fract(detail+vec4(.241,.672,.194,.525)*seed);
      float u=r.x*2.-1., delay=r.y;
    #endif
    float launch=delay*pulse, t=max(0.,age-launch);
    float breakup=smoothstep(.08,.83,progress);
    vec2 normal=flow.xy;
    if(radial) {
      float angle=u*3.14159265+seed;
      normal=vec2(cos(angle),sin(angle));
    }
    vec2 tangent=vec2(-normal.y,normal.x);
    float lateral=radial?0.:u;
    float a=u*(radial?9.425:5.2)+seed;
    float ribs=.13*sin(2.*a+.65*delay)+.071*sin(a*5.-seed)+.034*cos(11.*a+delay*3.);
    float jitter=r.z-.5;
    float speed=up*(.91+ribs-.23*delay-.21*lateral*lateral);
    float slide=timing.w+up*(.31*lateral+.09*cos(a)+.19*jitter);
    float outflow=flow.w*(.84+.24*sin(a+seed)+.21*delay+.52*(r.w-.5));
    vec2 offset=width*(.48*lateral*tangent+normal*(radial?.31:.038));
    float drag=${drag};
    float g=${gravity};
    #ifdef CLOUD
      speed*=.92+.55*r.z;
      drag+=.22+.64*r.w;
      g*=.59;
      offset+=normal*width*(r.y-.5)*.28;
    #elif defined(DROP)
      speed*=.87+.60*r.z;
      drag+=.26*r.w;
      slide+=.13*up*(r.w-.5);
    #endif
    vec2 velocity=normal*outflow+tangent*slide;
    float k=(1.-exp(-drag*t))/drag;
    vec3 point=base.xyz;
    point.xz+=offset+velocity*k+wind*(t-k);
    point.y+=speed*k-g*(t-k)/drag;
    velocity+=(wind-velocity)*(drag*k);
    vec3 v=vec3(velocity.x,speed*(1.-drag*k)-g*k,velocity.y);
    #ifdef SHEET
      // Only open-sea re-entry uses this patch. Primary crowns, swash and
      // the meteor ripple train are already rendered by the water system.
      vRing=kind.w;
      vRadial=normal*(.54+.68*delay);
      if(vRing>.5) {
        point.xz=base.xz+vRadial*(.32*width+.73*up*sqrt(progress));
        float distanceToEye=length(point.xz-cameraPosition.xz);
        point.y=mix(ocean(point.xz).x,${SEA},smoothstep(58.,146.,distanceToEye))
          +.05+min(.24,.00038*distanceToEye);
      }
    #endif
    vec4 mvPosition=viewMatrix*vec4(point,1.);
    vView=cameraPosition-point;
    float alpha=smoothstep(0.,min(.095,.04*timing.y),t);
    float forward=dot(normal,normalize(cameraPosition.xz-base.xz+vec2(.0001)));
    float horizon=smoothstep(-.67,.26,forward);
    alpha*=mix(1.,.12+.88*horizon,kind.y);
    alpha*=1.-kind.x*.43;
    vHeat=kind.y*(1.-smoothstep(.85,3.2,age))*(.55+.45*horizon);
    float depth=-mvPosition.z;
    #ifdef SHEET
      alpha*=(1.-smoothstep(.13,.56,progress))*(1.-smoothstep(.69,1.,abs(lateral)));
      if(vRing>.5) alpha=smoothstep(.0,.14,progress)*(1.-smoothstep(.28,1.,progress));
      vUV=vec2(u,delay);
      vState=vec4(alpha,seed,progress,t);
    #else
      vec3 axis=mat3(viewMatrix)*v;
      float speedXY=length(axis.xy);
      vec2 dir=speedXY>.0001?axis.xy/speedXY:vec2(0.,1.);
      float norm=max(length(axis),.001);
      float radius, stretch;
      #ifdef CLOUD
        radius=(width*.144+up*.038)*(.58+.81*r.w)*(.77+1.03*breakup);
        radius*=1.12-.34*kind.x+.16*kind.y;
        float aspect=1.+(.92+1.1*r.z)*(1.-breakup);
        stretch=sqrt(1.+(aspect*aspect-1.)*speedXY*speedXY/(norm*norm));
        vAxis=vec4(axis/norm,1./aspect-1.);
        alpha*=1.-smoothstep(.19+.4*r.z,.94,progress);
        #ifdef SMALL
          alpha*=.84;
        #else
          alpha*=.52;
        #endif
        alpha*=smoothstep(radius*.85,radius*3.,depth);
        radius=min(radius,max(.0,depth)*.11);
      #else
        float pixel=max(.0001,depth/focal);
        float size=(.0013*up+.0012*width)*(.35+1.35*r.w*r.w);
        radius=max(size,.62*pixel);
        alpha*=min(.87,size*2.7/radius)*(1.-smoothstep(.59,1.,progress));
        alpha*=smoothstep(.1,.95,depth);
        stretch=1.+min(1.85,.004*speedXY/radius);
      #endif
      if(alpha<.002) radius=0.;
      mvPosition.xy+=radius*(vec2(dir.y,-dir.x)*position.x+dir*position.y*stretch);
      vUV=position.xy;
      vState=vec4(alpha,seed+detail.y*17.46,progress,t);
    #endif
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`

export const fragment=/* glsl */`
  precision highp sampler3D;
  uniform sampler3D eddies;
  uniform vec3 sun;
  uniform float daylight,storm,flash,motion;
  varying vec4 vState;
  varying vec2 vUV;
  varying vec3 vView;
  varying float vHeat;
  #ifdef SHEET
    varying float vRing;
    varying vec2 vRadial;
  #endif
  #ifdef CLOUD
    varying vec4 vAxis;
  #endif
  #include <fog_pars_fragment>
  void main() {
    vec3 eye=normalize(vView);
    float back=pow(max(0.,-dot(eye,sun)),5.);
    float dusk=smoothstep(.1,.51,daylight)*(1.-smoothstep(.59,.95,daylight));
    vec3 light=mix(vec3(1.,.872,.71),vec3(1.,.504,.236),dusk);
    float direct=smoothstep(.065,.78,daylight)*(1.-.94*storm);
    vec3 fill=mix(vec3(.022,.038,.07),vec3(.486,.607,.685),daylight)*(1.-.37*storm);
    vec3 tint;
    float alpha=vState.x*motion;
    float seed=vState.y, progress=vState.z, t=vState.w;
    #ifdef CLOUD
      // Project the view ray into a velocity-aligned ellipsoid. Integrate
      // optical depth through the chord in a turbulent world-space volume.
      // No image atlas and no spinning smoke texture when orbiting the city.
      vec3 axis=vAxis.xyz;
      float scale=vAxis.w;
      vec2 dir=length(axis.xy)>.0001?normalize(axis.xy):vec2(0.,1.);
      float aspect=1./(1.+scale);
      float stretch=sqrt(1.+(aspect*aspect-1.)*dot(axis.xy,axis.xy));
      vec3 p=vec3(vec2(dir.y,-dir.x)*vUV.x+dir*vUV.y*stretch,0.);
      p+=axis*(dot(p,axis)*scale);
      vec3 ray=vec3(0.,0.,1.)+axis*(axis.z*scale);
      float depth=1./length(ray);
      ray*=depth;
      p-=ray*dot(ray,p);
      float d2=dot(p,p);
      if(d2>=1.) discard;
      float chord=sqrt(1.-d2);
      vec3 origin=vec3(seed*.37,seed*.17,seed*.58)+vec3(.012,-.058,.036)*t;
      float mass=0., illumination=0.;
      #ifdef SMALL
        const int count=2;
      #else
        const int count=4;
      #endif
      for(int i=0;i<count;i++) {
        float h=(float(i)+.5)*(2./float(count))-1.;
        vec3 q=(p+ray*(h*chord))*mat3(viewMatrix);
        vec3 uv=origin+q*.131;
        vec4 low=texture(eddies,uv,-.87);
        vec4 fine=texture(eddies,uv*3.6+.115*low.gba,-.79);
        float noise=low.r*.78+fine.g*.58-.68;
        #ifndef SMALL
          noise+=.26*(texture(eddies,uv*11.2+.21*fine.abr).b-.5);
        #endif
        float density=smoothstep(.11,.77,1.-dot(q,q)+noise*2.53-.27*progress);
        mass+=density;
        illumination+=density*clamp(.49+.52*dot(q,sun)+.83*noise,0.,1.);
      }
      float shade=illumination/max(mass,.001);
      float optical=mass*chord*depth/float(count);
      alpha*=1.-exp(-optical*1.18);
      tint=fill*(.23+.98*shade)+light*direct*(.095+.63*shade+.65*back);
    #elif defined(SHEET)
      // The stretched sheet thins first between faster fingers. Keep the
      // foam on the ridges as perforations widen into separate ligaments.
      vec3 uv=vec3(vUV.x*.59,vUV.y*.29+.074*t,seed*.21);
      vec4 field=texture(eddies,uv,-.95);
      vec4 cells=texture(eddies,uv*vec3(4.6,3.2,1.)+.092*field.rgb,-.94);
      float micro=texture(eddies,uv*vec3(16.,12.,1.)+.087*cells.bag,-.89).g;
      float foam=.52*field.r+.29*cells.g+.19*micro;
      float tear=.395+.29*smoothstep(.08,.43,progress);
      float fringe=(1.-smoothstep(.03,.38,vUV.y))+smoothstep(.77,1.,vUV.y);
      alpha*=smoothstep(tear,tear+.19,foam+.04-.21*fringe)*(.78-.69*fringe);
      vec3 normal=normalize(cross(dFdx(vView),dFdy(vView))+vec3(1.e-8));
      float facing=abs(dot(normal,sun));
      vec3 body=mix(vec3(.13,.44,.53),vec3(1.08,1.16,1.21),smoothstep(.19,.71,foam));
      tint=body*(fill*(.72+.49*foam)+light*direct*(.23+.48*facing+.36*back));
      if(vRing>.5) {
        // Reconstruct radial distance after interpolation so even the coarse
        // mobile patch gives round wavelets. Wet streaks break up the crests.
        float r=(length(vRadial)-.54)/.68+.23*(foam-.5);
        float edge=1.-smoothstep(.003,.116,abs(r-.69));
        float echo=1.-smoothstep(.0,.078,abs(r-.29));
        float bubbles=smoothstep(.32,.67,foam+.26*(micro-.5));
        alpha=vState.x*motion*(edge+.41*echo)*(.09+.62*bubbles);
        tint=fill*1.06+light*direct*.22;
      }
    #else
      float d=dot(vUV,vUV);
      alpha*=1.-smoothstep(.16,1.,d);
      vec3 n=vec3(vUV,sqrt(max(0.,1.-d)));
      float spec=pow(max(0.,dot(n,normalize(mat3(viewMatrix)*(sun+eye)))),24.);
      float glint=pow(.5+.5*sin(seed*117.+t*14.),9.);
      tint=fill*(.94+.74*d)+light*direct*(.71+2.9*glint+3.8*spec+.9*back);
    #endif
    tint=mix(tint,tint*vec3(1.07,.82,.64)+vec3(.68,.204,.056),.56*vHeat);
    gl_FragColor=vec4(tint+vec3(.79,.89,1.)*flash,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`
