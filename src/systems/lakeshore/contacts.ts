import * as T from 'three'
import { Builder,type P } from './batch'
import { beachFloor } from './sites'
import type { Motion } from './motion'

// Compact, soft contact patches for the small gap between the sun's shadow
// receiver bias and the feet of beach furniture. They disappear upon impact.
export function contactShade(motion:Motion,low:boolean) {
  const g=new Builder(low)
  for(const b of motion.bodies) {
    if(!b.block||b.y<.059||b.force>.8)continue
    g.begin(b,low?53:104)
    const [w,d,h]=b.block,cs=Math.cos(b.yaw),sn=Math.sin(b.yaw)
    function stamp(x:number,z:number,width:number,depth:number,col:number) {
      const point=(u:number,v:number):P=>{
        const a=x+u*width*.5,c=z+v*depth*.5
        const y=beachFloor(motion.strips,b.x+a*cs+c*sn,b.z+c*cs-a*sn)??b.y
        return [a,y-b.y+.023,c]
      }
      g.panel(point(-1,-1),point(-1,1),point(1,1),point(1,-1),col,5)
    }
    if(h>2){
      stamp(0,0,3.52,3.76,0xb8b8b8)
      for(const side of [-1,1]){
        stamp(.86*side,0,.72,3.04,0xffffff)
        stamp(.86*side,0,.48,2.93,0xffffff)
      }
    }else if(d>3){
      stamp(0,0,3.6,5.7,0xbfbfbf)
      for(const side of [-1,1])stamp(0,1.28*side,2.54,.57,0xffffff)
    }else if(b.force<.12){
      stamp(.2,.12,3.33,2.19,0xdddddd)
      stamp(-1.06,.36,1.37,2.68,0xeeeeee)
      stamp(1.24,.15,.7,.85,0xffffff)
    }else if(h<.2){
      stamp(0,0,w*1.67,d*1.62,0xeeeeee)
    }
  }
  const material=new T.MeshBasicMaterial({transparent:true,depthWrite:false,vertexColors:true,side:T.DoubleSide,
    forceSinglePass:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  material.customProgramCacheKey=()=>'lakeshore-contact'
  material.onBeforeCompile=s=>{
    s.vertexShader='varying vec2 vShadeUV;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvShadeUV=uv*2.-1.;')
    s.fragmentShader='varying vec2 vShadeUV;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 uv2=vShadeUV*vShadeUV;
      float edge=dot(uv2,uv2);
      diffuseColor.a=.42*diffuseColor.r*(1.-smoothstep(.0,1.,edge));
      diffuseColor.rgb=vec3(.042,.026,.014);
    `)
  }
  const batch=g.bake('foot shadows',material,false)
  return {...batch,dispose(){batch.dispose();material.dispose()}}
}
