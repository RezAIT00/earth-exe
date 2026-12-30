import {
  DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Frustum, InstancedBufferAttribute,
  InstancedBufferGeometry, Matrix4, Mesh, MeshLambertMaterial, Sphere,
  Uint16BufferAttribute, Vector4,Quaternion,Vector3, type Texture,
} from 'three'
import type {PlantRenderer} from '../meadow/specimens'
import {limbRenderer} from './natives'
import {treeRotation} from './material'
import type { Context } from '../../core/types'

const tips=6144, species=6
const vert=/* glsl */`
  ${treeRotation}
  attribute vec4 stem;
  attribute vec4 orientation;
  attribute vec4 shape;
  attribute vec4 spread;
  attribute vec3 soil;
  uniform vec4 airInTrees;
  varying vec3 pigments;
  varying float twigFade;
`
const grow=/* glsl */`
  vec3 treeOrigin=vec3(stem.x,soil.x,stem.y)+turnTree(orientation,vec3(0.,stem.w*.5,0.));
  float distanceToEye=length(cameraPosition-treeOrigin);
  vec3 transformed=position;
  float size=spread.w;
  // Tips carry a permanent priority. Reveal more small shoots on approach,
  // with the same 3D positions in the outer and inner draw ranges.
  float d=distanceToEye/max(1.,shape.w);
  float mass=1.-smoothstep(size-.057,size+.069,d);
  float localTree=soil.y*(1.-smoothstep(19.,39.,distanceToEye));
  mass=mix(mass,1.,localTree);
  if(soil.z>.02){
    float survival=fract(77.23*size+dot(position,vec3(69.,13.,36.)));
    mass*=smoothstep(soil.z*.921,soil.z*.997+.02,survival);
  }
  twigFade=mass;
  if(mass<.008){gl_Position=vec4(2.,2.,2.,1.);return;}
  transformed+=spread.xyz*mass*mix(.89+.33*smoothstep(.15,.67,d),1.38,localTree);
  vec3 p=turnTree(orientation,transformed*stem.zwz);
  float gust=sin(shape.y*19.+airInTrees.z*1.81+dot(stem.xy,vec2(.103,.058)));
  float flutter=sin(airInTrees.z*3.14+position.x*24.+position.y*46.+position.z*31.+shape.y*9.);
  p.xz+=airInTrees.xy*(gust*.008+.0021*flutter)*smoothstep(-.36,.42,position.y);
  transformed=treeOrigin+p;
  float v=shape.y-.5;
  vec3 dye=vec3(.989+.303*v,.849+.17*v,1.042-.254*v);
  if(shape.z>1.5)dye*=vec3(2.6,.93,3.02);
  else if(shape.z>.5)dye*=vec3(1.59,.56,.69);
  pigments=dye*color*(.344+.073*mass)*mix(vec3(1.),vec3(.513,.154,.053),soil.z);
  vec3 axis=turnTree(orientation,normal);
  vNormal=normalize(mat3(viewMatrix)*axis);
`
const shade=/* glsl */`
  vec4 q=texture2D(map,vMapUv,-1.64);
  if(q.a<.306-.17*smoothstep(22.,136.,vViewPosition.z)||twigFade<.018)discard;
  vec3 rgb=q.rgb;
  float y=dot(rgb,vec3(.273,.625,.102));
  // A small warm component is transmitted through the thin, backlit tips.
  diffuseColor.rgb=mix(rgb,vec3(y),.301)*pigments;
`
const scatter=/* glsl */`
  #include <lights_fragment_end>
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.164,.125,.095)*airInTrees.w;
  #if NUM_DIR_LIGHTS == 1
    float through=clamp(-dot(directLight.direction,geometryViewDir),.0,1.);
    float back=max(0.,-dot(directLight.direction,normal));
    float wax=pow(max(0.,dot(normal,normalize(directLight.direction+geometryViewDir))),20.);
    reflectedLight.directDiffuse+=directLight.color*
      (diffuseColor.rgb*vec3(1.2,1.,.6)*(.035+.137*through*through+.113*back)+wax*.012);
  #endif
`

