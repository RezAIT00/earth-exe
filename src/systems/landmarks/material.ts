import * as T from 'three'
import type { City, Tier } from '../../core/types'
import { districtOptics, materialSheets } from './optics'
import {windowLight,type WindowLight} from '../sky/glass'
import { streets } from './reflection'
import { palmMask } from './pinnae'
import { lightingProgram } from './illumination'

const varyings=/* glsl */`
  varying float vAccess;
  varying vec4 vLandPanel;
  varying vec3 vLandWear;
  varying vec4 vLandLocal;
  varying vec3 vLandTear;
  varying vec3 vLandPos;
`
const fragment=/* glsl */`
  uniform float landDay, landTime;
  float landHash(vec2 cell) {
    vec3 v=fract(cell.xyx*vec3(.1031,.11369,.13787));
    v+=dot(v,v.yzx+19.19);
    return fract((v.x+v.y)*v.z);
  }
  float landNoise(vec2 p){
    vec2 c=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(landHash(c),landHash(c+vec2(1.,0.)),f.x),
      mix(landHash(c+vec2(0.,1.)),landHash(c+1.),f.x),f.y);
  }
  float landMask(float v, float size, float aa){
    return smoothstep(size-aa,size+aa,v);
  }
  float landLine(float distanceToCentre,float width,float aa){
    return min(1.-landMask(abs(distanceToCentre),width,aa),width/max(aa,.0001));
  }
  float landJoint(float coord,float width,float aa){
    return mix(landLine(fract(coord+.5)-.5,width,aa),width*2.,smoothstep(.17,.57,aa));
  }
  // Box-filter a row of glazing bars, including both sides of a wrap.
  // A floor can still cover 3-5 pixels when individual panes disappear.
  float landStrip(float coord,float halfWidth,float aa){
    float d=abs(fract(coord+.5)-.5);
    float limit=2.*min(halfWidth,aa);
    float area=clamp(halfWidth+aa-d,0.,limit)+clamp(halfWidth+aa+d-1.,0.,limit);
    return mix(area/(2.*aa),2.*halfWidth,smoothstep(.29,.50,aa));
  }
  ${streets}
#ifdef LAND_MARKET
  // Trace into a double-height showroom or a smaller store. Screen panels,
  // the front display, rear shelving, ceiling and floor all have different
  // thresholds and parallax. Coordinates are in metres across multiple panes.
  vec3 landRetail(vec3 pos,vec3 view,vec3 n,float angle,float pixel,bool upper){
    float height=upper?11.79:4.43;
    float eye=pos.y-(upper?5.89:.49);
    vec3 ray=-view/max(angle,.18);
    vec3 side=normalize(vec3(-n.z,.00001,n.x));
    float x=dot(side,pos),dx=dot(side,ray);
    float depth=upper?13.65:7.94;
    float h=eye+ray.y*depth;
    float size=clamp(.41*pixel*(1.+length(ray)),.005,.68);
    bool ceiling=h>height;
    bool floorTile=h<0.;
    if((floorTile||ceiling)&&abs(ray.y)>.0001)depth=max(0.,(clamp(h,0.,height)-eye)/ray.y);
    float u=x+dx*depth;
    vec3 color;
    float unit=landHash(vec2(floor(u*.071),floor(n.x*7.)));
    vec3 warmStone=mix(vec3(.328,.198,.105),vec3(.557,.438,.291),unit);
    if(ceiling){
      float joint=landStrip(u*.87,.018,size*.87);
      float led=landStrip((u+.53)*.382,.023,size*.382);
      float lamp=landStrip((depth+.95)*.418,.2,size*.418);
      color=warmStone*(.79-.59*joint)+vec3(2.81,2.26,1.61)*(led*lamp);
    }else if(floorTile){
      float joint=max(landStrip(u*.91,.007,size*.91),landStrip(depth*.91,.007,size*.91));
      color=warmStone*(.52-.32*joint+.38*landStrip(u*.121,.19,size*.121));
    }else{
      float aisle=landStrip(u*.118,.071,size*.118);
      float rack=landStrip(h*1.81,.103,size*1.81);
      float top=landMask(h,2.47,size);
      float seam=max(landStrip(u*.691,.012,size*.691),landStrip(h*.434,.012,size*.434));
      float shelf=.24+(1.-top)*(.56+.23*landNoise(vec2(u*1.7,h*3.7)));
      float strip=landStrip(u*.281,.012,size*.281)*(.47+.53*top);
      color=warmStone*(.62+top*.32-.41*seam);
      color=mix(color,vec3(.08,.052,.027)*shelf+vec3(.32,.219,.128)*rack,1.-top);
      color*=1.-.77*aisle;
      color+=vec3(1.,.724,.412)*(2.45*strip+landLine(h-2.43,.048,size));
      // A row of warm downlights washed onto a timber wall.
      float pool=max(0.,cos(u*1.57));
      color+=warmStone*pool*pool*(.33+.46*smoothstep(0.,height,h));
    }
    // Waist-height counters and narrow hanging pendants in front of the wall.
    if(depth>2.28){
      float v=x+dx*2.28,y=eye+2.28*ray.y;
      float run=landStrip(v*.231,.352,size*.231);
      float counter=run*(1.-landMask(y,.963,size));
      float rim=landLine(y-.982,.061,size)*run;
      float drop=upper?4.14:2.91;
      float shade=landStrip(v*.359,.061,size*.359)*landLine(y-drop,.197,size);
      float cord=landStrip(v*.359,.005,size*.359)*landMask(y,drop,size);
      color=mix(color,vec3(.093,.052,.029),counter);
      color+=vec3(.96,.682,.407)*(.71*rim+2.61*shade);
      color*=1.-.58*cord;
    }
    return color;
  }
#endif

  // Trace a second, transmitted ray into a shallow foyer. The back wall,
  // floor and ceiling stay in place as the viewer passes successive panes.
  vec3 landFoyer(vec3 pos,vec3 viewRay,vec3 n,float angle,float pixel,float night){
    vec3 direction=-viewRay/max(angle,.19);
    vec3 tangent=normalize(vec3(-n.z,.0001,n.x));
    float depth=6.9;
    float floorY=.165,ceilY=6.95;
    float y=pos.y+direction.y*depth;
    if((y<floorY||y>ceilY)&&abs(direction.y)>.0001)depth=(clamp(y,floorY,ceilY)-pos.y)/direction.y;
    float u=dot(pos+direction*depth,tangent);
    float aa=clamp(.5*pixel*(1.+length(direction)),.003,.48);
    vec3 stone=landField(vec2(u,y)*.11,aa*.22);
    vec3 finishColor;
    if(y<floorY){
      float joint=max(landJoint(u,.009,aa),landJoint(depth,.009,aa));
      finishColor=vec3(.31,.299,.268)*(.59+.36*stone.r-.29*joint);
    }else if(y>ceilY){
      float slot=landJoint(u/3.4,.019,aa/3.4)*landJoint((depth-.66)*.54,.36,aa*.54);
      float trim=max(landJoint(u*1.2,.015,aa*1.2),landJoint(depth,.02,aa));
      finishColor=vec3(.4,.391,.35)*(.81-.46*trim)+vec3(4.8,4.25,3.51)*slot;
    }else{
      float strip=landJoint(u/3.2,.01,aa/3.2);
      float joint=max(landJoint(u*.625,.012,aa*.625),landJoint(y*.61,.014,aa*.61));
      float fin=landJoint(u*.112,.09,aa*.112);
      float edge=landLine(y-1.29,.046,aa);
      float desk=(1.-landMask(y,1.29,aa))*landJoint(u*.112,.29,aa*.112);
      finishColor=vec3(.316,.261,.167)*(.73+.5*stone.g-.39*joint-.47*fin);
      finishColor=mix(finishColor,vec3(.051,.037,.028),desk);
      finishColor+=vec3(1.,.76,.46)*(.48*edge+.31*strip);
    }
    return finishColor*(.13+.05*night)*(.8+.2*smoothstep(.5,4.,y));
  }
`

