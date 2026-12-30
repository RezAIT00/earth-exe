import * as T from 'three'
import type { Building, City, Tier, XZ } from '../../core/types'

// Each grid cell identifies the actual building across the street. Two float
// texels store its oriented box, roof elevation and architectural finish.
// The shader refines a coarse grid hit analytically, so an oblique reflection
// keeps straight sill lines even when the lookup grid is only two metres wide.
export function districtOptics(city:City,tier:Tier){
  const high=tier==='high'
  const side=high?1024:512
  const block=128, rows=Math.max(1,Math.ceil((city.buildings.length+1)/block))
  const boxes=new Float32Array(rows*block*8)
  const ids=new Uint8Array(side*side*2)
  const anchors=city.buildings.filter(b=>b.landmark)
  const xlo=Math.min(...anchors.map(b=>b.x)), xhi=Math.max(...anchors.map(b=>b.x))
  const zlo=Math.min(...anchors.map(b=>b.z)), zhi=Math.max(...anchors.map(b=>b.z))
  const width=Math.max(xhi-xlo,zhi-zlo,0)+1140
  const ox=anchors.length?(xhi+xlo-width)*.5:0,oz=anchors.length?(zhi+zlo-width)*.5:0
  const scale=side/width
  const field=new T.DataTexture(ids,side,side,T.RGFormat)
  const table=new T.DataTexture(boxes,block*2,rows,T.RGBAFormat,T.FloatType)
  // Zero is dry ground. Use the last RG8 value for water unless the city
  // needs every address for its buildings, in which case keep all the IDs.
  const waterCell=city.buildings.length<65535?65535:65536
  let ceiling=0
  field.name='Landmarks / street grid'
  table.name='Landmarks / reflected building dimensions'
  function height(b:Building){
    const limit=b.landmark==='one-wtc'?417:b.landmark==='willis'?442:b.landmark==='river-tower'?357:
      b.landmark==='wall-40'?235:b.landmark==='woolworth'?207:b.landmark==='pine-70'?249:b.height
    let h=0
    for(const s of b.sections) {
      if(s.phase!=='intact') break
      h=s.y1
    }
    boxes[8*(b.id+1)+6]=Math.min(h,limit)
  }
  const xs:number[]=[]
  function raster(id:number,rings:XZ[][],zMin:number,zMax:number){
    const lo=Math.max(0,Math.floor((zMin-oz)*scale))
    const hi=Math.min(side,Math.ceil((zMax-oz)*scale))
    for(let y=lo;y<hi;y++){
      const z=(y+.5)/scale+oz
      xs.length=0
      for(const poly of rings)for(let j=0,k=poly.length-1;j<poly.length;k=j++){
        const a=poly[j],p=poly[k]
        if((a[1]>z)!==(p[1]>z))xs.push((a[0]+(p[0]-a[0])*(z-a[1])/(p[1]-a[1])-ox)*scale)
      }
      if(xs.length>2)xs.sort((a,b)=>a-b)
      else if(xs[0]>xs[1]){const t=xs[1];xs[1]=xs[0];xs[0]=t}
      for(let j=1;j<xs.length;j+=2){
        const last=Math.min(side,Math.round(xs[j]))
        for(let x=Math.max(0,Math.round(xs[j-1]));x<last;x++){
          const q=(x+y*side)*2
          ids[q]=id&255; ids[q+1]=id>>>8
        }
      }
    }
  }
  // Even-odd fill leaves islands dry. Buildings on piles win over the
  // shoreline, including at low resolution where both can share a texel.
  if(anchors.length&&waterCell<65536)for(const a of city.map.areas){
    if(a.kind!=='water')continue
    let lo=Infinity,hi=-Infinity
    for(const [,z] of a.outline){lo=Math.min(lo,z);hi=Math.max(hi,z)}
    raster(waterCell,[a.outline,...(a.holes??[])],lo,hi)
  }
  if(anchors.length)for(const b of city.buildings){
    const id=b.id+1, offset=id*8
    if(id>=waterCell)continue
    const radius=Math.hypot(b.w,b.d)*.5
    if(b.x+radius<ox||b.z+radius<oz||b.x-radius>ox+width||b.z-radius>oz+width)continue
    boxes[offset]=b.x; boxes[offset+1]=b.z
    boxes[offset+2]=b.w*.5; boxes[offset+3]=b.d*.5
    boxes[offset+4]=Math.cos(b.yaw); boxes[offset+5]=Math.sin(b.yaw)
    // Match the facing building's construction, including the bronze ribs of
    // 555 California and the cream glazed terra cotta on Wrigley.
    const {landmark:key,style}=b
    const layer=key ? (
      key==='wall-40'||key==='woolworth'||key==='pine-70'?0:
      key==='wrigley'?2:key==='carbide-carbon'||key==='555-california'||key==='willis'?6:
      key==='leonard-56'||key==='spruce-8'?7:key==='marina-east'||key==='marina-west'?5:4
    ) : style===0?4:style===1?0:style===2?1:style===4?6:style===5?3:5
    boxes[offset+7]=layer+(b.seed&1023)/1024
    height(b)
    ceiling=Math.max(ceiling,b.height)
    raster(id,[b.outline],b.z-radius,b.z+radius)
  }
  field.needsUpdate=table.needsUpdate=true
  const changed=new Set<Building>()
  return {
    uniforms:{landGrid:{value:field},landBoxes:{value:table},landWater:{value:waterCell},
      landExtent:{value:new T.Vector4(ox,oz,1/width,ceiling)}},
    mark(b:Building){changed.add(b)},
    update(){
      if(!changed.size)return
      for(const b of changed)height(b)
      changed.clear()
      table.needsUpdate=true
    },
    reset(){
      changed.clear()
      for(const b of city.buildings)height(b)
      table.needsUpdate=true
    },
    dispose(){changed.clear();table.dispose();field.dispose()}
  }
}

