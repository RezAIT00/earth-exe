import type { Site } from './sites'
import type { XZ } from '../../core/types'

// The two polygons immediately east of Field Boulevard are the same
// development. The low fourth bay stops at the Regatta's west party wall.
const west:XZ[]=[[-13.4,-14.03],[12.92,-14.03],[12.92,13.8],[-13.4,13.8]]
const middle:XZ[]=[[12.92,-10.26],[39.59,-10.26],[39.59,17],[12.92,17]]
const east:XZ[]=[[39.59,-6.56],[65.99,-6.56],[65.99,21.23],[39.59,21.23]]
const podium:XZ[]=[[65.99,-4.34],[91.88,-4.34],[91.88,28.39],[65.99,28.39]]
// Recess the lobby under the middle stack, leaving the mapped approaches
// from Wacker and Waterside open. The slim neck ties the collision plan.
const spine:XZ[]=[[12.92,2.6],[39.59,2.6],[39.59,4.4],[12.92,4.4]]

// The north annex and the south clock tower have quite different street
// alignments. Only a service strip at the Rush Street end joins them at
// grade. The bridges span the open notch facing Michigan Avenue.
const north:XZ[]=[[-18.4,-26],[-19.5,-63],[48.2,-65.1],[49.2,-63.1],[40.3,-40]]
const south:XZ[]=[[-17.9,-9.2],[28,-20.2],[28.8,-19.3],[5.9,14.8],[-17,18]]
const service:XZ[]=[north[0],[-16.9,-26-1.5*14/58.7],[-16.4,-9.2-1.5*11/45.9],south[0]]

export const additionalSites:Site[]=[
  {id:'st-regis',name:'St. Regis Chicago',lat:41.8872711161,lon:-87.6177344946,angle:-.8,height:362.9,
    plan:[west[0],west[1],spine[0],spine[1],east[0],east[1],podium[0],podium[1],
      podium[2],podium[3],east[2],east[3],spine[2],spine[3],west[2],west[3]],
    pieces:[west,middle,east,podium]},
  {id:'wrigley',name:'Wrigley Building',lat:41.8894495307,lon:-87.6249743533,angle:0,height:133.5,
    plan:[...north,service[1],service[2],...south.slice(1),south[0]],
    pieces:[north,south,service]},
  {id:'carbide-carbon',name:'Carbide and Carbon Building',lat:41.8866090578,lon:-87.625009346,angle:-.65,
    height:153.3,plan:[[-19.74,-12.74],[19.74,-12.74],[19.74,12.74],[-19.74,12.74]]},
]
