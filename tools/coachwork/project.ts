import type { BufferGeometry } from 'three'

/** Build a local triangle grid for repeated orthographic projection of seams,
 * paint and shaped trim. Returns the outermost hit along a cardinal axis. */
export function project(geometries:BufferGeometry[],axis:0|1|2,sign=1) {
  const stride=32
  const groups=new Map<number,number[][]>()
  const bin=(x:number,y:number)=>x*1024+y
  for(const g of geometries){
    const array=g.getAttribute('position').array
    const ids=g.getIndex()!.array
    for(let i=0;i<ids.length;i+=3){
      const points=[]
      for(let k=0;k<3;k++){
        const offset=ids[i+k]*3
        points.push(array[offset+(axis+1)%3],array[offset+(axis+2)%3],array[offset+axis])
      }
      const [x,y,z,b,c,d,e,f,h]=points
      if(Math.max(z*sign,d*sign,h*sign)<0)continue
      const area=(b-x)*(f-y)-(e-x)*(c-y)
      if(Math.abs(area)<1e-11)continue
      const xmin=Math.floor(stride*Math.min(x,b,e)),xmax=Math.floor(stride*Math.max(x,b,e))
      const ymin=Math.floor(stride*Math.min(y,c,f)),ymax=Math.floor(stride*Math.max(y,c,f))
      const tri=[x,y,z,(b-x)/area,(c-y)/area,d-z,(e-x)/area,(f-y)/area,h-z]
      for(let j=xmin;j<=xmax;j++)for(let k=ymin;k<=ymax;k++){
        const key=bin(j,k)
        if(!groups.has(key))groups.set(key,[])
        groups.get(key)!.push(tri)
      }
    }
  }
  return (u:number,v:number)=>{
    const cell=groups.get(bin(Math.floor(u*stride),Math.floor(v*stride)))
    let max=0
    if(cell)for(const [x,y,z,b,c,d,e,f,h] of cell){
      const s=(u-x)*f-(v-y)*e,t=(v-y)*b-(u-x)*c
      if(s>=-1e-6&&t>=-1e-6&&s+t<=1.000001)max=Math.max(max,sign*(z+s*d+t*h))
    }
    return max*sign
  }
}