const surface=/* glsl */`
  vec2 grid=vLandPanel.xy;
  float code=floor(vLandPanel.z+.5), id=floor(vLandPanel.w+.5);
  vec2 aa=max(vec2(.00001),fwidth(grid)*.53);
  vec2 cell=floor(grid), tile=fract(grid);
  vec2 border=min(tile,1.-tile);
  vec2 lod=1.-smoothstep(vec2(.083),vec2(.53),aa);
  float sharp=lod.x*lod.y;
  float pix=max(.001,length(fwidth(vLandPos))*.57);
  float loss=vLandWear.x, heat=vLandWear.y;
  float night=1.-landDay;
  float glass=0., spandrel=0., metal=0., rough=.77, seam=0., lit=0., occlusion=1.;
  vec3 base=diffuseColor.rgb;
  vec3 worldN=transformDirectionByInverseViewMatrix(normalize(vNormal),viewMatrix);
  vec3 viewRay=normalize(cameraPosition-vLandPos);
  float incidence=clamp(dot(worldN,viewRay),.01,1.);
  vec2 offset=vec2(id*.371+dot(worldN.xz,vec2(9.,-5.)),id*.721);
  float paneId=landHash(cell+offset);
  float office=landHash(floor(grid*vec2(.28,1.))+offset+7.);
  float level=landHash(vec2(cell.y,id+54.));
  float feature=mix(.5,paneId,sharp);
  vec3 substrate=landField(grid*vec2(.129,.071),max(aa.x*.25,aa.y*.14));
  vec3 blotch=landField(grid*vec2(.037,.012),max(aa.x*.073,aa.y*.024));
  vec2 slope=vec2(0.);
  float cutDistance=min(vLandTear.x,1.-vLandTear.x);
  float splitOpen=vLandTear.x<.5?vLandTear.y:vLandTear.z;
  bool punched=code==3.||code==4.||code==12.;
  bool curtain=code==2.||code==10.||code==11.||code==13.||code==16.||code==38.||code==40.;

  #ifdef LAND_GARDENS
  if(code==44.){
    // Diagonal cable net and the panels suspended from it. Keep both the
    // physical pitch and the average coverage as panes become subpixel.
    float rails=max(landJoint(grid.x,.021,aa.x),landJoint(grid.y,.018,aa.y));
    float diag=landJoint((grid.x+grid.y)*.5,.009,(aa.x+aa.y)*.5);
    float returnWire=landJoint((grid.x-grid.y)*.5,.009,(aa.x+aa.y)*.5);
    float cable=max(diag,returnWire);
    float shade=smoothstep(.56,.632,landHash(floor(grid*.5)+id));
    float peel=clamp(1.-abs(tile.x+tile.y-1.)*9.,0.,1.);
    float sail=smoothstep(.36,.75,worldN.y)*shade*sharp*smoothstep(.04,.11,tile.x+tile.y-1.);
    vec3 interior=vLandLocal.xyz-viewRay*(4.5/max(.4,incidence));
    vec2 garden=interior.xz*.18+interior.y*.042;
    float canopy=landNoise(garden)*.59+landNoise(garden*3.18)*.26+.22*blotch.g;
    vec3 planting=mix(vec3(.011,.039,.041),vec3(.068,.129,.064),canopy);
    base=mix(planting,base,.37+.19*feature)*(.74+.5*substrate.g);
    base=mix(base,vec3(.618,.684,.666),sail*.82);
    base=mix(base,vec3(.363,.461,.468),cable*.631);
    base=mix(base,vec3(.502,.56,.58),rails);
    float frame=max(rails,cable*.78);
    glass=(.85+.13*feature)*(1.-.89*frame)*(1.-.81*sail);
    metal=.11+.54*frame;
    rough=.155+.17*frame+.14*sail;
    slope=vec2(feature-.5,level-.5)*.031+vec2(.052*rails,.029*cable);
    float spill=(.12+.29*office+.11*peel*sharp)*(1.-frame);
    if(vLandWear.z<.5)totalEmissiveRadiance+=vec3(.029,.101,.153)*night*night*spill;
  }else if(code==45.){
    vec3 leaf=landField(grid*.947,pix*.795);
    float drape=landNoise(grid*vec2(.726,.169)+.47*leaf.r);
    float bud=landNoise(grid*vec2(4.6,3.87)+.19*grid.y);
    float sunlit=smoothstep(.31,.93,drape+leaf.g*1.16+.18*(bud-.5));
    vec3 vineColour=mix(vec3(.016,.034,.013),vec3(.126,.184,.035),sunlit);
    vineColour=mix(vineColour,vec3(.139,.025,.033),smoothstep(.754,.865,bud+.241*leaf.b)*sharp);
    base=vineColour*(.72+.67*leaf.g+.46*substrate.g);
    slope=leaf.rg*.41;
    rough=.782;
  }else
  #endif
  #ifdef LAND_PALMS
  if(code==41.){
    vec3 blade=splitLeaf(grid);
    float scatter=.09+.43*max(0.,dot(-worldN,landSun));
    float d=.46+.62*blade.r+.35*grid.x-.54*blade.g;
    base*=d;
    base=mix(base,vec3(.171,.179,.043),blade.b*.7);
    totalEmissiveRadiance+=base*landDay*scatter*(1.-landStorm*.4);
    slope=vec2(.23*(blade.r-.5),.14*(blade.g-.21));
    rough=.51;
  }else if(code==43.){
    float strand=lattice(grid);
    rough=.42;metal=.37;
    base*=.086+.97*strand*strand;
    totalEmissiveRadiance+=vec3(.15,.067,.02)*night*strand;
  }else if(code==42.){
    float ring=landJoint(grid.y+.72*substrate.g,.093,aa.y);
    base*=.83-.24*ring+.72*substrate.g+.42*blotch.r;
    slope=vec2(.21*substrate.r,.23*ring);
  }else
  #endif
  if(code==0.||code==8.||code==15.||code==18.){
    vec2 units=grid*vec2(.88,1.8);
    float line=landJoint(units.y,.013,aa.y*1.8);
    float joint=landJoint(units.x+floor(units.y)*.5,.006,aa.x*.88);
    float course=landHash(floor(units+vec2(floor(units.y)*.5,0.)));
    base*=.96+substrate.r*.43+substrate.g*.39+blotch.g*.47+(.13*course-.065)*sharp;
    if(code==0.||code==18.){
      base*=1.-.42*line-.32*joint;
      base+=.048*landJoint(units.y-.024,.017,aa.y*1.8);
      slope=vec2(.17*joint,.13*line)+substrate.rg*.10;
      if(code==18.){
        float flute=sin(grid.x*54.)*(1.-smoothstep(.009,.077,aa.x));
        base*=.88+.13*flute+.27*blotch.b;
        slope.x+=.19*flute;
      }
    }else{
      float bar=max(landJoint(grid.x*.83,.011,aa.x*.83),landJoint(grid.y*.83,.011,aa.y*.83));
      base*=.91+blotch.b*.42+substrate.g*.42-.53*bar;
      base*=code==8.?.63:1.;
      slope=substrate.rg*.17;
    }
    rough=.79-.19*landStorm;
  }else if(code==1.){
    metal=.77; rough=.31+.08*substrate.r;
    base*=.945+.2*blotch.g+.18*substrate.b;
    slope=substrate.rg*.046;
  }else if(code==14.){
    // Folded copper sheets. Uneven oxidation and runoff cross the roof
    // pitch while rolled seams remain stable down to a sub-pixel width.
    vec2 sheet=grid*vec2(1.96,1.13);
    float edge=landJoint(sheet.x,.026,aa.x*1.96);
    float lap=landJoint(sheet.y,.018,aa.y*1.13);
    float roll=landJoint(sheet.x-.052,.023,aa.x*1.96);
    float ox=landField(grid*vec2(.28,.064),max(aa.x*.55,aa.y*.13)).b;
    float rivulet=landField(grid*vec2(.76,.079),max(aa.x*1.52,aa.y*.16)).g;
    float tide=clamp(.47+blotch.g+ox*.84+rivulet*.47+.34*substrate.g,0.,1.);
    base=mix(vec3(.047,.096,.090),base*vec3(.94,1.18,1.22),tide);
    base*=.93+.31*substrate.g+.33*rivulet-.59*edge-.34*lap+.26*roll+.20*(landHash(floor(sheet))-.5)*sharp;
    rough=.64+.12*tide-.075*landStorm;
    metal=.21-.14*tide;
    slope=vec2(roll-edge,lap)*.33+substrate.rg*.105;
    float graze=.44+.56*pow(max(0.,cos(grid.x*1.46)),2.);
    totalEmissiveRadiance+=base*vec3(.52,.41,.3)*graze*night*night*night;
  }else if(code==17.){
    // Fan below a galvanized wire guard. The grid is centred on each hub.
    float radius=length(grid);
    float a=max(aa.x,aa.y);
    float theta=atan(grid.y,grid.x+.000001)*.159155;
    float guard=landJoint(radius*12.,.065,a*12.);
    float bars=landJoint(theta*12.,.018,2.*a/max(radius,.05));
    float shroud=landMask(radius,.888,a);
    float hub=1.-landMask(radius,.185,a);
    float blade=landJoint(theta*7.+radius*.43,.31,a*1.2/max(radius,.05));
    base*=.036+.1*blade+.57*max(guard,bars)+.49*hub+.48*shroud;
    metal=.58;rough=.394;
  }else if(code==19.){
    // The WTC mechanical storeys have fine horizontal intake screens
    // behind the same vertical stainless mullion rhythm as the vision glass.
    float blade=landJoint(grid.y,.126,aa.y);
    float lip=landJoint(grid.y-.16,.077,aa.y);
    float stile=landJoint(grid.x,.032,aa.x);
    float rail=landJoint(grid.y*.05,.022,aa.y*.05);
    float frame=max(stile,rail);
    float section=landHash(floor(grid*vec2(1.,.05))+offset);
    base*=.421+.24*section+.28*blotch.g+.2*substrate.r-.33*blade+.22*lip;
    base=mix(base,vec3(.297,.341,.364),frame*.72);
    slope=vec2(.13*stile,.24*(lip-blade));
    glass=.26*(1.-frame);
    metal=.56;rough=.385;
  }else if(code==5.){
    float slat=mix(.92,.54+.77*smoothstep(.06,.93,tile.y),lod.y);
    float grille=landJoint(grid.x,.043,aa.x);
    base*=slat*(.95+.49*substrate.r+.32*blotch.g);
    base=mix(base,vec3(.244,.275,.293),grille*.63);
    slope=vec2(.23*grille,(tile.y-.5)*.57*lod.y);
    metal=.43;rough=.427;
  }else if(code==6.){
    totalEmissiveRadiance+=vec3(2.8,.065,.01)*(.22+1.58*smoothstep(.68,.86,sin(landTime*2.8)));
  }else if(code==7.){
    totalEmissiveRadiance+=vec3(1.,.72,.36)*(.23+night*.93);
  }else if(code==9.){
    float h=sin(grid.x*.09+sin(grid.y*.92+landTime*.09));
    float ribbon=.28+.72*smoothstep(.1,.99,h);
    base*=.74+lod.y*(.23+.14*cos(tile.y*6.283))+.12*substrate.r;
    totalEmissiveRadiance+=night*night*ribbon*vec3(.21,.32,.47);
    metal=.38;rough=.36;
  }else if(code==39.){
    // Water in the observation deck pool uses the same lighting and clock
    // as the bay. Coordinates stay local during a structural failure.
    vec2 q=grid*.293;
    float t=landTime*.115;
    vec3 a=landField(q+vec2(t,-.53*t),pix*.39);
    vec3 b=landField(q.yx*1.74+vec2(.27*t,.66*t),pix*.69);
    float ripple=sin(6.283*(1.7*q.x-3.4*q.y+.72*a.r+t));
    base=vec3(.016,.177,.19)*(.95+.41*a.g+.34*b.b+.1*ripple*sharp);
    slope=vec2(a.r+b.g,a.b-b.g)*.187+.024*sharp*ripple;
    rough=.115;metal=.047;glass=.68;
  }else if(code==37.){
    float aggregate=landField(grid*.81,max(aa.x,aa.y)*1.62).r;
    float drip=landField(grid*vec2(.42,.052),max(aa.x*.84,aa.y*.104)).g;
    base*=.95+.33*substrate.r+.49*aggregate+.36*drip+.25*blotch.g;
    rough=.71+.21*aggregate-.12*landStorm;
    slope=vec2(aggregate,drip)*.17;
  }else if(code==36.){
    metal=.71;rough=.34;
    totalEmissiveRadiance+=vec3(.123,.214,.39)*night*night*night*(.79+.5*blotch.g);
  }else if(code>=20.&&code<38.){
    float ink=texture(landName,vec2(grid.x,(code-20.+1.-grid.y)/16.)).r;
    bool bronze=code==22.||code==23.||code==26.||code==27.;
    base=mix(base,bronze?vec3(.71,.51,.226):vec3(.82,.827,.811),ink);
    metal=.57;rough=.39;
    totalEmissiveRadiance+=ink*vec3(.91,.82,.62)*(.16+night*.69);
  }else if(punched||curtain){
    vec3 plate;
    float jitter=feature-.5;
    if(punched){
      bool tracery=code==3.;
      vec2 repeatSize=tracery?vec2(6.,4.):vec2(5.,3.);
      float mip=log2(max(1.,landSize*max(aa.x/repeatSize.x,aa.y/repeatSize.y)*1.38));
      plate=landPlate(grid/repeatSize,tracery?2.:0.,mip);
      float arch=tracery?.14*pow(min(1.,abs(tile.x-.5)*2.84),2.7):0.;
      float jamb=code==12.?.219:.146;
      float opening=landMask(border.x,jamb,aa.x)*landMask(tile.y,.18,aa.y)*(1.-landMask(tile.y,.84-arch,aa.y));
      float darkness=1.-smoothstep(.029,.119,dot(plate,vec3(.267,.655,.078)));
      float cover=mix(opening,darkness,.80*landLoaded.x);
      glass=mix(.39,cover,sharp);
      if(code==12.)glass=mix(.36,opening,sharp);
      float sill=landLine(tile.y-.16,.029,aa.y)*landMask(border.x,jamb*.52,aa.x);
      float shade=landLine(tile.y-.85+arch,.043,aa.y)*landMask(border.x,jamb,aa.x);
      float edge=landLine(border.x-jamb,.04,aa.x);
      vec3 stone=base*(.84+.64*substrate.g+.31*substrate.r+.4*blotch.g);
      vec3 tone=tracery?vec3(.95,.88,.75):vec3(1.33,1.15,.94);
      vec3 finishColor=mix(stone,plate*tone,.76*landLoaded.x);
      vec3 reveal=mix(finishColor,plate*vec3(.58,.72,.86),glass);
      base=mix(stone,reveal,code==12.?.28:.93);
      if(code==12.)base=mix(base,vec3(.024,.033,.042),glass);
      base*=.98+.1*(level-.5)*lod.y+.18*sill-.33*shade-.21*edge+.27*blotch.b;
      float meeting=landLine(tile.y-.51,.012,aa.y)*opening;
      base*=1.-meeting*.54;
      slope=vec2((tile.x>.5?-1.:1.)*edge*.61,(sill-shade)*.41)*sharp+substrate.rg*.077*(1.-glass);
      rough=mix(.79,.222,glass);metal=.09*glass;
      occlusion*=1.-.37*glass-.20*shade;
    }else{
      bool dark=code==10., blade=code==11., entrance=code==16.;
      float xbar=landStrip(grid.x,dark?.056:(entrance?.014:.023),aa.x);
      float ybar=landStrip(grid.y,dark?.036:(entrance?.011:.016),aa.y);
      seam=xbar+ybar*(1.-xbar);
      float shoe=landStrip(grid.y-.024,.009,aa.y);
      float lip=landStrip(grid.x-.023,.007,aa.x);
      float opaque=entrance?.027:(dark?.29:code==13.?.124:.192);
      spandrel=landStrip(grid.y-opaque*.5,opaque*.5,aa.y);
      glass=(1.-seam)*(1.-spandrel*.36);
      float mip=log2(max(1.,landSize*max(aa.x*.24,aa.y*.48)));
      // Furnishings sit about a metre behind the glazing. Project along
      // the view ray across adjoining panes, stopping at the floor or
      // soffit so a window never sees the office on the next storey.
      vec2 interior=vec2(grid.x,tile.y);
      #ifdef LAND_HIGH
        vec2 travel=vec2(dot(vec3(-worldN.z,0.,worldN.x),viewRay),viewRay.y)/max(.24,incidence);
        interior-=travel*vec2(.76,.296)*lod.y;
        interior.y=clamp(interior.y,.045,.955);
      #endif
      vec2 module=(interior+floor(vec2(8.*level,4.*office)))*vec2(.125,.25);
      plate=landPlate(module,dark?6.:4.,mip);
      // Panel-to-panel bowing bends the reflection continuously to its
      // gasket. The far-view derivative suppresses specular sparkle.
      float temper=.74+.56*landHash(vec2(cell.y,id));
      slope=(vec2(jitter,office-.5)*.0051+sin(tile*6.283)*vec2(.0027,.0018)*temper)*sharp;
      slope+=vec2(.0010*sin(grid.x*.8+grid.y*.37),.0008*cos(grid.y*.53+grid.x*.67))*lod.y;
      slope+=substrate.rg*.0015;
      vec3 roomTone=plate/(1.+plate*3.2);
      vec3 coating=mix(base*vec3(.086,.117,.132),roomTone*vec3(.34,.41,.43),.67*landLoaded.x);
      coating*=.80+jitter*.19+.18*(level-.5)*lod.y+.31*blotch.b;
      coating=mix(coating,base*.14,spandrel*(dark?.69:.53));
      if(blade) {
        coating=mix(coating,base*.54,.67);
        coating*=.84+tile.x*.36*lod.x;
        slope.x+=(tile.x-.5)*.12*lod.x;
      }
      if(entrance)coating*=.43;
      // A recessed gasket and the narrow face of its cap have different
      // light response. Keep their bevel out of the optical pane normal.
      vec3 gasket=dark?vec3(.022,.025,.028):vec3(.052,.066,.076);
      base=mix(coating,gasket,seam);
      base+=vec3(.171,.195,.21)*(lip+shoe)*(dark?.42:1.);
      rough=mix(.154+.024*feature,.36,seam);metal=.09*glass+.58*seam;
    }
    // Room interiors are visible at a different parallax depth to the glass.
    // Floors vary in occupancy, desk lighting, roller shades and operating hours.
    float officeOn=smoothstep(.683+.18*level,.793+.18*level,office);
    float strip=1.-landMask(abs(tile.y-.77),.036,aa.y);
    float shadeDrop=clamp(1.23-.79*office+.14*jitter,.31,1.06);
    float blind=landMask(tile.y,shadeDrop,aa.y)*landMask(border.x,.083,aa.x)*sharp;
    float slat=.5+.5*sin(grid.y*291.)*(1.-smoothstep(.003,.011,aa.y));
    vec3 room=vec3(.013,.015,.018);
    float tube=0.;
    #ifdef LAND_HIGH
      if(sharp>.075 && glass>.08) {
        vec3 tangent=normalize(vec3(-worldN.z,.0001,worldN.x));
        vec2 slopeRay=vec2(dot(tangent,viewRay),viewRay.y)/max(incidence,.23);
        vec2 pane=grid-vec2(.25,.135)*slopeRay;
        vec2 q=fract(pane*vec2(.34,1.));
        float ceiling=landMask(q.y,.64,aa.y);
        float fluorescent=landLine(q.y-.792,.018,aa.y)*landLine(q.x-.5,.205,aa.x);
        float cabinet=(1.-landMask(q.y,.26,aa.y))*landMask(q.x,.33,aa.x);
        tube=fluorescent*(1.-blind)*sharp;
        room*=.77+.58*ceiling-.62*cabinet;
      }
    #endif
    base+=glass*room*(.51+blind*(.57+slat*.64));
    lit=officeOn*(.22+.53*feature+.15*strip)*(1.-blind*.61)*(.36+.71*level);
    // Narrow panes can disappear long before the whole floor is subpixel.
    // Average adjacent lit rooms by bay, then by floor, then by office zone.
    // This keeps occupancy visible without a field of flickering single pixels.
    float row=landHash(vec2(floor(grid.y),id*9.73));
    float bay=landHash(floor(grid*vec2(.327,1.))+vec2(id*3.1,id*.583));
    float cluster=landNoise(grid*vec2(.082,.24)+id);
    float roomBlock=smoothstep(.51,.712,bay+.187*(row-.5));
    float zone=.013+.17*smoothstep(.295,.76,cluster);
    float floorMix=.009+(.08+.256*row)*roomBlock;
    float roomMix=mix(zone,floorMix,smoothstep(.04,.89,lod.y)*(1.-smoothstep(1.43,3.2,aa.x)));
    float roomShape=mix(roomMix,lit,sharp);
    if(curtain&&code!=11.&&code!=16.){
      // Several panes share a tenant's roller shades. Resolve the drop
      // nearby and blend to the bay's mean coverage at orbit distances.
      float group=(1.-smoothstep(.68,1.64,aa.x))*lod.y;
      float drop=mix(.18,smoothstep(.44,.95,bay+.26*(row-.5)),group);
      float screen=mix(drop*.48,blind*(.49+.21*slat),sharp);
      float transmittance=(1.-spandrel)*glass*smoothstep(.04,.64,incidence);
      float lightwell=mix(.58,.14+.86*smoothstep(.26,.86,level),lod.y);
      vec3 lining=mix(vec3(.67,.785,.795),vec3(1.,.85,.67),mix(.5,row,lod.y));
      base+=lining*(.122*screen+.035*roomShape)*lightwell*transmittance;
    }
    lit=mix(mix(.048,lit,sharp),roomShape,1.-smoothstep(.44,.78,landDay));
    lit*=1.-spandrel;
    if(code==11.)lit*=.12;
    if(code==16.){lit=.036+.074*office;tube*=.26;}
    vec3 bulb=mix(vec3(1.,.53,.216),vec3(.74,.855,1.),smoothstep(.22,.91,level));
    float energy=.012+.934*(1.-smoothstep(.14,.674,landDay))+.014*landStorm;
    if(code==13.){
      float deck=smoothstep(382.,383.,vLandPos.y)*(1.-smoothstep(389.,390.,vLandPos.y));
      lit+=deck*(.053+.096*office)*(1.-spandrel);
    }
    if(code==40.){
      // Filter the projecting hotel fins when the screen pitch is too
      // narrow for the individual extrusions and their contact shadows.
      float upright=mix(.112,landJoint(grid.x,.056,aa.x),lod.x);
      float balcony=mix(.078,landJoint(grid.y,.039,aa.y),lod.y);
      float enamel=max(upright,balcony);
      float under=landJoint(grid.x-.089,.043,aa.x)*lod.x;
      base=mix(base*(1.-.21*under),vec3(.388,.429,.443),enamel);
      glass*=1.-enamel*.87;
      slope.x-=under*.058;
    }
    if(code==38.){
      // Analytic coverage of four projecting shades per storey. As gaps
      // become subpixel, converge to integrated coverage instead of beats.
      float freq=4.,phase=grid.y*freq,filterWidth=aa.y*freq;
      float side=abs(viewRay.y);
      float span=.092+.23*side;
      float resolve=1.-smoothstep(.13,.47,filterWidth);
      float fin=mix(2.*span,landJoint(phase,span,filterWidth),resolve);
      float lip=landJoint(phase-.078,.041,filterWidth)*resolve;
      float shade=landJoint(phase+.18,.146,filterWidth)*resolve;
      base=mix(base*(1.-.32*shade),vec3(.31,.337,.35)*(.88+.22*feature),fin);
      base+=lip*.14;
      metal=mix(metal,.61,fin);
      rough=mix(rough,.334,fin);
      glass*=1.-fin*.95;
      slope.y+=.27*(lip-.55*shade);
    }
    #ifdef LAND_MARKET
      if(vLandLocal.w==26.&&code==16.){
        float facing=smoothstep(.057,.52,incidence);
        vec3 interiorLight=vec3(.237,.155,.093);
        if(glass>.064&&sharp>.064)interiorLight=mix(interiorLight,
          landRetail(vLandPos,viewRay,worldN,incidence,pix,vLandPos.y>5.45),sharp);
        totalEmissiveRadiance+=glass*interiorLight*(.114+.518*energy)*(.24+.76*facing);
        lit=0.;tube=0.;
      }
    #endif
    totalEmissiveRadiance+=glass*(lit+officeOn*tube*1.35)*bulb*energy;
    #ifdef LAND_HIGH
      if(code==16.&&vLandLocal.w!=26.&&vLandPos.y<6.92&&sharp>.12&&glass>.1){
        float fade=1.-smoothstep(4.66,6.88,vLandPos.y);
        totalEmissiveRadiance+=landFoyer(vLandPos,viewRay,worldN,incidence,pix,night)*glass*fade*sharp;
      }
    #endif
  }
  // architectural-lighting
  // Disconnect room and facade lights before adding fire or reflected light.
  totalEmissiveRadiance*=1.-vLandWear.z;
  // Open floors expose aggregate, galvanized metal decking, transverse
  // girders, cracked concrete and voids. The web is placed in rest-space
  // metres to keep the irregular break fixed on a rotating floor section.
  if(code==8.) {
    vec2 q=grid+vec2(.23,.19)*substrate.rg+blotch.gb*.66;
    float stone=landNoise(q*.35+id);
    float defect=landNoise(q*.088+id*.31);
    float crack=landLine(stone-.47+.19*blotch.g,.025,max(.001,.12*pix));
    float rib=landJoint(q.y*.85,.042,aa.y*.85);
    float beam=max(landJoint(q.x/6.1,.023,aa.x/6.1),landJoint(q.y/6.1,.045,aa.y/6.1));
    float bar=max(landJoint(q.x/.39,.027,aa.x/.39),landJoint(q.y/.39,.026,aa.y/.39));
    float strip=smoothstep(.29,.63,stone+.21*substrate.g);
    float voids=smoothstep(.22,.57,defect*.62+stone*.34+.21*substrate.b);
    if(splitOpen>.53&&voids<.054*splitOpen&&beam<.25&&bar<.65)discard;
    vec3 cement=vec3(.286,.253,.217)*(.86+.67*substrate.r+.37*blotch.g);
    vec3 deck=vec3(.116,.119,.122)*(.69+1.16*rib)*(.75+.54*stone);
    base=mix(deck,cement,strip)*(.35+.65*voids)*(1.-.71*crack);
    base=mix(base,vec3(.073,.058,.05)*(.81+.53*stone),beam*.84);
    base+=vec3(.087,.056,.031)*bar*(1.-strip);
    slope+=substrate.bg*.55+vec2(beam*.1,rib*.26);
    metal=.42*(1.-strip);rough=.69+.19*strip;
  }else if(splitOpen>.015 && (curtain||punched||code==5.||code==0.||code==18.||code==44.)){
    // Glazing tears out in bays. Solid spandrels break at uneven heights,
    // revealing the actual plate instead of a perfectly square block.
    float tooth=landHash(vec2(cell.x+id,31.));
    float bite=.035+.127*tooth+.076*office+.17*substrate.b+.062*blotch.g;
    float rimLoss=splitOpen*max(.017,bite)-cutDistance;
    float gap=.45*landNoise(grid*vec2(2.41,.97)+8.)+.29*paneId+.26*office;
    if(rimLoss>.0 && gap>.55-.26*smoothstep(.0,.065,rimLoss))discard;
    float chip=splitOpen*(1.-smoothstep(.0,.074,abs(rimLoss)));
    base=mix(base,vec3(.153,.129,.11)*(.76+.72*substrate.r),.83*chip);
    rough=mix(rough,.88,chip);
    glass*=1.-chip;
    totalEmissiveRadiance*=1.-chip;
  }
  if(loss>.003||heat>.003) {
    vec2 p=grid*(curtain||punched?vec2(.357,.84):vec2(.28));
    float spot=.56*landNoise(p)+.29*landNoise(p*2.71+4.)+.15*landNoise(p*6.3);
    spot=clamp(spot+substrate.g*.33+blotch.b*.26,0.,1.);
    float broken=smoothstep(.11,.72,loss*(.74+.63*paneId)+spot*.28-.14);
    float charred=smoothstep(.09,.92,(loss*.66+heat*.64)*(.32+1.12*spot));
    float crack=0.;
    if(broken>.01&&glass>.12){
      vec2 impact=.17+.66*vec2(paneId,landHash(cell+offset+23.4));
      vec2 d=(tile-impact)*vec2(.69,1.37);
      float r=length(d);
      float theta=atan(d.y,d.x+.00001)*.159155;
      float spokes=theta*(7.+floor(5.*paneId))+office;
      float kink=landNoise(vec2(floor(spokes),r*14.)+paneId)*.159;
      float ray=abs(fract(spokes+kink)-.5)*r*.585;
      float polygon=r*(.86+.28*abs(fract(spokes)-.5))+.016*kink;
      float ring=abs(fract(polygon*4.92+.21*paneId)-.5)*.203;
      float width=max(aa.x*.65,aa.y*1.34);
      float shattered=smoothstep(.22,.69,spot+.37*office-.71*paneId);
      float split=landHash(vec2(floor(spokes),level));
      crack=landLine(min(ray,ring),.0028,width)*sharp*broken*shattered*
        (1.-smoothstep(.086,.27+.32*split,r))*(.29+.68*split);
      if((code==13.||code==44.||splitOpen>.27&&curtain&&shattered>.58)&&loss>.34&&glass>.49&&broken>.62){
        float tooth=.5-abs(fract(spokes*1.43)-.5);
        float shard=.018+tooth*(.08+.21*landHash(cell+floor(spokes)+23.));
        if(min(border.x,border.y)>shard&&polygon<(.18+.91*paneId)*broken)discard;
      }
    }
    base*=1.-(code==8.?.54:.9)*charred;
    base=mix(base,vec3(.014,.017,.019)*(.4+spot),glass*broken*.73);
    base+=vec3(.22,.27,.34)*crack;
    if((curtain||punched)&&splitOpen>.1){
      float cavity=smoothstep(.14,.57,paneId-.16*office+.21*spot)*broken*splitOpen*glass;
      float joist=landJoint(grid.y*1.02,.038,aa.y);
      base=mix(base,vec3(.022,.019,.017)*(.4+.8*spot)+vec3(.179,.155,.132)*joist,cavity);
      glass*=1.-.95*cavity;
    }
    totalEmissiveRadiance*=1.-max(broken*.94,charred);
    float ember=smoothstep(.38,.925,spot)*(.17+.83*smoothstep(.58,.85,spot));
    // Hot rooms flicker independently. The unburnt mullions, corner columns
    // and opaque panels form dark interruptions across the luminous interior.
    float vent=(curtain||punched)?min(1.,glass+.51*broken)*smoothstep(.027,.14,min(border.x,border.y)):.065;
    float surge=landNoise(vec2(grid.x*1.91+office,grid.y*.57-landTime*1.39));
    float pulse=.51+.31*surge+.18*sin(landTime*6.2+spot*14.+office*4.6);
    float litRoom=smoothstep(.15,.72,spot+.5*surge-.63*office);
    vec3 hot=mix(vec3(.94,.049,.004),vec3(4.2,1.03,.106),litRoom*surge);
    totalEmissiveRadiance+=hot*heat*heat*(ember*.18+litRoom*vent)*pulse;
    glass*=1.-.82*broken;metal*=1.-charred;
    rough=mix(rough,.81,charred*.89);
  }
  // Rest-pose ray visibility follows the surface through a collapse.
  // As the floor above separates, favour the current district estimate.
  float skyView=mix(vAccess,1.,smoothstep(.02,.87,splitOpen)*.69);
  float shelter=1.-skyView;
  occlusion*=1.-shelter*(.91-.17*shelter);
  float exposure=1.;
  if(abs(worldN.y)<.86){
    exposure-=landShadow(vLandPos.xz+worldN.xz*9.,vLandPos.y,id,28.)*.28;
    exposure-=landShadow(vLandPos.xz+worldN.xz*31.,vLandPos.y,id,58.)*.21;
  }
  occlusion*=exposure*(.59+.41*smoothstep(-.16,6.,vLandPos.y));
  diffuseColor.rgb=max(vec3(.001),base)*(.78+.22*occlusion);
  roughnessFactor=clamp(rough,.086,.96);
  metalnessFactor=clamp(metal,0.,1.);
`

