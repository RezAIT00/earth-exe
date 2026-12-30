import { medium } from './volume'

// Two halves, composited on either side of the stem. This keeps the back of
// the wave from drawing across the fireball in shallow, street-level views.
export const surge = medium + /* glsl */ `
uniform vec2 breeze;
uniform float reach, front, shell, dust, height, farSide, water;

void main() {
  clipCell();
  vec3 d = normalize(sight);
  vec3 o = eye/reach;
  float width = min(.193,.51*front);
  float wall = front - .59*width;
  float travel = front + .024 + length(breeze);
  vec2 band = span(o,d,travel,height);
  float splitAt = -dot(o.xz,d.xz)/max(dot(d.xz,d.xz),1.e-8);
  if (farSide>.5) band.x = max(band.x,splitAt);
  else band.y = min(band.y,splitAt);
  if (band.y<=band.x) discard;
  daylight(d);

  // A shallow, compressed sheet of vapour curves back above the advancing
  // ground contact. Integrate the thin rim analytically, even at low detail.
  vec3 squeeze = vec3(1.,1.78,1.);
  vec3 u = d*squeeze, v = o*squeeze;
  float k = dot(u,u), b = dot(v,u);
  float disc = b*b-k*(dot(v,v)-front*front);
  float rim = (-b + (farSide>.5 ? 1. : -1.)*sqrt(max(.0,disc)))/k;
  float fogBank = 0.;
  vec3 air = vec3(0.);
  if (disc>0. && rim>0. && shell>.001) {
    vec3 at = o+d*rim;
    float h = at.y/height;
    vec4 eddy = field(at*3.68+seed);
    float mask = smoothstep(0.,.08,disc/max(.001,front*front));
    float slant = sqrt(k)*front/(.25*front+sqrt(disc));
    fogBank = shell*(.099+.32*eddy.x+.22*eddy.a)*slant*mask
        * clearEdge(.10,.81,h-.197*eddy.y)*smoothstep(-.007,.007,h);
    air = fillLight*2.74 + keyLight*.96 + vec3(.116,.138,.164);
    air += vec3(1.62,.787,.326)*heatGain*clearEdge(.0,1.85,age);
    if (farSide<.5) absorb(air,max(0.,fogBank),rim);
  }

  // Dust continues to shear and drift after the pressure front has passed.
  float count = mix(6.,17.,quality);
  float ds = (band.y-band.x)/count;
  float jitter = .32+.36*dither();
  float furnace = exp(-age*.88)*heatGain;
  for (int i=0; i<17; ++i) {
    if (float(i)>=count || alpha>.979) break;
    float fraction = min(1.,count-float(i));
    float t = band.x + ds*(float(i) + fraction*jitter);
    vec3 p = o + t*d;
    float h = p.y/height;
    vec2 xz = p.xz-breeze*(.28+.71*h);
    float r = length(xz);
    vec2 dir = xz/max(.001,r);
    float back = (front-r)/width;
    if (back < -.075 || h>.96) continue;
    // Keep the larger puffs coherent in the moving frame. Vertical roll
    // pulls finer material over the top and spills it into the wake.
    vec2 flowXZ = xz-.305*wall*dir*smoothstep(.0,wall,r);
    vec3 uv = vec3(flowXZ*2.89,p.y*4.07-.065*clockFlow) + seed;
    vec4 lobe = field(uv + .08*h*dir.xyy*smoothstep(.0,.26,r));
    vec4 curl = field(uv*3.65 + .44*lobe.xyz + vec3(dir*.19*h,-.11*clockFlow));
    float flake = 0.;
    #ifndef SMALL
      if (quality>.65) flake = .093*field(uv*11.73+.34*curl.xyz).a;
    #endif
    float noise = .57*lobe.a+.49*lobe.x+.39*curl.a+.258*curl.y+1.4*flake;
    float bank = .294 - length(vec2(.69*(back-.71)-.29*h-.38*lobe.z,h-.097)) + noise;
    float surface = smoothstep(-.113,.126,bank)*clearEdge(.71,.972,h);
    float traces = .28*clearEdge(.02,.25,h-.56*noise)*clearEdge(.53,2.14,back);
    float foot = clearEdge(.1,.42,r)*(.74+.47*lobe.z);
    float streak = field(vec3(dir*3.27,r*1.2-.07*clockFlow)).x;
    foot += .12*clearEdge(.34,.67,r) + (.18+.56*streak)*smoothstep(.32,.78,r);
    float wake = smoothstep(-.028,.16,.071+foot+noise*.87-h) * clearEdge(.12,.76,h);
    float cover = smoothstep(.0,.215,back+.46*noise);
    float rho = (surface+traces+.48*wake)*cover;
    float sh = exp2(-4.7*max(0.,bank+.03));
    float facing = .51+.41*dot(sun.xz,dir);
    float scatter = .45+.96*noise+.67*h+.37*curl.x;
    vec3 soil = mix(vec3(.68,.556,.459),vec3(.86,.92,.98),water);
    vec3 color = soil*(fillLight*(1.+.45*facing)+keyLight*(.062+sh*(.17+.61*facing)));
    color *= max(.12,scatter)*(.21+.79*smoothstep(0.,.31,h));
    color += vec3(2.1,.558,.104)*furnace*(.076+.47*sh)*clearEdge(.11,1.06,r);
    // Fade in the last tap continuously as the camera approaches.
    absorb(color,rho*ds*4.1/height*fraction,t);
  }
  if (farSide>.5) absorb(air,max(0.,fogBank),rim);
  float nearEye = smoothstep(.012,.13,abs(length(o.xz)-wall)+o.y);
  resolveVolume(d,reach,dust*mix(.55,1.,nearEye));
}
`
