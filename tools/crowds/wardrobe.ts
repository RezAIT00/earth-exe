import { spawnSync } from 'node:child_process'
import { DataTexture, MeshStandardMaterial } from 'three'
import { cast, skinMaterial } from '../../src/systems/crowds/actors'

// Run the actual shader injections in standalone OpenGL without a browser.
const shader = {
  uniforms:{},
  vertexShader:`
in vec3 position, normal;
in vec2 uv;
out vec3 direct;
out vec2 coord;
uniform float yaw, stretch;
void main() {
  vec3 objectNormal=normal, transformed=position;
  #include <beginnormal_vertex>
  #include <begin_vertex>
  mat2 rot=mat2(cos(yaw),-sin(yaw),sin(yaw),cos(yaw));
  transformed.xz = rot*transformed.xz;
  objectNormal.xz = rot*objectNormal.xz;
  float light=max(0., dot(normalize(objectNormal), normalize(vec3(-.56,.52,.65))));
  direct=vec3(light*1.14+.39+objectNormal.y*.14);
  coord = uv;
  gl_Position = vec4(transformed.x*stretch, transformed.y-.9, -transformed.z*.6, 1.);
}`,
  fragmentShader:`
in vec3 direct;
in vec2 coord;
out vec4 result;
uniform sampler2D cloth;
void main(){
 vec4 diffuseColor = vec4(pow(texture(cloth,coord).rgb,vec3(2.2)),1.);
 #include <map_fragment>
 vec3 rgb = diffuseColor.rgb*direct;
 result=vec4(pow(rgb/(rgb+.86),vec3(.4545)),1.);
}`,
}
const material = new MeshStandardMaterial()
skinMaterial(material,new DataTexture(),0)
material.onBeforeCompile(shader as never,null as never)
const gl = (s:string, qualifier:string) => '#version 330\n'+s.replaceAll('varying ',qualifier+' ').replaceAll('attribute ','in ').replace(/#include <[^>]+>/g,'')
const task = { vs:gl(shader.vertexShader,'out'), fs:gl(shader.fragmentShader,'in'), cast }
const proc=spawnSync('python',['tools/crowds/wardrobe.py'],{input:JSON.stringify(task),encoding:'utf8'})
if(proc.error) throw proc.error
if(proc.status) throw Error(proc.stderr)
console.log(proc.stdout)
