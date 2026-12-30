import type {City,Context,XZ,Building,SimEvent} from '../../core/types'
import {grove,treeId} from '../landmarks/garden-site'
import {Member} from './motion'
import {axis} from './sites'
import {Batch,Finish as F,type P} from './model'

// The mapped elevated centreline runs around the west side of the grove.
// The circular landings are part of the two load-bearing access towers.
export const skywayPath:XZ[]=[
  [742.7,265.7],[737.3,254.35],[731.9,243],[731.6,233.75],[731.3,224.5],
  [734.3,214.9],[739.1,204.2],[747.4,192.8],[753.4,186.9],[760,183.3],
  [767.7,180.9],[774.3,179.7],[782.65,181.2],[791,182.7]
]
const anchorIndex=[2,2,5,5,5,3,3,3,8,8,8,1,1]
const width=2.52,height=22
const gold=0xf5ae24,amber=0xee8423,rail=0x454852,plate=0x858c92
export function hasSkyway(city:City){
  return city.map.id==='g1880252'&&city.buildings.some(b=>b.landmark===treeId(0))
}

export function skyway(ctx:Context,b:Batch,detail:Batch,low:boolean){
  const sections:Member[]=[]
  const supports=new Map<string,Building>()
  for(const lot of ctx.city.buildings)if(lot.landmark?.startsWith('grove-'))supports.set(lot.landmark,lot)
  for(let i=0;i<skywayPath.length-1;i++){
    const [x,z]=skywayPath[i],[ex,ez]=skywayPath[i+1]
    const frame=axis(x,z,ex,ez),end=Math.hypot(ex-x,ez-z)
    b.axis=detail.axis=frame
    const part=new Member(frame,end*.5,height,end,width,'skyway')
    sections.push(part)
    b.member=detail.member=part
    // Intersect the two offset lines at each bend. Adjacent members keep
    // common end vertices while intact, without overlapping horizontal caps.
    const mitre=(j:number)=>{
      if(j<0||j+1>=skywayPath.length)return 0
      const prev=axis(...skywayPath[j],...skywayPath[j+1])
      return (prev.dx*frame.dz-prev.dz*frame.dx)/(1+prev.dx*frame.dx+prev.dz*frame.dz)
    }
    const startCut=mitre(i-1),endCut=mitre(i+1),half=width*.5
    const pos=(t:number,w:number,y:number):P=>[end*t+w*(startCut+(endCut-startCut)*t),y,w]
    const top=[pos(0,-half,22),pos(0,half,22),pos(1,half,22),pos(1,-half,22)]
    const under=top.map(([p,,w]):P=>[p,height-.434,w])
    b.quad(top[0],top[1],top[2],top[3],plate,F.Road)
    b.quad(under[3],under[2],under[1],under[0],rail)
    for(let j=0;j<4;j++){
      const q=(j+1)%4
      b.quad(under[j],under[q],top[q],top[j],rail)
    }
    const n=Math.ceil(end/(low?2.4:1.59))
    const [cx,cz,h,r]=grove[anchorIndex[i]]
    const u=(cx-x)*frame.dx+(cz-z)*frame.dz
    const v=(cz-z)*frame.dx-(cx-x)*frame.dz
    for(const side of [-1,1]){
      const outside=side*(width*.5-.062)
      const through=(y:number,d:number,w:number,c:number,f=F.Steel)=>{
        b.beam(pos(0,outside,y),pos(1,outside,y),w,d,c,f,true)
      }
      through(21.832,.354,.144,amber)
      through(22.111,.192,.132,gold)
      through(23.268,.114,.118,gold)
      through(21.605,.066,.14,0xffdfac,F.TrimLight)
      for(let k=0;k<=n;k++){
        const a=pos(k/n,outside,22)[0],q=a+.217
        b.beam([a,22,outside],[q,23.311,outside],.083,.131,gold)
        if(k===n||low)continue
        detail.beam([a,22.016,outside],[pos((k+1)/n,outside,22)[0]+.197,23.269,outside],.042,.048,amber)
        for(let j=1;j<=4;j++){
          const y=22.18+j*.193
          detail.beam([a,y,outside],[pos((k+1)/n,outside,22)[0]+.19,y,outside],.029,.029,rail)
        }
      }
      // The outer stays travel with their own suspended segment when the
      // ring they hang from fails. Use the actual anchor in the deck basis.
      // Fasten to the outside rail on the pylon side. A stay from the
      // opposite side would cut diagonally through the pedestrian lane.
      if(side*v<0)continue
      for(const t of low?[.46]:[.13,.5,.87]){
        const from:P=[end*t,21.772,side*1.334]
        const dx=from[0]-u,dz=outside-v,len=Math.hypot(dx,dz)
        const k=Math.min(.91,r*.386/len)
        const to:P=[u+dx*k,h*.74,side*Math.max(1.42,side*(v+dz*k))]
        b.rod(from,to,low?.053:.042,0x758084,5,F.Wire)
        if(!low){
          const pin=from.map((v,j)=>v+.045*(to[j]-v)) as P
          detail.rod(from,pin,.086,0xb4b7ad,6,F.Steel)
        }
      }
    }
  }
  const prior=ctx.walkSurface
  const deck=(x:number,z:number,feet?:number)=>{
    // Enter street mode directly on the walkway, but allow a person at
    // garden level to pass underneath it without snapping up 22 metres.
    if((feet===undefined||feet>=height-.6)&&x>723&&x<807&&z>174&&z<279){
      for(const i of [1,2]){
        const [u,v]=grove[i]
        const r=Math.hypot(x-u,z-v)
        if(r>4.64&&r<=7.45&&supports.get(treeId(i))?.sections.find(s=>s.y1>=height)?.phase==='intact')return height
      }
      for(const part of sections){
        if(part.failed)continue
        const {dx,dz}=part.axis,rx=x-part.x,rz=z-part.z
        if(Math.abs(rx*dx+rz*dz)<=part.length*.5+.27&&Math.abs(rz*dx-rx*dz)<=width*.5)return height
      }
    }
    return prior?.(x,z,feet)
  }
  ctx.walkSurface=deck
  return {sections,
    release(e:SimEvent){
      if(e.kind!=='break'||!e.b.landmark)return
      for(let i=0;i<sections.length;i++){
        const anchor=anchorIndex[i]
        if(e.b.landmark!==treeId(anchor)||e.s.y0>=grove[anchor][2]*.756)continue
        const part=sections[i]
        part.breakAt(ctx.frame.time+.09+.008*Math.hypot(part.x-e.b.x,part.z-e.b.z),e.seed)
      }
    },
    detach(){if(ctx.walkSurface===deck)ctx.walkSurface=prior}
  }
}
