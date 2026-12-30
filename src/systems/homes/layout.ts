import {Grid,orientedBox,signedArea} from '../../core/city'
import {clamp,hash,rng} from '../../core/math'
import type {City,Footprint,MapData,XZ} from '../../core/types'
import {Finish as F,worldAt,type Plan,type Home} from './contract'
interface Street {index:number;x:number;z:number;dx:number;dz:number;l2:number;half:number;name:string;alley:boolean}
type Parcel=Footprint&{dwelling?:Plan}
const catalog=new WeakMap<City,Home[]>()
export function homeSites(city:City):Home[] {
  let sites=catalog.get(city)
  if(sites)return sites
  sites=[]
  for(const b of city.buildings){
    const p=(b as Parcel).dwelling
    if(p)sites.push({...p,b})
  }
  catalog.set(city,sites)
  return sites
}
const siding=[0xe3decb,0xd5dfde,0x9daba1,0xe5decf,0xe0ceac,0xf3e9d8,0xbebeb3,0xb5c1ba,0x868c81,0x748892,0xb3b6b0,0xe3e4de,0xf1e3c3,0x96a5a6,0xccd0ca]
const bricks=[0xa25f43,0xa06148,0x875a49,0xbd8e69,0x9f6e5a,0xb27d61,0x8e5345,0x914d38]
const accents=[0x263a3e,0x34514b,0x65242a,0x232733,0x36414e,0x5c6660,0x66463a,0x293737,0x2b4747,0x6f3f36]
const roofing=[0x65605b,0x454749,0x53525a,0x454444,0x45484c,0x594f44,0x806a5a,0x675c57,0x686b66]
const trims=[0xe9e6dd,0xfff7e6,0xf7f4ef,0xe5dcc9,0xd4d1c7,0xd5d7d4,0xebe7da,0xe6e4e0]
function streets(map:MapData){
  const lines=new Grid<Street>(64)
  let index=0
  for(const r of map.roads)for(let i=1;i<r.path.length;i++){
    const [x,z]=r.path[i-1],dx=r.path[i][0]-x,dz=r.path[i][1]-z,l2=dx*dx+dz*dz
    if(l2<.15)continue
    lines.add({index:index++,x,z,dx,dz,l2,half:r.width*.5,alley:r.kind==='service',name:r.name??''},[r.path[i-1],r.path[i]])
  }
  return lines
}
function dwelling(f:Footprint,lines:Grid<Street>,id:string):Plan|undefined{
  if(f.kind&&!/^(house|residential|garage|detached|semidetached_house|bungalow|terrace|yes)$/.test(f.kind))return
  if(f.minHeight||f.height>16.5||f.outline.length>23)return
  const a=orientedBox(f.outline),area=Math.abs(signedArea(f.outline))
  if(area<22||area>384||a.w>32||a.d<3.23||a.d>19.9||area<a.w*a.d*.678)return
  const {x,z}=a,seed=hash(id+'-lots-'+x.toFixed(1)+'-'+z.toFixed(1)),rand=rng(seed)
  const choose=<T>(set:T[])=>set[Math.floor(rand()*set.length)]
  const garage=f.kind==='garage'||(!f.storeys&&area<77&&f.kind!=='house'&&f.kind!=='residential')
  let best=Infinity,front=0,street='',yaw=0,w=0,d=0
  for(const r of lines.box(x-66,x+66,z-66,z+66).sort((a,b)=>a.index-b.index)){
    const t=clamp(((x-r.x)*r.dx+(z-r.z)*r.dz)/r.l2,0,1)
    const dx=r.x+r.dx*t-x,dz=r.z+r.dz*t-z,dist=Math.sqrt(dx*dx+dz*dz)
    if(dist>66||dist<2.4)continue
    const rot=Math.atan2(dx,dz)
    const n=Math.round((rot-a.yaw)/(Math.PI*.5))
    const ang=a.yaw+n*Math.PI*.5
    const depth=(n%2===0?a.d:a.w),width=(n%2===0?a.w:a.d)
    const cosine=Math.cos(rot-ang)
    const setback=dist*cosine-depth*.5-r.half
    const score=setback+Math.max(0,1-cosine)*143+(r.alley!==garage?(garage?14:54):0)+(width>depth*1.64?4:0)
    if(score>=best||setback<.21)continue
    street=r.name;front=setback;best=score;w=width;d=depth;yaw=ang
  }
  if(!Number.isFinite(best))return
  // Fit the primary volume inside irregular mapped porches and rear additions.
  const fit=Math.sqrt(area/(w*d))
  const factor=.24+.76*fit
  w*=factor;front+=d*(1-factor)*.5;d*=factor
  const floors:Plan['floors']=garage?1:f.storeys?f.storeys>=2.84?3:f.storeys>=1.8?2:1:f.height>12&&area>212&&rand()>.74?3:
    area<87||f.height<6.65||rand()<(area<145?.27:.081)?1:2
  const roof=rand()<(garage?.095:.303)?'hip':w>d*1.31||rand()<(garage?.079:.216)?'side':'gable'
  const wall=rand()<(garage?.14:.35)?F.Brick:choose([F.Clapboard,F.Clapboard,F.Clapboard,F.Board,F.Shake,F.Stucco])
  const paint=choose(wall===F.Brick?bricks:siding)
  const foundation=garage?.187:clamp(.49+rand()*.565,.42,Math.max(.42,front*.21))
  const floorHeight=(garage?2.41:2.872)+rand()*.3
  const eave=foundation+floors*floorHeight
  const ridge=eave+clamp((roof==='side'?d:roof==='hip'?Math.min(w,d):w)*(.188+rand()*.136),1.17,4.34)
  const porchWidth=garage?0:clamp(w*choose([.36,.85,.44,.32,.92,.53]),2.2,w-.32)
  const doorX=garage||rand()<.415?0:Math.max(0,Math.min(w*.234,(w-porchWidth)*.43))*(rand()<.5?-1:1)
  const porchDepth=garage?0:clamp(front-4.28,.16,.8+rand()*1.29)
  return {x,z,seed,w,d,yaw,street,front,eave,ridge,floors,floorHeight,foundation,roof,wall,paint,garage,doorX,porchWidth,porchDepth,
    trim:choose(trims),shingles:choose(roofing),accent:choose(accents),left:4.8,right:4.8,drive:0,pathX:doorX}
}
interface Neighbor {f:Parcel;index:number}
function propertyMargins(a:Plan,lots:Grid<Neighbor>){
  const ox=a.w*.5,oz=a.d*.5,cs=Math.cos(a.yaw),sn=Math.sin(a.yaw)
  const radius=Math.min(67,Math.hypot(ox+10,oz+a.front+1))
  const others=lots.box(a.x-radius,a.x+radius,a.z-radius,a.z+radius)
  for(const {f} of others.sort((a,b)=>a.index-b.index)){
    if(f.dwelling===a)continue
    const pt=f.outline[0]
    if(!pt||Math.abs(pt[0]-a.x)>67||Math.abs(pt[1]-a.z)>67)continue
    let min=Infinity,max=-Infinity,lo=Infinity,hi=-Infinity
    for(const v of f.outline){
      const dx=v[0]-a.x,dz=v[1]-a.z,u=dx*cs-dz*sn,z=dz*cs+dx*sn
      min=Math.min(min,u);max=Math.max(max,u)
      lo=Math.min(lo,z);hi=Math.max(hi,z)
    }
    if(hi< -oz*.72||lo>oz+a.front-2)continue
    if(max<.2)a.left=Math.min(a.left,Math.max(.05,(-max-ox)*.49))
    if(min>-.2)a.right=Math.min(a.right,Math.max(.05,(min-ox)*.49))
    if(lo>oz && min<ox*.91&&max> -ox*.91)a.front=Math.min(a.front,Math.max(.5,lo-oz))
  }
  if(!a.garage&&a.front>6.22&&a.front<28){
    if(a.left>3.27&&a.left>a.right)a.drive=-1
    else if(a.right>3.27)a.drive=1
  }
}
const corners:XZ[]=[[-1,-1],[1,-1],[1,1],[-1,1]]
export function prepareHomes(map:MapData) {
  if(map.id!=='evanston')return
  // The residential blocks have a public grass strip between the curb and
  // the pedestrian path. Maintain one right-of-way for surface, props and AI.
  for(const r of map.roads)r.parkway=r.kind==='residential'&&r.width>5&&!r.bridge
  const lines=streets(map)
  const sites:Plan[]=[]
  for(const f of map.buildings as Parcel[]){
    const a=dwelling(f,lines,map.id)
    if(!a)continue
    f.outline=corners.map(([x,z])=>worldAt(a,x*a.w*.5,z*a.d*.5))
    f.height=a.ridge
    f.kind='landmark:residence'
    // Structural seams follow a real floor line. The gable and the upper
    // storey stay together as the foundation gives way.
    if(a.floors>1)f.steps=Array.from({length:a.floors-1},(_,i)=>[a.foundation+(i+1)*a.floorHeight,f.outline])
    f.dwelling=a
    sites.push(a)
  }
  // Preserve the survey order at intersections and visit only nearby lots.
  const lots=new Grid<Neighbor>(42)
  map.buildings.forEach((f,index)=>lots.add({f,index},f.outline))
  for(const site of sites)propertyMargins(site,lots)
}
