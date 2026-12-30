import * as THREE from 'three'
import { rng } from '../../core/math'
import { axis } from './volume'

// Small, folded pieces of paper and sheet material. Heavy objects are owned
// by physics. No per-frame CPU simulation, uploads or particle sorting here.
export function scraps(count: number) {
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([
    -.51,.05,-.28, -.47,.11,.37, -.19,-.08,-.36, -.14,-.04,.38,
     .18,-.03,-.34, .15,.02,.31, .49,.13,-.25, .52,.09,.34
  ],3))
  geometry.setIndex([0,1,2,1,3,2,2,3,4,3,5,4,4,5,6,5,7,6])
  const random = rng(0x1035)
  const seeds = new Float32Array(4*count)
  for(let i=0;i<seeds.length;i++) seeds[i]=random()
  geometry.instanceCount=count
  geometry.setAttribute('wander',new THREE.InstancedBufferAttribute(seeds,4))
  const shapes = new Float32Array(4*count)
  for(let i=0;i<shapes.length;i++) shapes[i]=random()
  geometry.setAttribute('shape',new THREE.InstancedBufferAttribute(shapes,4))
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,290,0),720)
  return geometry
}

export function litter(geometry: THREE.InstancedBufferGeometry, strike: THREE.Vector4) {
  const material = new THREE.ShaderMaterial({
    transparent:true, fog:true, depthWrite:false, side:THREE.DoubleSide,
    uniforms:{
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime:{value:0}, uSeed:{value:0}, uLean:{value:new THREE.Vector2()},
      uSun:{value:new THREE.Vector3()}, uDay:{value:1}, uStorm:{value:0}, uStrike:{value:strike},
      uHeight:{value:1}, uScale:{value:1}, uOpacity:{value:1}
    },
    vertexShader: /* glsl */`
      ${axis}
      attribute vec4 wander, shape;
      uniform float uHeight, uScale, uOpacity, uDay, uStorm;
      uniform vec4 uStrike;
      varying vec4 vPaint;
      varying vec3 vOffset;
      #include <fog_pars_vertex>
      mat2 spin(float a) {
        float c=cos(a), s=sin(a);
        return mat2(c,s,-s,c);
      }
      void main() {
        // Short, loose pieces roll out of the skirt. High-drag sheeting
        // and insulation follow the updraft to a much greater height.
        float t=fract(uTime*(.105+.103*wander.w)+wander.z+.31*uSeed);
        float a=6.283*wander.x+uSeed+t*(6.6+4.9*wander.w);
        float h=t*(.14+.86*t)*(.127+.724*wander.y*wander.y);
        h+=.023*t*sin(a*1.42+shape.w*6.283);
        float orbit=widthAt(h)*(1.08+.52*shape.w);
        orbit+=.73*exp(-7.*t)+.098*sin(2.4*a+wander.z)+.57*t*t*(1.-wander.y);
        a+=.24*sin(a*2.+shape.x*6.28);
        vec2 q=uScale*(spine(h)+vec2(cos(a),sin(a))*orbit);
        vec3 center=vec3(q.x,max(2.,h*uHeight+1.9),q.y);
        float lath=step(.83,shape.y);
        float sheet=step(.64,shape.y)-lath;
        float size=.38+shape.x*shape.x*(1.34+1.62*sheet+3.21*lath);
        vec3 p=position*vec3(size,(.92-.77*lath)*size,size*(.52+.57*shape.z-.46*lath));
        float flutter=uTime*(4.5+6.*wander.w)+shape.w*37.;
        p.y+=size*.13*(1.-lath)*sin(5.4*position.x+flutter);
        p.z+=size*position.x*position.x*(shape.w-.52)*.42;
        mat2 tumble=spin((2.+4.7*shape.z)*a+5.7*wander.z);
        p.yz=tumble*p.yz;
        p.xy=spin(flutter*.56)*p.xy;
        p.xz=spin(a*1.41)*p.xz;
        vOffset=p;
        vec3 pigment=mix(vec3(.017,.015,.013),vec3(.52,.47,.38),step(.71,shape.z));
        pigment=mix(pigment,vec3(.16,.085,.041),lath);
        pigment=mix(pigment,vec3(.29,.32,.34),sheet*shape.w);
        vec3 world=modelMatrix[3].xyz+center;
        vec3 lightDistance=world-uStrike.xyz;
        vec3 flash=uStrike.w*vec3(.86,1.31,2.07)/(1.+.000095*dot(lightDistance,lightDistance));
        vec4 mvPosition=modelViewMatrix*vec4(p+center,1.);
        float visibility=smoothstep(.00018,.001,size/max(1.,-mvPosition.z));
        visibility*=smoothstep(.02,.11,t)*(1.-smoothstep(.77,.99,t));
        vPaint=vec4(pigment*(vec3((.082+uDay)*(1.-.54*uStorm))+flash),uOpacity*visibility);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */`
      varying vec4 vPaint;
      varying vec3 vOffset;
      uniform vec3 uSun;
      #include <fog_pars_fragment>
      void main() {
        vec3 n=normalize(cross(dFdx(vOffset),dFdy(vOffset)));
        gl_FragColor=vec4(vPaint.rgb*(.49+.67*abs(dot(n,uSun))),vPaint.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  })
  material.forceSinglePass=true
  const mesh = new THREE.Mesh(geometry,material)
  mesh.name='Airborne scraps'
  return mesh
}
