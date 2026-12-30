import earcut from 'earcut'
import type { MapSurround, XZ } from '../../core/types'
import type { Cover, Grid } from './tiles'
import type { Box } from './clip'
import { signedArea } from '../../core/city'

interface Plan {
  outline:XZ[]; height:number; base:number; size:number
  minX:number; maxX:number; minY:number; maxY:number
}
type Ranked={score:number;plan:Plan}
const budget=168000
const ink:Record<Cover,number>={water:1,park:2,sand:3,industrial:4,rail:5,plaza:6,pier:7}

// Keep the rest of the tiles already decoded for the district. Nothing in
// this layer can enter the collision index, simulation, or score. Drawing
// commands use whole metres at a ground resolution of 8–16 metres per texel.
export class Surround {
  private land:number[]=[]
  private roads:number[]=[]
  private candidates:Ranked[]=[]
  readonly bounds:Box
  constructor(private radius:number,grid:Grid){
    const xs=grid.tiles.map(t=>(t.x-grid.cx)*grid.size), zs=grid.tiles.map(t=>(t.y-grid.cy)*grid.size)
    this.bounds=[Math.min(...xs),Math.min(...zs),Math.max(...xs)+grid.size,Math.max(...zs)+grid.size]
  }
  private append(dst:number[],kind:number,rings:XZ[][]){
    if(!rings.length||rings.length>1024||dst.length>=budget)return
    let len=2,needed=false
    for(const ring of rings){
      if(!ring.length||ring.length>32760)return
      len+=1+ring.length*2
      if(dst.length+len>budget)return
      if(!needed&&ring.some(([x,z])=>Math.max(Math.abs(x),Math.abs(z))>=this.radius-1))needed=true
    }
    if(!needed)return
    dst.push(kind,rings.length)
    for(const ring of rings){
      dst.push(ring.length)
      for(const [x,z] of ring)dst.push(Math.round(x),Math.round(z))
    }
  }
  area(kind:Cover,rings:XZ[][]){this.append(this.land,ink[kind],rings)}
  get terrain(){return new Int16Array(this.land)}
  road(width:number,points:XZ[][]){
    if(width<5)return
    for(const line of points)this.append(this.roads,Math.round(width),[line])
  }
  building(plan:Plan){
    const {minX,maxX,minY,maxY,size,outline,height,base}=plan
    const x=(minX+maxX)*.5,z=(minY+maxY)*.5
    const d=Math.max(Math.abs(x),Math.abs(z))-this.radius
    if(d<=0||size<38||size>180000||base>30||base>=height-1||outline.length<3||outline.length>96)return
    const score=Math.sqrt(size)*(height+10)/(195+d)
    if(Number.isFinite(score))this.candidates.push({plan,score})
  }

  finish():MapSurround{
    // OSK1 records use the same shader, sector culling, roof winding and
    // reduced tier as the four authored skylines. Reserve a hard upper bound
    // even when compact, high-density residential tiles contain 50k roofs.
    const bytes=new ArrayBuffer(870000),v=new DataView(bytes)
    v.setUint32(0,0x4f534b31)
    let p=8,count=0,vertices=0
    const seen=new Set<string>()
    for(const {plan} of this.candidates.sort((a,b)=>b.score-a.score)){
      if(count>=13800||vertices>=73000)break
      const {minX,maxX,minY,maxY,outline,height}=plan
      const key=[minX,minY,maxX,maxY].map(Math.round).join(',')
      if(seen.has(key))continue
      const x=Math.round((minX+maxX)*.5),z=Math.round((minY+maxY)*.5)
      const points:XZ[]=[]
      for(const [a,b] of outline){
        const i=Math.round(a*4),j=Math.round(b*4)
        if(!points.length||points.at(-1)![0]!==i||points.at(-1)![1]!==j)points.push([i,j])
      }
      if(points[0][0]===points.at(-1)![0]&&points[0][1]===points.at(-1)![1])points.pop()
      const n=points.length,area=signedArea(points)
      if(n<3||!area)continue
      if(area<0)points.reverse()
      // The outer wall triangle strip faces outward for a positive XZ
      // perimeter. Roof triangles must have a positive world Y normal.
      const roof=n>3?earcut(points.flat()):[]
      if(n>3&&roof.length!==3*(n-2))continue
      if(p+10+4*n+roof.length>v.byteLength)break
      seen.add(key)
      const seed=(Math.imul(x,73856093)^Math.imul(z,19349663)^Math.imul(Math.round(height),43891))&255
      const kind=height>75?[5,6,7,5,3,1][seed%6]:[0,1,2,1,3,4,0,6][seed%8]
      v.setUint8(p,n)
      v.setUint8(p+1,kind|(count<4700?16:0)|(roof.length?128:0))
      v.setUint8(p+2,seed)
      v.setUint8(p+3,14+seed%84)
      v.setUint8(p+4,53+seed%118)
      v.setUint8(p+5,Math.floor((Math.atan2(x,z)/Math.PI+1)*4)&7)
      v.setInt16(p+6,-8,true)
      v.setInt16(p+8,Math.round(height*4),true)
      p+=10
      for(const [a,b] of points){
        v.setInt16(p,a,true);v.setInt16(p+2,b,true);p+=4
      }
      for(let j=0;j<roof.length;j+=3){
        v.setUint8(p++,roof[j]);v.setUint8(p++,roof[j+2]);v.setUint8(p++,roof[j+1])
      }
      vertices+=n;count++
    }
    v.setUint32(4,count,true)
    return {bounds:this.bounds,records:new DataView(bytes.slice(0,p)),count,
      land:new Int16Array(this.land),roads:new Int16Array(this.roads)}
  }
}
