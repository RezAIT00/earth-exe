import * as T from 'three'
import { rng } from '../../core/math'
import { Model, v } from '../streets/model'

/** A flush, open tree well on narrow paved margins. Scatter broken chips
 * and small grass tufts along the rim over a scanned mulch surface. */
export function bed(mulchMap:T.Texture,low:boolean){
  const m=new Model(),r=rng(76117),c=new T.Color(),up=v(0,1,0)
  const edge=.463
  const ground=(x:number,z:number)=>{
    const center=Math.hypot(x,z)
    const rim=Math.max(Math.abs(x)/.897,Math.abs(z)/edge)
    const light=(.59+.27*r())*(rim>.98?.49:1)*(.51+.49*T.MathUtils.smoothstep(center,.09,.48))
    return m.vertex(v(x,.009+.009*r(),z),up,c.setScalar(light),.5+x*.553,.5+z*1.06,1)
  }
  for(let k=0;k<=9;k++)for(let j=0;j<=16;j++){
    const i=ground((j/8-1)*.897,(k/4.5-1)*edge)
    if(j&&k)m.indices.push(i-18,i-1,i,i-18,i,i-17)
  }
  for(const s of [-1,1]){
    m.box(0,.016,s*edge,1.81,.022,.015,0x423d32)
    m.box(s*.9,.016,0,.016,.022,.92,0x423d32)
  }
  for(let j=0;j<(low?45:161);j++){
    const x=(r()-.5)*1.72,z=(r()-.5)*.86
    if(x*x+z*z<.077)continue
    const mulch=Math.abs(x)<.68&&Math.abs(z)<.34||r()<.56
    const n=mulch?2:6
    const base=mulch?(r()<.4?0x724f36:0x956d49):r()<.24?0x9c984d:0x6e863e
    for(let k=0;k<n;k++){
      const a=r()*6.28,s=Math.sin(a),q=Math.cos(a),w=.004+r()*.006
      const h=mulch?.011+r()*.007:.016+r()*.046
      const width=mulch?.047:.023+r()*.036
      const i=m.tags.length
      c.setHex(base).multiplyScalar(.51+.3*r())
      const normal=v(s*.28,.94,q*.28).normalize()
      m.vertex(v(x-q*w,.014,z+s*w),normal,c,.78,.55)
      m.vertex(v(x+q*w,.014,z-s*w),normal,c,.76,.54)
      m.vertex(v(x+width*s,h+.017,z+width*q),normal,c.multiplyScalar(1.92),.77,.59)
      m.indices.push(i,i+1,i+2)
    }
  }
  const material=new T.MeshLambertMaterial({map:mulchMap,vertexColors:true,side:T.DoubleSide})
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying float groundTile; attribute float tag;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n groundTile=tag;')
    shader.fragmentShader='varying float groundTile;\n'+shader.fragmentShader.replace('#include <map_fragment>',
      'if(groundTile>.5)diffuseColor.rgb*=texture2D(map,vMapUv).rgb;')
  }
  return {geometry:m.build(),material}
}
