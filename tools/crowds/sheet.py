"""Optional offline pose audit. Run sheet.ts from the repo with ModernGL and Pillow installed."""
import base64
import json
import sys
import moderngl
from PIL import Image

data = json.load(sys.stdin)
gl = moderngl.create_standalone_context()
prog = gl.program(vertex_shader=data['prog'], fragment_shader="""#version 330
in vec3 shade;
out vec4 outColor;
void main() {
    outColor = vec4(pow(shade / (shade+.86), vec3(.4545)), 1.);
}""")
decode = base64.b64decode
vertices = [gl.buffer(decode(v)) for v in data['vertices']]
state = gl.buffer(reserve=16)
indices = gl.buffer(decode(data['index']))
vao = gl.vertex_array(prog, [
    (vertices[0], '3f', 'position'), (vertices[1], '3f', 'normal'),
    (vertices[2], '3f', 'color'), (vertices[3], '4f', 'jointDye'),
    (state, '4f /i', 'personState')
], indices, index_element_size=2)
textures = []
for i, key in enumerate(['crowdPose', 'crowdDye']):
    tex = gl.texture((16, 130) if i == 0 else (17, 128), 4, decode(data['textures'][i]), dtype='f4')
    textures.append(tex)
    tex.use(i)
    prog[key].value = i
w, h = 258, 398
target = gl.simple_framebuffer((w*7, h*3), components=3, samples=4)
out = gl.simple_framebuffer((w*7, h*3), components=3)
target.use()
target.clear(.725, .74, .75)
gl.enable(moderngl.DEPTH_TEST | moderngl.CULL_FACE)
prog['width'].value = h/w
from struct import pack
for j, row in enumerate([[0, 0, 0, 0, 0, 1, 1], [2, 10, 18, 26, 34, 42, 52], [66, 74, 82, 90, 98, 106, 116]]):
    for i, key in enumerate(row):
        prog['yaw'].value = [0, .78, 1.57, 2.55, 3.14, .47, 1.57][i] if j == 0 else [1.57, 1.57, 1.57, 1.57, .32, 2.66, .7][i]
        gl.viewport = (w*i, h*(2-j), w, h)
        state.write(pack('4f', key, key, 0, j*8+i))
        vao.render(instances=1)
gl.copy_framebuffer(out, target)
Image.frombytes('RGB', out.size, out.read(alignment=1)).transpose(Image.Transpose.FLIP_TOP_BOTTOM).save('artifacts/crowds/poses.png')
