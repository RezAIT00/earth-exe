import {BufferAttribute,BufferGeometry,DynamicDrawUsage,Float16BufferAttribute,Mesh,type Group,type Material} from 'three'
import type {Context,Section} from '../../core/types'
import {Finish as F,type Home,type Point} from '../homes/contract'
import type {DetailKit} from '../homes/builder'
import {between,dust,pick,Remains,timber} from './remains'
import {fallenRoof} from './fallenRoof'

// Only the silhouette survives at block scale. Use the same bearing and
// material swatches as the full wreck, with a break through the ridge.
export function distantGeometry(m:Remains){
  const {g,h,r,height,a,b,scale}=m
  const perimeter:Point[]=[],rim:Point[]=[]
  const peak=m.point(a*(r()-.5)*.32,b*(r()-.5)*.45,height*.82+.47*scale)
  for(let i=0;i<12;i++){
    const j=Math.floor(i/3),t=(i%3)/1.5-1
    const x=[t,1,-t,-1][j]*a,z=[-1,t,1,-t][j]*b
    const s=.9+r()*.27
    perimeter.push(m.point(x*s,z*s,m.bottom(x*s,z*s)))
    const k=.53+r()*.32
    rim.push(m.point(x*k,z*k,height*(.33+r()*.44)))
  }
  for(let i=0;i<12;i++){
    const j=(i+1)%12
    g.tri(peak,rim[i],rim[j],F.Concrete,pick(dust,r))
    g.tri(rim[i],perimeter[i],perimeter[j],F.Broken,0x7c6551)
    g.tri(rim[i],rim[j],perimeter[j],F.Concrete,pick(dust,r))
    const u=between(rim[i],perimeter[i],.67)
    const v=between(rim[j],perimeter[j],r()*.66)
    const tint=i%3===0?h.trim:pick(timber,r)
    const edge=(p:Point):Point=>[p[0],p[1]+.22,p[2]]
    g.quad(u,edge(u),edge(v),v,F.Wood,tint)
  }
  // A leaning outside wall and the missing middle of a window bay.
  const k=(r()-.5)*a,at=(x:number,y:number)=>m.point(k+x*scale,.82*b+y*.42,y*scale)
  g.quad(at(-1.41,0),at(1.23,0),at(1.12,.87),at(-1.37,.76),h.wall,h.paint)
  g.quad(at(-1.37,.76),at(-.35,.81),at(-.41,2.29),at(-1,1.96),h.wall,h.paint)
  g.quad(at(.42,.84),at(1.12,.87),at(.93,1.79),at(.48,1.63),h.wall,h.paint)
  if(m.top)fallenRoof(m,true)
  else for(let j=0;j<8;j++){
    const u=rim[Math.floor(j*1.5)],v=rim[(Math.floor(j*1.5)+3)%12]
    const end=between(v,peak,r()*.82)
    end[1]+=.45*r()
    m.beam(u,end,.19,.186,j%3===0?h.trim:pick(timber,r))
  }
  return g.build()
}

// One draw for the rest of the block. A slot owns both indices and vertex
// data. Updating a single floor never rebuilds or uploads an entire street.
const stride=396
export function distant(ctx:Context,root:Group,material:Material,active:Uint8Array,kit:DetailKit,low:boolean){
  const capacity=low?144:288
  const slots=new Map<Section,number>()
  const free:number[]=[]
  const keep=new Set<Section>()
  let batch:Mesh|undefined,extent=0
  function allocate(){
    const g=new BufferGeometry(),size=capacity*stride
    const attr=(name:string,a:BufferAttribute)=>g.setAttribute(name,a.setUsage(DynamicDrawUsage))
    attr('position',new BufferAttribute(new Float32Array(size*3),3))
    attr('normal',new BufferAttribute(new Int8Array(size*3),3,true))
    attr('color',new BufferAttribute(new Uint8Array(size*3),3,true))
    attr('uv',new Float16BufferAttribute(new Uint16Array(size*2),2))
    attr('finish',new BufferAttribute(new Uint8Array(size),1))
    attr('seed',new BufferAttribute(new Uint16Array(size),1,true))
    attr('partIndex',new BufferAttribute(new Uint16Array(size),1))
    g.setIndex(new BufferAttribute(size>65535?new Uint32Array(size):new Uint16Array(size),1).setUsage(DynamicDrawUsage))
    const mesh=new Mesh(g,material)
    mesh.name='Homes distant wreckage'
    mesh.receiveShadow=true
    mesh.frustumCulled=false
    mesh.raycast=()=>{}
    root.add(mesh)
    return mesh
  }
  function remove(s:Section){
    const slot=slots.get(s)
    if(slot===undefined)return
    const index=batch!.geometry.index!,start=slot*stride
    index.array.fill(0,start,start+stride)
    index.addUpdateRange(start,stride)
    index.needsUpdate=true
    free.push(slot)
    slots.delete(s)
    active[s.id]=0
  }
  function add(h:Home,s:Section) {
    const source=distantGeometry(new Remains(kit,h,s,0,ctx.groundDamage))
    const indices=source.index!
    const slot=free.pop()??extent++,start=slot*stride
    const geo=(batch??=allocate()).geometry
    source.attributes.partIndex.array.fill(32768+s.id)
    for(const name in source.attributes){
      const to=geo.getAttribute(name) as BufferAttribute,from=source.getAttribute(name)
      to.array.set(from.array,start*to.itemSize)
      to.addUpdateRange(start*to.itemSize,from.array.length)
      to.needsUpdate=true
    }
    const index=geo.index!
    for(let j=0;j<indices.count;j++)index.array[start+j]=indices.array[j]+start
    index.addUpdateRange(start,stride)
    index.needsUpdate=true
    geo.setDrawRange(0,extent*stride)
    slots.set(s,slot)
    active[s.id]=1
    source.dispose()
  }
  function reset(){
    for(const s of slots.keys())active[s.id]=0
    slots.clear();keep.clear()
    extent=free.length=0
    batch?.geometry.dispose()
    batch?.removeFromParent()
    batch=undefined
  }
  return {
    remove,reset,
    has:(s:Section)=>slots.has(s),
    update(list:{h:Home;s:Section}[],start:number){
      keep.clear()
      for(let i=0;i<start;i++)if(slots.has(list[i].s))keep.add(list[i].s)
      const end=Math.min(list.length,start+capacity-keep.size)
      if(start>=end&&!keep.size){if(batch)reset();return}
      for(let i=start;i<end;i++)keep.add(list[i].s)
      for(const s of slots.keys())if(!keep.has(s))remove(s)
      let work=low?9:16
      for(let i=start;i<end&&work;i++){
        const {s,h}=list[i]
        if(slots.has(s))continue
        add(h,s)
        work--
      }
    },
  }
}