function tipsMesh(which:number,raw:Uint8Array,n:number,limit:number,mat:MeshLambertMaterial){
  const g=new InstancedBufferGeometry()
  const short=new Int16Array(raw.buffer,raw.byteOffset,raw.byteLength/2)
  const p=new Float32Array(n*12),normal=new Float32Array(n*12)
  const diff=new Float32Array(n*12),offset=new Float32Array(n*16)
  const uv=new Float32Array(n*8),id=new Uint16Array(n*6)
  for(let i=0;i<n;i++){
    const j=12*(tips*which+i)
    const seed=raw[j+10],rank=raw[j+11]
    const a=seed*.024544,b=(rank%43)*.129
    const cs=Math.cos(a),sn=Math.sin(a),x=Math.sin(b),y=Math.cos(b)
    const f=i/tips
    const size=(.046+.016*seed/255)*(1.-.40*Math.sqrt(f))
    const nx=(raw[j+6]-128)/127,ny=(raw[j+7]-128)/127,nz=(raw[j+8]-128)/127
    const k=(.42+.93*raw[j+9]/255)*(.87+.25*rank/255)
    for(let c=0;c<4;c++){
      const u=c===1||c===2?1:0,v=c<2?0:1
      const r=4*i+c
      const U=(u-.5)*size,V=(v-.41)*size
      p[r*3]=short[j/2]/50000
      p[r*3+1]=short[j/2+1]/50000
      p[r*3+2]=short[j/2+2]/50000
      offset[r*4]=cs*U+sn*y*V
      offset[r*4+1]=x*V
      offset[r*4+2]=-sn*U+cs*y*V
      offset[r*4+3]=1.-.914*Math.pow(f,.266)
      normal[r*3]=nx+.37*sn*x+(u-.5)*cs*.75
      normal[r*3+1]=ny+.18-.38*y+(v-.5)*.5
      normal[r*3+2]=nz+.37*cs*x-(u-.5)*sn*.75
      const light=k*(.78+.37*v)
      diff[r*3]=light*(.921+.23*seed/255)
      diff[r*3+1]=light
      diff[r*3+2]=light*1.15
      uv[2*r]=((rank%4)+.01+.98*u)*.25
      uv[2*r+1]=((Math.floor(rank/4)%4)+.99-.98*v)*.25
    }
    const v=4*i
    id.set([v,v+1,v+2,v,v+2,v+3],i*6)
  }
  g.setAttribute('position',new Float32BufferAttribute(p,3))
  g.setAttribute('normal',new Float32BufferAttribute(normal,3))
  g.setAttribute('spread',new Float32BufferAttribute(offset,4))
  g.setAttribute('uv',new Float32BufferAttribute(uv,2))
  g.setAttribute('color',new Float32BufferAttribute(diff,3))
  g.setIndex(new Uint16BufferAttribute(id,1))
  const stem=new InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(DynamicDrawUsage)
  const soil=new InstancedBufferAttribute(new Float32Array(limit*3),3).setUsage(DynamicDrawUsage)
  const orientation=new InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(DynamicDrawUsage)
  g.setAttribute('orientation',orientation)
  const shape=new InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(DynamicDrawUsage)
  g.setAttribute('stem',stem)
  g.setAttribute('shape',shape)
  g.setAttribute('soil',soil)
  const mesh=new Mesh(g,mat)
  mesh.name='Woodland / terminal shoots'
  mesh.receiveShadow=true
  mesh.frustumCulled=false
  mesh.renderOrder=3
  g.instanceCount=0
  return {stem,shape,soil,orientation,g,mesh}
}

