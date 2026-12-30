import {
  BoxGeometry, Color, DynamicDrawUsage, Frustum, InstancedBufferAttribute, InstancedBufferGeometry,
  Matrix4, Mesh, Quaternion, Sphere, Vector3,
} from 'three'
import type { Building, Context } from '../../core/types'
import { measured } from './layout'
import type { trimMaterials } from './trimMaterial'

// Share the section runs, measured bay count and miter planes with street
// trim. An edge always ends at a real setback, even on a surveyed footprint.
export interface Run {
  b:Building; layer:number; columns:number; level:number; levelCount:number
  x:number; z:number; tx:number; tz:number; width:number
  start:number; end:number; y0:number; y1:number; left:number; right:number
}

function finish(hex:number, metal:number){
  return {colour:new Color(hex),metal}
}
type Finish=ReturnType<typeof finish>
const limestone=finish(0xcbbca3,0), ashlar=finish(0xb7ac99,0), marble=finish(0xd2cdc1,0)
const terra=finish(0x947260,0), concrete=finish(0xb9b4a9,.03)
const silver=finish(0xb4bfc3,.65), zinc=finish(0x89949a,.55), titanium=finish(0x62747c,.52)
const bronze=finish(0x79665a,.54), black=finish(0x46464a,.47), vent=finish(0x414950,.39)

const enum Family { Deco, Masonry, Precast, Bronze, Blade, Ribbon, Frame }
function design(b:Building,layer:number) {
  const seed=b.seed>>>0, alt=(seed&16)!==0
  const family=layer===0||layer===2?Family.Deco:
    layer===1||layer===3?Family.Masonry:layer===5?Family.Precast:
    layer===6?Family.Bronze:Family.Blade+seed%3
  const historic=family<=Family.Masonry
  const post=family===Family.Deco?(alt?limestone:marble):
    family===Family.Masonry?terra:family===Family.Precast?concrete:
    family===Family.Bronze?(alt?bronze:black):alt?silver:zinc
  const edge=historic?(alt?ashlar:limestone):family===Family.Precast?marble:
    family===Family.Bronze?bronze:family===Family.Frame?titanium:alt?zinc:silver
  // Glass blades group three to six curtain bays. Masonry responds to the
  // much wider existing window spacing. Horizontal buildings get sunshades
  // instead of the repeated verticals.
  const bays=family===Family.Frame?7:historic?3:family===Family.Precast?5:4
  const floors=family===Family.Ribbon?4:family===Family.Frame?6:
    family===Family.Masonry?6:family===Family.Precast?5:0
  const base=b.sections[0].y0, height=b.height-base
  const screen=(!historic && height>87 && (family===Family.Bronze || (seed&3)!==0))
  return {family,historic,post,edge,base,height,
    bays:bays+((seed>>>5)%3), floors:floors && floors+((seed>>>8)%2),
    screen:screen?(height>190 && alt?2:1):0,
    scale:Math.min(1.28,.36+height/244),
  }
}
type Design=ReturnType<typeof design>

// Five quads, with the open back embedded in the wall. BoxGeometry lists
// +X,-X,+Y,-Y,+Z,-Z. Flip the winding for our left-handed facade frame.
function template(){
  const box=new BoxGeometry()
  box.translate(0,0,.5)
  const g=new InstancedBufferGeometry()
  g.setAttribute('position',box.attributes.position)
  g.setAttribute('normal',box.attributes.normal)
  const index:number[]=[]
  for(let i=0;i<30;i+=3){
    const a=box.index!.array
    index.push(a[i],a[i+2],a[i+1])
  }
  g.setIndex(index)
  box.dispose()
  return g
}

type Station={e:Run; design:Design; scale:number; crown:boolean}

/** One bounded, shared set of instances at the scale of a whole tower.
 * Split every member at physical section planes, including a mechanical
 * floor that happens to straddle two sections. Selection never depends on
 * fracture state. Only the section texture changes on a stationary shot. */
