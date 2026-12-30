/**
 * Windfall at walking distance. Three instanced draws regardless of district.
 * The particles do not participate in the physics or shadow caster lists.
 */
import * as T from 'three'
import type { Context, System } from '../../core/types'
import { Drift } from './drift'

const sheetUV=/* glsl */`
  vec2 sheetUV(vec2 st,float tile){
    return (vec2(mod(tile,4.),1.-floor(tile*.25))+st)*vec2(.25,.5);
  }
`
const bladeVertex=sheetUV+/* glsl */`
  attribute vec4 drop;    // centre and length in metres
  attribute vec4 twist;   // yaw, bank, pitch, variation
  attribute vec3 stock;   // atlas index, support level, vent exposure
  varying vec3 tint;
  uniform float rain;
  mat2 turnLeaf(float r){float c=cos(r),s=sin(r);return mat2(c,s,-s,c);}
  vec3 foldedBlade(out vec3 n) {
    float k=twist.w, paper=step(4.5,stock.x);
    float width=stock.x<2.5?.795:(stock.x<4.5?.49:stock.x<5.5?.57:.87);
    vec2 p=(vec2(uv.x,1.-uv.y)-.5)*vec2(width*(.89+.21*stock.z),1.);
    float wave=12.*p.y+13.*p.x+19.*k;
    float crease=mix(.077+.27*k,.24,paper);
    float arch=.046+.27*stock.z;
    float rib=abs(p.x)*crease;
    float buckle=paper*.019*abs(sin(15.*p.x+7.*p.y));
    float curl=.009*sin(wave)+.009;
    float y=rib+p.y*p.y*arch+curl+buckle;
    n=normalize(vec3(-sign(p.x)*crease-.117*cos(wave),1.,-2.*p.y*arch-.108*cos(wave)));
    vec3 q=vec3(p.x,y,p.y);
    mat2 bank=turnLeaf(twist.y), nod=turnLeaf(twist.z), yaw=turnLeaf(twist.x);
    q.xy=bank*q.xy; q.yz=nod*q.yz; q.xz=yaw*q.xz;
    n.xy=bank*n.xy; n.yz=nod*n.yz; n.xz=yaw*n.xz;
    float grain=.76+.24*smoothstep(.0,.34,uv.y)+.065*sin(wave);
    tint=vec3(.89+.15*k,.98+.1*stock.z,.95+.16*k)*grain*(.44+.53*stock.z)*(1.-.29*rain);
    vec3 world=drop.xyz+q*drop.w;
    world.y=max(world.y,stock.y+.0017);
    return world;
  }
`

function lattice(capacity:number,columns:number,rows:number) {
  const base=new T.PlaneGeometry(1,1,columns,rows)
  const geo=new T.InstancedBufferGeometry()
  geo.setIndex(base.index)
  geo.setAttribute('position',base.attributes.position)
  geo.setAttribute('uv',base.attributes.uv)
  geo.instanceCount=0
  function add(name:string,n:number) {
    const a=new T.InstancedBufferAttribute(new Float32Array(n*capacity),n)
    geo.setAttribute(name,a.setUsage(T.DynamicDrawUsage))
    return a
  }
  return {geo,add}
}

