import RBush, {type BBox} from 'rbush'
import { contains } from '../../core/city'
import { clamp, hash, rng } from '../../core/math'
import type { City, Context, XZ } from '../../core/types'
import { localAt, worldAt, type Home, type Point } from '../homes/contract'
import { homeSites } from '../homes/layout'
import type { Site } from '../streets/layout'

export type Fitting = 'line'|'transformer'|'pendant'
export interface Pole {
  x:number; z:number; yaw:number; height:number; seed:number
  fitting:Fitting; bird:boolean; street:string; alley:boolean
}
export interface Wire {
  from:Pole; pin:Point
  to?:Pole; end:Point; house?:Home
  // Horizontal tension divided by cable weight per metre. Zero is a taut stay.
  tension:number; radius:number
}
interface Segment extends BBox {
  a:XZ; b:XZ; half:number; length:number; tx:number; tz:number; start:number
}
interface Fixture extends BBox {site:Site}
const near=(x:number,z:number,r:number)=>({minX:x-r,minY:z-r,maxX:x+r,maxY:z+r})
function distanceSq(x:number,z:number,a:XZ,b:XZ) {
  const dx=b[0]-a[0],dz=b[1]-a[1],u=x-a[0],v=z-a[1]
  const t=clamp((dx*u+dz*v)/(dx*dx+dz*dz||1),0,1)
  return (u-t*dx)**2+(v-t*dz)**2
}
function gap(a:XZ,b:XZ,c:XZ,d:XZ) {
  const u=b[0]-a[0],v=b[1]-a[1],w=d[0]-c[0],h=d[1]-c[1]
  const dx=c[0]-a[0],dz=c[1]-a[1],det=u*h-w*v
  if(Math.abs(det)>1e-7) {
    const t=(dx*h-dz*w)/det,s=(dx*v-dz*u)/det
    if(t>=0 && t<=1 && s>=0 && s<=1)return 0
  }
  return Math.min(distanceSq(a[0],a[1],c,d),distanceSq(b[0],b[1],c,d),
    distanceSq(c[0],c[1],a,b),distanceSq(d[0],d[1],a,b))
}
function blocked(outline:XZ[],a:XZ,b:XZ,margin:number) {
  if(contains(a[0],a[1],outline))return true
  for(let i=0,j=outline.length-1;i<outline.length;j=i++)
    if(gap(a,b,outline[j],outline[i])<margin*margin)return true
  return false
}

// Local +X follows the curb and +Z points toward the road.
export function offset(p:Pole,x:number,z:number):XZ {
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  return [p.x+c*x+s*z,p.z+c*z-s*x]
}

