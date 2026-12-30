import type {XZ} from '../../core/types'
import type {Site} from './sites'
import {rectangle} from './plan'

// Lake frontage adapted from the old town parcel in the Dubai extract.
// Columns, inner courts and wind towers are reconstructed for the game.
const market:XZ[]=[[2.1,-52.8],[64.2,-17.2],[60.4,25.5],[-30.4,62.3],[-46,56.9],[-74.7,-10.7]]
export const loggia:XZ[]=market.map(([x,z])=>[x*.928,z*.928])
export const court:XZ[]=market.map(([x,z])=>[x*.646,z*.646])
export const rimPlans:XZ[][]=loggia.map((a,i)=>{
  const j=(i+1)%loggia.length
  return [a,loggia[j],court[j],court[i]]
})
export const roofHouses:XZ[][]=[
  rectangle(19,14,-27,-4),rectangle(17,15,17,-19),rectangle(13,21,35,5),
  rectangle(14,12,-12,26),rectangle(14,18,-49,-8),
]
export const towers:XZ[]=[[-49,-8],[17,-19],[-12,26],[39,7]]
export const souk:Site={
  id:'al-bahar',name:'Souk Al Bahar',lat:25.194817093859587,lon:55.27663808508789,
  angle:0,height:27.8,plan:market,
  tiers:[[9.55,market],[14.2,loggia],[17.61,loggia],[21.85,loggia]],
  supports:[[17.61,[...rimPlans,...roofHouses]],[21.85,towers.map(([x,z])=>rectangle(7.3,7.3,x,z))]]
}
