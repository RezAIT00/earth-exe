import type { MapData, XZ } from '../../core/types'

export type Style = 'brooklyn' | 'manhattan' | 'bay' | 'tower'
export interface Axis { x:number; z:number; dx:number; dz:number }
export interface Suspension extends Axis {
  style:Style
  span:number
  side:number
  start:number
  end:number
  width:number
  height:number
  deck:number
  crown:number
  color:number
}
export function axis(x:number,z:number,u:number,v:number):Axis {
  const len=Math.hypot(u-x,v-z)
  return {x,z,dx:(u-x)/len,dz:(v-z)/len}
}
export function at(a:Axis,s:number,w=0):XZ {
  return [a.x+a.dx*s-a.dz*w,a.z+a.dz*s+a.dx*w]
}

// Coordinates in the shipped map grids. Each datum is the center of the
// first suspension tower, with +s following the road toward the opposite bank.
const brooklyn:Suspension={
  ...axis(1094.05,248.45,1429.9,600.7),style:'brooklyn',span:486.32,side:283.46,
  start:-638,end:1195,width:26.5,height:82.5,deck:35.4,crown:6.4,color:0x936953,
}
const manhattan:Suspension={
  ...axis(1660,48.25,1834.6,461.2),style:'manhattan',span:448.06,side:220.98,
  start:-681,end:1210,width:36,height:96.2,deck:46.4,crown:3.7,color:0x4d7892,
}
const west:Suspension={
  ...axis(1150.35,194.45,2001,-812),style:'bay',span:704.09,side:353.57,
  start:-1030,end:1057.66,width:21.8,height:151.9,deck:64.9,crown:4.9,color:0x888f90,
}
const [eastX,eastZ]=at(west,west.span+2*west.side)
const east:Suspension={...west,x:eastX,z:eastZ,start:-west.side,end:1210}
export const crossings:Record<string,Suspension[]>={nyc:[brooklyn,manhattan],sf:[west,east]}

// Measured along the road between the centers of the two river piers.
// The two shore abutments are a further 97 m outside those piers.
export function towerCrossing(map:MapData):Suspension|undefined{
  if(!Number.isFinite(map.lat+map.lon+map.radius)||Math.abs(map.lat-51.5055)>.04||Math.abs(map.lon+.07537)>.06)return
  const m=Math.PI*6378137/180,dx=m*Math.cos(map.lat*Math.PI/180)
  const x=(-.0755989813-map.lon)*dx,z=(map.lat-51.5051721035)*m
  const u=(-.07513424-map.lon)*dx,v=(map.lat-51.5058593147)*m
  if(Math.max(Math.abs(x),Math.abs(z),Math.abs(u),Math.abs(v))>map.radius-12)return
  const span=Math.hypot(u-x,v-z)
  return {...axis(x,z,u,v),style:'tower',span,side:97.3,start:-173,end:span+175,
    width:18.53,height:65,deck:9.06,crown:.95,color:0x47889e}
}

function clearTower(map:MapData,site:Suspension){
  const relative=(x:number,z:number):XZ=>[(x-site.x)*site.dx+(z-site.z)*site.dz,(z-site.z)*site.dx-(x-site.x)*site.dz]
  map.buildings=map.buildings.filter(b=>{
    if(b.kind?.startsWith('landmark:')||b.height>69.5)return true
    let min=Infinity,max=-Infinity,west=Infinity,east=-Infinity
    for(const [x,z] of b.outline){
      const [s,w]=relative(x,z)
      min=Math.min(min,s);max=Math.max(max,s);west=Math.min(west,w);east=Math.max(east,w)
    }
    const center=(min+max)/2
    if(center< -118||center>site.span+118||Math.abs((west+east)/2)>10.5)return true
    return east-west>59||max-min>156
  })
  map.roads=map.roads.filter(r=>!r.bridge||!r.path.every(([x,z])=>{
    const [s,w]=relative(x,z)
    return Math.abs(w)<7&&s>site.start-3&&s<site.end+3
  }))
}

// The pre-baked fringe has asphalt pixels in the alpha-masked water.
// Insert this snippet into the horizon material just before <map_fragment>.
export function bridgeWaterMask(id:string,edge:number){
  if(id!=='nyc'&&id!=='sf')return ''
  const b=id==='nyc'?manhattan:west
  const [start,end,width]=id==='nyc'?[-28,532,26]:[657,2472,20]
  return `
    vec2 bridgeDelta=(vMapUv-.5)*vec2(1.,-1.)*${(2*edge).toFixed(1)}-vec2(${b.x.toFixed(3)},${b.z.toFixed(3)});
    vec2 bridgeAxis=vec2(${b.dx.toFixed(7)},${b.dz.toFixed(7)});
    float station=dot(bridgeDelta,bridgeAxis);
    if(station>${start}. && station<${end}. && abs(dot(bridgeDelta,vec2(-bridgeAxis.y,bridgeAxis.x)))<${width}.) discard;
  `
}

