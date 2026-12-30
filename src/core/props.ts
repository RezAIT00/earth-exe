import type {XZ} from './types'

export interface PropBody {
  bottom:number; top:number; outline:XZ[]; x:number; z:number; radius:number
  present:()=>boolean
  fallenTrunk?:boolean
}
const spacing=12
const key=(x:number,z:number)=>x*65536+z
const empty:PropBody[]=[]

// Static street objects are indexed once. The owning simulation can disable a
// shape immediately, e.g. the instant a tree is uprooted. A halo includes the
// player's capsule and the full displacement of a single collision step.
export class PropGrid {
  private cells=new Map<number,PropBody[]>()
  put(x:number,z:number,yaw:number,width:number,length:number,top:number,present:()=>boolean,bottom=0) {
    const ca=Math.cos(yaw),sa=Math.sin(yaw),w=width/2,l=length/2
    const radius=Math.hypot(w,l)+1.17
    const point=(u:number,v:number):XZ=>[x+u*ca+v*sa,z+v*ca-u*sa]
    const b:PropBody={x,z,bottom,top,present,radius,outline:[point(-w,-l),point(w,-l),point(w,l),point(-w,l)]}
    for(let i=Math.floor((x-radius)/spacing);i<=Math.floor((x+radius)/spacing);i++){
      for(let j=Math.floor((z-radius)/spacing);j<=Math.floor((z+radius)/spacing);j++){
        const id=key(i,j)
        let bin=this.cells.get(id)
        if(!bin)this.cells.set(id,bin=[])
        bin.push(b)
      }
    }
    return b
  }
  remove(b:PropBody){
    const {x,z,radius}=b
    for(let i=Math.floor((x-radius)/spacing);i<=Math.floor((x+radius)/spacing);i++){
      for(let j=Math.floor((z-radius)/spacing);j<=Math.floor((z+radius)/spacing);j++){
        const id=key(i,j),bin=this.cells.get(id)
        if(!bin)continue
        const index=bin.indexOf(b)
        if(index!==-1)bin.splice(index,1)
        if(!bin.length)this.cells.delete(id)
      }
    }
  }
  at(x:number,z:number){
    return this.cells.get(key(Math.floor(x/spacing),Math.floor(z/spacing)))??empty
  }
  clear(){this.cells.clear()}
}