export function towerRelief(ctx:Context, materials:ReturnType<typeof trimMaterials>, runs:(b:Building)=>Run[]) {
  const {city,root,camera}=ctx
  const desktop=ctx.tier==='high'&&!ctx.mobile
  const max=desktop?3968:1088, range=desktop?1430:860
  const towers=city.buildings.filter(b=>!b.landmark && b.sections.length &&
    b.height-b.sections[0].y0>=(desktop?68:88) && b.d>=6)
  if(!towers.length)return
  const g=template()
  const dynamic=(name:string,n:number,bytes=false)=>{
    const a=new InstancedBufferAttribute(bytes?new Uint8Array(max*n):new Float32Array(max*n),n,bytes)
    g.setAttribute(name,a.setUsage(DynamicDrawUsage))
    return a
  }
  const origin=dynamic('iOrigin',4),axis=dynamic('iAxis',4),joint=dynamic('iJoint',2)
  const guide=dynamic('aGuide',2),colour=dynamic('aFinish',4,true),fade=dynamic('iFade',3)
  const attributes=[origin,axis,joint,guide,colour,fade]
  const mesh=new Mesh(g,materials.standard)
  mesh.name='Tower piers, spandrels and mechanical floors'
  mesh.customDepthMaterial=materials.depth
  mesh.customDistanceMaterial=materials.distance
  mesh.castShadow=mesh.receiveShadow=true
  mesh.matrixAutoUpdate=mesh.frustumCulled=mesh.visible=false
  mesh.raycast=()=>{}
  mesh.renderOrder=-501
  g.instanceCount=0
  root.add(mesh)
  let count=0

  function member(r:Station,u:number,lo:number,hi:number,width:number,
                  depth:number,bevel:number,paint:Finish,grille=false) {
    const {e}=r
    const pier=depth<0
    if(hi-lo<.04||width<.04)return
    const {r:red,g:green,b:blue}=paint.colour
    for(let j=e.start;j<e.end;j++){
      const s=e.b.sections[j]
      const bottom=Math.max(lo,s.y0),top=Math.min(hi,s.y1)
      if(top-bottom<.001)continue
      if(count>=max){count=max+1;return}
      const taper=pier?Math.min(.32*width,bevel):bottom===lo&&top===hi?Math.min(.31*(top-bottom),bevel):0
      origin.setXYZW(count,e.x+u*e.tx,bottom,e.z+u*e.tz,s.id)
      axis.setXYZW(count,e.tx,e.tz,width,top-bottom)
      joint.setXY(count,pier?0:e.left,pier?0:e.right)
      guide.setXY(count,depth,taper)
      fade.setXYZ(count,r.scale*range,.64,grille?3:2)
      colour.setXYZW(count,red,green,blue,paint.metal)
      count++
    }
  }

  function band(r:Station,lo:number,hi:number,depth:number,bevel:number,paint:Finish,grille=false){
    // Two acute re-entrant miters can meet on a narrow courtyard return.
    // Shorten only the projection that would otherwise fold inside out.
    const {width,left,right}=r.e
    const projection=left>right?Math.min(depth,(width-.19)/(left-right)):depth
    member(r,width*.5,lo,hi,width,projection,bevel,paint,grille)
  }

  function mechanical(r:Station){
    const {e,design:d}=r
    return e.end===e.b.sections.length && e.y1-e.y0>(d.screen+1)*e.level ? d.screen*e.level : 0
  }

  function crown(r:Station) {
    const {e,design:d}=r
    const cap=e.y1-.035, ventHeight=mechanical(r)
    // A deep cut-back equipment storey between a sill and an overhanging
    // metal cap. Keep every return below the survey roof and roof hardware.
    if(ventHeight){
      const sill=e.y1-ventHeight
      band(r,sill-.17,sill+.24,.97,.054,d.edge)
      band(r,sill+.12,cap-.48,.39,.018,vent,true)
      if(d.screen===2)band(r,sill+e.level-.16,sill+e.level+.16,.71,.047,d.edge)
      band(r,cap-.57,cap,1.12,.092,d.post)
    }else if(d.historic){
      band(r,cap-1.23,cap-.4,.71,.11,d.post)
      band(r,cap-.51,cap,1.19,.069,d.edge)
    }else{
      const shade=d.family===Family.Ribbon
      band(r,cap-(shade?.63:.87),cap,shade?1.36:.86,shade?.15:.08,d.edge)
    }
  }

  function structure(r:Station){
    const {e,design:d}=r
    const {level,columns,width,layer}=e
    const {base,family}=d
    const low=Math.max(e.y0,base+2*level)
    const high=e.y1-(mechanical(r)|| (d.historic?1.07:.54))
    if(high-low<level*1.6)return
    const [xs,ys]=measured[layer]
    const step=width/columns
    // A symmetrical group of primary columns. Use the exact gap between
    // mapped jambs for stone and the mullion centreline for curtain wall.
    if(family!==Family.Ribbon && columns>=4){
      const flank=family===Family.Frame||family===Family.Deco
      const n=Math.max(flank?2:1,Math.min(desktop?8:5,Math.round(columns/d.bays)))
      for(let k=0;k<n;k++){
        const j=flank?1+Math.round(k*(columns-2)/(n-1)):Math.round((k+.5)*columns/n)
        const last=xs[(j+xs.length-1)%xs.length],next=xs[j%xs.length]
        const gap=1+next.start-last.end
        const solid=d.historic||family===Family.Precast
        const u=step*(solid?j+next.start-.5*gap:j)
        const outer=k===0||k===n-1
        const size=solid?Math.min(step*gap*.93,d.historic?1.35:1.13):
          family===Family.Frame?1.02:family===Family.Bronze?.64:outer?.77:.48
        if(size<.3)continue
        if(family===Family.Deco){
          // Tapered shoulder behind a proud central rib. Stagger the
          // capitals by one bay group below the roofline.
          const stop=outer?high:Math.max(low,high-level*.88)
          member(r,u,low,stop,size,-.72,.11,d.post)
          if(desktop && size>.85)member(r,u,low,Math.min(high,stop+level*.74),size*.48,-1.09,.047,d.edge)
        }else{
          const projection=family===Family.Masonry?.53:family===Family.Precast?.87:
            family===Family.Bronze?.91:family===Family.Frame?1.24:outer?1.35:.93
          member(r,u,low,high,size,-projection,family===Family.Blade?.145:.061,d.post)
        }
      }
    }
    if(!d.floors)return
    // Recess the fascia into actual opaque floor zones. The irregular
    // atlas repeats make a uniform phase offset visibly miss some slabs.
    const first=Math.max(2,Math.ceil((low-base+.54)/level))
    for(let i=Math.ceil(first/d.floors)*d.floors;base+i*level<high-1.3;i+=d.floors){
      const sill=ys[i%ys.length].start,head=ys[(i-1)%ys.length].end-1
      const y=base+level*(i+.5*(sill+head))
      const size=Math.max(.22,Math.min(.5*level*(sill-head),family===Family.Frame?.58:.39))
      const depth=family===Family.Ribbon?1.37:family===Family.Masonry?.78:1.04
      band(r,y-size,y+size,depth,.11,d.edge)
    }
  }

  // Cache the design per setback face. Ranking favours larger buildings
  // and edges whose silhouette is still resolvable at the observer.
  const prepared=new WeakMap<Building,Station[]>()
  function prepare(b:Building) {
    let list=prepared.get(b)
    if(list)return list
    list=[]
    const edges=runs(b)
    if(edges.length){
      const designForBlock=design(b,edges[0].layer)
      for(const e of edges){
        if(e.width<3.9 || e.y1-e.y0<2 || e.y1<14)continue
        const scale=designForBlock.scale
        list.push({e,design:designForBlock,scale,crown:true})
        if(e.width>=10 && e.y1-e.y0>10){
          const reach=scale*Math.min(1,.56+e.width/80)
          list.push({e,design:designForBlock,scale:reach,crown:false})
        }
      }
    }
    prepared.set(b,list)
    return list
  }

  const frustum=new Frustum(),project=new Matrix4(),sphere=new Sphere()
  const spacing=6
  const rings=Array.from({length:Math.ceil(range/spacing)+6},()=>[] as Station[])
  const eye=camera.position,last=new Vector3(Infinity,0,0),rotation=new Quaternion()
  let lens=0,aspect=0,active=false

  function gather(){
    for(const ring of rings)ring.length=0
    for(const b of towers){
      const base=b.sections[0].y0,h=b.height-base
      sphere.center.set(b.x,base+h*.5,b.z)
      const distance=sphere.center.distanceTo(eye)
      const radius=.5*Math.sqrt(b.w*b.w+b.d*b.d+h*h)
      if(distance-radius>range*1.28+12)continue
      sphere.radius=radius+distance*.13+12
      if(!frustum.intersectsSphere(sphere))continue
      for(const r of prepare(b)){
        const {e,scale}=r
        const dx=eye.x-e.x,dz=eye.z-e.z,perp=dx*e.tz-dz*e.tx
        const along=dx*e.tx+dz*e.tz,over=Math.max(0,-along,along-e.width)
        const dy=Math.max(0,(r.crown?e.y1-10:e.y0)-eye.y,eye.y-e.y1)
        const d=Math.sqrt(perp*perp+over*over+dy*dy)
        if(d>range*scale+10||perp< -14-.06*(d+e.width+e.y1-e.y0))continue
        rings[Math.floor(d/(spacing*scale))]?.push(r)
      }
    }
  }

  function rebuild(){
    gather()
    count=0
    let reach=range
    // Never leave half a bundle at capacity. Fade all runs to zero by
    // the last admitted distance, including during fast camera travel.
    search: for(let i=0;i<rings.length;i++){
      for(const r of rings[i]){
        const before=count
        if(r.crown)crown(r)
        else structure(r)
        if(count>max){
          count=before
          reach=Math.max(1,i*spacing-20)
          break search
        }
      }
    }
    if(reach<range)for(let i=0;i<count;i++)fade.array[i*3]*=reach/range
    g.instanceCount=count
    mesh.visible=count>0
    if(count)for(const a of attributes){
      a.clearUpdateRanges()
      a.addUpdateRange(0,count*a.itemSize)
      a.needsUpdate=true
    }
  }
  return {
    update(show:boolean){
      if(!show){active=mesh.visible=false;return}
      const focal=camera.projectionMatrix.elements[5]
      if(active && eye.distanceToSquared(last)<64 && Math.abs(rotation.dot(camera.quaternion))>.9988 &&
          Math.abs(focal-lens)<.08 && aspect===camera.aspect)return
      active=true
      last.copy(eye)
      rotation.copy(camera.quaternion)
      lens=focal
      aspect=camera.aspect
      camera.updateMatrixWorld()
      frustum.setFromProjectionMatrix(project.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      rebuild()
    },
    dispose(){
      mesh.removeFromParent()
      g.dispose()
    },
  }
}
