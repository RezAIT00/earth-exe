import { clarityGLSL } from './air'
import { Color, ShaderMaterial, Vector3 } from 'three'

// A shared, metre-based specification for the surveyed curtain walls and
// the lightweight instanced districts used when the survey is unavailable.
// Slots 0–7 follow the skyline archive. Slots 8 and 9 are plant and roof,
// 10–13 are the fluted, pale frame, dark fin and stepped glass families.
const finishes=[
  [.482,.402,.325],[.58,.559,.527],[.297,.161,.111],[.089,.101,.114],
  [.221,.164,.121],[.182,.255,.31],[.319,.363,.401],[.156,.272,.252],
  [.26,.259,.242],[.169,.17,.175],[.62,.54,.419],[.68,.67,.639],
  [.092,.103,.125],[.187,.287,.366]
].map(([r,g,b])=>new Color(r,g,b))

const vertex=/* glsl */`
  attribute vec4 aFinish;
  #ifndef USE_INSTANCING
    attribute vec4 aCourse;
  #endif
  uniform vec3 uStone[14];
  uniform float uLate;
  varying vec4 vCourse;
  varying vec3 vPoint;
  varying vec3 vBase;
  varying vec3 vStyle;

  void main(){
    #ifdef USE_INSTANCING
      vec3 local=(instanceMatrix*vec4(position,1.)).xyz;
      float width=length(instanceMatrix[0].xyz);
      float height=length(instanceMatrix[1].xyz);
      float depth=length(instanceMatrix[2].xyz);
      bool end=abs(normal.x)>.5;
      float span=end?depth:width;
      vCourse=vec4((.5+(end?position.z:position.x))*span,(position.y+.5)*height,span,height);
    #else
      vec3 local=position;
      vCourse=aCourse;
    #endif
    vec4 mv=modelViewMatrix*vec4(local,1.);
    vPoint=local;
    vStyle=vec3(aFinish.x,aFinish.y/255.,mix(aFinish.z,aFinish.w,uLate)/255.);
    vBase=uStone[int(aFinish.x)]*(.812+.303*vStyle.y);
    gl_Position=projectionMatrix*mv;
  }
`

