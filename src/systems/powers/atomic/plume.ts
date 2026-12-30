import { medium } from './volume'

const convection = /* glsl */ `
uniform float capRadius, lift, spread, dispersal, opacity, samples;
uniform vec2 drift, roll;

float merge(float a, float b, float k) {
  float h = max(0.,k-abs(a-b));
  return max(a,b)+.25*h*h/k;
}

// Coordinates in units of the growing cap radius. The centreline bends
// downwind at altitude while the foot remains fixed on the ground.
vec3 relative(vec3 p) {
  float h = clamp(p.y/lift,0.,1.);
  p.xz -= drift*h*h*(2.-h);
  p.y -= lift;
  return p;
}
float shape(vec3 q, float stem) {
  float r = length(q.xz);
  float bulb = .935 - length(vec2(r,q.y*1.09));
  float dome = .787 - length(vec2(r,(q.y-.116)*1.53));
  float curl = .337 - length(vec2(r-.654,(q.y+.024)*1.04));
  float cap = mix(bulb,merge(dome,curl,.151),spread);
  float h = clamp(1.+q.y/lift,0.,1.);
  float foot = .211*exp(-8.6*h);
  float throat = .211 + .288*smoothstep(.41,1.,h) + foot;
  float shaft = throat - r - max(0.,q.y+.25)*1.52;
  return merge(cap,shaft-.045*(1.-spread),.116+.099*stem);
}

// Backtrace the rolling outside of the cap, upward through the middle and
// downward at its lip. The rising stem stretches the same cells vertically.
vec3 advect(vec3 q) {
  float r = length(q.xz);
  vec2 pair = vec2(r-.63,q.y+.026);
  vec2 arc = mat2(roll.x,roll.y,-roll.y,roll.x)*pair - pair;
  float turning = spread*smoothstep(.22,.713,r)*smoothstep(-1.57,-.30,q.y)*clearEdge(.086,.65,q.y);
  vec3 u = q;
  u.xz *= 1. + turning*arc.x/max(.10,r);
  u.y += turning*arc.y - .040*clockFlow*(1.-turning);
  vec3 draw = vec3(q.x*1.19, q.y*.71-.076*clockFlow, q.z*1.19);
  return mix(u,draw,smoothstep(.48,1.44,-q.y)) * .593 + vec3(seed,.7*seed,.311*seed);
}

`

// Sample the small eddies once at the integrated surface rather than repeating
// the entire ray march per pixel. Sharing the plume's rotating coordinates
// anchors small wisps to the moving cap as the camera orbits.
export const plumeSurface=/* glsl */`
uniform highp sampler3D flow;
uniform vec3 origin;
uniform float clockFlow,seed;
float clearEdge(float a,float b,float x){return 1.-smoothstep(a,b,x);}
${convection}
vec4 resolveDetail(vec4 air,vec3 world,vec2 uv) {
  vec3 p=relative((world-origin)/capRadius);
  vec3 coords=advect(p);
  vec4 swirl=textureLod(flow,coords*5.02+vec3(.07,-.056,-.01)*clockFlow,0.)-.5;
  vec4 grains=textureLod(flow,coords*16.73+swirl.xyz*.18+vec3(.04,-.092,.037)*clockFlow,0.)-.5;
  float micro=clamp(.38*swirl.y+.82*grains.x+.31*grains.z,-.48,.48);
  float heat=smoothstep(.08,1.,air.r-air.b);
  float gain=clamp(1.+micro*(.48+.68*heat),.48,1.63);
  air.rgb*=vec3(gain,mix(gain,gain*gain,.53*heat),mix(gain,gain*gain,.78*heat));
  float w=air.a*(1.-air.a);
  air.a=clamp(air.a+micro*w*1.78,0.,1.);
  return air;
}
`