const reflection=/* glsl */`
  vec3 landSide=normalize(vec3(-worldN.z,.00001,worldN.x));
  vec3 landUp=cross(landSide,worldN);
  vec3 altered=normalize(worldN+landSide*slope.x+landUp*slope.y);
  normal=normalize(mat3(viewMatrix)*altered);
  if(glass>.036){
    vec3 ray=reflect(-viewRay,altered);
    vec3 reflected=landTrace(vLandPos,ray,id,pix,worldN);
    float fresnel=pow(1.-incidence,4.);
    float factor=punched?.11:(code==11.?.24:code==10.?.25:code==16.?.31:.45);
    vec3 tint=vec3(.87,.94,.984);
    float reflectionLevel=factor+.39*fresnel;
    if(curtain){
      // Near normal incidence the inner coating gives the glass its
      // colour. Grazing reflections favour the clear outer surface.
      float grade=landHash(vec2(id,49.67));
      float outer=.055+.88*fresnel;
      float inner=(code==13.?.401:code==2.?.353:factor*.79)*(1.-outer);
      inner*=1.-spandrel*(code==13.?.19:.30);
      vec3 filterColor=mix(vec3(.591,.853,.987),vec3(.784,.938,1.),grade);
      tint=mix(filterColor,vec3(1.),outer/(outer+inner));
      reflectionLevel=outer+inner;
      float panel=(feature-.5)*.145+(level-.5)*.078*lod.y;
      reflectionLevel*=1.+panel+.088*blotch.g;
      // Roll off bright cloud tops without crushing the neighbouring
      // roofs and shopfronts reflected in the lower floors.
      reflected*=1.085/(1.+.137*reflected.g);
    }
    // Recessed glazing faces the adjacent soffit or its balcony rather
    // than an uninterrupted hemisphere. Keep the brighter grazing strip.
    float overhang=code==16.?.92:punched?.78:code==10.?.63:.41;
    float canopy=1.-overhang*shelter*(1.17-.17*shelter)*(1.-.48*fresnel);
    totalEmissiveRadiance+=glass*reflectionLevel*reflected*tint*canopy;
  }
`

