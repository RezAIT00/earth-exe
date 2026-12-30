/**
 * The six international districts each ship with a ground mosaic and an
 * OSK1 silhouette. Only the offline builder reads these extra tiles. No
 * expanded tile can change a lot ID, collision shape or the playable area.
 */
import {classifyRings} from '@mapbox/vector-tile'
import {createCanvas} from '@napi-rs/canvas'
import sharp from 'sharp'
import {cover,decodeTile,districtGrid} from '../../src/systems/geo/tiles'
import {contextGrid} from '../../src/systems/geo/background'
import {Surround} from '../../src/systems/geo/surround'
import {area,clipRing,compact,simpleRing} from '../../src/systems/geo/clip'
import {bounds} from '../../src/core/city'
import {rng,hash,clamp} from '../../src/core/math'
import type {CityInfo,XZ} from '../../src/core/types'

export function panoramaGrid(info:CityInfo,template:string){
  const radius=['g292223','g1880252','g1796236'].includes(info.id)?5060:4320
  return districtGrid({...info,radius},template)
}

// Short eaves and bends that occupy less than a pixel cost vertices
// across thousands of plans. Keep the major setbacks and corner returns.
function perimeter(ring:XZ[],tolerance:number){
  if(ring.length<6)return ring
  const points=ring.slice()
  for(let i=points.length-1;i>=0&&points.length>4;i--){
    const [ax,az]=points[(i+points.length-1)%points.length]
    const [bx,bz]=points[(i+1)%points.length], [x,z]=points[i]
    const dx=bx-ax,dz=bz-az
    const t=clamp(((x-ax)*dx+(z-az)*dz)/Math.max(.01,dx*dx+dz*dz),0,1)
    if((x-ax-dx*t)**2+(z-az-dz*t)**2<tolerance*tolerance)points.splice(i,1)
  }
  return area(points)>.72*area(ring)?points:ring
}
const widths:Record<string,number>={
  motorway:13,trunk:12,primary:12,secondary:11,tertiary:9.5,residential:8,
  minor:8,unclassified:7,service:5,living_street:6.5,path:3,rail:5,track:4,
}
const tilesPerAxis=3072, edge=8200
type Road={path:XZ[],width:number,bridge:boolean}
type Roof={outline:XZ[],h:number,a:number,k:number}