export const plume = medium + convection + /* glsl */ `
// Match the hot seams to the boundary between overturning smoke and fresh
// gas. Surface soot cools before either the undercut or the ascending core.
vec3 combustion(float temperature) {
  float t = max(temperature,0.);
  float t2 = t*t, t4 = t2*t2;
  return vec3(6.75*t2,2.74*t4,.062*t2 + .91*t4*t4);
}

void main() {
  clipCell();
  vec3 d = normalize(sight), o = eye/capRadius;
  float bound = 1.46 + length(drift);
  vec2 band = span(o,d,bound,lift+1.36);
  if (band.y<=band.x) discard;
  float baseStep = min(2.82,band.y-band.x)/samples;
  float t = band.x + baseStep*(.35+.3*dither());
  float glow = clearEdge(.05,1.37,age);
  float fuel = clearEdge(1.6,9.55,age);
  float core = clearEdge(2.,11.2,age);
  float densityScale = mix(33.,8.,dispersal);
  float collar = smoothstep(1.95,3.16,age)*clearEdge(4.65,7.21,age);
  daylight(d);
  for (int i=0; i<MAX_SAMPLES; ++i) {
    if (t>=band.y || alpha>.993) break;
    vec3 p = o+t*d;
    vec3 q = relative(p);
    float stem = spread*clearEdge(-.78,-.22,q.y);
    float sdf = shape(q,stem);
    // Cross clear space quickly, keeping short steps in the narrow stem.
    float stride = baseStep*(1.-.32*stem);
    // Vapour condenses briefly where the updraft entrains cooler air.
    float rim = length(q.xz);
    float level = q.y + .491*lift - .097*rim;
    if (collar>.001 && rim<1.16 && abs(level)<.18) {
      vec3 uvRing = vec3(q.xz*1.58,level*3.16+.027*clockFlow)+seed;
      vec4 film = field(uvRing);
      vec4 veil = field(uvRing*3.07 + .27*film.xyz);
      float r = rim - (.31+.51*smoothstep(1.9,6.,age));
      float veilHeight = level - .147*film.y - .064*veil.z;
      float layer = clearEdge(.0,.113,abs(veilHeight))*clearEdge(.0,.289,abs(r+.235*film.a+.157*veil.z));
      float path = layer*smoothstep(-.08,.287,film.a+.69*veil.x+.499*film.z);
      vec3 humid = fillLight*1.98+keyLight*max(.0,.372+.72*film.a);
      humid += vec3(.29,.152,.085)*fuel*heatGain;
      absorb(humid,collar*path*stride*3.6,t);
    }
    if (sdf<-.32) {
      float clearStep = (-sdf-.24)*.70;
      if (collar>.001) clearStep = min(clearStep,max(0.,abs(level)-.15));
      t += max(stride,clearStep);
      continue;
    }

    vec3 uv = advect(q);
    vec4 eddy = field(uv);
    vec3 folds = uv*2.64 + eddy.xyz*.192 + vec3(.024,-.032,.018)*clockFlow;
    vec4 billow = field(folds);
    float fine = 0.;
    vec3 sheets = folds*2.73 + billow.zxy*.153 + vec3(.06,.027,-.053)*clockFlow;
    #ifdef SMALL
      if (quality>.25) fine = .106*field(sheets).a;
    #else
      vec4 curl = field(sheets);
      fine = .10*curl.a + .063*curl.x;
      if (quality>.72) fine += .045*smoothstep(.72,.9,quality)*field(sheets*3.28+curl.yzx*.178).a;
    #endif
    float roughness = 1.-.32*stem;
    float lobe = .428*eddy.a+.16*eddy.y+.236*billow.a+.081*billow.z+fine;
    float edge = sdf + roughness*lobe;
    float fracture = dispersal*(.241-.45*eddy.x-.48*billow.y);
    float depth = edge-fracture;
    float rho = smoothstep(-.026,.072,depth);
    float wisps = smoothstep(-.129,.064,depth+.16*billow.y)*(.014+.13*dispersal);
    float matter = rho + wisps + .106*glow*smoothstep(-.31,-.04,edge);
    if (matter>.001) {
      // A short sample picks out the self-shadow of the nearest fold. The
      // longer one captures sunlight blocked by the overhanging crown.
      vec3 sunward = relative(p+sun*.084);
      vec3 probe = advect(sunward);
      vec4 shadeTap = field(probe);
      float nearDepth = shape(sunward,stem) + (.428*shadeTap.a+.16*shadeTap.y)*roughness;
      #ifndef SMALL
        vec4 shadeTapFold = field(probe*2.64 + shadeTap.xyz*.192 + vec3(.024,-.032,.018)*clockFlow);
        nearDepth += roughness*(.236*shadeTapFold.a+.081*shadeTapFold.z);
      #endif
      float farDepth = shape(relative(p+sun*.343),stem);
      float opening = clamp(.49+4.1*(edge-nearDepth),.0,1.);
      float trans = exp2(-10.*max(0.,nearDepth-.53*fracture+.04)-7.*max(0.,farDepth));
      float alt = smoothstep(-.52,.68,q.y);
      float shade = .19 + .32*alt + .12*stem;
      float textureLight = max(.23,.61+.64*eddy.a+.53*billow.x+fine*2.);
      vec3 smoke = fillLight*(shade+.28*opening)*(.19+.49*trans)
                 + keyLight*(.012+.542*trans*opening);
      smoke *= textureLight*mix(vec3(.88,.78,.693),vec3(.99,.941,.862),alt);

      float inward = clearEdge(.23,1.,length(q.xz));
      float under = clearEdge(-.29,.25,q.y);
      float injection = (.56*inward+.44*under)*(1.-.42*stem);
      float cracks = .76*eddy.z+.68*billow.y-.48*eddy.a-.48*billow.a-3.6*fine;
      float temp = .415*glow + fuel*(.256+.55*injection-.618*alt-.374*stem)
                 + (.25+.75*fuel)*cracks + .537*min(.28,depth) - .405*(1.-core);
      temp *= .51+.49*smoothstep(-.195,.012,edge);
      vec3 light = combustion(min(1.24,temp)) + vec3(.087,.018,.002)*core*sq(injection);
      vec3 rgb = smoke + light*heatGain;
      absorb(rgb,matter*densityScale*stride,t);
    }
    t += stride;
  }
  float outside = smoothstep(.04,.91,length(o.xz)+max(0.,o.y-lift));
  resolveVolume(d,capRadius,opacity*mix(.58,1.,outside));
}
`
