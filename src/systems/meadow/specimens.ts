import {
  Color,DoubleSide,DynamicDrawUsage,InstancedBufferAttribute,InstancedMesh,Matrix4,
  MeshDepthMaterial,MeshLambertMaterial,MeshStandardMaterial,RGBADepthPacking,Vector3,Vector4,type Group,type Texture,type Quaternion,
} from 'three'
import {brushMaterials,shrubGeometry} from './brush'
import {cork} from './bark'
import type {Bank} from './atlas'
import type {Context} from '../../core/types'

// Match movement in the visible and sun passes. Apply more bend to the
// supple growing tip than the tightly rolled base of each frond.
const wind=/* glsl */`
  vec3 root=instanceMatrix[3].xyz;
  vec2 breeze=air.xy;
  float t=air.z;
  float flutter=sin(root.x*.61+root.z*.35+position.y*3.92+t*2.49);
  float gust=sin(dot(root.xz,vec2(.27,-.34))+t*1.73);
  float reach=clamp(position.y*2.467,0.,1.);
  vec2 flow=(.58*gust+.31*flutter+.19)*breeze;
  vec3 motion=vec3(flow.x,-abs(gust)*.53,flow.y);
  float leverage=reach*(.39+.61*reach);
  transformed+=vec3(dot(instanceMatrix[0].xyz,motion),motion.y,dot(instanceMatrix[2].xyz,motion))*.0068*leverage;
`
const filter=/* glsl */`
  #include <lights_fragment_end>
  vec3 base=diffuseColor.rgb;
  #if NUM_DIR_LIGHTS == 1
    float through=saturate(-dot(directLight.direction,geometryViewDir));
    float thin=saturate(-dot(directLight.direction,normal));
    float scatter=.064+.139*thin+.206*through*through;
    reflectedLight.directDiffuse+=base*directLight.color*scatter*vec3(1.22,.97,.63);
  #endif
  reflectedLight.indirectDiffuse+=base*vec3(.079,.105,.054)*air.w;
`
type Batch={mesh:InstancedMesh;count:number;capacity:number}
export interface PlantRenderer {
  set(name:string,x:number,y:number,z:number,yaw:number,w:number,h:number,d:number,color:Color,tilt?:number,orientation?:Quaternion):boolean
  occupied?(name:string,local:Vector3,width:number,height:number,r:number):boolean
  begin():void
  flush():void
  update():void
  dispose():void
}
export function plantRenderer(ctx:Context,root:Group,bank:Bank,trees=false,twigs?:Texture):PlantRenderer {
  const low=ctx.mobile||ctx.tier==='low'
  // Street trees load the bark pair alone, without the undergrowth atlas.
  const map=bank.textures[2]??null,normalMap=bank.textures[3]??null
  const leafy=new MeshStandardMaterial({side:DoubleSide,alphaTest:.32,map,normalMap,roughness:.67})
  const trunk=trees?cork(bank.textures[4],bank.textures[5]):new MeshStandardMaterial({side:DoubleSide,map,normalMap,roughness:.859})
  const limbs=trees?cork(bank.textures[4],bank.textures[5],true):null
  const coal=trees?new MeshLambertMaterial({side:DoubleSide}):null
  const depth=new MeshDepthMaterial({map,side:DoubleSide,depthPacking:RGBADepthPacking,alphaTest:.33})
  leafy.name='Grove / photosynthesis'
  if(!trees)trunk.name='Grove / stone and bark'
  leafy.normalScale.set(.84,.84)
  if(trunk instanceof MeshStandardMaterial)trunk.normalScale.set(1.21,1.21)
  const air={value:new Vector4()}
  for(const m of [leafy,depth]){
    m.customProgramCacheKey=()=>m===depth?'shadow grove':'foliage grove'
    m.onBeforeCompile=s=>{
      s.uniforms.air=air
      s.vertexShader='uniform vec4 air;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+wind)
      s.fragmentShader='uniform vec4 air;\n'+s.fragmentShader
      if(m===leafy){
        s.fragmentShader=s.fragmentShader
          .replace('#include <map_fragment>',`
            vec4 scanned=texture2D(map,vMapUv,-.75);
            diffuseColor*=scanned;
          `)
          .replace('#include <lights_fragment_end>',filter)
      }
    }
  }
  if(!trees)trunk.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float height= (cameraPosition-vViewPosition*mat3(viewMatrix)).y;
      float dirt=1.-smoothstep(.12,1.12,height);
      diffuseColor.rgb*=vec3(1.08,1.083,1.082)*(1.-dirt*.19);
    `)
  }
  const batches=new Map<string,Batch>()
  const hedge=twigs?brushMaterials(twigs,air):undefined
  if(hedge)for(let tier=0;tier<3;tier++)for(let id=0;id<2;id++){
    const name='sapling'+tier+id
    const geometry=shrubGeometry(tier,142+237*id)
    bank.specimens.set(name,geometry)
  }
  const fern=/^(fern|bracken|filix|tuft|long|herb|rush|straw|daisy|buds|dandelion|crown|sprig|lichen|broadleaf|sorrel|nettle|sunburst|ray|bush|scrub)$/
  for(const [name,geometry] of bank.specimens){
    const green=fern.test(name),tree=/^(branch|wood)/.test(name)
    if(tree!==trees)continue
    const under=hedge&&name.startsWith('sapling')
    const burned=tree&&name.endsWith('_2')
    const cap=burned?(low?188:326):under?(low?56:88):green?(low?64:160):tree?(low?44:74):(low?28:74)
    const mesh=new InstancedMesh(geometry,burned?coal!:tree&&name.endsWith('_1')?limbs!:under?hedge.material:green?leafy:trunk,cap)
    mesh.name='Grove / '+name
    mesh.frustumCulled=false
    mesh.receiveShadow=true
    // The main forest survey already carries full crown and limb shadows.
    mesh.castShadow=burned||!tree&&(!green||/fern|bracken|daisy|dandelion|sprig|bush|broadleaf|sunburst/.test(name))
    if(green)mesh.customDepthMaterial=depth
    if(under){
      mesh.castShadow=name[7]!=='2'
      mesh.customDepthMaterial=hedge.depth
    }
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.instanceColor=new InstancedBufferAttribute(new Float32Array(cap*3),3).setUsage(DynamicDrawUsage)
    mesh.count=0
    root.add(mesh)
    batches.set(name,{mesh,count:0,capacity:cap})
  }
  const mat=new Matrix4(),turn=new Matrix4(),scale=new Vector3()
  return {
    // Spawn queries are infrequent. Read the same branch surfaces that
    // the player sees, including forks outside the central trunk collider.
    occupied(name,local,width,height,r){
      const p=bank.specimens.get(name)?.getAttribute('position')
      if(!p)return false
      const d2=r*r
      for(let i=0;i<p.count;i++){
        const y=(p.getY(i)+.5)*height-local.y
        if(y*y>=d2)continue
        const x=p.getX(i)*width-local.x,z=p.getZ(i)*width-local.z
        if(x*x+y*y+z*z<d2)return true
      }
      return false
    },
    set(name,x,y,z,yaw,w,h,d,tint,tilt=0,orientation){
      const b=batches.get(name)
      if(!b||b.count>=b.capacity)return false
      if(orientation) {
        mat.makeRotationFromQuaternion(orientation)
        if(yaw)mat.multiply(turn.makeRotationY(yaw))
      }else mat.makeRotationY(yaw)
      if(tilt)mat.multiply(turn.makeRotationZ(tilt))
      mat.scale(scale.set(w,h,d)).setPosition(x,y,z)
      const i=b.count++
      b.mesh.setMatrixAt(i,mat)
      b.mesh.setColorAt(i,tint)
      return true
    },
    begin(){for(const b of batches.values())b.count=0},
    flush(){
      for(const {mesh,count} of batches.values()){
        mesh.visible=count>0
        mesh.count=count
        if(count===0)continue
        for(const a of [mesh.instanceMatrix,mesh.instanceColor!]){
          a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize);a.needsUpdate=true
        }
      }
    },
    update(){
      const f=ctx.frame,s=(1+(f.storm??0)*.62)*(f.reducedMotion?.057:1)
      air.value.set(f.wind.x*s,f.wind.y*s,f.time,f.daylight)
    },
    dispose(){
      for(const b of batches.values()){b.mesh.removeFromParent();b.mesh.dispose()}
      batches.clear()
      leafy.dispose();trunk.dispose();limbs?.dispose();coal?.dispose();depth.dispose();hedge?.dispose()
    }
  }
}