// Beyond the anchorages ramp down to the flat simulation streets. The two
// steel crossings in the Bay meet on a single elevated central anchorage.
export function grade(b:Suspension,s:number) {
  const d=Math.max(-s,s-b.span)
  if(b.style==='tower'&&d>0){
    const end=s<0?-b.start:b.end-b.span
    if(d<=b.side)return b.deck-1.05*d/b.side
    return .075+(b.deck-1.125)*Math.max(0,(end-d)/(end-b.side))
  }
  if(d<=0)return b.deck+b.crown*(1-(2*s/b.span-1)**2)
  const atAnchor=b.style==='brooklyn'?23:b.style==='manhattan'?35:54
  if(d<=b.side)return b.deck+(atAnchor-b.deck)*d/b.side
  const length=s<0?-b.start:b.end-b.span
  if(length-b.side<1e-5)return atAnchor
  if(b===east)return atAnchor-(d-b.side)*.017 // Yerba Buena tunnel approach
  const t=Math.min(1,(d-b.side)/(length-b.side))
  return atAnchor+(0.12-atAnchor)*t
}

export interface Lift extends Axis { name:string; length:number; width:number }
// Local road medians, measured between the quays. Paired carriageways share a
// single structure and retain the game's existing at-grade vehicle paths.
function lift(name:string,x:number,z:number,u:number,v:number,width:number):Lift {
  return {...axis(x,z,u,v),name,length:Math.hypot(u-x,v-z),width}
}
export const river=[
  lift('DuSable',127.9,-280.6,140.3,-352.6,27.6),
  lift('Wabash',-57,-178,-86,-243,20.8),
  lift('State',-165.7,-137.4,-168,-206.3,31.6),
  lift('Dearborn',-292.7,-134.9,-293.6,-200,13.2),
  lift('Clark',-416.2,-130,-417.5,-200.3,17.3),
  lift('LaSalle',-539.2,-131.5,-540.2,-201.1,22.4),
  lift('Wells',-661.6,-130,-662.8,-210,19.3),
  lift('Franklin',-793.4,-122.6,-834,-183.4,17.8),
  lift('Columbus',443,-257,452,-325,31.2),
  lift('Lake Shore',988.2,-227,986.1,-314,38),
  lift('Kinzie',-1137.5,-341,-1098.9,-345,15.1),
  lift('Grand',-1280,-601,-1227,-606,16.6),
  lift('Randolph',-1021,172,-961,171,16.1),
  lift('Washington',-1031,312,-975,311,17.5),
  lift('Madison',-1044,457,-982,456,16.1),
  lift('Monroe',-1043,600,-987,599,16.5),
  lift('Adams',-1031,742,-976,741,16.1),
  lift('Jackson',-1000,883,-943,882,16.5),
  lift('Van Buren',-976,1024,-916,1023,13.8),
  lift('Harrison',-860,1286,-801,1285,16.1),
]

// Call on the working copy before prepareCity. Do not filter a live City:
// building indices are shared by the physics and rendering systems.
export function prepareBridges(map:MapData) {
  const tower=towerCrossing(map)
  if(tower)clearTower(map,tower)
  if(map.id!=='nyc' && map.id!=='sf')return
  const ny=map.id==='nyc'
  const elevated=ny?/^(Brooklyn|Manhattan) Bridge$/:/San Francisco.*Oakland Bay Bridge/
  map.roads=map.roads.filter(r=>!r.bridge||!elevated.test(r.name||''))
  const sites=ny?[[1094,248.5,83],[1430,601,83],[1574.8,-154.3,20],[875,22.9,12]]:[[1150.4,194.5,160]]
  map.buildings=map.buildings.filter(f=>{
    if(f.name || f.kind?.startsWith('landmark:'))return true
    if(!sites.some(p=>Math.abs(p[2]-f.height)<1))return true
    let left=Infinity,right=-Infinity,near=Infinity,far=-Infinity
    for(const [x,z] of f.outline){
      left=Math.min(left,x); right=Math.max(right,x); near=Math.min(near,z); far=Math.max(far,z)
    }
    return !sites.some(([x,z,h])=>Math.abs(h-f.height)<1 && Math.hypot(x-(left+right)/2,z-(near+far)/2)<3)
  })
}
