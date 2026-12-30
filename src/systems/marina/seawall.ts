import {signedArea} from '../../core/city'
import type {City, XZ} from '../../core/types'

export interface Edge {
  x:number; z:number; yaw:number; width:number; dock:boolean; broken:boolean
}

export function waterfront(city:City) {
  const bays:Edge[]=[]
  const radius=city.map.radius-2
  const add=(ring:XZ[],pier:boolean)=>{
    for(let j=ring.length-1,i=0;i<ring.length;j=i++) {
      const [x0,z0]=ring[j],[x1,z1]=ring[i],dx=x1-x0,dz=z1-z0
      const len=Math.hypot(dx,dz)
      if(len<1.05)continue
      const mx=(x0+x1)/2,mz=(z0+z1)/2
      if(Math.abs(mx)>radius||Math.abs(mz)>radius)continue
      const q=dz*.78/len,p=dx*.78/len
      const a=city.waterAt(mx-q,mz+p),b=city.waterAt(mx+q,mz-p)
      if(a===b)continue
      const heading=-Math.atan2(dz,dx)+(a?0:Math.PI)
      const count=Math.max(1,Math.round(len/3.1)),width=len/count/3.1
      for(let k=0;k<count;k++){
        const t=(k+.5)/count,x=x0+t*dx,z=z0+t*dz
        if(Math.abs(x)>radius||Math.abs(z)>radius)continue
        if(city.at(x,z,1))continue
        const dock=pier||(city.map.id==='nyc'&&x>-550&&x<-422&&z>-458&&z<-296&&k%9<3)
        bays.push({x,z,yaw:heading,width,dock,broken:false})
      }
    }
  }
  for(const a of city.map.areas){
    if(a.kind!=='water'||Math.abs(signedArea(a.outline))<1800)continue
    add(a.outline,false)
    for(const h of a.holes??[]){
      const area=Math.abs(signedArea(h))
      if(area>9)add(h,area<640)
    }
  }
  return bays
}
