import {
  BoxGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial,
  PlaneGeometry, SRGBColorSpace, Texture, TextureLoader, Vector3, Quaternion
} from 'three'
import type { Context, System } from './types'
import { bridgeWaterMask } from '../systems/bridges/sites'
import { lighting } from '../systems/outskirts/material'
import { addDistantDetail } from './distant'
import { distantMaterial } from './distantMaterial'
import { offline, surveyed } from './catalog'
import { clamp } from './math'
import { regional } from './regional'

const edge=8200
const worldUp=new Vector3(0,1,0), axis=new Quaternion(), m=new Matrix4(), scale=new Vector3(), pos=new Vector3()
type Bake={ground:Texture; blocks:Int16Array}
export async function fetchHorizon(id:string,signal:AbortSignal,low=false):Promise<Bake|undefined>{
  if(signal.aborted||!offline(id))return
  const url=(import.meta.env?.BASE_URL??'/')+'fringe/'+id
  try{
    // International districts pack the OSK1 silhouettes in the map itself.
    // The local mosaic replaces the generic street grid outside its edge.
    if(!surveyed(id)){
      const ground=await new TextureLoader().loadAsync(url+(low?'-low':'')+'.webp')
      if(signal.aborted){ground.dispose();return}
      return {ground,blocks:new Int16Array()}
    }
    const [ground,buf]=await Promise.all([new TextureLoader().loadAsync(url+'.webp'),
      fetch(url+'.bin',{signal}).then(r=>{if(!r.ok)throw Error('No fringe'); return r.arrayBuffer()})])
    if(signal.aborted){ground.dispose();return}
    return {ground,blocks:new Int16Array(buf)}
  }catch{return}
}
function topography(id:string,x:number,z:number,r:number) {
  if(id!=='sf')return 0
  const t=clamp((Math.max(-x,z)-r)/880,0,1)
  if(t===0)return 0
  const west=clamp((-x-1200)/1000,0,1)
  return t*t*(3-2*t)*west*(34+29*Math.cos(x*.0031+z*.0013)+24*Math.sin(z*.0037)+130*Math.exp(-((z-3700)**2+(x+5100)**2)/3900000))
}
export function horizon(ctx:Context,bake?:Bake,hasSkyline=false):System {
  const {ground,blocks}=bake??regional(ctx,edge)
  const {id,radius}=ctx.city.map
  const low=ctx.mobile||ctx.tier==='low', group=new Group()
  group.name='Distant districts'
  const plane=new PlaneGeometry(edge*2,edge*2,id==='sf'?118:4,id==='sf'?118:4)
  plane.rotateX(-Math.PI/2)
  const attr=plane.attributes.position
  for(let i=0;i<attr.count;i++)attr.setY(i,topography(id,attr.getX(i),attr.getZ(i),radius)-.32)
  plane.computeVertexNormals()
  ground.colorSpace=SRGBColorSpace;ground.anisotropy=4
  const terrain=new MeshLambertMaterial({map:ground,alphaTest:.5,color:0xe3dfdc})
  terrain.customProgramCacheKey=()=>`earth-terrain/${id==='nyc'||id==='sf'?id:'default'}`
  terrain.onBeforeCompile=s=>{
    s.uniforms.extent={value:(radius-1)/(2*edge)}
    s.fragmentShader='uniform float extent;\n'+s.fragmentShader.replace('#include <map_fragment>',`
      if (max(abs(vMapUv.x-0.5), abs(vMapUv.y-0.5))<extent) discard;
      ${bridgeWaterMask(id,edge)}
      #include <map_fragment>`)
  }
  const land=new Mesh(plane,terrain)
  group.add(land);ctx.root.add(group)
  const material=distantMaterial(low)
  let pending=hasSkyline,disposed=false
  let detach:(()=>void)|undefined
  let regionalDispose:(()=>void)|undefined
  if(blocks.length&&(!hasSkyline||(ctx.city.map.fringe&&!offline(id)))){
    const mesh=regionalTowers(blocks,material,id,radius,low)
    group.add(mesh)
    regionalDispose=()=>{mesh.geometry.dispose();mesh.dispose()}
  }
  return {
    update(frame){
      if(disposed)return
      // World attaches the surveyed skyline immediately after the terrain,
      // before the first update and the shader warm-up pass. Avoid a second
      // fetch and never draw the generic blocks over the surveyed districts.
      if(pending){
        const source=ctx.root.getObjectByName('Outer skyline')
        if(source){
          detach=addDistantDetail(group,source,ctx.city.map,low,ground,edge,material)
          pending=false
        }
      }
      lighting(material,ctx,frame)
    },
    dispose(){
      if(disposed)return
      disposed=true
      group.removeFromParent()
      detach?.()
      regionalDispose?.()
      plane.dispose()
      terrain.dispose()
      material.dispose()
      ground.dispose()
    }
  }
}

// Procedural / missing-survey fallback. Service floors and recessed crowns
// reuse the tower's transform and the existing single instanced draw.
function regionalTowers(blocks:Int16Array,material:ReturnType<typeof distantMaterial>,id:string,radius:number,low:boolean){
  const count=Math.floor(blocks.length/6),box=new BoxGeometry(1,1,1)
  const allowance=Math.min(count,low?440:1210)
  const style=new Uint8Array((count+allowance)*4)
  box.setAttribute('aFinish',new InstancedBufferAttribute(style,4))
  const mesh=new InstancedMesh(box,material,count+allowance)
  mesh.name='Regional tower blocks'
  mesh.renderOrder=4
  mesh.raycast=()=>{}
  const masonry=[0,1,2,3,4,0,1,2,4,6],towers=[5,7,6,10,11,12,13,5,7]
  let n=0,extra=0
  function add(x:number,z:number,y:number,w:number,h:number,d:number,kind:number,seed:number){
    scale.set(w,h,d)
    pos.set(x,y+.5*h,z)
    m.compose(pos,axis,scale)
    mesh.setMatrixAt(n,m)
    style[4*n]=kind
    style[4*n+1]=seed
    style[4*n+2]=kind===8?0:24+seed%79
    style[4*n+3]=kind===8?0:68+seed%85
    n++
  }
  for(let i=0;i<count;i++){
    const a=i*6,x=blocks[a],z=blocks[a+1],w=blocks[a+2],d=blocks[a+3],h=blocks[a+4]
    const d2=x*x+z*z
    if(w<=0||d<=0||h<=0||Math.max(Math.abs(x),Math.abs(z))<radius)continue
    if(d2>6100**2&&h<72||low&&d2>3800**2&&h<65||low&&h<14&&d2>2200**2)continue
    const ground=topography(id,x,z,radius)
    const seed=(Math.imul(x,73856093)^Math.imul(z,19349663)^Math.imul(h,43891))&255
    const palette=h>69?towers:masonry
    const kind=palette[seed%palette.length]
    axis.setFromAxisAngle(worldUp,blocks[a+5]*.001)
    const setback=h>87&&seed%3===1&&extra<allowance
    const rise=setback?Math.min(23,h*.135):0
    add(x,z,ground-4,w,h+4-rise,d,kind,seed)
    if(setback){
      add(x,z,ground+h-rise,w*.764,rise,d*.743,kind,seed)
      extra++
    }else if(h>48 && seed%4!==0 && extra<allowance){
      add(x,z,ground+h,w*(.32+.042*(seed%7)),(2.4+seed%5),d*.39,8,seed)
      extra++
    }
  }
  mesh.count=n
  return mesh
}
