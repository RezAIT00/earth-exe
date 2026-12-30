import {Mesh,Vector3,type Group,type Material,type Matrix4} from 'three'
import type {Context,Section} from '../../core/types'
import {DetailKit} from './builder'
import type {Home} from './contract'
import {fallenRoof} from '../lumber/fallenRoof'
import {Remains,occlude,type Level} from '../lumber/remains'
import {scree} from '../lumber/scree'
import {chimney,wallBreak} from '../lumber/wallBreak'
import {contacts,Footprints} from '../lumber/contact'
import {distant} from '../lumber/distant'

// Geometry is already in the settled pose. Preserve the floor ID for heat,
// damage and the atomic switch between the standing and broken versions.
export function wreckage(g:DetailKit,h:Home,s:Section,low:boolean,level:Level=low?0:2,ground?:Context['groundDamage'],feet?:Footprints){
  const m=new Remains(g,h,s,level,ground,feet)
  if(m.top)fallenRoof(m)
  wallBreak(m,false)
  if(!h.garage)wallBreak(m,true)
  chimney(m)
  scree(m)
  const geo=g.build()
  geo.getAttribute('partIndex').array.fill(0x8000+s.id)
  if(level)occlude(geo)
  return geo
}

interface Candidate {h:Home;s:Section;distance:number;priority:number;level:Level;pose?:Matrix4}
export function ruins(ctx:Context,root:Group,homes:Home[],material:Material,depth:Material,active:Uint8Array) {
  const low=ctx.mobile||ctx.tier==='low',limit=low?13:38,radius=low?325:472
  const mesh=new Map<Section,Mesh>()
  const shadows=contacts(ctx)
  const all:Candidate[]=homes.flatMap(h=>h.b.sections.map(s=>({h,s,distance:0,priority:0,level:0 as Level})))
  const q:Candidate[]=[],core=new Vector3(),forward=new Vector3()
  const kit=new DetailKit()
  const block=distant(ctx,root,material,active,kit,low)
  function remove(s:Section) {
    const piece=mesh.get(s)!
    piece.removeFromParent()
    piece.geometry.dispose()
    active[s.id]=0
    shadows.remove(s)
    mesh.delete(s)
  }
  function reset(){for(const s of mesh.keys())remove(s);block.reset()}
  return {
    update(){
      const cam=ctx.camera.position
      ctx.camera.getWorldDirection(forward)
      q.length=0
      for(const e of all){
        const {s,h}=e
        if(s.phase!=='settled')continue
        core.set(h.x,(s.y0+s.y1)*.5,h.z).applyMatrix4(s.matrix).sub(cam)
        const distance=core.lengthSq()
        // A full wake/fall/settle cycle may fit between displayed frames.
        if(active[s.id]&&e.pose&&!s.matrix.equals(e.pose)){
          if(mesh.has(s))remove(s)
          block.remove(s)
        }
        const held=mesh.has(s),cached=block.has(s)
        if(distance>(radius+(cached?20:0))**2)continue
        if(!e.pose)e.pose=s.matrix.clone()
        else if(!active[s.id])e.pose.copy(s.matrix)
        e.distance=distance
        const view=core.dot(forward)
        e.priority=distance*(held?.79:cached?.94:1)*(view< -7?6:view*view<distance*.41?2:1)
        q.push(e)
      }
      if(!q.length){reset();return}
      q.sort((a,b)=>a.priority-b.priority)
      let count=0
      while(count<q.length&&count<limit&&q[count].priority<(low?128:193)**2)count++
      for(const s of mesh.keys()){
        let i=0
        while(i<count&&q[i].s!==s)i++
        if(i===count)remove(s)
      }
      block.update(q,count)
      q.length=count

      // Retain the large roof and wall shapes across the detail transition.
      // No extra draw call per house. Limit detailed contact bakes when a
      // single quake brings down a whole street on the same simulation tick.
      let work=low?2:4,detailed=low?4:12
      for(const e of q){
        const {s,h,distance}=e
        const current=mesh.get(s)
        const near=(low?36:67)+(current&&e.level?10:0)
        const level:Level=detailed&&distance<near*near?(low?1:2):0
        if(level)detailed--
        if(current&&e.level===level)continue
        if(current)remove(s)
        block.remove(s)
        const feet=level?new Footprints():undefined
        const piece=new Mesh(wreckage(kit,h,s,low,level,ctx.groundDamage,feet),material)
        if(feet)shadows.add(s,feet)
        piece.name='Homes wreckage'
        piece.receiveShadow=true
        piece.castShadow=!low||level>0
        piece.customDepthMaterial=depth
        piece.raycast=()=>{}
        root.add(piece)
        mesh.set(s,piece)
        e.level=level
        active[s.id]=1
        work-=level?2:1
        if(work<=0)break
      }
    },
    reset,dispose:reset,
  }
}