export async function panorama(info:CityInfo,template:string,read:(url:string)=>Uint8Array){
  const grid=panoramaGrid(info,template)
  const scene=new Surround(info.radius,grid)
  const dry=info.id==='g292223', garden=info.id==='g1880252'
  const random=rng(hash(info.id))
  // Reuse the old projection so the local water mesh and coastline meet.
  const ratio=tilesPerAxis/(edge*2)
  const canvas=createCanvas(tilesPerAxis,tilesPerAxis)
  const p=canvas.getContext('2d')
  p.setTransform(ratio,0,0,ratio,tilesPerAxis/2,tilesPerAxis/2)
  p.fillStyle=dry?'#b6a588':garden?'#78816b':'#897f76'
  p.fillRect(-edge,-edge,2*edge,2*edge)
  const roads:Road[]=[],roofs:Roof[]=[]
  const patch=(path:XZ[],closed=true)=>{
    p.moveTo(...path[0])
    for(let j=1;j<path.length;j++)p.lineTo(...path[j])
    if(closed)p.closePath()
  }
  const palette={rail:'#615c55',sand:'#c4ac89',industrial:'#867e78',park:dry?'#757949':garden?'#435939':'#53653e',
    pier:'#918981',plaza:'#b4a99d',water:'#000000'}
  // A coarser shoreline continues under the fog outside the built area.
  const overview=contextGrid(info,template)
  p.save()
  p.beginPath()
  p.rect(-edge,-edge,edge*2,edge*2)
  const [x,z,x1,z1]=scene.bounds
  p.rect(x,z,x1-x,z1-z)
  p.clip('evenodd')
  for(const tile of overview.tiles){
    for(const {kind,rings} of cover(decodeTile(read(tile.url)),overview,tile)){
      if(kind!=='park'&&kind!=='water'&&kind!=='sand')continue
      p.beginPath()
      for(const ring of rings)patch(ring)
      p.fillStyle=palette[kind]
      p.globalCompositeOperation=kind==='water'?'destination-out':'source-atop'
      p.fill('evenodd')
    }
  }
  p.restore()
  for(const tile of grid.tiles){
    const bx=(tile.x-grid.cx)*grid.size,bz=(tile.y-grid.cy)*grid.size
    const box:[number,number,number,number]=[bx,bz,bx+grid.size,bz+grid.size]
    const layers=decodeTile(read(tile.url))
    const patches=cover(layers,grid,tile)
    p.save()
    p.beginPath()
    p.rect(bx-1,bz-1,grid.size+2,grid.size+2)
    p.clip()
    for(const key of ['ground','water','pier']){
      for(const {kind,rings} of patches){
        if((kind==='water'||kind==='pier'?kind:'ground')!==key)continue
        p.beginPath()
        for(const ring of rings)patch(ring)
        p.fillStyle=palette[kind]
        p.globalCompositeOperation=kind==='water'?'destination-out':'source-over'
        p.fill('evenodd')
      }
    }
    p.restore()
    const lines=layers.transportation
    for(let i=0;lines&&i<lines.length;i++){
      const f=lines.feature(i),m=f.properties,cls=String(m.class)
      if(f.type!==2||!Object.hasOwn(widths,cls)||m.brunnel==='tunnel'||m.indoor||Number(m.layer)<0)continue
      const scale=grid.size/f.extent
      for(const line of f.loadGeometry()){
        const path:XZ[]=line.map(q=>[bx+q.x*scale,bz+q.y*scale])
        if(path.length<2)continue
        roads.push({path,width:m.ramp?6:widths[cls],bridge:m.brunnel==='bridge'})
      }
    }

    const houses=layers.building
    for(let i=0;houses&&i<houses.length;i++){
      const f=houses.feature(i),m=f.properties
      if(f.type!==3||Number(m.render_height)<0)continue
      const scale=grid.size/f.extent,h=clamp(Number(m.render_height)||8,3,700)
      const base=Math.max(0,Number(m.render_min_height)||0)
      for(const [outline] of classifyRings(f.loadGeometry())){
        const raw:XZ[]=outline.map(q=>[bx+q.x*scale,bz+q.y*scale])
        const b=bounds(raw)
        const crosses=b.x1<box[0]||b.x2>box[2]||b.z1<box[1]||b.z2>box[3]
        const ring=crosses?clipRing(raw,box):compact(raw)
        if(ring.length<3)continue
        const {x1,x2,z1,z2}=crosses?bounds(ring):b
        const x=(x1+x2)*.5,z=(z1+z2)*.5,d=Math.max(Math.abs(x),Math.abs(z))
        if(d<=info.radius||d>6460)continue
        const a=area(ring)
        if(a<18||a>280000)continue
        const k=random()
        roofs.push({outline:ring,h,a,k})
        if(a<39||a<.000013*d*d&&h<22||d>5300&&h<48)continue
        const shape=perimeter(ring,clamp(d/1230-h*.013,1,4))
        if(shape.length>96)continue
        scene.building({outline:simpleRing(shape),height:h,base,size:a,
          minX:x1,minY:z1,maxX:x2,maxY:z2})
      }
    }
  }
  // Asphalt and its shoulders are independent. Never recolour a water
  // hole with a road unless that segment was surveyed as a bridge.
  p.lineJoin='round';p.lineCap='round'
  for(const viaduct of [false,true]){
    p.globalCompositeOperation=viaduct?'source-over':'source-atop'
    for(const pad of [3,0]){
      for(const {path,width,bridge} of roads){
        if(bridge!==viaduct||pad&&width<6)continue
        p.beginPath();patch(path,false)
        p.lineWidth=width+pad
        p.strokeStyle=pad?(dry?'#ada18d':'#928c83'):width>9?'#4c4947':'#645f5b'
        p.stroke()
      }
    }
  }
  // Encode heights into a temporary unlit raster. It includes the small
  // rooftops below the triangle budget, so long views keep whole blocks.
  const relief=createCanvas(tilesPerAxis,tilesPerAxis)
  const g=relief.getContext('2d')
  g.setTransform(ratio,0,0,ratio,tilesPerAxis/2,tilesPerAxis/2)
  g.fillStyle='#000'
  g.fillRect(-edge,-edge,edge*2,edge*2)
  p.globalCompositeOperation='source-atop'
  const paint=['#ad9a89','#746f70','#806e64','#aaabac','#8f8584','#b1a798','#73665f','#a19689']
  const gulf=['#c2b7a4','#cdc6b8','#c1aaa0','#958d87','#c4c6bd','#af9f83','#cabca1','#a99f90']
  const colors=dry?gulf:paint
  p.strokeStyle='rgba(43,38,38,.37)';p.lineWidth=5.7
  roofs.sort((a,b)=>a.h-b.h)
  for(const {outline,h,k,a} of roofs){
    g.beginPath()
    g.moveTo(...outline[0])
    for(let j=1;j<outline.length;j++)g.lineTo(...outline[j])
    g.closePath()
    g.fillStyle='rgb('+Math.min(255,Math.round(h))+',0,0)'
    g.fill()
    p.beginPath();patch(outline)
    p.fillStyle=colors[Math.floor(8*k)]
    p.stroke();p.fill()
    if(a>500){
      p.lineWidth=2.9
      p.strokeStyle='rgba(235,231,215,.32)'
      p.stroke()
      p.lineWidth=5.7
      p.strokeStyle='rgba(43,38,38,.37)'
    }
  }
  p.globalCompositeOperation='source-over'
  const w=tilesPerAxis
  const pixels=p.getImageData(0,0,w,w).data
  const mask=g.getImageData(0,0,w,w).data
  // Sun from the west-southwest. Propagate the remaining horizon height one
  // texel per column. Blend adjacent rows for a soft, oblique shadow edge.
  const shadow=new Float32Array(w*w)
  const fall=.44/Math.cos(.5)/ratio,turn=Math.tan(.5)
  for(let y=w-2;y>=0;y--)for(let x=1,i=w*y+1;x<w;x++,i++){
    const up=shadow[i-1]*(1-turn)+shadow[i+w-1]*turn-fall
    const h=mask[i*4]
    shadow[i]=Math.max(h,up)
    const a=i*4
    if(pixels[a+3]<100)continue
    const roof=h>2
    const rise=mask[a+4]+mask[a-4]+mask[a+w*4]+mask[a-w*4]-4*h
    const green=!roof&&pixels[a+1]>pixels[a]+3
    const grain=(random()-.5)*(green?35:roof?21:11)
    const shade=clamp((up-h)*.32,0,1)
    const cover=clamp(rise*.009,-.08,.21)
    const tone=1-cover-.233*shade
    const reach=Math.max(Math.abs(x-w/2),Math.abs(y-w/2))/ratio
    // Outside the visible land, spend the WebP budget on the shoreline.
    if(reach<info.radius-23){
      pixels[a]=143;pixels[a+1]=136;pixels[a+2]=127;pixels[a+3]=255
    }else {
      const detail=clamp((5800-reach)/2100,0,1)
      for(let c=0;c<3;c++)pixels[a+c]=pixels[a+c]*(tone+c*.027*shade)+grain*detail
    }
  }
  const result=scene.finish()
  // Align the light on upper floors to neighbouring towers in the height
  // field. Read from the sun-facing wall to avoid sampling the roof itself.
  const view=result.records
  for(let i=0,j=8;i<result.count;i++){
    const n=view.getUint8(j),flags=view.getUint8(j+1),h=view.getInt16(j+8,true)*.25
    let bx=0,bz=0,min=Infinity
    for(let u=j+10,k=0;k<n;k++,u+=4){
      const x=view.getInt16(u,true)*.25,z=view.getInt16(u+2,true)*.25
      const d=x-z*turn
      if(d<min){min=d;bx=x;bz=z}
    }
    const x=Math.floor((bx-4)*ratio+w*.5),z=Math.floor((bz+2)*ratio+w*.5)
    const cover=shadow[x+z*w]||0
    view.setUint8(j+3,Math.round(251*clamp((cover+1)/(h+2),.053,.997)))
    j+=10+4*n+(flags&128?3*(n-2):0)
  }
  const input=sharp(Buffer.from(pixels.buffer),{raw:{width:w,height:w,channels:4}})
  const high=await input.clone().webp({quality:83,alphaQuality:94,effort:5}).toBuffer()
  const low=await input.clone().resize(w/2,w/2).webp({quality:81,alphaQuality:92,effort:5}).toBuffer()
  console.log(info.name,grid.tiles.length+' detail tiles,',roofs.length+' footprints,',result.count+' meshes,',high.length+'/'+low.length+' ground bytes')
  return {high,low,result}
}
