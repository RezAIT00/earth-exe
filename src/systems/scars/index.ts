import { BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute,
  Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion,
  RepeatWrapping, SRGBColorSpace, TextureLoader, Vector3, Vector4, Euler, type Material,type Ray,type Texture } from 'three'
import type { Context, System, XZ } from '../../core/types'
import { clamp, rng } from '../../core/math'
import {ejecta} from './ejecta'
import {impactBed} from './impact'
export {dryRadius} from './impact'
import {apertures, emptyApertures, type Landforms} from './landforms'
import {makeFault, type Fault} from './fault'
import {scree} from './scree'

export interface Basin {x:number; z:number; size:number; seed:number; terrain?:Context['soilHeight']}
const limit=8
const tau=Math.PI*2
// The rim and its walkable support share this exact radial profile. Streets
// stay flush beyond the rim. Leave harbour water under the deepest dry point.
export function elevation(b:Basin,r:number,a:number){
  // Long faults across the substrate and smaller slumps along the wall
  // deform both sides of the lip. The material that clears it settles in a
  // broad, low apron instead of making a second steep face on the outside.
  const offset=b.seed%853*.253
  const f=r/b.size,x=f*Math.cos(a),z=f*Math.sin(a)
  const shear=Math.sin(x*11+z*6+offset)*Math.cos(x*3-z*12-offset*.3)
  const veins=Math.abs(Math.sin(x*24-z*17+offset+2*shear)*Math.cos(z*25+x*4))
  const seam=Math.sin(x*38+z*31-offset)*Math.cos(x*27-z*44+shear)
  const fold=.062*Math.sin(a*3+offset)+.036*Math.cos(a*5-offset*.6)
    +.048*shear+.035*(veins-.4)+.018*seam
  const d=f*(1+fold),delta=d-.704
  const lee=Math.sin(2*a+offset)*.5+.5
  const depth=1.492*clamp((.67-d)*2.26,0,1)**1.6
  const crest=Math.exp(-Math.abs(delta)*(delta<0?12.6:8.2))
  const skirts=Math.max(0,1-Math.abs(delta)*(delta<0?6.2:2.6))
  const height=.246+.298*lee+.155*Math.cos(5*a-offset)+.14*shear+.12*seam
  const slump=clamp(.67+shear*.5+.23*veins+.17*seam,.17,1.1)
  const ridge=.84*crest*clamp(height,.13,.82)+.29*skirts*slump
  const grains=.037*Math.sin(x*95+z*84+offset)+.045*Math.sin(z*118-x*24-8*shear)
  const bed=(.127*shear+.098*seam+.28*(veins-.3)+grains)*Math.min(1,3*f)
  const edge=clamp((f-.86)*3.8,0,1)
  const lip=(1.13+b.size*.064)*ridge+bed*(.81+.96*skirts)
  return Math.max(-1.444,.189+(1-edge)*lip-depth-edge*.59)
}
// Gradually hand the bed back to the original dunes and park slopes. No
// porch steps, rubble or other dynamic obstacles enter this stable sample.
function grade(b:Basin,x:number,z:number,d:number) {
  if(!b.terrain||d<.35)return 0
  const height=b.terrain(x,z)
  if(height===undefined)return 0
  const t=Math.min(1,(d-.35)*3.05)
  return Math.max(0,height-.16)*t*t*(3-2*t)
}
export function surfaceHeight(b:Basin,x:number,z:number){
  const dx=x-b.x,dz=z-b.z
  const squared=dx*dx+dz*dz
  if(!b.size||squared>b.size*b.size*1.3689)return
  const dist=Math.sqrt(squared)
  const y=elevation(b,dist,Math.atan2(dz,dx))
  return dist<b.size*.704||y>.165?y+grade(b,x,z,dist/b.size):undefined
}
// Clip each candidate ray to the impact's horizontal disk and vertical
// extent. Outside these short intervals the old street plane is exact.
export function terrainRay(basins:Basin[],ray:Ray,max:number) {
  const {origin:o,direction:d}=ray
  if(!basins.length||o.y>16&&d.y>=0)return
  const flat=d.y<-.00001?-o.y/d.y:Infinity
  const horizontal=d.x*d.x+d.z*d.z
  let nearest=max,cut=false
  for(const b of basins){
    if(!b.size)continue
    const x=o.x-b.x,z=o.z-b.z
    const dot=x*d.x+z*d.z
    const c=x*x+z*z-(b.size*1.17)**2
    const discriminant=dot*dot-horizontal*c
    if(discriminant<0||horizontal<1e-10&&c>0)continue
    const edge=Math.sqrt(discriminant)
    let start=horizontal>1e-10?Math.max(0,(-dot-edge)/horizontal):0
    let end=horizontal>1e-10?Math.min(nearest,(-dot+edge)/horizontal):nearest
    if(d.y<-.00001) {
      start=Math.max(start,(16-o.y)/d.y)
      end=Math.min(end,(-1.54-o.y)/d.y)
    }else if(d.y>.00001)end=Math.min(end,(16-o.y)/d.y)
    if(start>end)continue
    if(flat>=start&&flat<=end&&surfaceHeight(b,o.x+d.x*flat,o.z+d.z*flat)!==undefined)cut=true
    for(let t=start;t<=end+.64;t+=.64) {
      const px=o.x+t*d.x,pz=o.z+t*d.z
      const ground=surfaceHeight(b,px,pz)
      if(ground===undefined||o.y+t*d.y>ground)continue
      let lo=Math.max(start,t-.64),hi=Math.min(t,end)
      for(let j=0;j<8;j++) {
        const m=(lo+hi)*.5
        if(o.y+d.y*m>(surfaceHeight(b,o.x+d.x*m,o.z+d.z*m)??-Infinity))lo=m
        else hi=m
      }
      nearest=Math.min(nearest,hi)
      break
    }
  }
  return nearest<max&&(cut||flat<=0||nearest<flat)?nearest:undefined
}

