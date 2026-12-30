import type {XZ} from '../../core/types'
import type {Site} from './sites'

// Elevation, half spacing of the four corner axes, and width of one leg.
// Both structural members and collision pieces sample this table.
export const legs=[
  [0,51.4,21.6],[5,50.4,19],[15,45.7,17.9],[25,40.95,16.42],
  [35,36.5,14.9],[45,32.6,13.4],[54,29.2,12.35],[61,26.85,11.8],
  [71,23.91,11.1],[81,21.44,10.4],[91,19.12,9.63],[101,16.91,8.93],
  [112,14.91,8.36],[117,14.06,8.16],[130,12.01,7.48],[143,10.36,6.88],
  [156,8.91,6.38],[169,7.8,5.98],[182,6.89,5.58],[195,6.1,5.31],
  [208,5.38,5.06],[221,4.79,4.8],[234,4.3,4.6],[247,3.91,4.4],
  [260,3.59,4.25],[273,3.3,4.1]
]
export function legAt(y:number){
  for(let i=1;i<legs.length;i++){
    const [v,d,s]=legs[i]
    if(y>v)continue
    const [u,c,w]=legs[i-1],t=(y-u)/(v-u)
    return {c:c+(d-c)*t,w:w+(s-w)*t}
  }
  return {c:3.3,w:4.1}
}
function square(w:number,x=0,z=0):XZ[]{
  const a=w*.5
  return [[x-a,z-a],[x+a,z-a],[x+a,z+a],[x-a,z+a]]
}
const tiers:[number,XZ[]][]=[],supports:[number,XZ[][]][]=[]
for(const [i,[y,c,w]] of legs.entries()){
  if(y===273||y===54||y===112){
    tiers.push([y,square(y===54?70.5:y===112?41:17.9)])
    continue
  }
  if(y)tiers.push([y,square(2*c+w)])
  if(y>=156)continue
  const inner=legAt(legs[i+1][0]),d=(c+inner.c)*.5,side=w+c-inner.c
  const pieces:XZ[][]=[]
  for(const x of [-d,d])for(const z of [-d,d])pieces.push(square(side,x,z))
  // The upper observation shaft is enclosed. Below the first deck the
  // proscenium of each arch joins the outside column faces.
  if(y===45){
    for(const sign of [-1,1]){
      const a=d*sign
      pieces.push([[-d,a-1.4],[d,a-1.4],[d,a+1.4],[-d,a+1.4]])
      pieces.push([[a-1.4,-d],[a+1.4,-d],[a+1.4,d],[a-1.4,d]])
    }
  }
  supports.push([y,pieces])
}
tiers.push([285,square(11)],[300,square(3.6)],[318,square(1.8)])
export const parisSite:Site={
  id:'eiffel',name:'Eiffel Tower',lat:48.8582605,lon:2.2944984,height:330,angle:-45.7,
  plan:square(125),tiers,supports,plaza:square(133)
}