function windfall(texture:T.Texture,low:boolean,capacity:number) {
  const {geo,add}=lattice(capacity,low?4:6,low?4:8)
  const drop=add('drop',4), twist=add('twist',4), stock=add('stock',3)
  const rain={value:0}, sun={value:new T.Vector3()}, day={value:1}
  const leaf=new T.MeshLambertMaterial({side:T.DoubleSide,map:texture,alphaTest:.34})
  leaf.name='Breeze / dry foliage and paper'
  leaf.onBeforeCompile=shader=>{
    shader.uniforms.rain=rain
    shader.vertexShader=bladeVertex+shader.vertexShader
      .replace('#include <uv_vertex>','vMapUv=sheetUV(uv,stock.x);')
      .replace('#include <beginnormal_vertex>','vec3 objectNormal; vec3 bladePosition=foldedBlade(objectNormal);')
      .replace('#include <begin_vertex>','vec3 transformed=bladePosition;')
    shader.fragmentShader='varying vec3 tint;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        float value=dot(diffuseColor.rgb,vec3(.23,.59,.18));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(value),.19)*tint;
      `)
  }
  const foliage=new T.Mesh(geo,leaf)
  foliage.name=leaf.name
  foliage.receiveShadow=true
  foliage.frustumCulled=false

  // A quiet penumbra at the actual support elevation. The projected shape
  // follows each curled corner and softens as the leaf lifts off the road.
  const contact=new T.ShaderMaterial({
    name:'Breeze / leaf contact',transparent:true,side:T.DoubleSide,
    forceSinglePass:true,depthWrite:false,
    uniforms:{sheet:{value:texture},rain,sun,day},
    vertexShader:bladeVertex+/* glsl */`
      uniform vec3 sun;
      varying vec2 coord;
      varying float height;
      void main(){
        vec3 n;
        vec3 pos=foldedBlade(n);
        coord=sheetUV(uv,stock.x);
        height=pos.y-stock.y;
        pos.xz-=sun.xz*height*.84/max(.26,sun.y);
        pos.y=stock.y+.00085;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
      }
    `,
    fragmentShader:/* glsl */`
      uniform sampler2D sheet;
      uniform float day,rain;
      varying vec2 coord;
      varying float height;
      void main(){
        float a=texture2D(sheet,coord,1.55+min(3.3,21.*height)).a;
        float fade=exp(-height*9.)*(1.-smoothstep(.071,.27,height));
        gl_FragColor=vec4(.003,.002,.001,a*fade*(.22+.29*day)*(1.-rain*.54));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const shade=new T.Mesh(geo,contact)
  shade.name=contact.name
  shade.frustumCulled=false
  return {geo,drop,twist,stock,shade,foliage,rain,sun,day}
}

function suspended(texture:T.Texture,capacity:number) {
  const {geo,add}=lattice(capacity,1,1)
  const location=add('location',4), life=add('life',4)
  const sun={value:new T.Vector3()}, clear={value:1}
  const mat=new T.ShaderMaterial({
    name:'Breeze / drifting silk and dust',transparent:true,depthWrite:false,lights:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.lights),sun,clear,sheet:{value:texture}},
    vertexShader:sheetUV+/* glsl */`
      #include <common>
      #include <shadowmap_pars_vertex>
      uniform vec3 sun;
      attribute vec4 location, life;
      varying vec2 st;
      varying vec3 light;
      void main(){
        vec4 worldPosition=modelMatrix*vec4(location.xyz,1.);
        vec4 mvPosition=viewMatrix*worldPosition;
        vec3 transformedNormal=mat3(viewMatrix)*vec3(0.,1.,0.);
        #include <shadowmap_vertex>
        float tuft=life.w;
        float d=length(mvPosition.xyz);
        float fade=smoothstep(.53,1.58,d)*(1.-smoothstep(4.,7.6+tuft*3.,d));
        float theta=life.y+.64*sin(life.z+life.y);
        float c=cos(theta),s=sin(theta);
        vec2 shape=position.xy*vec2(mix(1.,.84+.15*sin(life.z),tuft),1.);
        mvPosition.xy+=mat2(c,s,-s,c)*shape*location.w;
        vec3 look=normalize(worldPosition.xyz-cameraPosition);
        float forward=max(.0,dot(look,sun));
        light=vec3(.14+.86*forward*forward,life.x*fade,tuft);
        st=uv;
        gl_Position=projectionMatrix*mvPosition;
      }
    `,
    fragmentShader:sheetUV+/* glsl */`
      #include <common>
      #include <packing>
      #include <shadowmap_pars_fragment>
      uniform bool receiveShadow;
      #include <shadowmask_pars_fragment>
      uniform sampler2D sheet;
      uniform float clear;
      varying vec2 st;
      varying vec3 light;
      void main(){
        // Scattering is directional and shadow tested, never additive. A
        // fleck in the shade of a house disappears even against a dark wall.
        float sunlit=getShadowMask();
        float fade=light.y*clear;
        vec2 q=st*2.-1.;
        float halo=max(.0,1.-dot(q,q));
        float scatter=sunlit*light.x;
        vec3 color=vec3(1.,.902,.725)*(.47+.77*scatter);
        float alpha=halo*halo*scatter*.37;
        if(light.z>.5) {
          vec4 silk=texture2D(sheet,sheetUV(st,7.));
          color=silk.rgb*(.31+.59*sunlit+.5*scatter);
          alpha=silk.a*(.38+.52*sunlit);
        }
        gl_FragColor=vec4(color,alpha*fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const mesh=new T.Mesh(geo,mat)
  mesh.name=mat.name
  mesh.receiveShadow=true
  mesh.frustumCulled=false
  return {mesh,geo,location,life,sun,clear}
}

export default function breeze(ctx:Context):System {
  const low=ctx.tier==='low'||ctx.mobile
  const particles=new Drift(ctx,low)
  const texture=typeof document==='undefined' ? new T.Texture()
    : new T.TextureLoader().load(import.meta.env.BASE_URL+'breeze/windfall.webp')
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=low?2:4
  const leaves=windfall(texture,low,particles.limit), air=suspended(texture,particles.specks)
  const root=new T.Group()
  root.name='Breeze'
  root.add(leaves.foliage,leaves.shade,air.mesh)
  root.visible=false
  ctx.root.add(root)
  const smooth=T.MathUtils.smoothstep
  let disposed=false
  return {
    step(dt){if(!disposed)particles.step(dt)},
    onEvent(event){
      if(disposed)return
      if(event.kind==='ui' && event.action==='reset'){
        root.visible=false
        particles.reset()
      }
      if(event.kind==='hit')particles.hit(event.hit)
    },
    update(f){
      if(disposed)return
      const c=ctx.camera.position
      if(c.y>particles.range+2 || f.mode==='globe'){
        if(root.visible)particles.reset()
        root.visible=false
        return
      }
      particles.sync()
      root.visible=true
      leaves.sun.value.copy(f.sun)
      leaves.day.value=f.daylight
      leaves.rain.value=f.storm??0
      let i=0
      for(const p of particles.blades) {
        if(p.lost)continue
        const d2=(p.x-c.x)**2+(p.y-c.y)**2+(p.z-c.z)**2
        if(d2>particles.range**2 || d2<.044)continue
        const life=p.expires-f.time
        const span=smooth(life,0,1.76)*(p.expires===Infinity?1:1-smooth(life,20.65,21))
        const size=p.size*span*(1-smooth(d2,particles.range**2*.52,particles.range**2))*smooth(d2,.044,.37)
        const airborne=smooth(p.y-p.bed,0,.114)
        const nod=Math.sin(p.phase*6.28+f.time*(5.32+3*p.vent))
        leaves.drop.setXYZW(i,p.x,p.y+.0024,p.z,size)
        leaves.twist.setXYZW(i,p.yaw,p.roll*airborne,nod*.72*airborne,p.phase)
        leaves.stock.setXYZ(i++,p.tile,p.bed,p.vent)
      }
      leaves.geo.instanceCount=i
      leaves.foliage.visible=leaves.shade.visible=i>0
      if(i)leaves.drop.needsUpdate=leaves.twist.needsUpdate=leaves.stock.needsUpdate=true
      air.sun.value.copy(f.sun)
      air.clear.value=smooth(f.daylight,.14,.71)*(1-.95*(f.storm??0))*(f.reducedMotion?.32:1)
      i=0
      if(air.clear.value>.02 && c.y<14)for(const p of particles.air){
        const alpha=smooth(p.age,0,.94)*smooth(p.life-p.age,0,.95)*smooth(p.y,.16,.42)
        if(alpha<.005)continue
        air.location.setXYZW(i,p.x,p.y,p.z,p.size)
        air.life.setXYZW(i++,alpha,(p.phase-.5)*1.9,p.age*2.3,p.tuft?1:0)
      }
      air.mesh.visible=i>0
      air.geo.instanceCount=i
      if(i)air.location.needsUpdate=air.life.needsUpdate=true
    },
    dispose(){
      if(disposed)return
      disposed=true
      particles.reset()
      root.removeFromParent()
      leaves.foliage.material.dispose()
      leaves.shade.material.dispose()
      leaves.geo.dispose()
      air.mesh.material.dispose()
      air.geo.dispose()
      texture.dispose()
    }
  }
}
