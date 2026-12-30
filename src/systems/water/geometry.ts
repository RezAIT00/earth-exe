import * as THREE from 'three'
import { rng } from '../../core/math'
import { profile } from './surface'

// All grids are built once. Both axes can be non-uniform. Rows run across
// the front (around the circumference for impacts), columns along its travel.
function grid(index:number[], offset:number, cols:number, rows:number) {
  for (let j=0; j<rows-1; j++) {
    for (let i=0; i<cols-1; i++) {
      const a = offset + j*cols + i
      index.push(a,a+cols,a+1, a+1,a+cols,a+cols+1)
    }
  }
}

export function seaGeometry(low:boolean) {
  const g = new THREE.BufferGeometry()
  const half = low ? 32 : 60
  const positions:number[] = [], indices:number[] = []
  // Clusters samples within walking distance. The coarse perimeter extends
  // past the far clip even when the camera is at the very edge of the map.
  function offset(i:number) {
    const u = i/half
    return 85*u + 440*u**3 + 15500*u**9
  }
  for (let j=-half; j<=half; j++) for (let i=-half; i<=half; i++) {
    positions.push(offset(i),0,offset(j))
  }
  grid(indices,0,2*half+1,2*half+1)
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  g.setIndex(indices)
  return g
}

export function waveGeometry(low:boolean) {
  const rows = low ? 97 : 201, cols = profile.length
  const positions:number[] = [], details:number[] = [], indices:number[] = []
  for (let j=0; j<rows; j++) {
    let arc = 0
    for (let i=0; i<cols; i++) {
      const [s,h,foam] = profile[i]
      const prev = profile[Math.max(i-1,0)], next = profile[Math.min(i+1,cols-1)]
      arc += Math.hypot(s-prev[0],h-prev[1])
      positions.push(s,h,j*2/(rows-1)-1)
      // Arc length keeps ripples moving over the lip and down the vertical face.
      details.push(foam,arc,next[0]-prev[0],next[1]-prev[1])
    }
  }
  grid(indices,0,cols,rows)
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  g.setAttribute('detail',new THREE.Float32BufferAttribute(details,4))
  g.setIndex(indices)
  return g
}

export function impactGeometry(low:boolean) {
  const rows = low ? 49 : 97
  const positions:number[] = [], indices:number[] = []
  // The ejected crown and outgoing train of ripples are disconnected patches.
  for (const crown of [true,false]) {
    const cols = crown ? 17 : 33
    grid(indices,positions.length/3,cols,rows)
    for (let j=0; j<rows; j++) {
      const angle = j*2*Math.PI/(rows-1)
      for (let i=0; i<cols; i++) {
        positions.push(angle,i/(cols-1),crown ? 1 : 0)
      }
    }
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  g.setIndex(indices)
  return g
}

// Keep a single index buffer alive. The two distant meshes visit a
// subset of the original samples, including both ends of the angular seam
// and the last radial column. The high-detail pattern restores byte for byte.
export function ringDetail(g:THREE.InstancedBufferGeometry,low:boolean){
  const buffer=g.index!,rows=low?49:97
  const full=buffer.array.slice()
  function simplify(across:number,along:number){
    const result:number[]=[]
    let base=0
    for(const cols of [17,33]){
      const stride=cols*across
      for(let j=0;j<rows-1;j+=across)for(let i=0;i<cols-1;i+=along){
        const a=base+j*cols+i
        result.push(a,a+stride,a+along,a+along,a+stride,a+stride+along)
      }
      base+=rows*cols
    }
    return new Uint16Array(result)
  }
  const options=[full,simplify(low?1:2,low?2:1),simplify(low?2:4,2)]
  let current=0
  return (pixels:number)=>{
    const next=pixels>(current===0?165:195)?0:pixels>(current===2?62:48)?1:2
    if(current===next)return
    current=next
    buffer.array.set(options[next])
    buffer.needsUpdate=true
    g.setDrawRange(0,options[next].length)
  }
}

export function sprayGeometry(low:boolean) {
  const random = rng(99861)
  const positions:number[] = [], seeds:number[] = [], indices:number[] = []
  // One batch of billboards per event, each with immutable launch parameters.
  for (let i=0; i<(low ? 448 : 1344); i++) {
    const a=random(), b=random(), c=random(), d=random()
    const at = positions.length/3
    for (let corner=0; corner<4; corner++) {
      positions.push(corner&1 ? 1 : -1, corner&2 ? 1 : -1, i%5)
      seeds.push(a,b,c,d)
    }
    indices.push(at,at+1,at+2,at+2,at+1,at+3)
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  g.setAttribute('detail',new THREE.Float32BufferAttribute(seeds,4))
  g.setIndex(indices)
  return g
}

export function instances(g:THREE.InstancedBufferGeometry, capacity:number) {
  function add(name:string) {
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4)
    attr.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute(name,attr)
    return attr
  }
  const origin=add('origin'), state=add('state'), info=add('info')
  g.instanceCount = 0
  let changed = false
  return {
    set(i:number,x:number,z:number,dx:number,dz:number,size:number,strength:number,
      age:number,duration:number,seed:number,lift:number) {
      if (i>=capacity) return
      if (origin.getX(i)===Math.fround(x) && origin.getY(i)===Math.fround(z)
        && state.getZ(i)===Math.fround(age) && info.getX(i)===Math.fround(seed)
        && info.getY(i)===Math.fround(lift) && state.getX(i)===Math.fround(size)
        && state.getY(i)===Math.fround(strength) && state.getW(i)===Math.fround(duration)
        && origin.getZ(i)===Math.fround(dx) && origin.getW(i)===Math.fround(dz)) return
      origin.setXYZW(i,x,z,dx,dz)
      state.setXYZW(i,size,strength,age,duration)
      info.setXYZW(i,seed,lift,0,0)
      changed = true
    },
    commit(count:number) {
      g.instanceCount = Math.min(capacity,count)
      if (changed) {
        origin.needsUpdate = state.needsUpdate = info.needsUpdate = true
        changed = false
      }
    }
  }
}
