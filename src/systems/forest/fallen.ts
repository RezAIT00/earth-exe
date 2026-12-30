import {Vector3,type Quaternion} from 'three'
import {stems} from './natives'
import type {PropGrid,PropBody} from '../../core/props'

// Centreline samples from the four trunk scans. Coordinates are fractions
// of crown width, tree height and crown depth. Stop at the thinner forks
// so a player can step through a fallen crown.
const lines=[
  [[0,0,0,.038],[.001,.073,-.001,.031],[.013,.162,-.003,.034],[.021,.243,-.006,.039],[.036,.332,-.011,.033],[.041,.435,.01,.022]],
  [[0,0,0,.018],[.005,.091,-.016,.017],[.01,.18,-.019,.018],[.023,.28,-.013,.017],[.038,.366,-.012,.019],[.033,.471,.017,.012]],
  [[0,0,0,.022],[-.006,.087,-.013,.017],[-.011,.172,-.017,.016],[0,.25,-.026,.019],[.018,.338,-.02,.019],[-.01,.44,-.023,.017]],
  [[.002,0,0,.018],[.005,.089,-.007,.017],[-.003,.17,-.005,.019],[-.014,.251,-.004,.021],[-.031,.34,-.009,.021],[-.04,.443,-.005,.016]]
]
const always=()=>true
const a=new Vector3(),b=new Vector3()
export function fallenBodies(grid:PropGrid,species:number,position:Vector3,orientation:Quaternion,w:number,h:number){
  const pieces:PropBody[]=[]
  const {scan,forms}=stems[species],line=lines[scan]
  const width=w*forms[0][1],height=h*forms[0][2]
  for(let i=0;i<line.length;i++){
    const [x,y,z,r]=line[i]
    b.set(x*width,y*height,z*width).applyQuaternion(orientation).add(position)
    if(i){
      const radius=Math.max(.107,(r+line[i-1][3])*.5*width)
      const length=Math.hypot(b.z-a.z,b.x-a.x)
      const trunk=grid.put(.5*(a.x+b.x),.5*(a.z+b.z),Math.atan2(b.x-a.x,b.z-a.z),2*radius,
        length+.44*radius,Math.max(a.y,b.y)+radius,always,Math.min(a.y,b.y)-radius)
      trunk.fallenTrunk=true
      pieces.push(trunk)
    }
    a.copy(b)
  }
  return pieces
}
