import * as T from 'three'
import { rng } from '../../core/math'
import { Model, v } from '../streets/model'

// Only nearby flowering trees shed petals. Loose clusters are small physical
// triangles and quads, not an overlay or a camera-facing particle system.
export function petals(air:{value:T.Vector4}) {
  const m=new Model(),r=rng(3718)
  const tint=new T.Color()
  for(let i=0;i<83;i++){
    const a=r()*Math.PI*2,radius=.49+r()*3.55
    const x=Math.cos(a)*radius,z=Math.sin(a)*radius
    const windborne=i<27,phase=r(),len=.012+.021*r()
    const height=windborne?0:.027+r()*.018
    const base=m.tags.length
    const c=Math.cos(a),s=Math.sin(a)
    tint.setRGB(.86+r()*.13,.46+r()*.29,.51+r()*.3)
    for(const [u,w] of [[-.38,-.72],[.51,-.36],[.35,.57],[-.25,.52]]){
      m.vertex(v(x+len*(u*c+w*s),height+len*u*.21,z+len*(u*s-w*c)),v(0,1,0),tint,phase,u,windborne?1:0)
    }
    m.indices.push(base,base+1,base+2,base,base+2,base+3)
  }
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  material.onBeforeCompile=shader=>{
    shader.uniforms.air=air
    shader.vertexShader='uniform vec4 air; attribute float tag;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      if(tag>.5) {
        float phase=uv.x+dot(instanceMatrix[3].xz,vec2(.15,.031));
        float f=fract(air.z*(.118+uv.x*.073)+phase);
        float angle=air.z*3.3+phase*7.2+f;
        transformed.y+=.034+5.9*(1.-f)+uv.y*.029*sin(angle*2.);
        transformed.xz+=vec2(sin(angle)*.29,cos(angle*1.3)*.19)+air.xy*(.05+.32*f);
      }
    `)
  }
  return {geometry:m.build(),material}
}
