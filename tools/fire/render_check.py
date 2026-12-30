"""GL compile and standalone smoke tests. Run inspect.ts first, from project root."""
import json
import sys
from pathlib import Path

import moderngl as gl
import numpy as np
from PIL import Image

folder = Path("artifacts/fire/low" if "--low" in sys.argv else "artifacts/fire")
data = json.loads((folder / "batches.json").read_text())
ctx = gl.create_standalone_context(require=330)
size = (960, 540)
hdr = ctx.texture(size, 4, dtype="f2")
main = ctx.framebuffer([hdr])
output = ctx.simple_framebuffer(size, components=3)
caps = """
#version 330
#define USE_FOG
#define FOG_EXP2
"""
if "--low" not in sys.argv:
    caps += "#define FIRE_DETAIL\n"
vertex = caps + """
#define attribute in
#define varying out
in vec3 position;
uniform mat4 modelViewMatrix, viewMatrix, projectionMatrix;
"""
fragment = caps + """
#define varying in
#define texture2D texture
#define gl_FragColor result
out vec4 result;
vec4 linearToOutputTexel(vec4 x) {return x;}
"""
finish = ctx.program(vertex_shader="""
#version 330
void main(){
    vec2 p = vec2(gl_VertexID==1,gl_VertexID==2);
    gl_Position = vec4(4.*p-1.,0.,1.);
}
""",fragment_shader=caps + data["tone"] + """
uniform sampler2D bufferIn;
out vec4 result;
void main(){
    vec3 x = texelFetch(bufferIn,ivec2(gl_FragCoord.xy),0).rgb;
    result = sRGBTransferOETF(vec4(ACESFilmicToneMapping(x),1.));
}
""")
finish["toneMappingExposure"] = 1.
finish["bufferIn"] = 2
hdr.use(2)
resolve = ctx.vertex_array(finish, [])
field = ctx.texture((128,128),4,(folder/"flow.bin").read_bytes())
field.build_mipmaps()
field.use(0)
image = Image.open("public/fire/billows.png")
atlas = ctx.texture(image.size,3,image.transpose(Image.Transpose.FLIP_TOP_BOTTOM).tobytes())
atlas.build_mipmaps()
atlas.repeat_x = atlas.repeat_y = False
atlas.use(1)
layers = []
for i, mat in enumerate(data["materials"]):
    shader = ctx.program(vertex_shader=vertex + mat["vs"],fragment_shader=fragment + mat["fs"])
    shader["turbulence"] = 0
    shader["fogDensity"] = .00027
    shader["fogColor"] = (.49,.58,.67)
    shader["daylight"] = 1.
    if not i:
        shader["sun"] = (-.56,.52,.65)
        shader["atlas"] = 1
        shader["baked"] = True
        shader["storm"] = 0.
    base = ctx.buffer(np.array(mat["positions"],dtype="f4"))
    idx = ctx.buffer(np.array(mat["indices"],dtype="u4"))
    particles = ctx.buffer(reserve=1024*512)
    attrs = (particles, "4f 4f /i","centerRadius","profile") if i else (
        particles, "4f 4f 4f 4f /i", "centerRadius","appearance","evolution","medium")
    vao = ctx.vertex_array(shader, [(base,"3f","position"),attrs], index_buffer=idx)
    layers.append((shader,particles,vao))

for shot in data["shots"]:
    main.use()
    main.clear(.27,.31,.34,1.)
    ctx.enable_only(gl.BLEND)
    ctx.blend_func = gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA
    for i in (1,0):
        a = np.asarray(shot["buffers"][i], dtype="f4")
        if not a.size:
            continue
        shader, particles, vao = layers[i]
        for uniform, key in (("viewMatrix","view"),("modelViewMatrix","view"),("projectionMatrix","proj")):
            if uniform in shader:
                shader[uniform].write(np.array(shot[key],dtype="f4"))
        particles.write(a)
        vao.render(instances=a.size//(8 if i else 16))
    output.use()
    ctx.disable(gl.BLEND)
    resolve.render(vertices=3)
    result = Image.frombytes("RGB",size,output.read(components=3),"raw","RGB",0,-1)
    result.save(folder/(shot["name"]+".png"))
    print(shot["name"],len(shot["buffers"][0])//16,"instances")
