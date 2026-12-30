"""Offline-only bake of the fire system's scalar fields. Run from the project root.

Requires Python, ModernGL, numpy and Pillow. No source imagery. OpenGL 3.3.
R is integrated optical coverage, G is sky visibility and B is flame potential.
"""
from pathlib import Path

import moderngl as gl
import numpy as np
from PIL import Image


VERTEX = """
#version 330
void main() {
    vec2 p = vec2(gl_VertexID == 1, gl_VertexID == 2);
    gl_Position = vec4(4.*p-1.,0.,1.);
}
"""

FRAGMENT = """
#version 330
uniform sampler3D lattice;
uniform float size;
out vec3 color;

const mat3 rot = mat3(.36,.48,-.8, -.8,.60,0., .48,.64,.60);
vec3 noise3d(vec3 p) {
    vec3 k = floor(p);
    vec3 w = p-k;
    return textureLod(lattice, (k + w*w*(3.-2.*w) + .5)/128., 0.).rgb - .5;
}

float age;
int family;

// Inverse flow in a buoyant vortex ring. The core rises and rolls out
// over the lip. Advect the fine scales faster than the large lobes.
vec3 roll(vec3 p) {
    float r = length(p.xz);
    vec2 d = vec2(r-.4,p.y);
    float t = (age-.38)*2.1*exp(-2.8*dot(d,d));
    float a = cos(t), b = sin(t);
    vec2 v = mat2(a,-b,b,a)*d;
    p.xz *= 1. + (v.x-d.x)/max(.3,r);
    p.y = v.y;
    return p;
}

// The same field is sampled for occlusion with fewer octaves.
vec2 billow(vec3 p, bool detail) {
    // Each domain has a different silhouette. The last one is a transparent
    // streak of entrained soot with gaps all the way through its center.
    bool strand = family == 3;
    vec3 q = roll(p) + vec3(30.*float(family+1), -.225*age, 7.);
    vec3 u = noise3d(q*3.1);
    q += .32*u + .12*noise3d(q*6.2);
    q += .057*noise3d(rot*q*14.8);
    vec3 n = noise3d(rot*q*4.3);
    q.y -= age*.075;
    vec3 m = noise3d(q*9.2);
    float shape = length(p * (strand ? vec3(1.18,.8,1.55) : vec3(1.)));
    float f = (strand ? .29 : (family==2 ? .49 : .56)) - shape
            + dot(vec3(u.x,n.y,m.z), vec3(.44,.48,.235));
    float h = .49 + .39*u.y - .13*p.y + .60*n.z + .40*m.y;
    if (detail) {
        q = rot*q;
        vec3 a = noise3d(q*18.3);
        vec3 b = noise3d(rot*q*37.6);
        vec3 c = noise3d(q*82.7);
        f += .13*a.x + .061*b.z + .031*c.y;
        // Ridges in the mixing layer break hot pockets into filaments.
        float edge = abs(n.x + .5*m.x + .3*a.y + .14*b.z + .1*c.y);
        h += .31*a.z + .19*b.y + .1*c.x + .25*exp(-29.*edge) - .41*edge;
    }
    return vec2(smoothstep(-.155,.155,f)*(strand ? .48 : 1.),h);
}

vec2 tongue(vec3 p) {
    float side = family==4 ? 1. : -1.;
    vec3 q = vec3(p.x, p.y*.58-age*.48, p.z) + vec3(4.*side,17.,102.);
    vec3 u = noise3d(q*3.6);
    q += .34*u + .14*noise3d(rot*q*7.);
    q += .066*noise3d(q*14.);
    vec3 n = noise3d(q*7.4);
    vec3 m = noise3d(rot*q*15.5);
    vec3 a = noise3d(q*34.);
    vec3 b = noise3d(rot*q*70.);
    float r = length(p.xz*vec2(1.,1.55) + (.12+.27*(p.y+.7))*u.xz);
    float h = .115 - r - p.y*.38 + .40*u.z + .66*n.y + .26*m.x + .11*a.x + .061*b.z;
    float front = abs(h+.12*n.z+.076*a.y);
    float gas = smoothstep(-.112,.154,h)*smoothstep(-.945,-.45,p.y);
    return vec2(gas, .49 + .30*exp(-24.*front) + h*.56 - p.y*.12 + .38*u.y + .29*m.z + .22*b.y);
}

void main(){
    vec2 cell = floor(gl_FragCoord.xy/size);
    age = cell.x/7.;
    family = int(cell.y);
    vec2 uv = 2.*fract(gl_FragCoord.xy/size)-1.;
    color = vec3(0.);
    float fade = 1.-smoothstep(.79,.965,length(uv));
    if (fade <= 0.) return;
    float stride = 2./96.;
    const vec3 lightDir = vec3(-.16,.86,.48);
    for(int i=0; i<96; ++i){
        vec3 p = vec3(uv, 1.-(float(i)+.5)*stride);
        vec2 field = family>=4 ? tongue(p) : billow(p,true);
        if (field.x < .003) continue;
        float visibility = .6;
        if (family<4){
            float od = 0.;
            float stepSize = .039;
            vec3 s = p;
            for (int j=0; j<6; j++){
                s += lightDir*stepSize;
                od += billow(s,false).x*stepSize;
                stepSize *= 1.56;
            }
            visibility = exp(-od*8.);
        }
        float delta = (1.-color.r)*(1.-exp(-field.x*stride*(family>=4 ? 14. : 8.5)));
        color += delta*vec3(1.,visibility,field.y);
        if (color.r > .996) break;
    }
    color.gb /= max(.001,color.r);
    color.r *= fade;
    if (color.r < .002) color = vec3(0.);
}
"""

def main():
    ctx = gl.create_standalone_context(require=330)
    program = ctx.program(vertex_shader=VERTEX, fragment_shader=FRAGMENT)
    texture = ctx.texture3d((128,)*3, 3, np.random.default_rng(87).bytes(128**3*3))
    texture.filter = gl.LINEAR, gl.LINEAR
    texture.use(0)
    program["lattice"] = 0
    size = 192
    program["size"] = size
    target = ctx.simple_framebuffer((8*size, 6*size), components=3)
    target.use()
    vao = ctx.vertex_array(program, [])
    for row in range(6):
        ctx.viewport = 0, row*size, 8*size, size
        vao.render(vertices=3)
        ctx.finish()
    # TextureLoader flips rows when uploading. Cell zero is at UV (0,0).
    image = Image.frombytes("RGB", target.size, target.read(components=3))
    output = Path("public/fire/billows.png")
    output.parent.mkdir(parents=True, exist_ok=True)
    image.transpose(Image.Transpose.FLIP_TOP_BOTTOM).save(output, optimize=True)
    print(output, output.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
