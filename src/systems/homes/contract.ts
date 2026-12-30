import type {Building, XZ} from '../../core/types'
export type Point=[number,number,number]
export interface Plan {
  x:number;z:number;yaw:number;w:number;d:number;seed:number
  floors:1|2|3;foundation:number;floorHeight:number;eave:number;ridge:number
  garage:boolean;roof:'gable'|'hip'|'side'
  wall:Finish;paint:number;trim:number;shingles:number;accent:number
  doorX:number;porchWidth:number;porchDepth:number
  front:number;left:number;right:number;drive:-1|0|1
  pathX:number;street:string
}
export interface Home extends Plan {b:Building}
export const worldAt=(h:Plan,x:number,z:number):XZ=>[h.x+x*Math.cos(h.yaw)+z*Math.sin(h.yaw),h.z+z*Math.cos(h.yaw)-x*Math.sin(h.yaw)]
export const localAt=(h:Plan,x:number,z:number):XZ=>[(x-h.x)*Math.cos(h.yaw)-(z-h.z)*Math.sin(h.yaw),(z-h.z)*Math.cos(h.yaw)+(x-h.x)*Math.sin(h.yaw)]

// Finish codes are vertex attributes. Wall, deck and roof coordinates in
// metres. Glass and ornaments with a motif take normalised 0..1 full face UV.
export enum Finish {
  Paint, Clapboard, Brick, Stone, Stucco, Shake, Board, Wood,
  Roof, Metal, Flashing, Glass, Frosted, Lamp, Rubber, Shutter, Vent, Concrete, Shiny, Broken
}
export type Level = 0|1|2
export interface Builder {
  // Additive layers. Level 0 is always drawn, 1 adds features at 165 m,
  // 2 adds the close-up joinery and hardware within 63 m.
  level:Level
  quad(a:Point,b:Point,c:Point,d:Point,mat:Finish,color:number,uv?:[XZ,XZ,XZ,XZ]):void
  tri(a:Point,b:Point,c:Point,mat:Finish,color:number,uv?:[XZ,XZ,XZ]):void
  box(x:number,y:number,z:number,w:number,h:number,d:number,mat:Finish,color:number,yaw?:number):void
  tube(a:Point,b:Point,radius:number,mat:Finish,color:number,segments?:number,capped?:boolean,topRadius?:number):void
}
export type BuildPart=(g:Builder,h:Home)=>void
