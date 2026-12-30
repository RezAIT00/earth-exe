import { Group,MathUtils,type Texture } from 'three'
import type {Context,System} from '../../core/types'
import {bounds,ground,inWood} from './trail'
import {soil} from './soil'
import {plantRenderer,type PlantRenderer} from './specimens'
import {scatter} from './scatter'
import {sward} from './sward'
import {openWood,type Bank} from './atlas'

export async function loadWoodland(mobile:boolean,signal:AbortSignal,timberOnly=false,detail?:Promise<void>){
  return openWood(mobile?'low':'high',signal,timberOnly,detail)
}
export function avenues(ctx:Context,bank:Bank):System & {timber:PlantRenderer}{
  // Outside the lakeside park, only bark and limb geometry are needed.
  const timber=plantRenderer(ctx,ctx.root,bank,true)
  return {timber,dispose(){timber.dispose();bank.dispose()}}
}
export function meadow(ctx:Context,bank:Bank,twigs?:Texture):System & {timber:PlantRenderer} {
  const root=new Group()
  root.name='Lakefront grove'
  const surface=soil(ctx,bank)
  const plants=plantRenderer(ctx,root,bank,false,twigs)
  const timber=plantRenderer(ctx,ctx.root,bank,true)
  const scatterer=scatter(ctx,plants)
  const grass=sward(ctx,root)
  const previous=ctx.walkSurface
  const support=(x:number,z:number)=>inWood(x,z)?Math.max(.16,ground(x,z)):previous?.(x,z)
  const base=ctx.soilHeight
  const grade=(x:number,z:number)=>inWood(x,z)?ground(x,z):base?.(x,z)
  ctx.soilHeight=grade
  ctx.walkSurface=support
  ctx.localWood=true
  root.add(surface.mesh)
  root.userData.sites=scatterer.items
  ctx.root.add(root)
  let detailed=false
  return {
    timber,
    update(f){
      const {x,y,z}=ctx.camera.position
      const dx=x-MathUtils.clamp(x,bounds.left,bounds.right)
      const dz=z-MathUtils.clamp(z,bounds.north,bounds.south)
      const d=dx*dx+dz*dz+y*y
      root.visible=f.mode!=='globe'&&d<1560**2
      if(!root.visible)return
      surface.cull()
      surface.wet.value=f.storm??0
      const live=d<94**2
      if(live||detailed)grass.update()
      if(live){
        plants.update()
        if(scatterer.update()){
          plants.flush()
        }
      }else if(detailed){
        plants.begin();plants.flush()
        scatterer.invalidate()
      }
      detailed=live
    },
    onEvent(e){
      if(e.kind==='ui'&&e.action==='reset'){scatterer.reset();grass.reset()}
      if(e.kind==='hit'){scatterer.damage(e.hit);grass.impact(e.hit)}
    },
    dispose(){
      ctx.localWood=false
      if(ctx.walkSurface===support)ctx.walkSurface=previous
      if(ctx.soilHeight===grade)ctx.soilHeight=base
      root.removeFromParent()
      grass.dispose();scatterer.dispose();plants.dispose();timber.dispose();surface.dispose();bank.dispose()
    }
  }
}
