import type {XZ} from '../../core/types'

export function turn(a:number,x:number,z:number):XZ{
  return [x*Math.cos(a)-z*Math.sin(a),x*Math.sin(a)+z*Math.cos(a)]
}
export function circle(r:number,n=12,x=0,z=0):XZ[]{
  return Array.from({length:n},(_,i)=>[x+r*Math.cos(i*2*Math.PI/n),z+r*Math.sin(i*2*Math.PI/n)])
}
export function rectangle(w:number,d:number,x=0,z=0):XZ[]{
  return [[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]]
}
export function chamfered(w:number,d:number,e:number):XZ[]{
  const a=w/2,b=d/2
  return [[-a+e,-b],[a-e,-b],[a,-b+e],[a,b-e],[a-e,b],[-a+e,b],[-a,b-e],[-a,-b+e]]
}
