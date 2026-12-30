import {BufferAttribute,type BufferGeometry} from 'three'
import {hash} from '../../core/math'
import type {Tier} from '../../core/types'

// Rest-space estimates of unblocked skylight. A receiver byte belongs to
// one vertex in this particular cut of the mesh, including its fine trim.
export type Skylight=Map<number,{signature:number;values:Uint8Array}>
export function meshSignature(g:BufferGeometry){
  const p=g.getAttribute('fixture')
  let h=Math.imul(p.count,16777619)^(g.index?.count??0)
  const step=Math.max(1,Math.floor(p.count/270))
  for(let i=0;i<p.count;i+=step){
    h=Math.imul(h^(p.getX(i)>>2),16777619)
    h=Math.imul(h^(p.getY(i)>>2),16777619)
    h=Math.imul(h^(p.getZ(i)>>2),16777619)
  }
  return h>>>0
}
export function decodeSkylight(data:Uint8Array):Skylight|undefined{
  try{
    const v=new DataView(data.buffer,data.byteOffset,data.length)
    if(v.getUint32(0)!==0x534b5931||data.length>8_000_000)return
    const count=v.getUint32(4,true)
    if(count===0||count>80)return
    const result:Skylight=new Map()
    let p=8
    for(let i=0;i<count;i++){
      const key=v.getUint32(p,true),signature=v.getUint32(p+4,true),n=v.getUint32(p+8,true)
      p+=12
      if(!n||p+n>data.length||result.has(key))return
      result.set(key,{signature,values:data.subarray(p,p+n)})
      p+=n
    }
    if(p===data.length)return result
  }catch{ /* Optional lighting data. A missing or stale bake is safe. */ }
}

export async function loadSkylight(id:string,tier:Tier,signal:AbortSignal) {
  if(signal.aborted)return
  try{
    const url=(import.meta.env?.BASE_URL??'/')+'landmarks/'+id+'-'+tier+'.bin'
    const r=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])})
    if(!r.ok)return
    const bytes=new Uint8Array(await r.arrayBuffer())
    if(!signal.aborted)return decodeSkylight(bytes)
  }catch{ /* The live materials and ambient pass work independently. */ }
}
export function applySkylight(g:BufferGeometry,id:string,data?:Skylight){
  const n=g.getAttribute('position').count,entry=data?.get(hash(id))
  const ready=!!entry&&entry.values.length===n&&entry.signature===meshSignature(g)
  g.setAttribute('skyAccess',new BufferAttribute(ready?entry.values:new Uint8Array(n).fill(255),1,true))
  return ready
}