function suppress(mat:Material,craters:Vector4[],active:{value:number},relief?:Landforms,aggregate?:Texture){
  const patch=mat.onBeforeCompile,prev=mat.customProgramCacheKey()
  mat.customProgramCacheKey=()=>prev+'-impacts'
  mat.onBeforeCompile=function(shader,renderer){
    patch.call(this,shader,renderer)
    shader.uniforms.impactCuts={value:craters}
    shader.uniforms.cutCount=active
    if(relief)Object.assign(shader.uniforms,relief.uniforms)
    shader.vertexShader='varying vec2 basinCoord;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      basinCoord=position.xz;
    `)
    shader.fragmentShader=(relief?apertures:'')+'varying vec2 basinCoord;uniform int cutCount;uniform vec4 impactCuts[8];\n'+ejecta+shader.fragmentShader
      .replace('#include <clipping_planes_fragment>',`
      #include <clipping_planes_fragment>
      ${relief?'if(pitOpen(basinCoord,false))discard;':''}
      float carbonDust=0.;
      for(int ci=0;ci<8;ci++){
        if(ci>=cutCount)break;
        carbonDust=max(carbonDust,ashCover(basinCoord,impactCuts[ci]));
      }
      if(carbonDust>1.)discard;
    `)
    if(aggregate){
      // Shade gravel in the same sun, shadow and sky as the original street.
      // Reuse the road's packed slopes to fit WebGL's 16 sampler budget
      // even when residential frontage, wet reflections and shadows overlap.
      shader.uniforms.uAshGravel={value:aggregate}
      shader.fragmentShader='uniform sampler2D uAshGravel;\n'+shader.fragmentShader.replace('#include <lights_physical_fragment>',`
        if(carbonDust>.001){
          vec2 uvAsh=basinCoord*.382;
          float chunks=ashNoise(uvAsh*.73+vec2(9.14,4.87));
          float strata=ashNoise(uvAsh*2.17+chunks*.93);
          float worn=smoothstep(.11,.99,carbonDust+(.16*strata+.12*chunks-.14));
          vec3 gravel=texture2D(uAshGravel,uvAsh).rgb;
          vec2 slopes=(grain.gb-.5)*1.36;
          float chip=texture2D(uAshGravel,mat2(.937,-.349,.349,.937)*uvAsh*3.97).g;
          float layer=mix(.32,1.,smoothstep(.236,.733,chunks*.6+.4*strata));
          vec3 cinder=ashTint(diffuseColor.rgb,carbonDust,basinCoord);
          vec3 flake=mix(vec3(.28,.262,.239),vec3(.088,.073,.067),worn);
          float grit=clamp(.29+2.51*chip+1.12*gravel.r,.23,1.92);
          vec3 residue=(cinder*(.75+.345*strata)*grit+flake*gravel*(.74+2.35*chunks)*layer);
          // Carbon is a dark diffuse deposit. Preserve the relief and
          // faint road markings underneath the thinner outer ash.
          float soot=smoothstep(.08,.83,carbonDust-.19*(strata-.5));
          vec3 remnant=diffuseColor.rgb*vec3(.081,.065,.051)*(.57+.41*layer);
          diffuseColor.rgb=mix(cinder,residue*.348+remnant,soot);
          normal=normalize(normal+(viewMatrix*vec4(slopes.x,0.,-slopes.y,0.)).xyz*(layer*worn*.98));
          roughnessFactor=mix(roughnessFactor,.931,worn);
          metalnessFactor*=1.-worn;
        }
        #include <lights_physical_fragment>
      `)
    }else shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight=ashTint(outgoingLight,carbonDust,basinCoord);
      #include <opaque_fragment>
    `)
  }
}
// An offset triangulated grid keeps the centre free of spokes, and gives
// every patch of hot asphalt a similar density in world space.
export function crater(b:Basin,birth:number,high:boolean){
  const geo=new BufferGeometry(), width=high?132:76
  const pos:number[]=[],uv:number[]=[],data:number[]=[],indices:number[]=[]
  const random=rng(b.seed)
  for(let j=0;j<=width;j++){
    for(let i=0;i<=width;i++){
      const dx=(i-width*.5+(random()-.5)*.55)*2.45/width
      const dz=(j-width*.5+(random()-.5)*.55)*2.45/width
      const radial=Math.sqrt(dx*dx+dz*dz)
      const x=b.x+b.size*dx,z=b.z+b.size*dz
      // The dry floor must clear even the highest possible combination of
      // open-water swell components beneath it (-1.8 + .262 metres).
      const y=Math.max(-1.477,elevation(b,radial*b.size,Math.atan2(dz,dx))+(.5-random())*.194)
      pos.push(x,y+grade(b,x,z,radial),z)
      uv.push(x*.099,z*.099)
      data.push(-radial,random(),birth,y)
      if(j>0&&i>0&&radial<1.13+4/width){
        const se=j*(width+1)+i,sw=se-1,ne=se-width-1,nw=ne-1
        if(random()<.5)indices.push(nw,sw,se,nw,se,ne)
        else indices.push(nw,sw,ne,ne,sw,se)
      }
    }
  }
  geo.setIndex(indices)
  geo.setAttribute('position',new Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2))
  geo.setAttribute('rupture',new Float32BufferAttribute(data,4))
  geo.computeVertexNormals()
  return geo
}


