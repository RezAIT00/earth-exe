import {
  Box3,DoubleSide,DynamicDrawUsage,Float32BufferAttribute,Frustum,InstancedBufferAttribute,
  InstancedBufferGeometry,Matrix4,Mesh,MeshLambertMaterial,Quaternion,Vector3,Vector4,type Group,
} from 'three'
import type {Context,Hit} from '../../core/types'
import {clamp,rng} from '../../core/math'
import {clearing,edge,footway,ground,inWood,planting,smooth} from './trail'

const header=/* glsl */`
  uniform vec4 wind;
  varying vec3 bladeColor;
  varying float taper;
`
const vertex=/* glsl */`
  attribute vec4 root;
  attribute vec4 habitat;
  attribute vec3 code;
  uniform vec4 radius;
  uniform vec3 trailEye;
  uniform vec4 gust;
`
const normal=/* glsl */`
  float angle=habitat.w*6.283185;
  float cs=cos(angle),sn=sin(angle);
  mat2 rotate=mat2(cs,-sn,sn,cs);
  vec2 flatBlade=rotate*position.xz;
  float t=position.y;
  vec2 axis=normalize(rotate*(code.xy+.0001));
  vec3 objectNormal=normalize(vec3(axis.x*.44,.94-.25*t,axis.y*.44));
`
const growing=/* glsl */`
  float d=length(root.xyz-trailEye);
  float fade=smoothstep(radius.x,radius.y,d)*(1.-smoothstep(radius.z,radius.w,d));
  float ripe=step(1.,code.z);
  float nod=sin(root.x*7.9+root.z*2.76+habitat.z*1.41);
  float height=max(.02,root.w*fade)*(.91+.107*nod);
  float reed=step(2.,code.z);
  float head=ripe-reed;
  float mature=smoothstep(.65,.838,habitat.z+.116*nod);
  height*=1.-ripe*(1.-mature)*.438;
  flatBlade*=1.-head*(1.-mature)*.864;
  float phase=dot(root.xz,vec2(.93,.245));
  float pulse=sin(phase+wind.z*1.95)+.44*sin(root.z*2.83-wind.z*2.57);
  float flex=t*t;
  vec2 push=wind.xy*(pulse+1.14)*.044;
  push+=.189*axis*vec2(.9,1.)*(1.+.556*nod)+vec2(.071,.008);
  vec2 toEye=root.xz-trailEye.xz;
  float r=length(toEye);
  push+=toEye/max(.02,r)*(1.-smoothstep(.072,.61,r))*.74;
  if(gust.w>.0) {
    vec2 delta=root.xz-gust.xy;
    float dist=max(.1,length(delta));
    push+=vec2(delta.y,-delta.x)/dist*(1.-smoothstep(0.,gust.z,dist))*gust.w;
  }
  vec3 transformed=root.xyz;
  transformed.xz+=flatBlade*max(.15,fade)+push*height*flex;
  float flexDrop=min(.76,dot(push,push)*.44);
  transformed.y+=height*(t-flex*flexDrop)-.018-.09*(1.-fade);
  float straw=clamp(habitat.x+.23*fract(code.z)-.151,0.,1.);
  float wet=habitat.y;
  float seed=head*mature;
  float young=fract(code.z);
  vec3 green=mix(vec3(.045,.079,.012),vec3(.198,.251,.062),young);
  vec3 gold=mix(vec3(.122,.107,.041),vec3(.381,.335,.141),young);
  vec3 albedo=mix(green,gold,straw);
  albedo=mix(albedo,vec3(.45,.37,.147)*(.8+.49*young),seed*.82);
  taper=smoothstep(.02,1.03,t);
  // The deep turf absorbs diffuse light at the roots while the upper
  // half of a blade scatters yellow-green light back towards the lens.
  bladeColor=albedo*(.112+.953*taper)*(.51+.79*habitat.z)*(.85+.26*wet);
  bladeColor*=mix(vec3(.94,1.,.836),vec3(1.11,1.02,.94),taper);
`
const scatter=/* glsl */`
  #include <lights_fragment_end>
  #if NUM_DIR_LIGHTS==1
    float phase=max(0.,-dot(geometryViewDir,directLight.direction));
    float rim=pow(max(0.,1.-abs(dot(normal,geometryViewDir))),2.);
    float v=phase*phase;
    float halo=.019+.046*rim+v*(.155+.233*v);
    vec3 lit=directLight.color*bladeColor;
    reflectedLight.directDiffuse+=lit*vec3(1.04,.901,.53)*halo*(.24+.76*taper);
  #endif
  reflectedLight.indirectDiffuse+=bladeColor*vec3(.105,.128,.041)*wind.w;
`