export function routes(city:City,sites:readonly Site[],props?:Context['props'],trees:readonly {x:number;z:number}[]=[]) {
  const poles:Pole[]=[],wires:Wire[]=[]
  const fixtures=new RBush<Fixture>(),roads=new RBush<Segment>()
  const trunks=new RBush<BBox>()
  trunks.load(trees.map(o=>near(o.x,o.z,2.72)))
  const dwellings=new Map(homeSites(city).map(h=>[h.b,h]))
  const used=new Set<Home>()
  fixtures.load(sites.map(site=>({site,...near(site.x,site.z,0)})))
  const paths=city.map.roads.map(road=>{
    let length=0
    const edges:Segment[]=[],half=road.width*.5
    for(let i=1;i<road.path.length;i++) {
      const a=road.path[i-1],b=road.path[i],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)
      if(l<.01)continue
      edges.push({a,b,half,length:l,start:length,tx:dx/l,tz:dz/l,
        minX:Math.min(a[0],b[0])-half,maxX:Math.max(a[0],b[0])+half,
        minY:Math.min(a[1],b[1])-half,maxY:Math.max(a[1],b[1])+half})
      length+=l
    }
    roads.load(edges)
    return {road,edges,length}
  })
  // The entire cable corridor must miss the footprints, including corners
  // between cable samples. Lower communication cables stay behind lamp arms.
  function clear(a:XZ,b:XZ,pad:number,home?:Home) {
    const x=(a[0]+b[0])*.5,z=(a[1]+b[1])*.5
    const extent=Math.max(Math.abs(x-b[0]),Math.abs(z-b[1]))
    for(const building of city.nearby(x,z,extent+pad))
      if(building!==home?.b && blocked(building.outline,a,b,pad))return false
    for(const {site:s} of fixtures.search(near(x,z,extent+5))) {
      if(s.kind!=='lamp' && s.kind!=='signal')continue
      const reach=s.kind==='lamp'?3.3:4.9
      if(gap(a,b,[s.x,s.z],[s.x+reach*Math.sin(s.yaw),s.z+reach*Math.cos(s.yaw)])<.34**2)return false
    }
    return true
  }
  function free(x:number,z:number,stay=false) {
    if(trunks.collides(near(x,z,0)))return false
    if(props)for(const item of props.at(x,z)) {
      if(item.present() && (x-item.x)**2+(z-item.z)**2<item.radius**2 &&
          blocked(item.outline,[x,z],[x,z],.56))return false
    }
    const r=stay?.28:.5
    for(const line of roads.search(near(x,z,r)))
      if(distanceSq(x,z,line.a,line.b)<(line.half+r)**2)return false
    for(const {site} of fixtures.search(near(x,z,4))) {
      const limit=site.kind==='tree'?2.85:site.kind==='lamp'||site.kind==='signal'?3.85:
        site.kind==='shelter'?2.9:site.kind==='bench'?1.85:1.24
      if((x-site.x)**2+(z-site.z)**2<limit*limit)return false
    }
    for(const b of city.nearby(x,z,31)) {
      const h=dwellings.get(b)
      if(!h)continue
      const [u,v]=localAt(h,x,z)
      if(v<h.d*.5-.4 || v>h.d*.5+h.front+.53)continue
      if(Math.abs(u-h.pathX)<(h.garage?h.w*.5+.4:1.16))return false
      if(h.drive && Math.abs(u-h.drive*(h.w*.5+1.64))<1.86)return false
    }
    return !city.waterAt(x,z) && !city.at(x,z)
  }

  function service(p:Pole) {
    let best:Home|undefined,score=25,plug:Point|undefined
    const a=offset(p,0,-.18)
    for(const b of city.nearby(p.x,p.z,30)) {
      const h=dwellings.get(b)
      if(!h || h.garage || used.has(h) || h.eave<3.57)continue
      const [x,z]=localAt(h,p.x,p.z),face=z<0?-1:1
      if(Math.abs(z)<h.d*.5+3.8)continue
      const point=worldAt(h,Math.sign(x)*(h.w*.5-.47),face*(h.d*.5+.06))
      const dist=Math.hypot(a[0]-point[0],a[1]-point[1])
      if(dist>=score || dist<4 || Math.abs(x)>h.w*.5+(Math.abs(z)-h.d*.5)*1.28)continue
      // Avoid feeding across the street and keep the droop below the eave.
      if((point[0]-p.x)*Math.sin(p.yaw)+(point[1]-p.z)*Math.cos(p.yaw)>-.7)continue
      if(!clear(a,point,.62,h))continue
      best=h;score=dist;plug=[point[0],Math.min(5.78,h.eave-.32),point[1]]
    }
    if(best && plug) {
      used.add(best)
      wires.push({from:p,pin:[0,6.43,-.18],house:best,end:plug,tension:88,radius:.013})
    }
  }
  function stay(p:Pole,direction:number) {
    const a:XZ=[p.x,p.z],b=offset(p,direction*3.4,0)
    if(!free(...b,true) || !clear(a,b,.56))return
    for(let k=1;k<4;k++)if(!free(...offset(p,direction*.85*k,0),true))return
    wires.push({from:p,pin:[0,8.85,0],end:[b[0],.14,b[1]],tension:0,radius:.011})
  }
  function circuit(run:Pole[],side:number) {
    if(run.length<3)return
    const first=run[0],last=run[run.length-1]
    if((first.seed&1)===0)stay(first,-side)
    if((last.seed&2)===0)stay(last,side)
    for(let i=0;i<run.length;i++) {
      const p=run[i]
      poles.push(p)
      if((p.seed&7)<5)service(p)
      if(i===0)continue
      const q=run[i-1]
      function span(pin:Point,tension:number,radius:number) {
        wires.push({from:q,pin,to:p,end:pin,tension,radius})
      }
      const a=245+(p.seed&31)
      span([.146,9.59,.88],a,.012)
      span([.146,9.59,-.88],a+5,.012)
      if(!first.alley)span([0,10.08,0],a+16,.011)
      span([0,6.43,-.18],204+(p.seed&15),.021)
      if(!first.alley)span([0,7.08,-.18],263,.014)
    }
  }

  // One continuous run on one verge. Search locally along the curb rather
  // than bending a line around a tree, a driveway or the mouth of an alley.
  for(const {road,edges,length} of paths) {
    const alley=road.kind==='service'
    if((!alley && road.kind!=='residential') || road.bridge || length<88)continue
    const seed=hash('poles/'+(road.name||road.path[0].join('/')))
    if((seed>>>0)%100>(alley?34:69) && road.name!=='Hamilton Street')continue
    const random=rng(seed)
    const side=(seed&128)?1:-1, pitch=alley?35:39
    let run:Pole[]=[]
    for(let step=12+random()*10;step<length-7;step+=pitch+random()*4-2) {
      let next:Pole|undefined
      for(const shift of [0,-2.5,2.5,-5,5,-7.5,7.5,-10,10]) {
        const s=step+shift
        if(s<5 || s>length-4)continue
        const edge=edges.find(e=>e.start+e.length>=s)!
        const t=s-edge.start,margin=side*(edge.half+(alley?.72:1.46))
        const x=edge.a[0]+t*edge.tx+margin*edge.tz,z=edge.a[1]+t*edge.tz-margin*edge.tx
        if(!free(x,z) || Math.max(Math.abs(x),Math.abs(z))>city.map.radius-4)continue
        if(poles.some(p=>(p.x-x)**2+(p.z-z)**2<9**2))continue
        const nearby=fixtures.search(near(x,z,16))
        const offer=random()
        const fitting=offer<.204?'transformer':offer<.396 && !nearby.some(o=>o.site.kind==='lamp')?'pendant':'line'
        next={x,z,yaw:Math.atan2(-side*edge.tz,side*edge.tx),height:.986+.033*random(),
          seed:random()*0xffffffff>>>0,fitting,street:road.name??'',alley,bird:random()<.15}
        break
      }
      const prev=run[run.length-1]
      if(prev && (!next || Math.hypot(prev.x-next.x,prev.z-next.z)>58 ||
        Math.cos(next.yaw-prev.yaw)<.94 || !clear([prev.x,prev.z],[next.x,next.z],1.53))) {
        circuit(run,side)
        run=[]
      }
      if(next)run.push(next)
    }
    circuit(run,side)
  }
  return {poles,wires}
}