export function branchlets(ctx:Context,raw:ArrayBuffer,map:Texture,wind:{value:Vector4},trees?:PlantRenderer) {
  const mat=new MeshLambertMaterial({map,vertexColors:true,side:DoubleSide})
  mat.name='Woodland / thin leaf scattering'
  mat.defines={FINE_SCATTER:1}
  mat.customProgramCacheKey=()=> 'tree tips v1'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.airInTrees=wind
    shader.vertexShader=vert+shader.vertexShader.replace('#include <begin_vertex>',grow)
    shader.fragmentShader='uniform vec4 airInTrees; varying vec3 pigments; varying float twigFade;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',shade)
      .replace('#include <color_fragment>','')
      .replace('#include <normal_fragment_maps>','normal*=faceDirection;')
      .replace('#include <lights_fragment_end>',scatter)
  }
  const low=ctx.mobile||ctx.tier==='low'
  const timber=trees?limbRenderer(trees,low):null
  const max=low?100:135
  const bytes=new Uint8Array(raw)
  if(bytes.byteLength!==species*tips*12)throw new Error('Malformed tree survey')
  // Prefixes are ordered by projected value. At each boundary the next
  // tier contains every shoot still large enough to hit a pixel.
  const groups=low?[2352,844,236,76]:[3840,1100,320,96]
  const batches=groups.flatMap((n,tier)=>Array.from({length:species},
    (_,i)=>tipsMesh(i,bytes,n,[32,56,100,192][tier],mat)))
  for(const b of batches)ctx.root.add(b.mesh)
  const frustum=new Frustum(),clip=new Matrix4(),bounds=new Sphere(),spin=new Quaternion(),axis=new Vector3()
  return {
    begin(){
      for(const b of batches)b.g.instanceCount=0
      trees?.begin()
      ctx.camera.updateMatrixWorld()
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(ctx.camera.projectionMatrix,ctx.camera.matrixWorldInverse))
      for(const p of frustum.planes)p.constant+=1.6
    },
    add(i:number,base:InstancedBufferAttribute,plant:InstancedBufferAttribute,state:InstancedBufferAttribute,rotation:InstancedBufferAttribute){
      const h=base.getW(i),w=base.getZ(i)
      const x=base.getX(i),y=state.getZ(i),z=base.getY(i)
      const reach=max*Math.min(1.14,.71+.018*maxSize(w,h))
      const eye=ctx.camera.position
      const span=state.getY(i)>=.48?(low?188:243):reach+3
      if((eye.x-x)**2+(eye.y-y)**2+(eye.z-z)**2>(span+h*.5)**2)return
      spin.fromBufferAttribute(rotation,i)
      axis.set(0,h*.5,0).applyQuaternion(spin)
      bounds.center.set(x+axis.x,y+axis.y,z+axis.z)
      const d2=bounds.center.distanceToSquared(ctx.camera.position)
      if(d2>span*span)return
      bounds.radius=.7*maxSize(w,h)+1
      if(!frustum.intersectsSphere(bounds))return
      if(state.getW(i)&&timber){
        timber(plant.getY(i),x,y,z,spin,w,h,plant.getZ(i),state.getY(i),d2)
        if((state.getY(i)>=.8&&d2>38*38)||d2>(reach+3)**2)return
      }
      const q=Math.sqrt(d2)/reach
      const tier=q<.47||state.getW(i)&&d2<41**2?0:q<.636?1:q<.768?2:3
      const batch=batches[plant.getY(i)+tier*species]
      const n=batch.g.instanceCount
      if(n===batch.stem.count)return
      batch.g.instanceCount++
      batch.stem.copyAt(n,base,i)
      batch.soil.setXYZ(n,state.getZ(i),state.getW(i),state.getY(i))
      batch.orientation.copyAt(n,rotation,i)
      batch.shape.setXYZW(n,plant.getX(i),plant.getZ(i),plant.getW(i),reach)
    },
    end(){
      trees?.flush()
      for(const b of batches){
        b.mesh.visible=b.g.instanceCount>0
        if(!b.mesh.visible)continue
        for(const a of [b.stem,b.shape,b.soil,b.orientation]){
          a.clearUpdateRanges()
          a.addUpdateRange(0,b.g.instanceCount*a.itemSize)
          a.needsUpdate=true
        }
      }
    },
    dispose(){
      mat.dispose()
      for(const b of batches){b.mesh.removeFromParent();b.g.dispose()}
    },
  }
}
const maxSize=Math.max