interface Tile {samples:Float32Array;box:Box3;used:number}
function createPatch(seed:number,x0:number,z0:number,count:number):Tile {
  const r=rng(seed),samples=[]
  for(let v=0;v<count;v++)for(let u=0;u<count;u++){
    const x=x0+4*(u+r())/count,z=z0+4*(v+r())/count
    if(!inWood(x,z))continue
    const thin=footway(x,z),roll=r(),gate=edge(x,z)
    if(gate<.12||thin<.49+.18*roll)continue
    const wild=clearing(x,z)
    const f=planting(x,z)
    const h0=.5+.31*Math.sin(x*1.37+z*1.07)+.24*Math.sin(x*.94-z*1.51)
    const wear=smooth(thin,.59+roll*.18,1.46)
    const h1=.55+.34*Math.sin(x*3.037-z*1.958+Math.cos(z))+.26*Math.cos(2.26*z+x*4.31)
    const shade=smooth(f,.352,.877)
    const patch=smooth(.517*h0+.36*h1+.27*roll,.25,.96)
    if(roll<(.155+.36*shade+.31*(1.-wear)-.22*patch-.12*wild))continue
    const sun=clamp(.216+.594*wild+.32*h0-.234*f+.38*(r()-.5),0,1)
    const layer=(.117+.26*patch+.27*wild+.14*h0)*(.69+.36*roll+.29*r())
    const height=gate*layer*(.12+.88*wear)*(1.-.63*shade)*(.57+.438*h1)
    const color=clamp(.21+roll*.47+.26*h0+.13*Math.sin(x*3.123+z*1.71),0,1)
    samples.push(x,ground(x,z),z,height,sun,patch,color,r())
  }
  return {samples:new Float32Array(samples),used:0,
    box:new Box3(new Vector3(x0-.8,-.3,z0-.8),new Vector3(x0+4.8,3.35,z0+4.8))}
}

function stalks(n:number,quality:number,step:number){
  const geo=new InstancedBufferGeometry()
  const verts:number[]=[],data:number[]=[],ids:number[]=[]
  const r=rng(8741+n)
  for(let i=0;i<n;i++){
    const angle=i*2.3999631+r()*.64
    const cs=Math.cos(angle),sn=Math.sin(angle)
    const head=quality<2&&i===0
    const root=step*(.11+.54*r())
    const bend=(.019+r()*(quality===0?.136:.207))*(head?.49:1)
    const h=head?1.05+r()*.271:.39+r()*.84
    const w=(quality===0?.00354:quality===1?.0081:.021)*(.73+.76*r())*(head?.52:1)
    const color=r(),turn=.37*r()-.12
    function vertex(t:number,s:number,seed=false){
      const spread=root+bend*t*t
      const lean=w*s+turn*t*.37
      verts.push(cs*spread-sn*lean,t*h,sn*spread+cs*lean)
      data.push(cs,sn,color+(seed?1:head?2:0))
    }
    const o=verts.length/3
    vertex(0,-1);vertex(0,1)
    if(head||quality===0&&i%3!==1){
      vertex(.51,-.74);vertex(.51,.74);vertex(1,0)
      ids.push(o,o+1,o+2,o+1,o+3,o+2,o+2,o+3,o+4)
      if(head){
        const k=o+5
        vertex(.909,-.32,true);vertex(.927,1.56,true);vertex(.973,-1.52,true);vertex(1.013,.11,true)
        ids.push(k,k+1,k+2,k+1,k+3,k+2)
      }
    }else{
      vertex(1,0)
      ids.push(o,o+1,o+2)
    }
  }
  geo.setIndex(ids)
  geo.setAttribute('position',new Float32BufferAttribute(verts,3))
  geo.setAttribute('code',new Float32BufferAttribute(data,3))
  return geo
}