const fragment=/* glsl */`
  uniform vec3 uAir;
  uniform vec3 uFill;
  uniform vec3 uBeam;
  uniform vec3 uSun;
  uniform float uWeather;
  uniform float uDensity;
  uniform float uDay;
  uniform float uLate;
  varying vec4 vCourse;
  varying vec3 vPoint;
  varying vec3 vBase;
  varying vec3 vStyle;

  float noiseAt(vec2 p){
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }

  // Preserve the solid-to-glass ratio of a mullion or a spandrel once it
  // becomes subpixel. Coarser structural bays survive much farther.
  float interval(float cell,float width,float px){
    float delta=abs(fract(cell)-.5);
    float halfPx=max(.0005,px*.48);
    float mask=1.-smoothstep(width-halfPx,width+halfPx,delta);
    return mix(mask,2.*width,smoothstep(.28,.96,px));
  }

  void main(){
    vec3 view=vPoint-cameraPosition;
    float distanceM=max(1.,length(view));
    vec3 ray=view/distanceM;
    vec3 n=normalize(cross(dFdx(vPoint),dFdy(vPoint)));
    float kind=floor(vStyle.x+.5);
    // Re-quantize this constant before hashing. Interpolation drift of one
    // ulp between neighboring pixels otherwise changes the office pattern.
    float seed=floor(vStyle.y*255.+.5)/255.;
    float width=vCourse.z, height=vCourse.w;
    float station=vCourse.x, floorY=vCourse.y;
    float rel=clamp(floorY/height,0.,1.);
    float top=height-floorY;
    float edge=min(station,width-station);
    vec2 metres=max(fwidth(vCourse.xy),vec2(.015));
    float pixel=max(metres.x,metres.y);
    float elevated=smoothstep(8.,148.,vPoint.y);
    float shadow=.105+.895*smoothstep(-.07,.06,rel-vStyle.z);
    float beam=max(dot(n,uSun),0.)*shadow;
    float sky=.53+.24*elevated+.23*rel;
    vec3 light=uFill*sky+uBeam*beam;
    vec3 paint=vBase;
    vec3 rgb=paint*light;
    vec3 emission=vec3(0.);
    float night=1.-smoothstep(.05,.75,uDay);

    if(n.y>.78){
      // Flashing, pale service lanes and patchy seams on built-up roofs.
      vec2 uv=vPoint.xz;
      float gravel=noiseAt(floor(uv*.108)+seed*17.);
      float lane=interval(dot(uv,vec2(.068,.018)),.385,pixel*.07);
      rgb=light*mix(vec3(.12,.123,.13),vec3(.32,.307,.282),seed)*(.69+gravel*.31+.19*lane);
    }else if(kind==8.||kind==9.){
      float duct=interval(station*.28,.439,metres.x*.28);
      float blade=interval(floorY*2.5,.31,metres.y*2.5);
      rgb*=mix(.43+.29*blade,1.29,1.-duct);
      rgb+=light*(.32*(1.-smoothstep(.03,.23+metres.y,top)));
    }else{
      bool piers=kind==10.||kind==12.;
      bool framed=kind==11.;
      bool slab=kind==13.;
      bool glass=(kind>=5.&&kind<=7.)||slab;
      float bank=fract(7.39*seed+.51);
      float pitch=framed?4.32:piers?3.41:glass?3.75+bank*.33:3.06+bank*.49;
      float module=framed?4.64:piers?2.97:glass?1.82+.48*seed:2.53+bank*.76;
      // Lock the end piers to the corners and keep stacked setback
      // floors registered to their common street datum.
      float count=max(1.,floor(width/module+.5));
      vec2 scale=vec2(count/width,1./pitch);
      vec2 grid=vec2(station,vPoint.y-.73)*scale;
      vec2 px=metres*scale;
      vec2 opening=glass?vec2(.449,.394):framed?vec2(.337,.342):vec2(.293,.30);
      if(piers)opening=vec2(.284,.416);
      float pane=interval(grid.x,opening.x,px.x)*interval(grid.y,opening.y,px.y);
      float columns=piers?3.:framed?6.:glass?6.+floor(seed*4.):4.;
      float vertical=interval(grid.x/columns,piers?.38:.447,px.x/columns);
      float storeys=framed?12.:slab?7.:8.+floor(bank*5.);
      float mechanical=1.-interval(grid.y/storeys,.451,px.y/storeys);
      float reveal=smoothstep(.08,.53+metres.x*.31,edge);
      float cap=1.-smoothstep(.47,1.66+metres.y*.5,top);
      float belt=(1.-smoothstep(.5,3.65+metres.y*.44,top))*(1.-cap);
      float flank=1.-vertical;
      float recessed=clamp(1.-flank*(piers?.79:.39)-mechanical*(framed?.92:.42),.035,1.);
      pane*=reveal*recessed*(1.-cap);
      float floorKey=noiseAt(vec2(floor(grid.y),seed*363.));
      float panel=noiseAt(vec2(floor(grid.x/columns),seed*731.));
      float resolve=1.-smoothstep(.24,1.26,max(px.x,px.y));
      float broad=1.-smoothstep(.49,1.47,max(px.x/columns,px.y/storeys));
      float strip=mix(.5,panel,broad);
      float room=mix(.5,floorKey,resolve);
      vec3 refl=reflect(ray,n);
      float grazing=pow(1.-clamp(-dot(n,ray),0.,1.),3.);
      // The reflected city varies with view bearing. Only low-frequency
      // structures are retained, broken by the vertical banks of glazing.
      float heading=dot(refl.xz,vec2(.791,-.612));
      float azimuth=heading*16.+.035*station+2.8*seed;
      float neighbor=noiseAt(vec2(floor(azimuth),floor(seed*15.)));
      float skyline=refl.y+.25*(rel-.54)+.14*elevated;
      float horizon=smoothstep(-.24,.061,skyline-(neighbor-.5)*.22*broad);
      float cloud=.76+.21*strip+.19*smoothstep(-.09,.31,skyline+.18*heading);
      vec3 reflected=mix(vec3(.025,.034,.051),uAir*vec3(.329,.397,.483)*cloud,horizon);
      reflected*=mix(.12,1.,uDay)*(.74+.4*strip+.28*(room-.5));
      reflected=mix(reflected,reflected*paint*3.47,glass?.49:.12);
      reflected=mix(reflected,uAir*(.39+.28*horizon),.44*grazing+.15*uLate);
      float sun=max(0.,dot(refl,uSun));
      reflected+=uBeam*shadow*(.019+.11*pow(sun,14.)+.67*pow(sun,121.));
      #ifndef DISTANT_LOW
        float blinds=noiseAt(floor(grid*vec2(.269,1.))+vec2(299.*seed,3.));
        reflected=mix(reflected,light*paint*.72,step(.835,blinds)*resolve*.64);
        float crown=1.-smoothstep(1.7,7.2+metres.y,top);
        // Dark reveals down the lee side of a bundled column.
        float side=dot(vec2(-n.z,n.x),uSun.xz);
        float groove=interval((grid.x+.72*side)/columns,.434,px.x/columns);
        rgb*=1.-max(vertical-groove,0.)*.42;
        rgb+=light*flank*crown*(piers?.29:.066);
      #endif
      rgb=mix(rgb,reflected,pane);
      rgb*=.91+.23*flank-.17*mechanical-.29*belt;
      rgb+=light*(.087+.045*seed)*cap;
      rgb*=.65+.35*smoothstep(.0,42.,vPoint.y);
      rgb*=.87+.13*smoothstep(.0,.53,rel);
      // Group occupants by floor and suite. Keep windows subdued through
      // daylight haze and bring up occupied offices in an approaching storm.
      float offices=noiseAt(floor(grid*vec2(.211,.49))+vec2(seed*267.,67.));
      float levels=noiseAt(vec2(floor(grid.y*.219),seed*239.));
      float suites=1.-smoothstep(.53,1.37,max(.211*px.x,.49*px.y));
      float lit=step(.794-.18*seed,offices)*(.46+.54*room);
      float distant=.071+.052*strip+.162*mix(.28,step(.72,levels),broad)
                    +.078*mix(.193,step(.807,offices),suites);
      float rooms=mix(distant,lit,(1.-smoothstep(.42,1.68,px.y))*suites);
      float energy=night+.37*uWeather*(1.-night);
      vec3 warmth=mix(vec3(1.,.515,.203),vec3(.758,.855,1.),smoothstep(.61,.86,strip*.67+levels*.33));
      emission=warmth*rooms*energy*mix(pane,.44,.32)*(.59+.86*seed);
      if(piers)emission+=vec3(.87,.518,.226)*night*flank*(belt*.72+.36*cap);
    }

    // Match the marine layer at street level while allowing the upper
    // floors to emerge from it. A warm lobe follows the sun's bearing.
    float rangeM=smoothstep(700.,5800.,distanceM);
    float altitude=smoothstep(15.,286.,vPoint.y);
    float tau=uDensity*distanceM*mix(.42,.844,rangeM)*${clarityGLSL('distanceM','uDensity','altitude')};
    float ridge=tau*mix(tau,.84,smoothstep(.52,1.23,tau))*(1.-.345*altitude);
    float street=tau*tau*mix(1.,1.52,rangeM);
    float optical=mix(street,ridge,smoothstep(-30.,204.,vPoint.y));
    float transmission=exp(-optical*(1.+.21*uWeather));
    float forward=pow(max(0.,dot(ray,uSun)),5.);
    vec3 air=uAir*(1.-(.061+.124*altitude)*rangeM)
             +uBeam*forward*vec3(.058,.042,.024)*rangeM;
    rgb=mix(air,rgb,transmission)+emission*pow(transmission,.79);
    gl_FragColor=vec4(rgb,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function distantMaterial(low:boolean){
  return new ShaderMaterial({
    name:'Distant tower envelopes',
    vertexShader:vertex,fragmentShader:fragment,
    defines:low?{DISTANT_LOW:1}:{},
    uniforms:{
      uStone:{value:finishes},uAir:{value:new Color()},uSun:{value:new Vector3()},
      uFill:{value:new Color()},uBeam:{value:new Color()},uDay:{value:1},uLate:{value:0},
      uDensity:{value:.00032},uWeather:{value:0}
    }
  })
}
