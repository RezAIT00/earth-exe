import {
  BufferGeometry,DoubleSide,Float32BufferAttribute,MeshDepthMaterial,MeshLambertMaterial,
  RGBADepthPacking,Vector3,type Texture,type Vector4,
} from 'three'
import {rng} from '../../core/math'

// Shrubs fill the space between the fronds and the first tree limbs. Shoots
// share a branching skeleton across all three LODs, even as a small twig
// collapses to a single spray. Each shoot uses one of 16 leaf photographs.
export function shrubGeometry(tier:number,seed:number) {
  const pos:number[]=[],rgb:number[]=[],norm:number[]=[],uv:number[]=[],ids:number[]=[]
  const r=rng(seed),leaves=rng(2709+seed)
  const up=new Vector3(0,1,0)
  const head=new Vector3(),across=new Vector3(),turn=new Vector3()
  const p=new Vector3(),n=new Vector3()
  function push(point:Vector3,normal:Vector3,u:number,v:number,gain:number){
    pos.push(point.x,point.y,point.z)
    norm.push(normal.x,normal.y,normal.z)
    rgb.push(gain*(1+.17*point.y),gain,gain*.881)
    uv.push(u,v)
  }
  function cane(start:Vector3,end:Vector3,w:number){
    head.subVectors(end,start).normalize()
    across.crossVectors(head,up).normalize()
    turn.crossVectors(across,head).normalize()
    const from=pos.length/3
    for(let j=0;j<3;j++){
      const a=j*2.094395
      n.copy(across).multiplyScalar(Math.cos(a)).addScaledVector(turn,Math.sin(a))
      push(p.copy(start).addScaledVector(n,w),n,-1,0,.47)
      push(p.copy(end).addScaledVector(n,w*.612),n,-1,1,.74)
      const i=from+2*j,k=from+2*((j+1)%3)
      ids.push(i,i+1,k,k,i+1,k+1)
    }
  }
  function fan(start:Vector3,end:Vector3,size:number,angle:number){
    const base=pos.length/3,cell=Math.floor(leaves()*16)
    const u=cell%4,v=Math.floor(cell/4),light=.37+.37*end.y+.341*leaves()
    head.subVectors(end,start).normalize()
    across.crossVectors(head,up).normalize().applyAxisAngle(head,angle)
    turn.crossVectors(head,across).normalize()
    for(let i=0;i<4;i++){
      const x=i===0||i===3?0:1,y=i<2?0:1
      p.copy(start).addScaledVector(head,size*(y-.078)).addScaledVector(across,size*(x-.5))
      n.set(p.x*1.84,.31+p.y,p.z*1.84).addScaledVector(turn,.79).addScaledVector(across,(x-.5)*.857).normalize()
      push(p,n,(u+.007+.986*x)*.25,(v+.993-.986*y)*.25,light*(y?.687:.351))
    }
    ids.push(base,base+1,base+2,base,base+2,base+3)
  }
  const bottom=new Vector3(),fork=new Vector3(),top=new Vector3(),origin=new Vector3(),tip=new Vector3()
  const shoots=10+Math.floor(r()*4)
  for(let i=0;i<shoots;i++){
    const bearing=2.399963*i+r()*.72
    const radius=.114+.584*Math.sqrt((i+.37)/shoots)
    const height=(1.05-Math.min(1,radius*radius*1.88)*.42)*(.79+.32*r())
    const [dx,dz]=[Math.cos(bearing),Math.sin(bearing)]
    bottom.set(dx*radius*.17,-.032,dz*radius*.17)
    top.set(dx*radius,height,dz*radius)
    fork.copy(bottom).lerp(top,.56)
    fork.y+=r()*.093
    fork.z+=(r()-.5)*.19
    if(tier<2){cane(bottom,fork,.0082);cane(fork,top,.0052)}
    else cane(bottom,top,.008)
    for(let j=0;j<9;j++){
      const a=bearing+(j%2?1:-1)*(.563+r()*1.412)
      const t=(j+.63)/9
      const reach=.11+.139*r()
      origin.copy(fork).lerp(top,2*t-1)
      if(t<.5)origin.copy(bottom).lerp(fork,2*t)
      tip.copy(origin).add(new Vector3(Math.cos(a)*reach,.054+.143*r(),Math.sin(a)*reach))
      if(tier===2&&(i+j)%2===0)continue
      if(tier===0)cane(origin,tip,.0035)
      const size=(.205+.122*leaves())*(tier===0?1:tier===1?1.36:1.75)
      fan(origin,tip,size,leaves()*5.5)
      if(tier!==0)continue
      for(let k=0;k<2;k++){
        const dir=a+(k?1.09:-1.03)
        const second=origin.clone().lerp(tip,.38+leaves()*.48)
        const apex=second.clone().add(new Vector3(Math.cos(dir)*reach,leaves()*.163,Math.sin(dir)*reach))
        fan(second,apex,.112+leaves()*.126,leaves()*5.5)
      }
    }
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(pos,3))
  g.setAttribute('normal',new Float32BufferAttribute(norm,3))
  g.setAttribute('uv',new Float32BufferAttribute(uv,2))
  g.setAttribute('color',new Float32BufferAttribute(rgb,3))
  g.setIndex(ids)
  return g
}


export function brushMaterials(texture:Texture,air:{value:Vector4}){
  const material=new MeshLambertMaterial({side:DoubleSide,map:texture,vertexColors:true,alphaTest:.36})
  material.defines={FINE_SCATTER:1}
  material.name='Grove / understory'
  const depth=new MeshDepthMaterial({side:DoubleSide,map:texture,depthPacking:RGBADepthPacking,alphaTest:.39})
  for(const m of [material,depth]){
    m.customProgramCacheKey=()=>m===depth?'thicket depth':'thicket brush'
    m.onBeforeCompile=s=>{
      s.uniforms.air=air
      s.vertexShader='uniform vec4 air;\n'+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec2 p=instanceMatrix[3].xz+position.xz;
        float phase=dot(p,vec2(.53,-.37))+.21*sin(p.x*7.1+position.y*5.);
        float gust=sin(air.z*1.92+phase)+.29*sin(air.z*3.46+p.y*2.55);
        transformed.xz+=air.xy*gust*.0091*position.y*position.y;
      `)
      s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`
        vec4 sampleTex=texture2D(map,vMapUv,-.91);
        sampleTex.rgb=mix(sampleTex.rgb,vec3(dot(sampleTex.rgb,vec3(.21,.695,.095))),.274);
        if(vMapUv.x<0.)sampleTex=vec4(.169,.121,.058,1.);
        diffuseColor*=sampleTex;
      `)
      if(m===material)s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        #if NUM_DIR_LIGHTS>0
          float back=max(0.,-dot(geometryViewDir,directLight.direction));
          reflectedLight.directDiffuse+=diffuseColor.rgb*directLight.color*vec3(1.36,1.13,.62)*(.032+.22*back*back);
        #endif
      `)
    }
  }
  return {material,depth,dispose(){material.dispose();depth.dispose()}}
}