export function materialKit(city:City,tier:Tier,light?:WindowLight){
  const day={value:1}, time={value:0}, sun={value:new T.Vector3(-.56,.52,.65)}, storm={value:0}
  const material=new T.MeshStandardMaterial({vertexColors:true})
  const district=districtOptics(city,tier), sheets=materialSheets(tier)
  material.name='Landmarks / architectural cladding'
  const lighting=lightingProgram(city)
  const garden=city.buildings.some(b=>b.landmark?.startsWith('grove-')||b.landmark==='flower-dome'||b.landmark==='cloud-forest')
  const market=city.buildings.some(b=>b.landmark==='al-bahar')
  const palms=city.buildings.some(b=>b.landmark?.startsWith('sands-')||b.landmark?.startsWith('bay-')||b.landmark==='al-bahar')
  material.customProgramCacheKey=()=> 'landmarks-facade-v9-'+tier+'-'+palms+'-'+lighting.key
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{...(light??windowLight()),...district.uniforms,...sheets.uniforms,landDay:day,landTime:time,landSun:sun,landStorm:storm})
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float skyAccess;\nattribute vec4 panels;\nattribute vec3 wear;\nattribute vec4 fixture;\nattribute vec3 cutaway;\n'+varyings)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAccess=skyAccess; vLandLocal=vec4(fixture.xyz*.03125,fixture.w); vLandPanel=panels; vLandWear=wear; vLandPos=position; vLandTear=cutaway;')
    shader.fragmentShader=shader.fragmentShader
      .replace('void main() {',(tier==='high'?'#define LAND_HIGH\n':'')+varyings+(garden?'#define LAND_GARDENS\n':'')+(market?'#define LAND_MARKET\n':'')+(palms?'#define LAND_PALMS\n'+palmMask:'')+fragment+'\nvoid main() {')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n'+surface.replace('// architectural-lighting',lighting.shader))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n'+reflection)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.dispersion=0.;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse*=occlusion;reflectedLight.indirectSpecular*=occlusion*(1.-glass*.91);')
  }
  return {material,palms,day,time,sun,storm,district,dispose(){district.dispose();sheets.dispose();material.dispose()}}
}

