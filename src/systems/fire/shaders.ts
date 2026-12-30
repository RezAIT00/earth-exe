// A shallow cap tests against nearby geometry. The fragment shader integrates
// light inside it. Instance data stays in the original four vec4s.
export const puffVertex = /* glsl */ `
#include <fog_pars_vertex>
attribute vec4 centerRadius;
attribute vec4 appearance; // half-height, roll, opacity, type
attribute vec4 evolution;  // heat, flipbook frame, flow time, seed
attribute vec4 medium;     // sun visibility, nearby flame, shear, ground
uniform vec3 sun;
varying vec2 local;
varying vec4 state;
varying vec4 motion;
varying vec3 lighting;
varying vec4 scatter;
#ifdef FIRE_VOLUME
    varying vec3 parcel;
    varying vec3 sight;
#endif
void main() {
    float w = centerRadius.w, h = appearance.x;
    float s = sin(appearance.y), c = cos(appearance.y);
    mat2 basis = mat2(c,s,-s,c);
    vec2 plane = basis * (position.xy * vec2(w,h));
    vec4 mvPosition = modelViewMatrix * vec4(centerRadius.xyz,1.);
    float projected = w * projectionMatrix[1][1] / max(.1,-mvPosition.z);
    float bulge = position.z * min(w,h);
    #ifdef FIRE_VOLUME
        // Orient the turbulent interior in world space. Turning around a
        // parcel samples a different chord, even with the clock stopped.
        sight = normalize(-mvPosition.xyz)*mat3(viewMatrix);
        vec2 uv = position.xy;
        uv.y *= appearance.w == 2. ? .59 : 1.;
        parcel = vec3(basis*uv,0.)*mat3(viewMatrix);
    #endif
    mvPosition.xyz += vec3(plane,bulge);
    gl_Position = projectionMatrix * mvPosition;
    local = position.xy;
    motion = evolution;
    float worldY = centerRadius.y-medium.w + dot(viewMatrix[1].xyz, vec3(plane,bulge));
    state = vec4(appearance.zw, worldY, 1./max(.12,min(w,h)*.21));
    vec3 key = mat3(viewMatrix)*sun;
    lighting = vec3(dot(plane,key.xy)/max(w,h), dot(viewMatrix[1].xy,plane)/max(w,h), key.z);
    scatter = vec4(medium.xyz,smoothstep(.036,.156,projected));
    #include <fog_vertex>
}
`

