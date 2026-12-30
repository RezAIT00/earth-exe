import {DoubleSide,Group,Mesh,MeshDepthMaterial,RGBADepthPacking,Vector3} from 'three'
import type {Context,System} from '../../core/types'
import {type Home,type Level} from './contract'
import {homeSites} from './layout'
import {DetailKit} from './builder'
import {ruins} from './ruins'
import {transforms} from './deformation'
import {porches} from './steps'
import {DetailView,parcel,trimVisibility,type Parcel} from './visibility'
import {rowHouse} from './row'
import shell from '../shell'
import roof from '../cap'
import entrance from '../porches'
import finish from '../homeshader'

interface Cell {
  sites:Home[];x:number;z:number;size:number;level:Level;mesh?:Mesh
  last:number;distance:number;empty?:boolean;backing?:Mesh;cull?:ReturnType<typeof trimVisibility>
}
function grid(homes:Home[],size:number,level:Level){
  const cells=new Map<number,Cell>()
  for(const h of homes){
    const i=Math.floor(h.x/size),j=Math.floor(h.z/size),k=i*2048+j
    if(!cells.has(k))cells.set(k,{sites:[],size,level,x:(i+.5)*size,z:(j+.5)*size,last:0,distance:0})
    cells.get(k)!.sites.push(h)
  }
  return [...cells.values()]
}
export default function residences(ctx:Context):System {
  const homes=homeSites(ctx.city)
  if(!homes.length)return {dispose(){}}
  const low=ctx.tier==='low'||ctx.mobile,screen=finish(ctx)
  const depth=new MeshDepthMaterial({depthPacking:RGBADepthPacking,side:DoubleSide})
  const motion=transforms(homes,ctx.city.sections.length)
  const survey=import.meta.env?.DEV&&new URLSearchParams(location.search).has('fullhomes')?screen.material:screen.distant
  motion.bind(screen.material);motion.bind(screen.distant);motion.bind(depth)
  const root=new Group(),kit=new DetailKit()
  root.name='Residential neighbourhood'
  ctx.root.add(root)
  const releasePorches=porches(ctx,homes)
  const broken=ruins(ctx,root,homes,screen.material,depth,motion.rubble)
  const base=grid(homes,186,0)
  const detail=[...base,...grid(homes,low?65:78,1),...grid(homes,low?33:38,2)]
  const want:Cell[]=[],range=[low?223:298,low?83:155,low?29:57]
  const view=new DetailView(),trim=new Set<Cell>()
  const cull=!(import.meta.env?.DEV&&new URLSearchParams(location.search).has('alltrim'))
  let stamp=0
  const eye=new Vector3(10000,0,0)
  function build(c:Cell,distant=false){
    kit.level=c.level
    const lots:Parcel[]=[]
    for(const h of c.sites){
      const start=kit.used
      kit.start(h)
      if(distant){rowHouse(kit,h);continue}
      shell(kit,h)
      roof(kit,h)
      if(!h.garage)entrance(kit,h)
      if(cull&&c.level>0&&start<kit.used)lots.push(parcel(h,start,kit.used))
    }
    if(!kit.count){c.empty=true;return}
    const geometry=kit.build()
    if(lots.length){c.cull=trimVisibility(geometry,lots,c.level);trim.add(c)}
    geometry.boundingSphere!.radius+=31
    const mesh=new Mesh(geometry,distant?survey:screen.material)
    mesh.name='Homes '+(distant?'survey':c.level)
    mesh.renderOrder=distant?1:-2
    mesh.receiveShadow=true
    mesh.castShadow=c.level<2||!low
    mesh.customDepthMaterial=depth
    mesh.raycast=()=>{}
    root.add(mesh)
    if(distant)c.backing=mesh
    else {
      c.mesh=mesh
      if(c.backing)c.backing.visible=false
    }
  }
  function remove(c:Cell){
    if(!c.mesh)return
    root.remove(c.mesh);c.mesh.geometry.dispose()
    trim.delete(c)
    c.cull=undefined
    c.mesh=undefined
  }
  for(const c of base)build(c,true)
  // Keep the silhouette resident across the district. Fine joinery and
  // masonry stream by garden block with a cache behind the camera.
  function trace(){
    stamp++
    eye.copy(ctx.camera.position)
    want.length=0
    for(const c of detail){
      const x=Math.max(0,Math.abs(eye.x-c.x)-c.size*.5)
      const z=Math.max(0,Math.abs(eye.z-c.z)-c.size*.5)
      const d=x*x+z*z+Math.max(0,eye.y-9)**2
      c.distance=d
      if(d<(range[c.level]+(c.mesh?8:0))**2){
        c.last=stamp
        if(c.mesh){c.mesh.visible=true;if(c.backing)c.backing.visible=false}
        // Switch a whole visible block before the next draw, including
        // an orbit teleport. Only additional details may wait in the queue.
        else if(c.level===0)build(c)
        else if(!c.empty)want.push(c)
        if(c.mesh&&c.level===0){
          const boundary=(low?117:161)+(c.mesh.material===screen.material?16:0)
          c.mesh.material=d>boundary*boundary?survey:screen.material
        }
      } else if(c.mesh){
        c.mesh.visible=false
        if(c.backing)c.backing.visible=true
        if(stamp-c.last>(c.level?5:15)||d>(range[c.level]*2+72)**2)remove(c)
      }
    }
    want.sort((a,b)=>b.distance-a.distance+((b.level-a.level)*350))
  }
  return {
    update(f){
      screen.update?.(f);broken.update();motion.update()
      if(eye.distanceToSquared(ctx.camera.position)>6**2)trace()
      if(want.length){
        const start=performance.now()
        do {
          const cell=want.pop()!
          build(cell)
        }while(want.length&&(want.at(-1)!.distance<16**2||performance.now()-start<(low?1.8:3.3)))
      }
      if(trim.size){
        view.update(ctx)
        for(const c of trim)if(c.mesh?.visible)c.cull!(view,ctx.camera)
      }
    },
    onEvent(e){
      if(e.kind==='ui'&&e.action==='reset')broken.reset()
      screen.onEvent?.(e)
    },
    dispose(){
      root.removeFromParent()
      for(const cell of base)cell.backing?.geometry.dispose()
      for(const cell of detail)remove(cell)
      releasePorches();broken.dispose();motion.dispose();screen.dispose();depth.dispose()
    }
  }
}
