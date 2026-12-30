import RBush, { type BBox } from 'rbush'
import type { City, XZ } from '../../core/types'
import { bounds, contains } from '../../core/city'
import { clamp, rng } from '../../core/math'
import { localAt, worldAt, type Home } from '../homes/contract'
import { groundLayers } from '../ground/roads'
import type { PropGrid } from '../../core/props'

export type Kind='box'|'yew'|'thicket'|'mat'|'mophead'|'hosta'|'lily'|'sedge'|'salvia'|'vine'|'bark'|'ring'|'fern'|'sapling'
export interface Plant {
  kind:Kind; x:number; z:number; y:number
  yaw:number; radius:number; depth:number; height:number
  shade:number; bloom:number; seed:number
}
export interface Yard extends BBox { home:Home; rows:Plant[] }
type Obstacle=BBox&{outline:XZ[];holes?:XZ[][]}
interface Tree { x:number; z:number; spread:number; zone:string }
const box=(x:number,z:number,r:number)=>({minX:x-r,minY:z-r,maxX:x+r,maxY:z+r})
function obstacle(outline:XZ[],holes?:XZ[][]):Obstacle {
  const b=bounds(outline)
  return {minX:b.x1,minY:b.z1,maxX:b.x2,maxY:b.z2,outline,holes}
}
function touches(p:XZ[],x:number,z:number,r:number) {
  for(let i=0,j=p.length-1;i<p.length;j=i++){
    const a=p[j],b=p[i],u=b[0]-a[0],v=b[1]-a[1],dx=x-a[0],dz=z-a[1]
    const t=clamp((u*dx+v*dz)/(u*u+v*v||1),0,1)
    if((dx-t*u)**2+(dz-t*v)**2<r*r)return true
  }
  return false
}

// Also reserve the neighbouring parcel's strips. On a corner the house next
// door can face a different street, so clamping to this lot alone is insufficient.
function routes(h:Home,blocks:Obstacle[]){
  const wall=h.d*.5,front=wall+h.front,w=h.w*.5
  function strip(x:number,a:number,b:number,r:number){
    if(a>=b)return
    blocks.push(obstacle([worldAt(h,x-r,a),worldAt(h,x+r,a),worldAt(h,x+r,b),worldAt(h,x-r,b)]))
  }
  if(h.garage){strip(0,wall,front-.35,w);return}
  strip(h.pathX,wall,front,.88)
  strip(h.doorX,wall,wall+h.porchDepth+1.4,.91)
  strip(h.doorX,wall,wall+h.porchDepth+.09,h.porchWidth*.5+.12)
  if(h.drive)strip(h.drive*(w+1.64),-h.d*.26,front-.38,1.51)
  if(h.front>6.6)strip(h.pathX,front-5.7,front-3.5,1.73)
  strip(w+h.right,-wall,front-3.6,.12)
  strip(-w-h.left,-wall,front-3.6,.12)
  if(h.front>4.5)blocks.push(obstacle([
    worldAt(h,-w-h.left,front-3.73),worldAt(h,w+h.right,front-3.73),
    worldAt(h,w+h.right,front-3.46),worldAt(h,-w-h.left,front-3.46)
  ]))
}
export class Clearance {
  private entries=new RBush<Obstacle>()
  private shade=new RBush<Tree&BBox>()
  constructor(private readonly city:City,homes:Home[],private readonly props?:PropGrid){
    const layers=groundLayers(city.map.areas,city.map.roads)
    const blocks=layers.map(a=>obstacle(a.outline,a.holes))
    for(const b of city.buildings)blocks.push(obstacle(b.outline))
    for(const h of homes)routes(h,blocks)
    this.entries.load(blocks)
  }
  // Canopy is attached later than Gardens. Read the authoritative trees on
  // first update, excluding the public verge and trees in street wells.
  trees(sites:Tree[]) {
    this.shade.clear()
    this.shade.load(sites.filter(p=>p.zone!=='verge').map(p=>({...p,...box(p.x,p.z,.01)})))
  }
  under(h:Home) {
    const depth=h.d*.5+Math.max(12,h.front-3)
    return this.shade.search(box(h.x,h.z,Math.hypot(h.w*.5+5,depth)))
  }
  open(x:number,z:number,r:number) {
    if(Math.max(Math.abs(x),Math.abs(z))+r>this.city.map.radius)return false
    if(this.props)for(const p of this.props.at(x,z)){
      if(contains(x,z,p.outline)||touches(p.outline,x,z,r))return false
    }
    for(const p of this.entries.search(box(x,z,r))){
      if(touches(p.outline,x,z,r))return false
      if(!contains(x,z,p.outline))continue
      if(p.holes?.some(q=>contains(x,z,q)&&!touches(q,x,z,r)))continue
      return false
    }
    return true
  }
}

