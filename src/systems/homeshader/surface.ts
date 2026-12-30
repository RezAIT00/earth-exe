import { Finish as F } from '../homes/contract'

export const surface = /* glsl */ `
float homeHash(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.11233,.0991));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}

// Integrate a narrow physical strip over the projected pixel. Unlike a
// binary step, a subpixel muntin or apron retains proportional coverage.
float homeBand(float delta,float width,float footprint) {
  float px=max(.0001,footprint);
  return clamp((.5*(width+px)-abs(delta))/px,.0,min(1.,width/px));
}

// Tangents here are unnormalised metres per UV unit. They also give each
// window its physical size and orient reflected details on either winding.
void houseBasis(vec3 dx,vec3 dy,vec2 du,vec2 dv,out vec3 U,out vec3 V) {
  float det=du.x*dv.y-dv.x*du.y;
  float inv=(det>=.0?1.:-1.)/max(1e-15,abs(det));
  U=(dx*dv.y-dy*du.y)*inv;
  V=(dy*du.x-dx*dv.x)*inv;
}

vec3 houseSample(int layer,vec2 uv,vec2 du,vec2 dv) {
  return textureGrad(hFinishes,vec3(uv,float(layer)),du,dv).rgb;
}

void houseCladding(int code,float seed,float distanceM,vec2 du,vec2 dv,vec2 px,
                   inout vec3 base,inout float rough,inout float metal,inout vec2 slope) {
  // Unwrapped metric coordinates leave each course continuous across wall
  // strips and ridge geometry. Offset the lot without shifting drip edges.
  int layer=0;
  vec2 scale=vec2(.82,1.48);
  float strength=.23;
  float normalGain=.58;
  float target=.501;
  bool louver=code==${F.Vent} || code==${F.Shutter};
  if (code==${F.Clapboard}) {
    layer=1; scale=vec2(1./2.19,1./1.96); strength=.87; normalGain=.99; target=.632;
  } else if (code==${F.Brick}) {
    layer=2; scale=vec2(1./1.074,1./1.045); strength=1.; normalGain=1.27; target=.813;
  } else if (code==${F.Stone}) {
    layer=3; scale=vec2(1./1.85); strength=1.; normalGain=1.18; target=.856;
  } else if (code==${F.Stucco}) {
    layer=4; scale=vec2(.784); strength=.77; normalGain=1.; target=.857;
  } else if (code==${F.Concrete}) {
    layer=5; scale=vec2(.49); strength=.84; normalGain=1.13; target=.809;
  } else if (code==${F.Shake}) {
    layer=7; scale=vec2(1./2.25,1./1.91); strength=.85; normalGain=1.17; target=.758;
  } else if (code==${F.Board}) {
    layer=8; scale=vec2(.546,.414); strength=1.; normalGain=1.34; target=.648;
  } else if (code==${F.Wood}) {
    layer=0; scale=vec2(.74,1.55); strength=.91; normalGain=1.37; target=.675;
  } else if (code==${F.Roof}) {
    layer=6; scale=vec2(1./2.87,1./2.496); strength=.81; normalGain=1.16; target=.846;
  } else if (code==${F.Rubber}) {
    layer=4; strength=.24; normalGain=.38; target=.794;
  } else if (code==${F.Metal} || code==${F.Flashing} || code==${F.Shiny}) {
    layer=4; scale=vec2(1.78);strength=.19;
    normalGain=code==${F.Shiny}?.046:.217;
    metal=code==${F.Shiny}?.91:(code==${F.Metal}?.48:.73);
    target=code==${F.Shiny}?.157:(code==${F.Metal}?.43:.346);
  } else if (louver) {
    float courses=code==${F.Vent}?14.:23.;
    float y=fract(vHouseUV.y*courses);
    float edge=min(vHouseUV.x,1.-vHouseUV.x);
    float field=smoothstep(.078,.11,edge)*smoothstep(.025,.047,min(vHouseUV.y,1.-vHouseUV.y));
    float aa=1.-smoothstep(.22,.74,px.y*courses);
    float lip=smoothstep(.0,.143,y)*(1.-smoothstep(.31,.99,y));
    float slat=code==${F.Vent}?.11+.69*lip:.46+.67*lip;
    base*=mix(1.,mix(code==${F.Vent}?.43:.76,slat,aa),field);
    slope.y+=field*aa*(.43-.77*(1.-smoothstep(.04,.18,y)));
    target=.59;
  }
  bool roof=code==${F.Roof};
  bool masonry=code==${F.Brick};
  bool panel=code>=${F.Clapboard} && code<=${F.Board};
  float breed=fract(29.77*seed);
  float age=fract(17.314*seed);
  // Keep the number and height of courses physical, varying the width of
  // a tab between houses and rotation of the pattern on opposing slopes.
  if(roof) scale.x*=.806+.319*breed;
  vec2 tile=vHouseUV*scale+vec2(seed*2.71,roof?0.:seed*2.9);
  // A new bundle every four courses. Offset along U on the physical
  // seam. Explicit gradients keep the abrupt phase change out of the mip.
  if(roof) tile.x+=floor(tile.y*4.)*(.234+.123*breed);
  vec3 detail=houseSample(layer,tile,du*scale,dv*scale);
  if (masonry) {
    float hue=detail.b-.5;
    // Old iron-rich batches, pink local clay, pale buff and soot-darkened
    // common brick. Lime and sand in the bed joint retain their own colour.
    vec3 firing=mix(vec3(.732,.824,.876),vec3(1.101,.92,.816),smoothstep(.04,.62,breed));
    firing=mix(firing,vec3(1.021,1.36,1.53),smoothstep(.68,.974,breed));
    vec3 clay=base*firing*vec3(1.+hue*.41,1.-hue*.36,1.-hue*.514);
    vec3 pointing=mix(vec3(.118,.099,.082),vec3(.296,.261,.213),age);
    base=mix(clay,pointing,smoothstep(.14,.87,detail.g))*detail.r*1.29;
  } else {
    float pigment=max(base.r,max(base.g,base.b));
    base*=mix(.885,.675,smoothstep(.18,.9,pigment));
    base*=mix(vec3(1.),detail*2.,strength);
    if(panel){
      // Keep an edge of clean enamel visible between the siding and trim.
      float chalk=smoothstep(.39,.92,pigment);
      vec3 tint=mix(vec3(.911,.954,1.006),vec3(1.,.964,.874),breed);
      base*=tint*(.93-.198*chalk+.089*(age-.5));
    }
  }
  #ifdef HOUSE_LOW
    float nearWeight=1.-smoothstep(18.,46.,distanceM);
  #else
    float nearWeight=1.-smoothstep(58.,141.,distanceM);
  #endif
  rough=target;
  if (nearWeight>.005) {
    vec3 micro=textureGrad(hRelief,vec3(tile,float(layer)),du*scale,dv*scale).rgb;
    slope+=(micro.rg*2.-1.)*normalGain*nearWeight;
    rough=clamp(target+(micro.b-.74)*.31*nearWeight,.098,.985);
  }
  if(roof || panel || code==${F.Concrete}) {
    // Large climate masks stay readable several blocks away. Map them in
    // metres, without stretching rain through the roof ridge or wall trim.
    vec2 scaleM=roof?vec2(.0385,.0627):vec2(.047,.063);
    vec2 loc=vHouseUV*scaleM+vec2(age,breed);
    vec3 mask=textureGrad(hRelief,vec3(loc,roof?9.:10.),du*scaleM,dv*scaleM).rgb;
    float patchiness=mask.r-.5, streak=mask.g-.318, variation=mask.b-.5;
    if(roof){
      float ageGain=.48+.64*age;
      float wash=clamp(.99+(.394*patchiness-.895*streak+.412*variation)*ageGain,.491,1.335);
      vec3 bitumen=mix(vec3(.818,.892,.964),vec3(1.062,.978,.854),breed);
      float dark=1.-smoothstep(.024,.295,vHouseUV.y);
      float green=smoothstep(.537,.844,mask.g)*age;
      base*=bitumen*wash*(1.-.183*dark)*(.887+.247*fract(7.27*seed));
      base*=vec3(1.)+vec3(-.072,.128,-.219)*green;
      rough=clamp(rough+.154*variation-.061*green,.567,.976);
    }else{
      float streakMask=clamp((.53+.72*age)*(.322*patchiness-.544*streak+.271*variation),-.34,.24);
      base*=1.+streakMask;
      if(masonry) {
        base*=vec3(1.)+vec3(.028,.399,.575)*variation;
        float salt=smoothstep(.526,.892,mask.g)*smoothstep(.414,.723,mask.r);
        base=mix(base,vec3(.32,.267,.228),salt*.39);
      }
    }
  }
}
`