export function sward(ctx:Context,root:Group) {
  const low=ctx.tier==='low'||ctx.mobile
  const wind={value:new Vector4()},eye={value:new Vector3()},gust={value:new Vector4()}
  const shock:Hit[]=[]
  let serial=0
  const last=new Vector3(Infinity,0,0),look=new Quaternion(),proj=new Matrix4(),frustum=new Frustum()
  function make(q:number,grid:number,count:number,a:number,b:number,c:number,d:number,cap:number){
    const geometry=stalks(count,q,4/grid)
    const radius={value:new Vector4(a,b,c,d)}
    const mat=new MeshLambertMaterial({side:DoubleSide})
    mat.name='Grove / grasses '+q
    mat.defines={FINE_SCATTER:1}
    mat.customProgramCacheKey=()=> 'wood/bent-grass'
    mat.onBeforeCompile=s=>{
      Object.assign(s.uniforms,{wind,radius,trailEye:eye,gust})
      s.vertexShader=header+vertex+s.vertexShader
        .replace('#include <beginnormal_vertex>',normal)
        .replace('#include <begin_vertex>',growing)
      s.fragmentShader=header+s.fragmentShader
        .replace('#include <color_fragment>','diffuseColor.rgb=bladeColor;')
        .replace('#include <normal_fragment_maps>','normal*=faceDirection;')
        .replace('#include <lights_fragment_end>',scatter)
    }
    const mesh=new Mesh(geometry,mat)
    mesh.frustumCulled=false;mesh.receiveShadow=true
    mesh.name=mat.name
    const attr=()=>new InstancedBufferAttribute(new Float32Array(4*cap),4).setUsage(DynamicDrawUsage)
    const point=attr(),growth=attr()
    geometry.setAttribute('root',point)
    geometry.setAttribute('habitat',growth)
    geometry.instanceCount=0
    root.add(mesh)
    const cells=new Map<number,Tile>()
    const anchors=point.array,genes=growth.array
    const dot=new Vector3()
    function refresh(){
      const {x,y,z}=last
      const reach=d+1.06
      const near=Math.max(0,a-1.06)
      let cursor=0
      if(y<reach+3){
        const candidates:Tile[]=[]
        for(let j=Math.floor((z-reach)/4);j<=Math.floor((z+reach)/4);j++){
          for(let i=Math.floor((x-reach)/4);i<=Math.floor((x+reach)/4);i++){
            const dx=x-(4*i+2),dz=z-(4*j+2)
            if(dx*dx+dz*dz>(reach+3.2)**2)continue
            const k=i*65536+j
            let tile=cells.get(k)
            if(!tile){tile=createPatch((i*1733231^j*988733)^grid,i*4,j*4,grid);cells.set(k,tile)}
            tile.used=serial
            if(frustum.intersectsBox(tile.box))candidates.push(tile)
          }
        }
        candidates.sort((a,b)=>a.box.distanceToPoint(last)-b.box.distanceToPoint(last))
        for(const tile of candidates){
          const s=tile.samples
          next:for(let i=0;i<s.length&&cursor<cap*4;i+=8){
            const X=s[i],Y=s[i+1],Z=s[i+2]
            const dist=(X-x)**2+(Y-y)**2+(Z-z)**2
            if(dist>reach*reach||dist<near*near)continue
            if(!frustum.containsPoint(dot.set(X,Y+.32,Z)))continue
            for(const hit of shock)if((hit.x-X)**2+(hit.z-Z)**2<(hit.radius*.62)**2)continue next
            anchors[cursor]=X;anchors[cursor+1]=Y;anchors[cursor+2]=Z;anchors[cursor+3]=s[i+3]
            genes[cursor]=s[i+4];genes[cursor+1]=s[i+5];genes[cursor+2]=s[i+6];genes[cursor+3]=s[i+7]
            cursor+=4
          }
        }
        for(const [k,t] of cells)if(serial-t.used>11)cells.delete(k)
      }
      geometry.instanceCount=cursor/4
      mesh.visible=cursor>0
      if(cursor)for(const a of [point,growth]){
        a.clearUpdateRanges();a.addUpdateRange(0,cursor);a.needsUpdate=true
      }
    }
    return {refresh,dispose(){cells.clear();geometry.dispose();mat.dispose();mesh.removeFromParent()}}
  }
  const rings=low?[
    make(0,26,10,-2,-1,4.3,6.1,4800),
    make(1,14,7,2.6,4.9,11,15,7500),
    make(2,7,5,8,13,24,33,5600),
  ]:[
    make(0,31,12,-2,-1,4.65,7.3,5700),
    make(1,17,8,3.1,6.76,14,19,9200),
    make(2,8,7,11,17,29,38,11100),
  ]
  let aspect=0,fov=0
  return {
    update(){
      const {camera,frame:f}=ctx
      const strength=(1.+.95*(f.storm??0))*(f.reducedMotion?.11:1)
      eye.value.copy(camera.position)
      wind.value.set(f.wind.x*strength,f.wind.y*strength,f.time,f.daylight)
      gust.value.w=0
      for(const d of f.disasters)if(d.type==='tornado'){
        gust.value.set(d.x,d.z,d.radius*1.45,1.73*d.strength)
        break
      }
      if(last.distanceToSquared(eye.value)<.39&&1.-Math.abs(look.dot(camera.quaternion))<.00052&&
        aspect===camera.aspect&&fov===camera.fov)return
      serial++
      last.copy(eye.value);look.copy(camera.quaternion);aspect=camera.aspect;fov=camera.fov
      camera.updateWorldMatrix(true,false)
      frustum.setFromProjectionMatrix(proj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      for(const plane of frustum.planes)plane.constant+=1.34
      for(const b of rings)b.refresh()
    },
    impact(h:Hit){
      if(h.type==='atomic'){
        if(h.innerRadius)return
        h={...h,radius:(h.reach??h.radius)*.79}
      }else if(h.energy<.33||!['meteor','lightning','singularity','burn'].includes(h.type))return
      if(h.x+h.radius<358||h.x-h.radius>461||h.z+h.radius<151||h.z-h.radius>341)return
      shock.unshift(h);shock.length=Math.min(shock.length,24)
      last.x=Infinity
    },
    reset(){shock.length=0;last.x=Infinity},
    dispose(){for(const b of rings)b.dispose()}
  }
}
