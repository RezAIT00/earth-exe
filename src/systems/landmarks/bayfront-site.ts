import type {Site} from './sites'
import type {XZ} from '../../core/types'
import {circle} from './plan'

// The promenade follows the concave shore of the bay. Trace both building
// lines rather than using the enclosing square of a 590 metre complex.
export const halls=[
  {id:'bay-theatre',x:-184,lat:1.28521184,lon:103.86006545,name:'Sands Theatre',
    line:[[-264,-6,34],[-252,-26,53],[-231,-41,68],[-207,-53,79],[-178,-67,78],[-146,-74,73],[-116,-80,66]]},
  {id:'bay-casino',x:0,lat:1.283838303,lon:103.8591457157,name:'Bayfront Galleria',
    line:[[-116,-80,66],[-92,-85,65],[-57,-89,61],[-20,-90,55],[16,-90,50],[52,-84,48]]},
  {id:'bay-expo',x:117,lat:1.28296491,lon:103.85856089,name:'Sands Expo',
    line:[[52,-84,48],[78,-86,47],[104,-90,48],[146,-89,50],[178,-88,54]]},
  {id:'bay-convention',x:240,lat:1.28204674,lon:103.85794607,name:'Marina Bay Convention Centre',
    line:[[178,-88,54],[203,-87,57],[243,-82,63],[284,-73,75],[294,-26,55],[295,-9,36]]}
]
export type Hall=typeof halls[number]
export const crystal:XZ[]=[[-26,-9],[-15,-17],[22,-17],[26,-3],[18,9],[-11,17.8],[-24,13.84]]
export const bayfront:Site[]=[...halls.map(({line,x,id,lat,lon,name}):Site=>{
  const plan:XZ[]=[...line.map(([u,v]):XZ=>[u-x,v]),...line.map(([u,,v]):XZ=>[u-x,v]).reverse()]
  const pieces= line.slice(1).map(([e,r,t],i):XZ[]=>{
    const [l,a,b]=line[i]
    // Clear map-scale kiosks from the covered pedestrian apron.
    return [[l-x,a],[e-x,r],[e-x,t+9],[l-x,b+9]]
  })
  const high=line.map(([u,v,w])=>[u-x,v,v+.76*(w-v)])
  const upper:XZ[]=[...high.map(([u,v]):XZ=>[u,v]),...high.map(([u,,v]):XZ=>[u,v]).reverse()]
  return {id,lat,lon,name,height:34,angle:123.8,plan,pieces,tiers:[[17,upper]]}
}),
  {id:'bay-dome',name:'Bayfront glass dome',angle:0,lat:1.2833317,lon:103.8575742,
   plan:circle(16.42,32),draft:2.9,height:17.4,tiers:[[11,circle(12.83,28)],[15,circle(8.24,24)]]},
  {id:'bay-crystal',name:'Crystal Pavilion',angle:118.4,lat:1.2851373,lon:103.8585401,
   plan:crystal,draft:2.7,height:18.2,tiers:[[14,circle(11.21)]]}
]
