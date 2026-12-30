import {
  Box3, DynamicDrawUsage, Frustum, Matrix4, Quaternion, Vector3, type BufferGeometry,
  type PerspectiveCamera,
} from 'three'

type Index=Uint16Array|Uint32Array
interface Cell {
  bounds:Box3
  from:number
  to:number
  visible:boolean
}
interface Batch{
  geometry:BufferGeometry
  cells:Cell[]
  source:Index
  target:Index
}
const point=new Vector3()

// Partition static indexed meshes in place. Clusters retain the actual bounds
// of long triangles crossing a bin. Draw indices are repacked on a visibility
// change only. The mesh and GPU vertex streams stay single and immutable.
function prepare(geometry:BufferGeometry,size:number):Batch|undefined {
  const attr=geometry.index
  const v=geometry.getAttribute('position')
  if(!attr||attr.count<36000||!v||geometry.groups.length||
    !(attr.array instanceof Uint16Array||attr.array instanceof Uint32Array))return
  const target=attr.array,source=target.slice()
  const map=new Map<number,number>()
  const ids=new Uint32Array(attr.count/3)
  const cells:Cell[]=[]
  for(let i=0;i<target.length;i+=3){
    const a=target[i],b=target[i+1],c=target[i+2]
    const x=(v.getX(a)+v.getX(b)+v.getX(c))/3
    const z=(v.getZ(a)+v.getZ(b)+v.getZ(c))/3
    const key=Math.floor(x/size)*65536+Math.floor(z/size)
    let id=map.get(key)
    if(id===undefined){
      map.set(key,id=cells.length)
      cells.push({bounds:new Box3(),from:0,to:0,visible:true})
    }
    ids[i/3]=id
    const cell=cells[id]
    cell.to+=3
    cell.bounds.expandByPoint(point.fromBufferAttribute(v,a))
    cell.bounds.expandByPoint(point.fromBufferAttribute(v,b))
    cell.bounds.expandByPoint(point.fromBufferAttribute(v,c))
  }
  let from=0
  for(const cell of cells){
    const count=cell.to
    cell.from=cell.to=from
    from+=count
    // Margin for jitter, modest camera movement between rebuilds and height
    // changes on the affected ground around an impact.
    cell.bounds.expandByScalar(5)
  }
  for(let i=0;i<target.length;i+=3){
    const c=cells[ids[i/3]]
    source[c.to++]=target[i]
    source[c.to++]=target[i+1]
    source[c.to++]=target[i+2]
  }
  attr.setUsage(DynamicDrawUsage)
  return {geometry,cells,source,target}
}

export function surfaceCulling(camera:PerspectiveCamera,geometries:BufferGeometry[],size=92,near=100){
  const batches=geometries.map(g=>prepare(g,size)).filter((v):v is Batch=>!!v)
  const frustum=new Frustum(),clip=new Matrix4(),last=new Vector3(Infinity,0,0),heading=new Quaternion()
  let ratio=0,lens=0
  return function update(){
    if(!batches.length||!camera?.projectionMatrix)return
    if(last.distanceToSquared(camera.position)<2.25&&1-Math.abs(heading.dot(camera.quaternion))<.0000075&&
      ratio===camera.aspect&&lens===camera.fov)return
    last.copy(camera.position);heading.copy(camera.quaternion)
    ratio=camera.aspect;lens=camera.fov
    camera.updateWorldMatrix(true,false)
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(clip)
    for(const p of frustum.planes){
      // A small angular pad keeps slow mouse movement from exposing cracks.
      p.constant+=7
    }
    for(const batch of batches){
      let changed=false
      for(const cell of batch.cells){
        // The streetside cube probe sees a near field behind the player too.
        const visible=frustum.intersectsBox(cell.bounds)||cell.bounds.distanceToPoint(last)<near
        if(cell.visible!==visible){cell.visible=visible;changed=true}
      }
      if(!changed)continue
      const {target,source,geometry}=batch
      let used=0
      for(const c of batch.cells){
        if(!c.visible)continue
        target.set(source.subarray(c.from,c.to),used)
        used+=c.to-c.from
      }
      geometry.setDrawRange(0,used)
      if(used){
        const attr=geometry.index!
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,used)
        attr.needsUpdate=true
      }
    }
  }
}
