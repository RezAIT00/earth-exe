import { Mesh, MeshStandardMaterial, SRGBColorSpace, TextureLoader } from 'three'
import type { Context, System } from './types'
import { surveyed } from './catalog'

// World projection is limited to fixed roof membranes. Use the assigned local
// detail material underneath: the coarse photographic pass fades at foot range
// and immediately drops out when a section starts any kind of displacement.
const roofLayer=/* glsl */`
  if(fKind==1 && fFace.z<.5 && orthoReady>.5 && fDamage.x>.84){
    vec2 orthoUV=.5+fWorldPos.xz/fSpan;
    vec3 film=texture2D(orthoScan,orthoUV).rgb;
    float v=dot(film,vec3(.25,.65,.10));
    vec3 membrane=mix(film,vec3(v),.21);
    vec3 tint=mix(vec3(1.02,1.009,.997),vec3(.72,.79,.87),smoothstep(.46,.8,fSeed)*.36);
    float factor=smoothstep(22.,139.,length(fWorldView));
    float reliable=smoothstep(.84,.995,fDamage.x);
    fFinish.color=mix(fFinish.color,(.049+membrane*.84)*tint*(.922+fDetail.x*.31),(.24+.63*factor)*reliable);
    fFinish.rough=mix(fFinish.rough,.87-.33*smoothstep(.29,.67,v),factor*.66);
  }
`

export function orthophoto(ctx:Context):System {
  const id=ctx.city.map.id
  if(!surveyed(id))return {dispose(){}}
  let disposed=false
  const ready={value:0}
  const low=ctx.tier==='low'||ctx.renderer.capabilities.maxTextureSize<4096
  const url=import.meta.env.BASE_URL+'survey/'+id+'-'+(low?'low':'high')+'.webp'
  const film=new TextureLoader().load(url,t=>{
    if(disposed){t.dispose();return}
    ready.value=1
  },undefined,()=>console.warn('Using local roof materials'))
  film.name='District roof orthophoto'
  film.colorSpace=SRGBColorSpace
  film.flipY=false
  film.anisotropy=low?2:6
  const queue=new Set<MeshStandardMaterial>()
  ctx.root.traverse(o=>{
    if(o instanceof Mesh && o.material instanceof MeshStandardMaterial && o.material.name==='District facades')queue.add(o.material)
  })
  for(const m of queue) {
    const original=m.onBeforeCompile,cache=m.customProgramCacheKey()
    m.customProgramCacheKey=()=>cache+'-survey'
    m.onBeforeCompile=function(shader,renderer){
      original.call(this,shader,renderer)
      shader.uniforms.orthoScan={value:film}
      shader.uniforms.orthoReady=ready
      shader.fragmentShader='uniform sampler2D orthoScan;uniform float orthoReady;\n'+shader.fragmentShader.replace('  fBurn(fFinish,',roofLayer+'\n  fBurn(fFinish,')
    }
  }
  return {dispose(){disposed=true;film.dispose();queue.clear()}}
}
