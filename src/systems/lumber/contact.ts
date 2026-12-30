import type {Context,Section} from '../../core/types'
import type {Point} from '../homes/contract'

// The settled geometry and moving timber share one instanced shadow pass.
// The registry lives only for the lifetime of this particular world.
export const perSection=64
export class Footprints {
  data:number[]=[]
  stamp(p:Point,length:number,width:number,yaw:number,density:number){
    if(this.data.length<perSection*7)this.data.push(p[0],p[1],p[2],length,width,yaw,density)
  }
}
class Contacts {
  revision=0
  sections=new Map<Section,Footprints>()
  add(s:Section,feet:Footprints){
    if(!feet.data.length)return
    this.sections.set(s,feet)
    this.revision++
  }
  remove(s:Section){
    if(this.sections.delete(s))this.revision++
  }
}
const worlds=new WeakMap<Context,Contacts>()
export function contacts(ctx:Context){
  let list=worlds.get(ctx)
  if(!list)worlds.set(ctx,list=new Contacts())
  return list
}