const inscriptions=[
  'ONE WORLD TRADE CENTER','ONE WORLD OBSERVATORY','WOOLWORTH BUILDING','40  WALL  STREET',
  '3 WORLD TRADE CENTER','WORLD TRADE CENTER','233 BROADWAY','40','175 GREENWICH STREET',
  'LIBERTY STREET','WILLIS TOWER','MARINA CITY','401 NORTH WABASH','TRANSAMERICA PYRAMID',
  'SALESFORCE TOWER','415 MISSION',
]
function lettering(tier:Tier){
  if(typeof document==='undefined')return new T.Texture()
  const size=tier==='high'?1024:512
  const sheet=document.createElement('canvas')
  sheet.width=size;sheet.height=size
  const g=sheet.getContext('2d',{willReadFrequently:true})
  if(!g)return new T.Texture()
  g.scale(size/1024,size/1024)
  g.fillStyle='#000';g.fillRect(0,0,1024,1024)
  g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle'
  inscriptions.forEach((label,i)=>{
    const historic=i===2||i===3||i===6||i===7
    g.font=historic?'bold 46px Georgia, serif':'500 45px "Segoe UI", Arial, sans-serif'
    const advance=label.length<4?63:Math.min(57,965/label.length)
    for(let k=0;k<label.length;k++)g.fillText(label[k],512+(k-(label.length-1)*.5)*advance,i*64+32,advance*.98)
  })
  // A single coverage channel keeps the glyph sheet under 350 KiB on mobile.
  const pixels=g.getImageData(0,0,size,size).data
  const coverage=new Uint8Array(size*size)
  for(let i=0;i<coverage.length;i++)coverage[i]=pixels[4*i]
  const t=new T.DataTexture(coverage,size,size,T.RedFormat)
  t.name='Landmarks / entrance lettering'
  t.generateMipmaps=true
  t.minFilter=T.LinearMipmapLinearFilter
  t.magFilter=T.LinearFilter
  t.anisotropy=tier==='high'?4:2
  t.needsUpdate=true
  return t
}

// The common architectural contact sheet already ships in the district.
// Read it directly to avoid a dependency on another system's material lifetime.
export function materialSheets(tier:Tier){
  const panel=new T.Texture(),patina=new T.Texture(),sign=lettering(tier)
  const size=tier==='high'?512:256
  const ready=new T.Vector2()
  const pending:HTMLImageElement[]=[]
  function acquire(tex:T.Texture,path:string,i:number){
    if(typeof Image==='undefined')return
    const image=new Image()
    pending.push(image)
    tex.name='Landmarks / '+path
    tex.flipY=false
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.anisotropy=tier==='high'?4:2
    tex.generateMipmaps=true
    tex.minFilter=T.LinearMipmapLinearFilter
    image.onload=()=>{
      tex.image=image
      tex.needsUpdate=true
      ready.setComponent(i,1)
    }
    image.src=(import.meta.env?.BASE_URL??'/')+path
  }
  panel.colorSpace=T.SRGBColorSpace
  acquire(panel,'materials/panels-'+size+'.webp',0)
  acquire(patina,'landmarks/surface.webp',1)
  return {
    uniforms:{landScan:{value:panel},landStone:{value:patina},landName:{value:sign},landLoaded:{value:ready},landSize:{value:size}},
    dispose(){
      for(const image of pending)image.onload=null
      panel.dispose();patina.dispose();sign.dispose()
    }
  }
}
