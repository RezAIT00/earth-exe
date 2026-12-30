import { Finish as F } from '../homes/contract'

export const lotLight = /* glsl */ `
#ifdef HOUSE_LOTS
uniform highp sampler2D hLots;
vec4 houseData(int id) {
  return texelFetch(hLots,ivec2(id%256,id/256),0);
}

float houseSconce(vec3 towardLight,vec3 N) {
  float d2=dot(towardLight,towardLight)+.012;
  float cosine=max(.0,dot(towardLight,N)*inversesqrt(d2));
  float cutoff=1.-smoothstep(4.,11.,d2);
  float cover=mix(1.,.57,smoothstep(.0,.765,-towardLight.y));
  return (.21+.79*cosine)*cutoff*cover/(.19+d2);
}

// The common case costs one index fetch. Only lots sharing a key need a
// distance comparison. Use rest positions so damage never swaps addresses.
int houseMatch(float seed) {
  int id=int(seed*65535.+.5);
  int ptr=int(houseData(id>>2)[id&3]);
  if(ptr>=0) return ptr;
  vec4 ids=houseData(-ptr);
  float best=1e12;
  int winner=0;
  for(int i=0;i<4;i++) {
    if(ids[i]<.5) break;
    vec2 gap=houseData(int(ids[i])).xz-vHouseRest.xz;
    float score=dot(gap,gap);
    if(score<best) {best=score;winner=int(ids[i]);}
  }
  return winner;
}

// Paint the contact shadow of the actual reveal, an aged sill with two
// runoff lines, and the slim outer casing where the 3D joinery cuts out.
void houseOpening(int site,vec4 style,int side,float halfSpan,float story,
                  vec2 px,float lod,float farTrim,bool stone,inout vec3 paint,inout float ao) {
  int row=int(houseData(site+5+int(story))[side]);
  int count=row&15;
  if(count==0) return;
  int first=row>>4;
  vec2 p=vHouseUV;
  int k=clamp(int((.5+.5*p.x/halfSpan)*float(count)),0,count-1);
  vec4 sash=houseData(first+k);
  // The spacing either side of an off-centre porch can differ by one bay.
  if(p.x<sash.x-.36 && k>0) sash=houseData(first+k-1);
  else if(p.x>sash.z+.36 && k+1<count) sash=houseData(first+k+1);
  vec2 d=max(sash.xy-p,p-sash.zw);
  float rim=max(d.x,d.y), foot=clamp(d.x>d.y?px.x:px.y,.012,.85);
  float under=sash.y-p.y;
  float width=1.-smoothstep(.083,.22+px.x,d.x);
  float shadow=width*smoothstep(.041,.118,under)*(1.-smoothstep(.109,.331+px.y*.28,under));
  float contact=1.-smoothstep(.054,.207+.22*foot,rim);
  float trail=(1.-smoothstep(.04,.152+.24*foot,abs(d.x-.06)))*
              smoothstep(.105,.21,under)*(1.-smoothstep(.238,.867,under));
  ao*=1.-lod*(.26*contact+.24*shadow);
  paint*=1.-lod*(.31*shadow+.142*contact+(.04+.134*style.w)*trail);
  float ledge=homeBand(under-.086,.086,max(.023,px.y))*width;
  float edge=homeBand(rim-.043,stone?.083:.117,foot);
  vec3 trim=stone?vec3(.43,.397,.336):vec3(.632,.61,.556);
  paint=mix(paint,trim,max(ledge,edge)*farTrim*.84);
}

// Light the joint below the physical apron and behind the stepped reglet.
// Two darker streaks follow the downslope edges of the stack.
void roofApron(vec2 local,vec4 chimney,vec2 px,float lod,float age,inout vec3 paint,inout float ao) {
  if(chimney.z==.0) return;
  bool alongX=chimney.z<.0;
  chimney.z=abs(chimney.z);
  vec2 diff=local-chimney.xy;
  vec2 border=abs(diff)-chimney.zw;
  float across=alongX?border.y:border.x;
  float down=alongX?diff.x*sign(chimney.x)-chimney.z:diff.y*sign(chimney.y)-chimney.w;
  float d=max(border.x,border.y);
  float aa=clamp(max(px.x,px.y)*.48,.013,.35);
  float seal=1.-smoothstep(.191-aa,.216+aa,d);
  float wall=1.-smoothstep(.014,.43+aa,d);
  float stain=1.-smoothstep(.01,.278+aa,abs(across-.111));
  stain*=smoothstep(.047,.28,down)*(1.-smoothstep(.29,2.18+age,down));
  paint=mix(paint,vec3(.046,.045,.044),.72*seal*lod);
  paint*=1.-lod*(.44*wall+(.172+.202*age)*stain);
  ao*=1.-.56*wall*lod;
}

void houseLocation(int code,float seed,float loss,float day,float rangeM,vec3 wallNormal,
                   vec2 px,inout vec3 paint,inout float ao,inout vec3 emitted) {
  bool roof=code==${F.Roof};
  bool cladding=(code>=${F.Clapboard} && code<=${F.Board}) || code==${F.Concrete};
  if(!cladding && !roof && rangeM>101.) return;
  float lod=1.-smoothstep(198.,332.,rangeM);
  if (lod<=.001) return;
  int index=houseMatch(seed);
  if (index==0) return;
  vec4 lot=houseData(index);
  vec4 axis=houseData(index+1);
  vec2 offset=vHouseRest.xz-lot.xz;
  vec2 right=vec2(axis.x,-axis.y), front=axis.yx;
  vec2 local=vec2(dot(right,offset),dot(front,offset));
  float lip=lot.w-vHouseRest.y;
  vec2 bounds=abs(local)-axis.zw;
  if (roof) {
    if(lip<.0) {
      vec4 style=houseData(index+4);
      roofApron(local,houseData(index+3),px,lod,style.w,paint,ao);
      float ridge=style.y-vHouseRest.y;
      float line=homeBand(ridge-.012,.087,clamp(px.y*.41,.036,.48));
      paint*=1.+lod*(.237*line-.148*homeBand(ridge-.102,.081,clamp(px.y*.41,.034,.48)));
    }
    return;
  }
  float vertical=1.-abs(wallNormal.y);
  float beneath=smoothstep(-.058,.06,lip)*(1.-smoothstep(.094,.812,lip));
  float edge=1.-smoothstep(.167,.423,abs(max(bounds.x,bounds.y)));
  ao*=1.-.47*edge*beneath*vertical*lod;
  float base=lot.y-vHouseRest.y;
  ao*=1.-.28*edge*vertical*lod*smoothstep(-.03,.02,base)*(1.-smoothstep(.023,.227,base));
  #ifdef HOUSE_LOW
    float farTrim=smoothstep(42.,96.,rangeM)*lod;
  #else
    float farTrim=smoothstep(93.,171.,rangeM)*lod;
  #endif
  if(cladding && edge>.25 && vertical>.95 && base<=0. && lip>.0) {
    vec4 style=houseData(index+4);
    float story=min(floor(-base/style.x),round((lot.w-lot.y)/style.x)-1.);
    float top=min(lot.w,lot.y+(story+1.)*style.x);
    bool stone=code==${F.Brick} || code==${F.Stone};
    bool flank=abs(dot(wallNormal.xz,right))>.68;
    int side=flank?(local.x>0.?1:3):(local.y>0.?0:2);
    float halfSpan=flank?axis.w:axis.z;
    // The base tier may use the recessed lining as the outer wall.
    // Both layers carry the same unwrapped, metric UVs.
    houseOpening(index,style,side,halfSpan,story,px,lod,farTrim,stone,paint,ao);
    paint*=1.-(.18+.34*farTrim)*beneath;
    float corner=halfSpan-abs(vHouseUV.x);
    paint*=1.-.128*lod*(1.-smoothstep(.064,.438,corner));
    if(!stone) {
      float cap=homeBand(corner-.061,.121,max(.023,px.x));
      paint=mix(paint,vec3(.57,.56,.512),cap*farTrim*.74);
    }
    if((int(style.z)&2)!=0 && top<lot.w-.01) {
      float band=top-vHouseRest.y;
      paint*=1.-.28*lod*homeBand(band-.24,.117,max(.034,px.y));
      paint=mix(paint,vec3(.49,.462,.411),homeBand(band-.1,.136,max(.034,px.y))*farTrim);
    }
  }
  lod*=1.-smoothstep(49.,108.,rangeM);
  if(lod<.001) return;
  float landing=local.y-axis.w;
  if (landing<-.32 || landing>3.48 || base< -2.99) return;
  vec4 door=houseData(index+2);
  if (door.w==0.) return;
  vec3 p=vec3(local.x-door.x,-base,landing);
  if (door.z>.0) {
    float canopy=1.-smoothstep(door.y-.34,door.y+.41,abs(p.x));
    canopy*=1.-smoothstep(door.z-.53,door.z+.091,p.z);
    canopy*=1.-smoothstep(2.425,2.58,p.y);
    ao*=1.-canopy*(.38+.28*smoothstep(1.71,2.39,p.y))*lod;
  }
  float power=(1.-smoothstep(.18,.48,loss))*(1.-smoothstep(.16,.71,day));
  if (power<=.001 || abs(p.x)>4.1) return;
  vec3 norm=vec3(dot(wallNormal.xz,right),wallNormal.y,dot(wallNormal.xz,front));
  vec3 lamp=vec3(.879*sign(door.w),1.935,.193);
  float key=houseSconce(lamp-p,norm);
  if (abs(door.w)>1.5) key+=houseSconce(vec3(-lamp.x,lamp.yz)-p,norm);
  vec3 bulb=mix(vec3(1.,.426,.119),vec3(1.,.78,.421),seed);
  emitted+=paint*bulb*(.83*power*key*lod);
}
#endif
`
