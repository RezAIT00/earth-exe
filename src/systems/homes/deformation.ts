import {DataTexture,FloatType,RGBAFormat,type Material} from 'three'
import type {Home} from './contract'

const columns=256
export function transforms(homes:Home[],n:number) {
  const rows=Math.max(1,Math.ceil(n/columns))
  const rubble=new Uint8Array(n)
  const data=new Float32Array(rows*columns*16)
  const tx=new DataTexture(data,columns*4,rows,RGBAFormat,FloatType)
  tx.name='Residential floor transforms'
  const slabs=homes.flatMap(h=>h.b.sections)
  let first=true
  function update(){
    let changed=false
    for(let j=0;j<slabs.length;j++){
      const s=slabs[j],o=s.id*16
      const harm=Math.fround(1-s.integrity),heat=Math.fround(s.heat)
      const kind=s.phase==='intact'?0:s.phase==='falling'?1:s.phase==='settled'?2:3
      if(!first&&kind!==1&&kind===data[o+14]&&rubble[s.id]===data[o+15]&&data[o+12]===harm&&data[o+13]===heat)continue
      const m=s.matrix.elements
      for(let i=0;i<3;i++){
        data[o+i*4]=m[i];data[o+i*4+1]=m[i+4];data[o+i*4+2]=m[i+8];data[o+i*4+3]=m[i+12]
      }
      data[o+12]=harm;data[o+13]=heat;data[o+14]=kind;data[o+15]=rubble[s.id]
      changed=true
    }
    if(changed)tx.needsUpdate=true
    first=false
  }
  function bind(material:Material) {
    const base=material.onBeforeCompile, key=material.customProgramCacheKey()+'-home-floor-3'
    material.customProgramCacheKey=()=>key
    material.onBeforeCompile=function(shader,renderer){
      base.call(this,shader,renderer)
      shader.uniforms.homeSections={value:tx}
      shader.vertexShader=`
        attribute float partIndex;
        uniform highp sampler2D homeSections;
        vec2 damage;
      `+shader.vertexShader
        .replace(/attribute\s+(?:highp\s+)?vec2\s+damage\s*;/g,'')
        .replace(/void\s+main\s*\(\s*\)\s*\{/,`
        void main() {
          int code=int(partIndex+.5);
          int slab=code&32767;
          ivec2 tile=ivec2(4*(slab%256),slab/256);
          vec4 hx=texelFetch(homeSections,tile,0),hy=texelFetch(homeSections,tile+ivec2(1,0),0);
          vec4 hz=texelFetch(homeSections,tile+ivec2(2,0),0),meta=texelFetch(homeSections,tile+ivec2(3,0),0);
          damage=meta.xy;
        `)
        .replace('#include <beginnormal_vertex>',`
          #include <beginnormal_vertex>
          if(meta.z>.5 && code<32768){
            mat3 houseAxis=mat3(hx.xyz,hy.xyz,hz.xyz);
            vec3 ix=cross(houseAxis[1],houseAxis[2]),iy=cross(houseAxis[2],houseAxis[0]),iz=cross(houseAxis[0],houseAxis[1]);
            objectNormal=normalize(objectNormal*mat3(ix,iy,iz)+vec3(.00000001));
          }
        `)
        .replace('#include <begin_vertex>',`
          #include <begin_vertex>
          vec4 homeRest=vec4(transformed,1.);
          bool removed=meta.z>2.5 || ((code>=32768)!=(meta.w>.5));
          if(removed)transformed=vec3(0.,-12000.,0.);
          else if(code<32768)transformed=vec3(dot(hx,homeRest),dot(hy,homeRest),dot(hz,homeRest));
        `)
    }
  }
  update()
  return {update,bind,rubble,dispose(){tx.dispose()}}
}
