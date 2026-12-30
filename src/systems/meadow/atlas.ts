import {
  BufferAttribute,BufferGeometry,Float32BufferAttribute,SRGBColorSpace,
  ImageLoader,TextureLoader,type Texture,
} from 'three'
import type {Tier} from '../../core/types'

interface Specimen{name:string;tile:number;n:number;scale:number;index:number}
export function readLibrary(buffer:ArrayBuffer) {
  const length=new DataView(buffer).getUint32(0,true)
  const manifest:Specimen[]=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,length)))
  const specimens=new Map<string,BufferGeometry>()
  let off=4+length+(length%2)
  for(const {name,n,scale,tile,index} of manifest){
    const point=new Int16Array(buffer,off,3*n);off+=6*n
    const basis=new Int8Array(buffer,off,4*n);off+=4*n
    const st=new Uint16Array(buffer,off,2*n);off+=4*n
    const tris=new Uint16Array(buffer,off,index);off+=2*index
    const pos=new Float32Array(3*n)
    const normal=new Int8Array(3*n)
    const uv=new Uint16Array(2*n)
    for(let j=0;j<n;j++){
      for(let k=0;k<3;k++){
        pos[3*j+k]=point[3*j+k]*scale/32767
        normal[3*j+k]=basis[4*j+k]
      }
      uv[j*2]=Math.round((.0015+.997*st[2*j]/65535+tile%4)*16383.75)
      uv[j*2+1]=Math.round((.0015+.997*st[2*j+1]/65535+Math.floor(tile/4))*16383.75)
    }
    const g=new BufferGeometry()
    g.name='Wood / '+name
    g.setAttribute('position',new Float32BufferAttribute(pos,3))
    g.setAttribute('normal',new BufferAttribute(normal,3,true))
    g.setAttribute('uv',new BufferAttribute(uv,2,true))
    g.setIndex(new BufferAttribute(tris,1))
    specimens.set(name,g)
  }
  if(off!==buffer.byteLength)throw new Error('Plant library truncated')
  return specimens
}

export type Bank=NonNullable<Awaited<ReturnType<typeof openWood>>>
export async function openWood(tier:Tier,signal:AbortSignal,timberOnly=false,detail?:Promise<void>){
  const root=import.meta.env.BASE_URL+'wood/'
  const loader=new TextureLoader()
  const textures:Texture[]=[]
  const names=['path','trail','plants-'+tier,'plant-normal-'+tier,'bark','bark-relief']
  let library:Map<string,BufferGeometry>|undefined
  const done=await Promise.allSettled([
    fetch(root+'specimens.bin',{signal}).then(async r=>{
      if(!r.ok)throw new Error('Plant library unavailable')
      library=readLibrary(await r.arrayBuffer())
    }),
    ...names.map(async (name,i)=>{
      if(timberOnly&&i<4)return
      const far=name.replace(/-(?:high|low)$/,'')+'-distant'
      const tex=await loader.loadAsync(root+(detail?far:name)+'.webp')
      tex.name='Wood / '+name
      tex.flipY=false
      if(i%2===0)tex.colorSpace=SRGBColorSpace
      tex.anisotropy=tier==='high'?4:2
      tex.needsUpdate=true
      textures[i]=tex
    })
  ])
  let closed=false
  function dispose(){
    closed=true
    for(const tex of textures)tex?.dispose()
    if(library)for(const g of library.values())g.dispose()
    library?.clear()
  }
  if(!library||signal.aborted||done.some(x=>x.status!=='fulfilled')){
    if(!signal.aborted)console.warn('Using original park planting')
    dispose()
    return
  }
  // The texture object and its sampler stay live across the mip upgrade,
  // including uniforms captured in custom material compile callbacks.
  if(detail)void detail.then(async()=>{
    if(closed||signal.aborted)return
    const loader=new ImageLoader()
    await Promise.all(names.map(async(name,i)=>{
      const tex=textures[i]
      if(!tex)return
      try{
        const image=await loader.loadAsync(root+name+'.webp')
        if(closed||signal.aborted)return
        // WebGL2 storage is immutable. Remove the old GPU allocation before
        // the larger scan arrives, retaining the Texture identity in uniforms.
        tex.dispose()
        tex.image=image
        tex.needsUpdate=true
      }catch{
        if(!closed&&!signal.aborted)console.warn('Keeping distant plant layer',name)
      }
    }))
  })
  return {specimens:library as Map<string,BufferGeometry>,textures,dispose}
}