function texture(name:string,normal=false) {
  const t=new TextureLoader().load(import.meta.env.BASE_URL+'materials/'+name+(normal?'-nor':'-diff')+'.webp')
  if(!normal)t.colorSpace=SRGBColorSpace
  t.wrapS=t.wrapT=RepeatWrapping
  t.anisotropy=4
  return t
}
export default function scars(ctx:Context):System{
  const cuts=Array.from({length:limit},()=>new Vector4())
  const used={value:0},time={value:0}
  ctx.cutGround=mat=>suppress(mat,cuts,used,ctx.landforms)
  const basins:Basin[]=[]
  const marks:Mesh[]=[]
  const ruptures:Fault[]=[]
  ctx.city.impactSurface=(ray,max)=>{
    let t=terrainRay(basins,ray,max)
    for(const fault of ruptures)t=fault.intercept(ray,t??max,ctx.frame.time)??t
    return ctx.landforms?.intercept(ray,max,t)??t
  }
  const debris:Mesh[]=[]
  const root=new Group()
  root.name='Ruptured pavement'
  ctx.root.add(root)
  const surf=texture('rubble'),normal=texture('rubble',true)
  const materials=new Set<Material>()
  ctx.root.getObjectByName('Ground')?.traverse(child=>{
    if(child instanceof Mesh&&child.material instanceof Object&&!materials.has(child.material)){
      const mat=child.material
      materials.add(mat)
      const floor=mat.name==='Ground / street'||mat.name==='Ground / paving'
      suppress(mat,cuts,used,ctx.landforms,floor?surf:undefined)
    }
  })
  const ash=new MeshStandardMaterial({map:surf,normalMap:normal,roughness:.83,side:DoubleSide})
  ash.name='Broken street'
  ash.onBeforeCompile=shader=>{
    shader.uniforms.now=time
    Object.assign(shader.uniforms,ctx.landforms?.uniforms??emptyApertures())
    shader.vertexShader='varying vec2 stratumXZ;attribute vec4 rupture;varying vec3 fissure;varying vec2 slip;uniform float now;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      stratumXZ=position.xz;
      slip=vec2(rupture.w,step(rupture.x,0.));
      fissure=vec3(abs(rupture.x),rupture.y,now-rupture.z);
      // The street is cut on the impact tick. Keep an opaque bed there
      // immediately and raise only the displaced rim as pressure arrives.
      // The moving fault ridges retain their original delayed emergence.
      if(slip.y>.5){
        float lift=smoothstep(-.032,.193,fissure.z-.068*fissure.x);
        transformed.y=mix(min(position.y,.021),position.y,lift);
      }else{
        transformed.y=mix(slip.x,position.y,smoothstep(-.045,.285,fissure.z));
      }
    `)
    shader.fragmentShader=apertures+'varying vec2 stratumXZ;varying vec3 fissure;varying vec2 slip;\n'+ejecta+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      if(pitOpen(stratumXZ,false))discard;
      float rubbleValue=dot(diffuseColor.rgb,vec3(.29,.61,.1));
      float macro=texture2D(map,mat2(.234,-.248,.248,.234)*vMapUv+vec2(.371,.263)).g;
      float ore=texture2D(map,vMapUv*1.94+.08*macro).r;
      // The interior is mostly cold, upturned soil. Only fractured deposits
      // of fused debris retain heat. Windrows of pale ash interrupt the char.
      vec2 strata=mat2(.859,.512,-.512,.859)*vMapUv;
      float drift=ashNoise(strata*vec2(.29,.752)+vec2(.81,1.53));
      float ash=ashNoise(strata*vec2(1.63,2.93)+vec2(1.91,.99)*drift);
      float scale=ashNoise(vMapUv*vec2(6.81,4.53)+ash*.81);
      float deposit=clamp(.51*drift+.31*ash+.18*scale+.22*(fissure.y-.5),0.,1.);
      float bank=smoothstep(.487,.714,deposit);
      float cold=1.-smoothstep(.02,.59,abs(drift-.226)+.46*abs(ash-.262));
      float age=max(fissure.z,0.);
      float hot=(1.-smoothstep(.06,.81,fissure.x-.21*(macro-.24)))*
        exp(-age*mix(.51,.069,bank))*(.096+.904*bank)*slip.y;
      float cavity=1.-smoothstep(.048,.18,rubbleValue+.086*(ore-.35));
      float ember=cavity*smoothstep(.22,.69,fissure.y+macro*.66-.19);
      float flank=fissure.x+.151*(fissure.y-.6)+.096*(ore-.38);
      float rim=smoothstep(.365,.776,flank);
      float ashBand=1.-smoothstep(.72,1.03,flank);
      float crack=abs(macro-.213+.056*sin(vMapUv.x*6.+7.*ore));
      float seamWidth=clamp(.4*fwidth(crack),.001,.076);
      float vein=(1.-smoothstep(.001,.008+seamWidth,crack))*(.009/(.009+seamWidth))
        *smoothstep(.267,.671,fissure.y+.61*ore);
      vec3 charcoal=mix(vec3(.101,.081,.069),vec3(.42,.293,.226),rim);
      charcoal*=mix(.436,1.,ashBand);
      // Soil in the uplift is brightest where the wall just sheared.
      // Carbon blankets the low ground on both sides of the break.
      float exposed=smoothstep(.13,2.51,slip.x+.51*(macro-.24)+.53*(fissure.y-.5));
      float silt=smoothstep(-1.24,.38,slip.x+.73*(ore-.3));
      vec3 soil=mix(vec3(.054,.047,.044),vec3(.085,.064,.048),silt);
      soil=mix(soil,vec3(.294,.185,.118),exposed*.82+.1*rim);
      soil*=.524+.49*smoothstep(.038,.396,macro)+.153*ore;
      soil*=mix(.47,1.35,smoothstep(.27,.762,.6*ash+.4*scale));
      vec3 dust=vec3(.165,.153,.14)*(.72+.54*scale);
      soil=mix(soil,dust,cold*cold*(.29+.57*ash)*(.93-.61*exposed));
      soil*=mix(vec3(1.),vec3(.61,.59,.58),bank*.66);
      charcoal=mix(charcoal,soil,slip.y);
      float granular=.662+.536*fissure.y+.42*(ore-.28);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.81,.77,.75)*ore,.28*slip.y)*charcoal*granular*(1.-.69*vein)+vec3(.0015);
      if(slip.y<.5){
        // Soil core in shadow, dry mineral facets and brighter fractured
        // aggregate. Individual pieces keep the colour of weathered paving.
        float grade=fract(fissure.y);
        float rimLight=smoothstep(.039,.2,fissure.x+.028*(ash-.4));
        float grain=.61+.59*macro+.37*ore+.27*ash;
        vec3 broken=mix(vec3(.042,.036,.031),vec3(.427,.368,.316),rimLight);
        if(fissure.y>1.)broken=vec3(.28,.247,.213)*(.74+.69*grade);
        if(fissure.y>2.)broken=mix(vec3(.161,.167,.169),vec3(.665,.634,.601),grade*grade);
        vec3 stone=texture2D(map,vMapUv).rgb;
        vec3 dirt=mix(stone,vec3(ore),.24);
        diffuseColor.rgb=broken*(dirt*.82+.056)*grain*(.6+.62*grade)*(1.-.43*vein)+.00056;
      }
      float flicker=.73+.16*sin(fissure.z*5.4+vMapUv.y*5.+ash*11.)+.11*sin(7.1*fissure.z-12.*scale);
      float bed=hot*smoothstep(.15,.78,ash+scale*.26-.15);
      float gas=bed*(.38*ember+vein*1.19)*flicker;
      vec3 thermal=mix(vec3(.52,.019,.001),vec3(4.63,.635,.038),smoothstep(.027,.43,gas));
      totalEmissiveRadiance+=thermal*(gas+.025*bed);
    `).replace('#include <opaque_fragment>',`
      float contact=slip.y*smoothstep(.57,.709,flank)*(1.-smoothstep(.16,1.54,slip.x+(.36*ore-.09)));
      if(contact>.001){
        vec3 apron=ashTint(outgoingLight,1.,vMapUv/.099);
        outgoingLight=mix(outgoingLight,apron,contact*.966);
      }
      #include <opaque_fragment>
    `)
  }
  function shard(detail:number){
    const rocksGeo=new IcosahedronGeometry(1,detail)
    // Split crust and erratic shards. A broken face and a low flat base
    // give them weight against the surface instead of identical round piles.
    const v=rocksGeo.getAttribute('position')
    for(let i=0;i<v.count;i++){
      const x=v.getX(i),y=v.getY(i),z=v.getZ(i)
      const k=.951+.134*Math.sin(x*6+z*3.6)*Math.cos(z*5.971-y*4.33)
      v.setXYZ(i,x*k+.31*y,Math.max(-.48,Math.min(y*k,.677+.136*z+.04*x)),z*k)
    }
    rocksGeo.computeVertexNormals()
    return rocksGeo
  }
  const rocksGeo=shard(1),rocksFar=shard(0)
  const rocksMat=new MeshStandardMaterial({map:surf,normalMap:normal,roughness:.92,flatShading:true})
  const low=ctx.tier==='low',capacity=low?1500:4550
  const rocks=new InstancedMesh(rocksGeo,rocksMat,capacity)
  rocks.name='Impact ejecta'
  rocks.instanceMatrix.setUsage(DynamicDrawUsage)
  rocks.count=0;rocks.frustumCulled=false;rocks.receiveShadow=rocks.castShadow=true
  const chips=scree(ctx,cuts,used,rocksFar,rocksMat)
  root.add(rocks,chips.mesh)
  let head=0,slot=0
  const m=new Matrix4(),s=new Vector3(),q=new Quaternion(),p=new Vector3(),e=new Euler(),color=new Color()
  function place(x:number,y:number,z:number,scale:number,r:()=>number,fault?:number){
    p.set(x,y,z)
    if(fault!==undefined){
      q.setFromEuler(e.set(.23+r()*.73,Math.PI*.5-fault+.5*(r()-.5),r()*.6-.3,'YXZ'))
      s.set(scale*(1.16+r()*.75),scale*(.21+r()*.28),scale*(.68+r()*.42))
    }else{
      q.setFromEuler(e.set(r()*.9,r()*6,r()*.71))
      s.set(scale*(.7+r()),scale*(.36+r()*.52),scale*(.56+r()*.47))
    }
    rocks.setMatrixAt(head,m.compose(p,q,s))
    const c=fault===undefined ? .109+r()*.338 : .071+r()*.203
    // A cooler, dusty break on asphalt. Exposed soil flanks retain rust.
    const mineral=.5+.5*Math.sin(x*2.62+z*1.93)*Math.cos(z*.64-x*.18)
    rocks.setColorAt(head,color.setRGB(c,c*(.742+.237*mineral),c*(.61+.345*mineral)))
    head=(head+1)%capacity
    rocks.count=Math.min(capacity,rocks.count+1)
    rocks.instanceMatrix.needsUpdate=true
    rocks.instanceColor!.needsUpdate=true
  }
  function mount(list:Mesh[],geo:BufferGeometry,i:number){
    const old=list[i]
    if(old){old.removeFromParent();old.geometry.dispose()}
    const mesh=new Mesh(geo,ash)
    mesh.receiveShadow=true
    mesh.name='Scorched ground'
    root.add(mesh)
    list[i]=mesh
  }
  ctx.groundDamage=(x,z)=>{
    let best:number|undefined
    for(let i=0;i<ruptures.length;i++){
      const h=ruptures[i].surface(x,z,ctx.frame.time)
      if(h!==undefined&&(best===undefined||best<h))best=h
    }
    for(const b of basins) {
      const y=surfaceHeight(b,x,z)
      if(y!==undefined&&(best===undefined||best<y))best=y
    }
    return ctx.landforms?.height(x,z,best)??best
  }
  let faults=0
  function restore(){
    basins.length=ruptures.length=0
    for(const list of [marks,debris]){
      for(const mesh of list){mesh.removeFromParent();mesh.geometry.dispose()}
      list.length=0
    }
    faults=slot=head=rocks.count=used.value=0
    chips.invalidate();chips.mesh.visible=false;chips.mesh.count=0
  }
  return {
    onEvent(event){
      if(event.kind==='ui'&&event.action==='reset'){restore();return}
      if(event.kind==='hit'){
        const h=event.hit,bed=impactBed(ctx.city,h)
        if(!bed)return
        const {size,hole,inverse}=bed
        const b=basins[slot]={x:h.x,z:h.z,size,seed:h.seed,terrain:ctx.soilHeight}
        cuts[slot].set(b.x,b.z,hole,inverse)
        used.value=basins.length;chips.invalidate()
        mount(marks,size?crater(b,ctx.frame.time,!low):new BufferGeometry(),slot)
        marks[slot].visible=!!size
        slot=(slot+1)%limit
        if(!size)return
        const r=rng(h.seed^6980335)
        const clusters=Array.from({length:23},()=>({a:r()*tau,d:r()*.419+.56}))
        for(let i=0;i<(low?458:1010);i++){
          const pocket=i%3?clusters[i%clusters.length]:undefined
          const u=pocket?pocket.a+.24*(r()-.5):r()*tau
          const d=size*(pocket?pocket.d+.256*(r()-.5):.168+r()**.71*1.285)
          const x=b.x+d*Math.cos(u),z=b.z+d*Math.sin(u)
          if(ctx.city.waterAt(x,z))continue
          const a=.085+r()**3*size*(pocket ? .032 : .022)
          const y=ctx.groundDamage?.(x,z)??ctx.soilHeight?.(x,z)??ctx.pavingHeight?.(x,z)??.025
          place(x,y+.022*a,z,a,r,pocket?.a)
        }
        // Chunks break up into fans of smaller flakes. Concentrate the
        // secondary fall around a few vents instead of salting the whole pit.
        const fans=low?11:24
        for(let i=0;i<fans;i++){
          const direction=tau*r(),centre=(.07+.6*r())*size
          const dx=Math.cos(direction),dz=Math.sin(direction)
          const reach=(.037+r()*.19)*size,span=reach*(.11+r()*.23)
          const magnitude=.36+r()*.93
          for(let j=0;j<(low?10:19);j++){
            const t=r(),along=centre+reach*t,side=span*(.25+t)*(r()-.5)
            const x=b.x+dx*along-dz*side,z=b.z+dz*along+dx*side
            const y=surfaceHeight(b,x,z)
            if(y===undefined)continue
            const scale=(.12+1.21*(1.-t)**3)*magnitude
            place(x,y+.022*scale,z,scale,r,direction+.92*(r()-.5))
          }
        }
      }
      if(event.kind==='start'&&event.disaster.type==='quake'){
        const d=event.disaster
        const slot=faults++%5
        const fault=ruptures[slot]=makeFault(ctx,d,ctx.frame.time)
        mount(debris,fault.geometry,slot)
      }
      if(event.kind==='settle'&&event.y<4){
        const r=rng(event.seed),rr=Math.min(66,Math.sqrt(event.b.w*event.b.d)*.71)
        for(let i=0;i<(low?5:12);i++){
          const a=tau*r(),dist=rr*(.5+r()*.75)
          const x=event.x+Math.cos(a)*dist,z=event.z+Math.sin(a)*dist
          if(!ctx.city.waterAt(x,z))place(x,(ctx.groundDamage?.(x,z)??ctx.pavingHeight?.(x,z)??0)+.021,z,.28+r()*.97,r)
        }
      }
    },
    update(frame){
      time.value=frame.time;rocks.visible=!!rocks.count
      // Most fragments span a handful of pixels in orbit. Keep the full
      // broken silhouette at street height, with hysteresis during zoom.
      const altitude=ctx.camera.position.y
      if(altitude>222)rocks.geometry=rocksFar
      else if(altitude<181)rocks.geometry=rocksGeo
      chips.update()
      if(ctx.faultDust)for(const f of ruptures)f.vent(frame.time,ctx.faultDust)
    },
    dispose(){
      restore()
      root.removeFromParent();ctx.groundDamage=undefined;ctx.cutGround=undefined;ctx.city.impactSurface=undefined
      chips.mesh.dispose();rocks.dispose();rocksGeo.dispose();rocksFar.dispose();rocksMat.dispose();ash.dispose();surf.dispose();normal.dispose()
    }
  }
}