export const puffFragment = /* glsl */ `
#include <fog_pars_fragment>
uniform sampler2D atlas;
uniform sampler2D turbulence;
uniform float daylight;
uniform float storm;
uniform bool baked;
varying vec2 local;
varying vec4 state;
varying vec4 motion;
varying vec3 lighting;
varying vec4 scatter;
#ifdef FIRE_VOLUME
    uniform highp sampler3D eddies;
    varying vec3 parcel;
    varying vec3 sight;
#endif

// Approximate a luminous soot spectrum in linear radiance. Cold smoke emits
// nothing. Blue only catches up in the very short, hottest part of the burn.
vec3 incandescent(float temperature) {
    float t = clamp((temperature-.46)*.83, 0., 1.);
    float t2 = t*t;
    float t4 = t2*t2;
    return vec3(.76,.024,.001)*t2 + vec3(6.9,.81,.012)*t4
         + vec3(2.9,2.35,.44)*t4*t4
         + vec3(2.32,2.74,1.92)*smoothstep(1.57,2.12,temperature);
}

// The atlas contains integrated opacity, sky visibility and combustion
// potential. Interpolate the last two weighted by participating material.
// Empty texels cannot cool or darken a newly uncovered edge.
vec3 column(vec2 q, float frame) {
    vec2 uv = clamp(.5 + q*.5, .019, .981);
    float index = floor(frame);
    vec2 tile = vec2(mod(index,8.),floor(index*.125));
    vec2 st = (tile+uv)*vec2(.125,1./6.);
    vec3 a = texture2D(atlas,st,-.56).rgb;
    vec3 b = texture2D(atlas,st+vec2(.125,0.),-.56).rgb;
    float f = fract(frame);
    float depth = mix(a.r,b.r,f);
    vec2 field = mix(a.gb,b.gb,b.r*f/max(depth,.001));
    return vec3(depth,field);
}

// Two solutions to radiative transfer over finite segments in series.
// nearGas absorbs the obscured part of farGas before we composite the
// particle over the next column. Return straight RGB for the direct path.
vec4 integrate(vec3 farGas, vec3 nearGas, vec2 opticalDepth) {
    vec2 trans = exp2(-opticalDepth);
    float rear = trans.x*(1.-trans.y);
    float opacity = 1.-trans.x+rear;
    return vec4(mix(nearGas,farGas,rear/max(.0001,opacity)),opacity);
}

vec4 ember(vec2 p) {
    // The upper end leads the velocity-aligned sweep. Narrow the cooling
    // tail as it falls behind. Preserve the integrated width at a distance.
    float seed = motion.w;
    float y = p.y + .13;
    float shape = .098 + .098*seed;
    float axis = p.x + (seed-.5)*y*.17;
    float width = shape * (.75+.36*y);
    float d = abs(axis) - width*(1.-smoothstep(.34,.84,abs(y)));
    float aa = clamp(fwidth(axis),.025,.93);
    float core = (1. - smoothstep(-aa,aa,d))*min(1.,2.6*width/aa);
    float tail = smoothstep(-.93,.26,p.y)*(1.-smoothstep(.31,.74,p.y));
    float heat = motion.x*(.73+.48*tail);
    return vec4(incandescent(heat),core*tail*smoothstep(.37,.83,motion.x));
}

vec4 gas(vec2 p, float r2) {
    bool dust = state.y > .5 && state.y < 1.5;
    bool flame = state.y > 1.5 && state.y < 2.5;
    bool strand = state.y > 3.5;
    float heat = motion.x, seed = motion.w, t = motion.z;
    vec2 shift = vec2(seed,fract(seed*47.));
    p.x -= scatter.z * (flame ? .61 : .30) * p.y;
    p.x *= fract(seed*7.1)<.5 ? -1. : 1.;
    vec2 curlUV = p*vec2(.43,flame ? .28 : .43);
    vec4 curl = texture2D(turbulence,curlUV+shift+vec2(.03,-.087)*t)-.5;
    vec2 q = p + curl.rg*vec2(.49,.38);
    vec2 drift = vec2(.031,-.19)*t;
    vec4 small = texture2D(turbulence,q*vec2(1.32,flame ? .59 : 1.18)+drift-shift,-.45)-.5;
    q += small.rg*.096;
    vec4 skin = vec4(curl.ba,small.ba), core = vec4(small.gb,curl.gr);
    vec4 grit = small.abgr*.66;
    #ifdef FIRE_VOLUME
        if (scatter.w > 0.) {
            // Sample near and far gas through the moving outer vortex.
            // The column's axis rises faster than its edges. Shear displaced
            // fluid with height and roll it outward above the centre.
            vec3 coord = parcel;
            float radius = dot(coord.xz,coord.xz);
            coord.xz *= 1. - .33*coord.y;
            coord.y += .44*radius;
            coord = .47*coord + vec3(shift.x,shift.y,seed*6.);
            coord.y -= t*(flame ? .111 : .082);
            vec3 chord = sight * (.17-.12*r2);
            vec4 eddy = texture(eddies,coord-chord*.44)-.5;
            // A cold column needs only its integrated shading. Resolve a
            // separate, faster surface for sufficiently large, burning gas.
            float activeFront = scatter.w*smoothstep(.46,1.04,heat);
            vec4 surface = small;
            if (activeFront > 0.) {
                surface = mix(small,texture(eddies,coord*2.27+chord+.26*curl.rgb)-.5,activeFront);
            }
            skin = mix(skin,vec4(eddy.xy,surface.zw),scatter.w);
            core = mix(core,vec4(eddy.zw,small.y,curl.w),scatter.w);
            q += (.21*eddy.xy+.075*surface.xy)*scatter.w;
        }
    #endif
    #ifdef FIRE_DETAIL
        if (scatter.w > 0.) {
            // Limit the UV warp and bias the mip level on the fine scales.
            // A steep fold otherwise filters out its own detail.
            vec2 st = (q*.71+p*.29)*vec2(3.4,flame ? 1.61 : 3.07) + shift.yx + drift*2.37;
            vec4 ripples = texture2D(turbulence,st,-.94)-.5;
            float detail = scatter.w*smoothstep(.18,.82,heat);
            if (detail > 0.) {
                vec2 threads = (p+.19*curl.rg+.053*small.xy+.019*ripples.rg)
                             * vec2(8.7,flame ? 4.48 : 7.93) + drift*5.15;
                grit = mix(grit,texture2D(turbulence,threads,-.9)-.5,detail);
            }
            q += (.054*ripples.rg+.022*grit.rg)*scatter.w;
            skin.zw += .87*ripples.ba*scatter.w;
            core.zw += .62*ripples.gr*scatter.w;
        }
    #endif
    vec3 media = column(q,motion.y);
    if (!baked) {
        float d = 1. - dot(q,q) + .72*curl.b + .31*small.r;
        media = vec3(smoothstep(.1,.91,d),.45+.34*q.y+curl.g,.43+curl.r);
    }

    if (media.r < .005) discard;
    float fuzz = .52*small.a+.56*skin.w+.31*core.z+.74*grit.b;
    float erosion = .41*curl.b+.49*skin.x+.36*small.g+.38*fuzz;
    float density = max(0.,media.r + erosion*(1.-.58*media.r));
    density *= smoothstep(.005,.21,media.r);
    if (strand) density *= .78*smoothstep(-.25,.21,erosion+.36*small.a+.04);
    float path = -log2(max(.029,1.-.975*density));

    // Directional light scattered at the first optically thick surface.
    // The sky channel comes from tracing through the baked billow. Combine
    // with the CPU shadow to account for other parcels between it and the sun.
    float daylightSide = clamp(.49+.72*lighting.x+.21*lighting.z+.26*lighting.y,.08,1.2);
    float open = clamp(media.g+.36*skin.y+.19*small.r+.23*fuzz,.0,1.);
    float rim = (1.-media.r)*(.38-.29*lighting.z);
    float illumination = (open*daylightSide + rim)*scatter.x;
    float dusk = smoothstep(.1,.53,daylight)*(1.-smoothstep(.58,.94,daylight));
    vec3 ambient = mix(vec3(.003,.004,.006),vec3(.024,.026,.031),daylight);
    vec3 light = mix(vec3(.009,.013,.022),vec3(.188,.171,.154),daylight);
    light *= mix(vec3(1.),vec3(1.36,.76,.42),dusk);
    light *= mix(vec3(1.),vec3(.29,.39,.58),storm);
    float underside = clamp(.43-.79*lighting.y,0.,1.);
    float reflected = scatter.y*(.09+underside)*max(.04,.42+.65*core.x+.39*fuzz+.28*media.b);
    vec3 bounce = vec3(.184,.047,.009)*reflected;

    if (dust) {
        vec3 dustLight = ambient*vec3(3.3,2.95,2.48) + light*vec3(2.89,2.65,2.39)*illumination;
        float optical = path * (.44+.19*seed);
        return vec4(dustLight*(.84+.27*seed+.17*fuzz)+bounce,1.-exp2(-optical));
    }
    vec3 soot = ambient*(.19+.28*scatter.x+.42*open) + light*illumination;
    soot *= .62+.61*seed;
    soot += bounce;
    vec2 depth = path * vec2(.48,.46);
    if (heat < .24) return flame ? vec4(0.) : vec4(soot,1.-exp2(-depth.x-depth.y));

    // The steepest temperature gradient lies across the corrugated interface
    // between entrained air and fuel. Split the visible reaction sheet into
    // narrow bright folds and deeper, partially extinguished openings.
    float fuel = (media.b-.45)*.80 + .28*curl.g + .28*small.b;
    float mixFront = .39*skin.x+.55*skin.z+.38*skin.w+.29*small.a+.33*grit.g;
    float mixBack = .58*core.x+.44*core.z+.26*core.w+.36*small.g+.27*grit.r;
    float front = 1.-smoothstep(.005,.15,abs(mixFront+.21*fuel+.19*grit.a));
    float back = 1.-smoothstep(.012,.20,abs(mixBack-.28*fuel));
    vec2 folds = vec2(front,back);
    vec2 mixture = vec2(mixFront,mixBack);
    vec2 temp;
    if (flame) {
        // Rising jets tear into slivers. The base can have a hollow pocket
        // of unburnt fuel, and the tips cool away to transparency.
        float stream = .61*curl.x+.48*skin.y+.63*small.b+.37*fuzz;
        float reach = smoothstep(-.32,.21,stream+.19-.30*q.y-.36*abs(q.x));
        depth *= (.032+.63*reach)*smoothstep(-.91,-.19,p.y+.52*erosion);
        temp = heat*(.685+.61*fuel+.48*mixture+.142*folds-.026*q.y);
        depth *= smoothstep(vec2(.79),vec2(1.34),temp+.38*mixture);
        soot = vec3(0.);
    } else {
        // A cold crust absorbs the interior. Combustion perforates the crust
        // while a fresh burst still has hot gas behind it.
        float supply = .65 + fuel + .35*curl.b - .092*lighting.y;
        temp = heat*(supply+vec2(-.036,.16)+.64*mixture+.143*folds);
        float vents = smoothstep(.74,1.36,temp.x+.23*mixBack);
        depth.x *= 1.06-.47*vents;
    }
    // Hot streaks appear where a fold of fresh air first hits the fuel.
    // Gate on both heat and mixing so the cooling column goes completely dark.
    temp += .215 * smoothstep(vec2(1.03),vec2(1.56),temp)
          * smoothstep(vec2(-.13),vec2(.38),mixture+grit.ba);
    vec3 outer = soot + incandescent(temp.x)*clamp(.84+.91*fuzz,.35,1.34);
    vec3 inner = soot + incandescent(temp.y);
    return integrate(inner,outer,depth);
}

void main() {
    float r2 = dot(local,local);
    float mask = state.x * (1.-smoothstep(.59,1.,r2));
    mask *= smoothstep(-.18,.91,state.z*state.w);
    if (mask < .002) discard;
    vec4 sampleGas = state.y > 2.5 && state.y < 3.5 ? ember(local) : gas(local,r2);
    float alpha = sampleGas.a*mask;
    if (alpha < .002) discard;
    gl_FragColor = vec4(sampleGas.rgb,min(alpha,1.));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
}
`

