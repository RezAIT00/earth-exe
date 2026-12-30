import {
  BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Frustum, Matrix4, Points, ShaderMaterial,
  Sphere, Texture, TextureLoader, Vector3, Vector4, type InstancedBufferGeometry, type PerspectiveCamera
} from 'three'
import { tips } from './tips'

// On nearby stands the brightest leaf sprays sit at true three-dimensional
// branch ends. A projection can now show gaps, glints and silhouette detail
// in front of an adjacent crown even when the two main volumes overlap.
function points(base:InstancedBufferGeometry,low:boolean,edge:number){
  const stands=base.getAttribute('aStand')
  const variant=base.getAttribute('aVariety')
  const floor=base.getAttribute('aGround')
  const selected=[]
  for(let i=0;i<stands.count;i++){
    const d=Math.max(Math.abs(stands.getX(i)),Math.abs(stands.getY(i)))
    if(d<edge+(low?440:635))selected.push(i)
  }
  const shoots=low?11:18
  const size=selected.length*shoots
  const xyz=new Float32Array(size*3),normal=new Int8Array(size*3),info=new Uint8Array(size*2)
  const cells=new Map<number,{sphere:Sphere,indices:number[],visible:boolean}>()
  let j=0
  for(const i of selected){
    const seed=variant.getX(i)
    const a=seed*2.39996,c=Math.cos(a),s=Math.sin(a)
    const x=stands.getX(i),z=stands.getY(i),r=stands.getZ(i),h=stands.getW(i)
    const rx=r*1.11,ry=h*(.402+.078*(seed*.436%1)),rz=r*(.93+.19*(seed*.376%1))
    const gx=Math.floor(x/128),gz=Math.floor(z/128),key=gx+gz*256
    let cell=cells.get(key)
    if(!cell){
      const center=new Vector3((gx+.5)*128,floor.getX(i)+12,(gz+.5)*128)
      cell={sphere:new Sphere(center,134),indices:[],visible:false}
      cells.set(key,cell)
    }
    const row=tips[seed%8]
    for(let k=0;k<shoots;k++,j++){
      cell.indices.push(j)
      const u=row[k*4]*.01,v=row[k*4+1]*.01,w=row[k*4+2]*.01
      const dx=c*u*rx+s*w*rz,dz=c*w*rz-s*u*rx
      xyz[3*j]=x+r*.077*c+dx
      xyz[3*j+1]=floor.getX(i)+h*.646+v*ry
      xyz[3*j+2]=z+r*.077*s+dz
      const len=127/Math.hypot(dx,v*ry,dz)
      normal[3*j]=Math.round(len*dx)
      normal[3*j+1]=Math.round(len*v*ry)
      normal[3*j+2]=Math.round(len*dz)
      info[2*j]=Math.min(255,Math.round((.16+.0093*row[k*4+3])*r*36))
      info[2*j+1]=(seed+k*47)%256
    }
  }
  const geom=new BufferGeometry()
  geom.setAttribute('position',new BufferAttribute(xyz,3))
  geom.setAttribute('normal',new BufferAttribute(normal,3,true))
  geom.setAttribute('aSpray',new BufferAttribute(info,2))
  // Keep one draw. Only update the visible index prefix when whole cells
  // enter or leave view. The conservative spheres cover the tallest trees
  // plus any variation in the hill mesh within the cell.
  const bins=Array.from(cells.values(),c=>({...c,indices:Uint32Array.from(c.indices)}))
  const index=new BufferAttribute(new Uint32Array(size),1).setUsage(DynamicDrawUsage)
  geom.setIndex(index)
  geom.setDrawRange(0,0)
  const matrix=new Matrix4(),frustum=new Frustum()
  function update(camera:PerspectiveCamera){
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(matrix)
    let changed=false
    for(const cell of bins){
      const active=cell.sphere.distanceToPoint(camera.position)<800 && frustum.intersectsSphere(cell.sphere)
      if(active!==cell.visible){cell.visible=active;changed=true}
    }
    if(!changed)return
    let count=0
    for(const cell of bins){
      if(!cell.visible)continue
      index.array.set(cell.indices,count)
      count+=cell.indices.length
    }
    geom.setDrawRange(0,count)
    if(count){
      index.clearUpdateRanges()
      index.addUpdateRange(0,count)
      index.needsUpdate=true
    }
  }
  return {geom,update}
}

const vertex=/* glsl */`
  uniform float uHeight;
  uniform vec3 uBeam;
  uniform vec3 uFill;
  uniform vec3 uSun;
  attribute vec2 aSpray;
  varying vec2 vTile;
  varying vec3 vColor;
  varying float vFade;
  #include <fog_pars_vertex>
  void main(){
    vec4 mvPosition=modelViewMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*mvPosition;
    float d=-mvPosition.z;
    float px=(aSpray.x/36.)*.5*uHeight*projectionMatrix[1][1]/max(1.,d);
    gl_PointSize=clamp(px,1.,60.);
    // Fade into each underlying multiview crown as shoots get too small
    // to sample. The instance itself does not change LOD or disappear.
    vFade=smoothstep(1.91,5.4,px)*(1.-smoothstep(540.,790.,length(mvPosition.xyz)));
    if(px<1.91)gl_Position=vec4(2.,2.,2.,1.);
    float v=aSpray.y;
    float scatter=.18+.75*max(dot(normal,uSun),0.);
    float sky=smoothstep(-.52,.84,normal.y);
    vec3 tint=mix(vec3(.041,.079,.029),vec3(.133,.186,.076),fract(v*.16183));
    vColor=tint*(uFill*(.54+sky*.67)+uBeam*(.023+.34*sky*scatter));
    vTile=vec2(mod(v,4.),mod(floor(v*.25),2.));
    #include <fog_vertex>
  }
`
const fragment=/* glsl */`
  uniform sampler2D uTuft;
  varying vec2 vTile;
  varying vec3 vColor;
  varying float vFade;
  #include <fog_pars_fragment>
  void main(){
    vec2 uv=(vTile+vec2(gl_PointCoord.x,1.-gl_PointCoord.y))*vec2(.25,.5);
    vec4 s=texture2D(uTuft,uv,-.83);
    if(s.a*vFade<.49)discard;
    vec3 m=s.rgb/s.a;
    vec3 rgb=vColor*(.32+1.49*m.b*m.b)*(.66+.69*m.g);
    gl_FragColor=vec4(rgb,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export function sprigs(base:InstancedBufferGeometry,low:boolean,radius:number,sky:ShaderMaterial){
  const map=typeof document==='undefined'?new Texture():
    new TextureLoader().load((import.meta.env?.BASE_URL??'/')+'outskirts/sprays.webp')
  map.flipY=false
  const material=new ShaderMaterial({
    name:'Outer sunlit foliage',vertexShader:vertex,fragmentShader:fragment,fog:true,
    uniforms:{...sky.uniforms,uTuft:{value:map},uHeight:{value:756},fogColor:{value:new Color()},
      fogDensity:{value:.00032},fogNear:{value:1},fogFar:{value:10000}}
  })
  const {geom,update}=points(base,low,radius)
  const mesh=new Points(geom,material)
  const viewport=new Vector4()
  mesh.name='Outer illuminated shoots'
  mesh.onBeforeRender=renderer=>{
    material.uniforms.uHeight.value=renderer.getCurrentViewport(viewport).w
  }
  mesh.renderOrder=6
  mesh.matrixAutoUpdate=false
  mesh.raycast=()=>{}
  return {mesh,update,dispose(){
    mesh.geometry.dispose()
    material.dispose()
    map.dispose()
  }}
}
