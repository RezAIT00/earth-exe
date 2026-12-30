import {orientedBox} from '../../core/city'
import type {Footprint,XZ} from '../../core/types'
import {area,clipPolygon,round,simpleRing} from './clip'

// A large low-rise complex can be bigger than several streets. Keep its
// perimeter, then let each roof and wing fall independently. Work in the
// building's own axes so the breaks follow the orientation of the block.
export function splitComplex(f:Footprint,radius:number):Footprint[]{
  if(f.outline.length>790)return []
  const {x,z,w,d,yaw}=orientedBox(f.outline)
  if(!(w>0&&d>0)||d<4||w>2*radius+90)return []
  const nx=Math.ceil(w/131),nz=Math.ceil(d/116)
  if(nx*nz>96)return []
  const c=Math.cos(yaw),s=Math.sin(yaw)
  const local=f.outline.map(([a,b]):XZ=>[c*(a-x)-s*(b-z),s*(a-x)+c*(b-z)])
  const restore=([a,b]:XZ):XZ=>[round(x+c*a+s*b),round(z-s*a+c*b)]
  const groups:Footprint[]=[]
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
    const xl=w*(i/nx-.5),zl=d*(j/nz-.5)
    // Pad only the external cutting planes to preserve long outer walls.
    const paths=clipPolygon([local],[xl-(i===0?1:0),zl-(j===0?1:0),
      xl+w/nx+(i===nx-1?1:0),zl+d/nz+(j===nz-1?1:0)])
    for(const [path] of paths){
      const ring=simpleRing(path.map(restore))
      if(ring.length<3||area(ring)<76)continue
      if(!ring.some(([u,v])=>Math.max(Math.abs(u),Math.abs(v))<radius))continue
      groups.push({...f,kind:f.height>11?'commercial':'warehouse',outline:ring})
    }
  }
  return groups
}
