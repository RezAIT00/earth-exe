import {DynamicDrawUsage,type BufferGeometry} from 'three'

/** A continuous wall with an identical floor plan from base to crown. */
export interface Span {
  from:number
  end:number
  first:number
  last:number
  hullStart:number
  hullEnd:number
}

// The low five bits match the fracture flags in the vertex shader.
// The remaining bits describe changes relevant to draw selection only.
export const DISTRESSED=32, CRUSHED=64, NO_UNITS=128
const OMIT=4|16

// Rebuild only when a section changes visibility. The moving geometry,
// intact silhouette, shadow map and Z pass share the very same vertices.
export function cutaway(geometry:BufferGeometry,shell:BufferGeometry,walls:Span[]){
  const index=geometry.index!,panel=geometry.getAttribute('aPanel').array
  const hull=shell.index!.array,dest=index.array
  const source=dest.slice()
  index.setUsage(DynamicDrawUsage)
  const spans:{from:number;end:number;id:number;need:number;skip:number;wall?:Span;after:number}[]=[]
  // Turn hidden caps and repeated trim into contiguous runs. There is no
  // per-frame triangle scan or allocation, even for a collapsing district.
  let w=0
  for(let i=0;i<source.length;){
    const first=i,addr=source[i]*4,id=panel[addr],role=panel[addr+1]
    const need=role===2?2:role===3?1:0
    const skip=OMIT|(role>=5?CRUSHED:0)|(role>=7?NO_UNITS:0)
    const wall=walls[w]
    const limit=wall&&wall.from===i?wall.end:source.length
    do{i+=3}while(i<limit&&panel[4*source[i]]===id&&panel[4*source[i]+1]===role)
    const prev=spans.at(-1)
    if(role>=5&&prev&&prev.id===id&&prev.skip===skip){
      prev.end=i
    }else{
      spans.push({from:first,end:i,id,need,skip,after:0,wall:wall?.from===first?wall:undefined})
    }
    if(wall&&i===wall.end)w++
  }
  for(let k=0;k<spans.length;k++){
    const s=spans[k]
    let after=k+1
    if(s.wall)while(after<spans.length&&spans[after].from<s.wall.end)after++
    s.after=after
  }
  return (states:Uint8Array)=>{
    let next=0
    for(let k=0;k<spans.length;){
      const s=spans[k++],wall=s.wall
      if(wall){
        let intact=true
        for(let j=wall.first;j<=wall.last;j++)if(states[j]){intact=false;break}
        if(intact){
          for(let j=wall.hullStart;j<wall.hullEnd;j++)dest[next++]=hull[j]
          k=s.after
          continue
        }
      }
      const flags=states[s.id]
      if((flags&s.skip)||(flags&s.need)!==s.need)continue
      for(let j=s.from;j<s.end;j++)dest[next++]=source[j]
    }
    geometry.setDrawRange(0,next)
    index.clearUpdateRanges()
    if(next){
      index.addUpdateRange(0,next)
      index.needsUpdate=true
    }
  }
}