const blooms=[0xe2b9da,0x99b9fa,0xaaa1df,0xfffaf1,0xffeddf,0xe68ca0,0xe4f1cc,0xbbafed]
const violet=[0x9460d1,0xb39bfb,0xad73a9,0x7c6ab9,0xe997bd]
const grasses=[0xabc088,0x9fb692,0x9cb38d,0xc6c7a3,0xb1bd8c]
// Each scheme has a dominant species, one flowering accent and an underplanting.
// Neighbouring plantings share colours and scale, individual crowns still vary.
const schemes:Kind[][]=[
  ['mophead','box','hosta','hosta'], ['yew','box','salvia','mophead'],
  ['sedge','lily','salvia','sedge'], ['box','mophead','lily','salvia'],
  ['mophead','hosta','yew','hosta'], ['box','box','yew','hosta'],
  ['salvia','lily','sedge','box']
]
const heights:Record<Kind,number>={box:1.34,yew:2.36,thicket:2.14,mat:.65,mophead:1.41,hosta:.89,lily:1.57,sedge:1.42,salvia:1.46,vine:4.7,bark:.094,ring:.26,fern:.94,sapling:1.83}
const whites=0xffffff
export function planting(h:Home,clear:Clearance):Yard {
  const yard:Yard={home:h,rows:[],...box(h.x,h.z,0)}
  if(h.garage||h.front<5.25)return yard
  const rand=rng(h.seed^0x23ecd70),pick=<T>(a:T[])=>a[Math.floor(rand()*a.length)]
  const scheme=pick(schemes),bloom=pick(blooms),accent=pick(violet)
  const wall=h.d*.5,far=wall+h.front-4.15,half=h.w*.5
  const quiet=rand()<.14,formal=scheme===schemes[5]||scheme===schemes[1]
  const density=quiet?.57:1.03
  const mulberry=rand()<.11
  const masonry=pick([0xc0c0c0,0xbbb9ac,0x969b9d,0xb38c77,0xbdb8aa])
  const margin=(sign:number)=>sign===1?h.right:h.left
  const extent=(sign:number)=>half+(sign===h.drive?.05:Math.min(3.8,margin(sign)))
  const side=(sign:number)=>extent(sign)-.52
  // Disk bounds include the tips of the foliage and masonry bevels. The
  // upper street cutoff reserves the strip behind the front pickets.
  function place(kind:Kind,u:number,v:number,r:number,depth=r,height=heights[kind]*r,
    y=.16,yaw=rand()*6.283,colour=whites) {
    const radius=Math.max(r,depth)
    const lateral=v<wall?.23:.52
    if(v+radius>far||u-radius< -extent(-1)+lateral||u+radius>extent(1)-lateral)return false
    const [x,z]=worldAt(h,u,v)
    if(!clear.open(x,z,radius+.04))return false
    const shrub=kind==='mophead'||kind==='box'||kind==='yew'||kind==='thicket'
    const paint=kind==='mophead'?bloom:kind==='salvia'?accent:colour
    const blade=kind==='sedge'||kind==='lily'||kind==='salvia'
    const shade=kind==='ring'?masonry:kind==='box'&&mulberry?0xc3828a:
      kind==='fern'?0xd5d3b6:kind==='thicket'||kind==='sapling'?0xc4c4a1:
      shrub?pick([0xbabbab,0xb3b7b1,0xb6b696,0xb4bfad]):blade?grasses[Math.abs(h.seed+Math.round(u*1.67))%grasses.length]:0xc0c0c0
    yard.rows.push({kind,x,z,radius:r,depth,height,yaw:yaw+h.yaw,y,shade,bloom:paint,seed:rand()*0x7fffffff|0})
    yard.minX=Math.min(yard.minX,x-radius);yard.maxX=Math.max(yard.maxX,x+radius)
    yard.minY=Math.min(yard.minY,z-radius);yard.maxY=Math.max(yard.maxY,z+radius)
    return true
  }
  function bush(kind:Kind,u:number,z:number,r:number,y=.16){
    const tall=heights[kind]*(.81+rand()*.33)*r
    return place(kind,u,z,r,r*(.87+rand()*.13),tall,y,rand()*6.283,
      kind==='lily' ? pick([0xe8d6bf,0xecbd89,0xffdfaa]):whites)
  }
  function mound(u:number,v:number,r:number,kind:Kind,stretch=1,tangent=0){
    const wide=r*stretch
    if(!place('bark',u,v,wide,r,1,.156+rand()*.006,tangent))return false
    bush(kind,u,v,r*(.87+rand()*.14))
    return true
  }
  function planter(u:number,v:number,r:number) {
    const rise=.157+rand()*.136,ratio=.64+rand()*.35
    if(!place('ring',u,v,r,r*ratio,rise,.16,0))return false
    const main=pick([scheme[0],'mophead','sedge','yew'] as Kind[]),drift=pick([scheme[2],'hosta','salvia'] as Kind[])
    const base=.16+rise*.77,k=rand()-.5
    bush(main,u+k*.52*r,v-.18*r,r*.62,base)
    const count=5+Math.floor(rand()*4)
    for(let j=0;j<count;j++){
      const a=j*6.283/count+k,rad=.55+.15*rand()
      const kind=rand()<.73?drift:scheme[3]
      bush(kind,u+Math.sin(a)*r*rad,v+Math.cos(a)*r*rad*ratio,r*(.252+.119*rand()),base)
    }
    return true
  }

  // A loose, scalloped bed at each side of the steps. Keep the taller plants
  // at the foundation. Return the bed around the porch where its deck projects.
  const flank=rand()<.5?-1:1
  for(const sign of [flank,-flank]){
    const room=side(sign)-sign*h.pathX-1.03
    const start=sign*h.pathX+1.05,end=Math.min(side(sign),half+.51)
    if(room<.8)continue
    if(sign===flank || rand()<.83*density){
      const n=Math.max(1,Math.floor((end-start)/1.31*density))
      let group=0,species=scheme[0],under=scheme[2]
      const phase=rand()*6.28
      for(let i=0;i<n;i++){
        if(i===group){
          species=i===0?scheme[0]:pick([scheme[1],scheme[0],'mophead','box','yew'] as Kind[])
          under=pick([scheme[2],scheme[3],'hosta'] as Kind[])
          group=i+2+Math.floor(rand()*2)
        }
        const r=clamp((end-start)/n*.69,.43,.951)*(.74+rand()*.26)
        const x=sign*(start+(i+.5+(rand()-.5)*.25)*(end-start)/n)
        const onDeck=Math.abs(x-h.doorX)<h.porchWidth*.5+r*1.21+.22
        const z=wall+(onDeck?h.porchDepth+.12:0)+r*1.24+.145+.59*Math.sin(i*.79+phase)**2
        const kind=i===n-1&&rand()<.43?'yew':species
        if(!mound(x,z,r,kind,1.18)&&!mound(x,z,r*.79,kind))continue
        if(!quiet){
          const m=1+Math.floor(rand()*3)
          for(let k=0;k<m;k++){
            const a=(k-(m-1)*.5)*.89+rand()*.74-.37
            const q=r*(.89+rand()*.32)
            const width=.321+rand()*.208
            const u=x+q*Math.sin(a),v=z+q*Math.cos(a)
            if(rand()<.87)mound(u,v,width,rand()<.72?under:scheme[3],1.19,a)
          }
        }
      }
    }
    // The vine has its own narrow trellis. It can stand beside a porch without
    // attaching to a door or window, and survives collapse of the far gable.
    if(rand()<.38 && !quiet && side(sign)>half+.99) {
      const x=sign*(half+.61)
      place('vine',x,wall-.097,.5,.238,1.76+rand()*.86,.16,Math.PI*.5*sign,bloom)
    }

    // A hedge, mixed border or one focal composition by the front gate.
    // Preserve the central lawn instead of filling each rectangle with a grid.
    const length=far-wall-h.porchDepth
    if(length<3.54||quiet)continue
    const hedge=sign!==h.drive && rand()<(formal?.81:.38)
    if(hedge){
      const r=.476+rand()*.228, count=Math.min(8,Math.floor((length-1.62)/(r*1.46)))
      const run=Math.min(count,3+Math.floor(rand()*6))
      const outside=side(sign)-r-.15
      const z0=far-r-.26-rand()*.76
      const sculpted=rand()<.32,tier=rand()*.7+1.44
      for(let i=0;i<run;i++){
        const x=sign*(outside-(formal?.03:.19)*rand()),z=z0-i*r*1.48
        const high=sculpted && (i===0||i===run-1)
        if(!place('bark',x,z,r,r*.86,1,.16,Math.PI*.5))continue
        place(high?'yew':'box',x,z,r,r*.94,(high?3.24:tier)*r*(.94+.12*rand()))
        if(!formal&&rand()<.61)bush(scheme[2],x-sign*r*.97,z+.32,.327+rand()*.126)
      }
    }
    if(rand()<.66 || sign===flank){
      const radius=Math.min(.79+rand()*.36,room*.38)
      const outer=rand()<.56 && !hedge
      const center=outer?Math.min(side(sign)-radius-.54,half-.22):start+radius+.81
      const x=sign*center,z=far-radius-.23-rand()*.68
      if(radius>.66 && rand()<.22 && planter(x,z,radius))continue
      const kind=pick([scheme[1],scheme[0],'mophead','sedge'] as Kind[])
      const r=Math.min(.76,radius*.81)
      if(!mound(x,z,r,kind))continue
      for(let i=0;i<5;i++){
        const a=i*2.399+sign*.55
        const t=r*(1.12+rand()*.57),q=.301+rand()*.206
        const u=x+Math.cos(a)*t,v=z+Math.sin(a)*t*.79
        mound(u,v,q,i===1&&rand()<.43?'lily':scheme[i%2===1?2:3])
      }
    }
    if(formal && rand()<.64){
      const run=Math.min(7,Math.floor(length/.95)-2)
      const x=h.pathX+sign*1.49
      for(let i=1;i<run;i++)bush('box',x,wall+h.porchDepth+1.43+i*.94,.434)
    }
  }
  // These are loose shelter plantings on the grass, independent of the
  // cultivated border. Keep the middle of the rear yard free. Side gardens
  // follow the usable width of the actual passage and avoid service drives.
  function room(x:number,z:number,r:number){
    const [a,b]=worldAt(h,x,z)
    for(const p of yard.rows){
      if(p.kind==='bark')continue
      const cover=p.kind==='ring'?1.08:p.kind==='mat'?.43:.56
      if((p.x-a)**2+(p.z-b)**2<((p.radius+r)*cover)**2)return false
    }
    return true
  }
  for(const sign of [flank,-flank]){
    const gap=Math.min(3.8,margin(sign))
    const hedge=pick<Kind>(['thicket','box','thicket','yew'])
    if(sign!==h.drive&&gap>1.13){
      const full=gap>2.11,phase=rand()*6.28
      const width=Math.min((gap-.49)*.5,full?1.09:.78)
      const bias=rand()<.43?gap-.29-width:width+.19
      const run=Math.min(16,Math.ceil(h.d/(width*1.28)))
      const start=rand()*(quiet?.58:.24)
      for(let i=0;i<run;i++){
        const t=(i+.45)/run
        if(t<start||t>start+.64+.21*rand())continue
        const s=Math.sin(phase+5.72*t)
        const x=sign*(half+bias+(full?.167:.067)*s)
        const z=wall-h.d*t+(rand()-.5)*.38
        const r=width*(.78+.22*rand())
        const kind=i%4===3&&full?'thicket':hedge
        const height=r*(kind==='box'?1.43:kind==='yew'?2.19:2.18)*(.93+.19*s+.22*rand())
        if(room(x,z,r)&&place(kind,x,z,r,r*.96,height,.16,rand()*6.28)&&full){
          const edge=x+(bias>gap*.5?-sign:sign)*r*.83
          bush('mat',edge,z+r*.51,.43+rand()*.22)
        }
        if(full&&rand()<.66){
          const u=x+sign*(bias>gap*.5?-1:1)*r*1.11
          if(room(u,z+.52,.44))bush(rand()<.64?'fern':'sapling',u,z+.52,.43+rand()*.131)
        }
      }
    }
    if(rand()<(quiet?.47:.86)){
      const length=Math.min(5,Math.max(2,Math.floor(half/1.19)))
      const offset=1.18+.73*rand()
      for(let i=0;i<length;i++){
        const u=sign*(half-.22-i*1.26+rand()*.41)
        if(Math.abs(u)<1.65)break
        const z=-wall-offset-.31*Math.sin(1.27*i)
        const r=.77+.337*rand()
        if(room(u,z,r))bush(i%3===2?'box':hedge,u,z,r)
      }
    }
  }
  // A loose green screen toward the service alley. Set it inside one rear
  // boundary, away from the garage apron. A second uneven tier breaks up the
  // view of the base of the taller shrubs when viewed down the block.
  if(!quiet||rand()<.42){
    const sign=h.drive?-h.drive:flank
    const radius=.75+.3*rand()
    const line=sign*(extent(sign)-radius-.53-rand()*.53)
    const length=3+Math.floor(rand()*5),bend=.4+rand()*.4
    const cluster=rand()<.57?'thicket':'yew'
    for(let i=0;i<length;i++){
      const z=-wall-2.5-i*(1.23+radius*.118)
      const x=line+sign*bend*Math.sin(i*.91)
      const r=radius*(.79+.21*rand())
      if(!room(x,z,r))continue
      const kind=i===length-1?'box':i===1?'thicket':cluster
      const tall=kind==='box'?1.54:(2.61+.72*rand())*(1-.1*Math.cos(i*1.47))
      if(!place(kind,x,z,r,r*.93,tall*r))continue
      if(rand()<.78)bush(rand()<.67?'box':'mat',x-sign*.84*r,z+.69,.52+.24*rand())
    }
  }
  // Leave room for the root flare with partial crescents of shade plants.
  for(const tree of clear.under(h)){
    const [u,v]=localAt(h,tree.x,tree.z)
    if(v>far+.47||v< -wall-11.9||u< -half-h.left||u>half+h.right)continue
    const gap=clamp(tree.spread*.043,.29,.69)
    const phase=rand()*6.28
    const cover=pick<Kind>(['hosta','fern','sapling','fern'])
    const n=6+Math.floor(rand()*4)
    for(let j=0;j<n;j++){
      const a=phase+j*.598+.19*rand(),r=.53+.31*rand()
      const d=r+gap+.18*rand()
      const x=u+Math.sin(a)*d,z=v+Math.cos(a)*d
      if(!room(x,z,r*.43))continue
      if(!bush(j===1?'sapling':j%3===2?cover:'fern',x,z,r))continue
      const t=a+.37
      bush('mat',u+Math.sin(t)*(d+.096),v+Math.cos(t)*(d+.096),.362+rand()*.097)
      const b=a+.22,q=d+.39+.32*rand()
      const left=u+Math.sin(b)*q,back=v+Math.cos(b)*q
      if(room(left,back,.31))bush(j%4===1?'sapling':'fern',left,back,.422+.22*rand())
    }
  }
  // Underplant the sheltered face of mature bushes. A low contiguous layer
  // catches light between the woody stems and softens the cultivated edge.
  const roots=yard.rows.filter(p=>p.kind==='bark'&&p.radius>.59)
  const shift=rand()*4.2
  for(let i=0;i<roots.length;i++){
    const p=roots[i]
    if(quiet||rand()<.28)continue
    const [x,z]=localAt(h,p.x,p.z)
    const a=Math.sin(shift+i*.53)*.89
    for(let k=0;k<3;k++){
      const angle=a+(k-1)*.73
      const u=x+p.radius*Math.sin(angle)*.904
      const v=z+p.radius*Math.cos(angle)*.891
      const r=.31+.16*rand()
      if(room(u,v,r*.77))bush(k===1?'fern':'mat',u,v,r,.203)
    }
  }
  // Let shade-loving ground plants spill into loose, uneven drifts at
  // shelter belts. Large woody plants retain a clear face along the drive.
  const screens=yard.rows.filter(p=>p.height>.79&&(p.kind==='thicket'||p.kind==='yew'||p.kind==='box'))
  for(const p of screens){
    if(rand()<(quiet?.73:.32))continue
    const [x,z]=localAt(h,p.x,p.z)
    const direction=z>wall?0:x>0?-Math.PI*.5:Math.PI*.5
    const a=direction+(rand()-.5)*1.57
    for(let j=0;j<2;j++){
      const d=p.radius*(.97+.21*rand()),r=.36+.22*rand()
      const u=x+Math.sin(a+j*.67)*d,v=z+Math.cos(a+j*.67)*d
      if(room(u,v,r*.79))bush(j&&rand()<.33?'sapling':'fern',u,v,r)
    }
  }
  return yard
}

