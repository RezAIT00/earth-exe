import { Group, MeshStandardMaterial } from 'three'
import { spawnSync } from 'node:child_process'
import type { Context } from '../../src/core/types'
import { crowdRenderer } from '../../src/systems/crowds/render'
import type { Residents } from '../../src/systems/crowds/people'

// Exercise the shipping shader injection, attributes and clip textures on a
// standalone GL context. This diagnostic uses simple key and fill lighting.
const root = new Group()
const view = crowdRenderer({ root, tier: 'high' } as Context, { people: [] } as unknown as Residents)
const obj = root.children[0].children[0] as any
const shader: any = {
  uniforms: {},
  vertexShader: `
in vec3 position, normal, color;
out vec3 shade;
uniform float yaw, width;
void main() {
  vec4 vColor = vec4(color, 1.);
  vec3 objectNormal = normal;
  vec3 transformed = position;
  #include <color_vertex>
  #include <beginnormal_vertex>
  #include <begin_vertex>
  mat2 rot = mat2(cos(yaw), -sin(yaw), sin(yaw), cos(yaw));
  transformed.xz = rot * transformed.xz;
  objectNormal.xz = rot * objectNormal.xz;
  vec3 N = normalize(objectNormal);
  float light = max(0., dot(N,normalize(vec3(-.56,.52,.65))));
  shade = vColor.rgb * (light * 1.14 + .31 + N.y * .19);
  gl_Position = vec4(transformed.x * width, transformed.y - .884, -transformed.z * .6, 1.);
}
` }
;(obj.material as MeshStandardMaterial).onBeforeCompile(shader, null as any)
const prog = '#version 330\n' + shader.vertexShader.replace(/attribute vec4/g, 'in vec4').replace(/#include <[^>]+>/g, '')
function bytes(data: Float32Array) { return Buffer.from(data.buffer).toString('base64') }
const geo = obj.geometry
const data = JSON.stringify({
  prog, vertices: ['position', 'normal', 'color', 'jointDye'].map(key => bytes(geo.attributes[key].array)),
  index: bytes(geo.index.array), textures: ['crowdPose', 'crowdDye'].map(key => bytes(shader.uniforms[key].value.image.data))
})
const result = spawnSync('python', ['tools/crowds/sheet.py'], { input: data, encoding: 'utf8' })
if (result.status) throw Error(result.stderr)
view.dispose()