// The leading edge is the intersection of a decelerating shock with the
// surface. A broad rolling skirt of disturbed dust follows the thinner crest.
export const frontVertex = /* glsl */ `
#include <fog_pars_vertex>
attribute vec4 centerRadius;
attribute vec4 profile; // width, opacity, seed, water
varying vec4 band;
varying vec2 flowUV;
void main() {
    vec2 dir = position.xz;
    float u = position.y;
    float phase = profile.z;
    float ripple = sin(13.*dir.x+phase)*sin(9.*dir.y-phase)
                 + .45*cos(34.*dir.x-3.*phase)*cos(29.*dir.y);
    float w = profile.x;
    float radius = centerRadius.w - w*(u+.032*ripple*(1.+u*3.));
    float h = w*(.081+.037*ripple)*sin(3.14159265*pow(u,.57));
    vec3 pos = centerRadius.xyz + vec3(dir.x*radius,h,dir.y*radius);
    vec4 mvPosition = modelViewMatrix*vec4(pos,1.);
    gl_Position = projectionMatrix*mvPosition;
    band = vec4(u, profile.yw, ripple);
    band.y *= smoothstep(.3,.7+.39*w,-mvPosition.z);
    flowUV = dir*(3.2+.9*u) + phase + pos.xz*.006;
    #include <fog_vertex>
}
`

export const frontFragment = /* glsl */ `
#include <fog_pars_fragment>
uniform sampler2D turbulence;
uniform float daylight;
varying vec4 band;
varying vec2 flowUV;
void main() {
    vec4 n = texture2D(turbulence,flowUV)-.5;
    vec4 fine = texture2D(turbulence,flowUV*3.72+n.rg*.38)-.5;
    float v = fine.b;
    float u = band.x;
    float d = u-.121+.11*n.x+.055*v;
    float crest = exp2(-d*d*420.);
    float roll = u+.18*n.a+.09*fine.g;
    float skirt = smoothstep(.06,.36,roll)*(1.-smoothstep(.34,.93,roll));
    float breakup = smoothstep(-.39,.43,n.y+.83*v+.56*fine.a+.16*band.w);
    float optical = (.085+.91*breakup)*(.78*crest+.92*skirt);
    float edge = smoothstep(0.,.078,u)*(1.-smoothstep(.78,1.,u));
    float alpha = band.y*edge*(1.-exp2(-optical));
    vec3 tint = mix(vec3(.32,.259,.196),vec3(.62,.68,.73),max(crest,band.z));
    gl_FragColor = vec4(tint*(.066+.94*daylight)*(1.+.54*n.b+.31*v),alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
}
`
