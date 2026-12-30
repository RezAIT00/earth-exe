import RBush from 'rbush'
import {DataTexture,LinearFilter,RedFormat,Vector2,type BufferGeometry} from 'three'

type Cell={minX:number;maxX:number;minY:number;maxY:number;start:number}
const size=512
const pitch=1/16
export const fieldSpan=size*pitch

/** A moving, snapped window of turf depth supplies two things the sparse district
 * triangles can't encode by themselves: worn edges, and room for individual stems.
 * One texel is 62.5 mm. One unit in the distance channel represents 1/64 m. */
export class Edges {
  private cells=new RBush<Cell>()
  private v:Float32Array
  readonly centre=new Vector2(1e5,1e5)
  readonly pixels=new Uint8Array(size*size)
  readonly texture=new DataTexture(this.pixels,size,size,RedFormat)
  constructor(g:BufferGeometry){
    const v=this.v=g.getAttribute('position').array as Float32Array
    const cells:Cell[]=[]
    for(let i=0;i<v.length;i+=12)cells.push({
      minX:Math.min(v[i],v[i+3],v[i+6],v[i+9]),maxX:Math.max(v[i],v[i+3],v[i+6],v[i+9]),
      minY:Math.min(v[i+2],v[i+5],v[i+8],v[i+11]),maxY:Math.max(v[i+2],v[i+5],v[i+8],v[i+11]),start:i,
    })
    this.cells.load(cells)
    this.texture.minFilter=this.texture.magFilter=LinearFilter
    this.texture.name='Lawns / soil depth'
    this.texture.needsUpdate=true
  }
  update(x:number,z:number){
    if(Math.max(Math.abs(x-this.centre.x),Math.abs(z-this.centre.y))<2.4)return false
    this.centre.set(Math.round(x/2)*2,Math.round(z/2)*2)
    const x0=this.centre.x-fieldSpan/2,z0=this.centre.y-fieldSpan/2
    const mask=this.pixels,v=this.v
    mask.fill(0)
    const cells=this.cells.search({minX:x0,minY:z0,maxX:x0+fieldSpan,maxY:z0+fieldSpan})
    for(const {minY,maxY,start} of cells){
      const first=Math.max(0,Math.ceil((minY-z0)/pitch-.5)),last=Math.min(size,Math.ceil((maxY-z0)/pitch-.5))
      for(let j=first;j<last;j++){
        const row=z0+pitch*(j+.5)
        let lo=size,hi=0
        for(let a=start,b=start+9;a<start+12;b=a,a+=3){
          const za=v[a+2],zb=v[b+2]
          if((za>row)===(zb>row))continue
          const at=Math.ceil((v[a]+(v[b]-v[a])*(row-za)/(zb-za)-x0)/pitch-.5)
          lo=Math.min(lo,at);hi=Math.max(hi,at)
        }
        if(lo<hi)mask.fill(255,j*size+Math.max(0,lo),j*size+Math.min(size,hi))
      }
    }
    // Integer 4:6 chamfer distance. Explicit edge checks avoid wrapping a whole
    // row of the atlas through the previous row's last pixel.
    for(let j=0,k=0;j<size;j++)for(let i=0;i<size;i++,k++){
      if(!mask[k])continue
      let d=mask[k]
      if(i)d=Math.min(d,mask[k-1]+4)
      if(j){
        d=Math.min(d,mask[k-size]+4)
        if(i)d=Math.min(d,mask[k-size-1]+6)
        if(i<size-1)d=Math.min(d,mask[k-size+1]+6)
      }
      mask[k]=d
    }
    for(let j=size-1,k=mask.length-1;j>=0;j--)for(let i=size-1;i>=0;i--,k--){
      if(!mask[k])continue
      let d=mask[k]
      if(i<size-1)d=Math.min(d,mask[k+1]+4)
      if(j<size-1){
        d=Math.min(d,mask[k+size]+4)
        if(i)d=Math.min(d,mask[k+size-1]+6)
        if(i<size-1)d=Math.min(d,mask[k+size+1]+6)
      }
      mask[k]=d
    }
    this.texture.needsUpdate=true
    return true
  }
  depth(x:number,z:number){
    const i=Math.floor((x-this.centre.x)/pitch+size*.5),j=Math.floor((z-this.centre.y)/pitch+size*.5)
    if(i<0||j<0||i>=size||j>=size)return 0
    return this.pixels[j*size+i]/64
  }
  dispose(){
    this.cells.clear()
    this.texture.dispose()
  }
}
