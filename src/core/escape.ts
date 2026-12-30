import { hash, rng } from './math'
import type { City, XZ } from './types'
export type Route={points:XZ[]; marks:number[]; length:number; street:string}
type Junction={x:number;z:number;edges:{to:Junction;len:number;street:string}[]}
const distance=(a:XZ,b:XZ)=>Math.hypot(b[0]-a[0],b[1]-a[1])
// Routes use the same printed street centerlines as the ground. Do not send the player across a roof,
// a highway ramp, or a river. Directions keep intermediate bends even though there are only three stops.
export function evacuationRoute(city:City):Route|undefined {
  const key=(x:number,z:number)=>Math.round(x)*16384+Math.round(z)
  const nodes=new Map<number,Junction>()
  function node(x:number,z:number):Junction {
    const k=key(x,z)
    let o=nodes.get(k)
    if(!o){o={x,z,edges:[]};nodes.set(k,o)}
    return o
  }
  const r=city.map.radius*.84
  for(const road of city.map.roads) {
    if(road.bridge||road.width<4||/motorway|trunk|service|rail/.test(road.kind))continue
    for(let j=1;j<road.path.length;j++){
      const a=road.path[j-1],b=road.path[j]
      if(Math.max(Math.abs(a[0]),Math.abs(a[1]),Math.abs(b[0]),Math.abs(b[1]))>r)continue
      const len=distance(a,b)
      if(len<.8)continue
      let viable=true
      const samples=Math.ceil(len/4.5)
      for(let k=0;k<=samples;k++){
        const x=a[0]+(b[0]-a[0])*k/samples,z=a[1]+(b[1]-a[1])*k/samples
        if(city.waterAt(x,z)||city.at(x,z)){viable=false;break}
      }
      if(!viable)continue
      const from=node(...a),to=node(...b),street=road.name||city.map.name
      from.edges.push({to,len,street});to.edges.push({to:from,len,street})
    }
  }
  const rand=rng(hash(city.map.id+'-walk-4'))
  const list=[...nodes.values()].sort((a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z))
  let best:Route|undefined,score=-Infinity
  for(let sample=0;sample<130;sample++){
    let cur=list[Math.floor(rand()*Math.min(170,list.length))]
    if(!cur)break
    let length=0,ux=0,uz=0,turns=0
    const points:XZ[]=[[cur.x,cur.z]]
    const used=new Set<Junction>([cur])
    const marks:number[]=[]
    let street=''
    for(let i=0;i<80&&length<300;i++){
      let choice:Junction['edges'][number]|undefined, top=-Infinity
      for(const e of cur.edges){
        if(used.has(e.to))continue
        const dot=(ux*(e.to.x-cur.x)+uz*(e.to.z-cur.z))/e.len
        if(dot<-.35)continue
        const rating=dot+rand()*.9+Math.min(e.len/250,.3)
        if(rating>top){top=rating;choice=e}
      }
      if(!choice)break
      const {to,len}=choice
      if(!street)street=choice.street
      const dx=(to.x-cur.x)/len,dz=(to.z-cur.z)/len
      if(i>0&&dx*ux+dz*uz<.68)turns++
      ux=dx;uz=dz
      while(marks.length<3&&length+len>=(marks.length+1)*98) {
        const part=(marks.length+1)*98-length
        points.push([cur.x+dx*part,cur.z+dz*part]);marks.push(points.length-1)
      }
      if(marks.length===3){length=294;break}
      points.push([to.x,to.z])
      length+=len
      cur=to;used.add(to)
    }
    if(length<108)continue
    if(marks.length!==3) {
      const tmp=[...points];points.length=0;points.push(tmp[0]);marks.length=0
      let acc=0
      for(let i=1;i<tmp.length;i++){
        const a=tmp[i-1],b=tmp[i],l=distance(a,b)
        while(marks.length<3&&acc+l+.1>=(marks.length+1)*length/3) {
          const t=((marks.length+1)*length/3-acc)/l
          points.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);marks.push(points.length-1)
        }
        if(marks.length===3)break
        points.push(b);acc+=l
      }
    }
    const value=length-Math.abs(turns-1)*16-Math.hypot(...points[0])*.044+distance(points[0],points.at(-1)!)*.08
    if(value>score&&marks.length===3){
      best={points,marks,length,street};score=value
    }
  }
  return best
}
export interface RescueResult { won:boolean; stops:number; seconds:number; rescued:number; score:number; reason:string }
export const LIMIT=95
export class Rescue {
  stop=0
  rescued=0
  time=0
  result:RescueResult|undefined
  next=1
  constructor(public route:Route){}
  get marker(){return this.route.points[this.route.marks[Math.min(2,this.stop)]]}
  get guide(){return this.route.points[Math.min(this.next,this.route.marks[Math.min(2,this.stop)])]}
  tick(dt:number,pos:{x:number;z:number},evac:(x:number,z:number)=>number){
    if(this.result)return
    this.time+=dt
    if(this.time>=LIMIT-1e-8)this.time=LIMIT
    let i=this.next
    const finish=this.route.marks[this.stop]
    while(i<finish) {
      const [x,z]=this.route.points[i], [tx,tz]=this.route.points[i+1]
      const d=Math.hypot(x-pos.x,z-pos.z)
      if(d>10&&((pos.x-x)*(tx-x)+(pos.z-z)*(tz-z))<0)break
      i++
    }
    this.next=i
    const [x,z]=this.marker
    if(Math.hypot(x-pos.x,z-pos.z)<10) {
      this.rescued+=evac(x,z);this.next=finish+1;this.stop++
    }
    if(this.stop===3||this.time>=LIMIT)this.end(this.stop===3?'District cleared':'The flood reached the district')
  }
  end(reason:string) {
    if(this.result)return
    const won=this.stop>=3
    const score=this.stop*1000+Math.min(8000,this.rescued*65)+(won?Math.round(Math.max(0,LIMIT-this.time)*22):0)
    this.result={won,stops:this.stop,rescued:this.rescued,seconds:this.time,reason,score}
  }
}
