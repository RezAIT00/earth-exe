import * as THREE from 'three'
import type { City, XZ } from '../../core/types'
import { SEA } from './surface'
import { waves } from './vertices'

// Keep the shoreline independent of the coarse reflection grid. A two-rail
// strip follows the surveyed outer edge and each island. The map clipping
// edges are open water, so no foam should be drawn there.
export function shoreGeometry(city:City, low:boolean) {
  const position:number[]=[], uv:number[]=[], index:number[]=[]
  const step=low ? 11 : 5, limit=low ? 8400 : 22000
  const bound=city.map.radius-.5
  function strip(ring:XZ[],hole:boolean) {
    if(ring.length<3)return
    let area=0
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      area+=ring[j][0]*ring[i][1]-ring[i][0]*ring[j][1]
    }
    const side=(hole ? -1 : 1)*Math.sign(area)
    if(!side)return
    let arc=0
    for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
      if(index.length>=limit*6)return
      const [x,z]=ring[j], [x1,z1]=ring[i]
      const dx=x1-x,dz=z1-z,span=Math.hypot(dx,dz)
      const mx=(x+x1)*.5,mz=(z+z1)*.5
      if(span<.1 || Math.max(Math.abs(mx),Math.abs(mz))>bound)continue
      const nx=-side*dz/span,nz=side*dx/span
      // OSM water polygons can meet along a common boundary.
      if(city.waterAt(mx-.31*nx,mz-.31*nz))continue
      const count=Math.min(limit-index.length/6,Math.ceil(span/step))
      for(let k=0;k<=count;k++) {
        const u=k/count, a=x+u*dx,b=z+u*dz, at=position.length/3
        position.push(a,0,b,a+nx*7.4,0,b+nz*7.4)
        uv.push(arc+u*span,0,arc+u*span,7.4)
        if(k) index.push(at-2,at-1,at,at,at-1,at+1)
      }
      arc+=span
    }
  }
  for(const area of city.map.areas)if(area.kind==='water'){
    strip(area.outline,false)
    for(const h of area.holes??[])strip(h,true)
  }
  if(!index.length)return
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(position,3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  g.setIndex(index)
  return g
}

const vertexShader=waves+/* glsl */`
  #include <fog_pars_vertex>
  varying vec2 vDistance;
  varying float vFade;
  void main(){
    vec2 p=position.xz;
    float dist=length(cameraPosition.xz-p);
    float y=mix(ocean(p).x,${SEA},smoothstep(58.,146.,dist))+.082+min(.26,dist*.00041);
    vec4 mvPosition=viewMatrix*vec4(p.x,y,p.y,1.);
    vDistance=uv;
    vFade=1.-smoothstep(335.,1230.,length(mvPosition.xyz));
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`

const fragmentShader=/* glsl */`
  #include <fog_pars_fragment>
  uniform sampler2D waves;
  uniform float seconds,daylight,storm,flash;
  varying vec2 vDistance;
  varying float vFade;
  void main(){
    // Short counter-moving packets reflect off the wall. The darkest water
    // sits directly against it, with a broken line of bubbles just outside.
    vec2 p=vDistance;
    vec4 eddy=texture2D(waves,p*vec2(.008,.03)+seconds*vec2(-.004,.011),-.56);
    p.x+=1.55*eddy.r;
    p.y+=.97*(eddy.b-.5);
    vec4 curl=texture2D(waves,p*vec2(.057,.136)+seconds*vec2(.041,-.042),-.54);
    vec4 beads=texture2D(waves,(p+curl.rg*.28)*.29-seconds*vec2(.15,.215),-.58);
    float dist=vDistance.y;
    float rebound=p.y+.32*(curl.b-.5)+.19*sin(1.74*seconds-.44*p.x);
    float swell=.45*eddy.b+.35*curl.b+.2*beads.b;
    float belt=exp(-abs(rebound-.43-.35*storm)*2.21);
    float salt=(1.-smoothstep(.32,3.27+storm*2.11,rebound));
    float froth=smoothstep(.49,.81,swell+(beads.a-.69)*.33+.23*belt+.18*storm)*salt;
    float shade=.52*exp(-.76*dist);
    float scatter=.14*(.3+.7*curl.b)*(1.-smoothstep(.0,7.4,dist));
    vec3 tint=mix(vec3(.003,.014,.018),vec3(.055,.169,.13),.86*smoothstep(.19,2.,dist));
    tint=mix(tint,vec3(.64,.81,.84),froth)*((.064+.93*daylight)*(1.-.56*storm)+flash);
    gl_FragColor=vec4(tint,vFade*min(.9,shade+scatter+.67*froth));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export function shoreline(city:City,low:boolean,shared:Record<string,THREE.IUniform>) {
  const geometry=shoreGeometry(city,low)
  if(!geometry)return
  const material=new THREE.ShaderMaterial({
    uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),...shared},
    vertexShader,fragmentShader,fog:true,transparent:true,depthWrite:false,
    side:THREE.DoubleSide,forceSinglePass:true
  })
  const mesh=new THREE.Mesh(geometry,material)
  mesh.name='Water | shore break'
  mesh.raycast=()=>{}
  mesh.matrixAutoUpdate=false
  return mesh
}

