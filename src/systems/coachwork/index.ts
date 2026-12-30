import type { InstancedMesh, Material } from 'three'
import type { Context, System } from '../../core/types'
import { decodeCoachwork, models, type CoachModel, type Shell } from './geometry'
import { finish } from './finish'

export { decodeCoachwork, type CoachModel }

async function load(shell:Shell,signal?:AbortSignal) {
  const path=(import.meta.env?.BASE_URL??'./')+'coachwork/'+shell+'.bin'
  const response=await fetch(path,{signal})
  if(!response.ok)throw Error('Coachwork unavailable for '+shell)
  return response.arrayBuffer()
}

export async function loadCoachwork(model:CoachModel,signal?:AbortSignal) {
  return decodeCoachwork(await load(models[model],signal),model)
}

/** Install immediately after traffic. Keep the stock meshes live during
 * streaming and on low-end devices. Dispose before traffic to restore them. */
export default function coachwork(ctx:Pick<Context,'root'|'mobile'|'tier'|'detail'>):System & {isCoachwork:true; ready:Promise<void>} {
  const group=ctx.root.getObjectByName('Moving traffic')
  const controller=new AbortController()
  const {signal}=controller
  const undo:(()=>void)[]=[]
  const materials=new Map<Material,Material>()
  const files=new Map<Shell,Promise<ArrayBuffer>>()
  const jobs:Promise<void>[]=[]
  if(group && !ctx.mobile && ctx.tier!=='low'){
    for(const model of Object.keys(models) as CoachModel[]){
      const mesh=group.getObjectByName('Traffic '+model+' LOD 0') as InstancedMesh|undefined
      if(!mesh?.isInstancedMesh||Array.isArray(mesh.material)||mesh.geometry.name.startsWith('Coachwork '))continue
      const stock=mesh.geometry,original=mesh.material
      if(!stock.hasAttribute('motion')||!stock.hasAttribute('coat'))continue
      const shell=models[model]
      if(!files.has(shell))files.set(shell,ctx.detail
        ?ctx.detail.ready.then(()=>{signal.throwIfAborted();return load(shell,signal)})
        :load(shell,signal))
      jobs.push(files.get(shell)!.then(data=>{
        if(signal.aborted||mesh.parent!==group||mesh.geometry!==stock)return
        const geometry=decodeCoachwork(data,model)
        // Reuse all instance streams by identity. The traffic loop owns their
        // update ranges and instance count, including future motion streams.
        for(const [name,attribute] of Object.entries(stock.attributes)){
          if('isInstancedBufferAttribute' in attribute)geometry.setAttribute(name,attribute)
        }
        if(!materials.has(original))materials.set(original,finish(original))
        mesh.geometry=geometry
        mesh.material=materials.get(original)!
        undo.push(()=>{
          if(mesh.geometry===geometry){
            mesh.geometry=stock
            mesh.material=original
          }
          geometry.dispose()
        })
      }).catch(error=>{ if(!signal.aborted) console.warn('Keeping stock '+model,error) }))
    }
  }
  return {
    isCoachwork:true,
    ready:Promise.all(jobs).then(()=>{files.clear()}),
    dispose(){
      controller.abort()
      for(const restore of undo)restore()
      undo.length=0
      for(const mat of materials.values())mat.dispose()
      materials.clear()
    }
  }
}
