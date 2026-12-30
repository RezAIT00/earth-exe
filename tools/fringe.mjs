// Offline low-detail horizon bake. Coordinates derive from geodesic scale at district center.
import {createCanvas} from '@napi-rs/canvas'
import {PbfReader} from 'pbf'
import {VectorTile} from '@mapbox/vector-tile'
import fs from 'node:fs'
import sharp from 'sharp'
const cache='artifacts/fringe',out='public/fringe',BASE='https://tiles.openfreemap.org/planet'
const agent='EarthExeHorizon/1.0.0 (offline OSM scenery for game)'
for (const d of [cache,out])fs.mkdirSync(d,{recursive:true})
const get=async url=>{
  const res=await fetch(url,{headers:{'User-Agent':agent},signal:AbortSignal.timeout(24000)})
  if(!res.ok)throw Error('Failed '+res.status+' '+url)
  return res
}
const template=(await (await get(BASE)).json()).tiles[0]
if(!template.startsWith(BASE+'/'))throw Error('New source URL')
const zoom=12,N=1<<zoom,edge=8200,size=3072
let total=0
const q=size/(2*edge)
const features=(layer,cb)=>{
  if(!layer)return
  for(let i=0;i<layer.length;i++)cb(layer.feature(i))
}
for(const id of (process.argv.length>2?process.argv.slice(2):['nyc','chicago','sf'])){
  const city=JSON.parse(fs.readFileSync('public/geo/'+id+'.json'))
  const phi=city.lat*Math.PI/180
  const w=40075016.686*Math.cos(phi)/N, u=(city.lon/360+.5)*N, v=(.5-Math.asinh(Math.tan(phi))/(2*Math.PI))*N
  const raster=createCanvas(size,size), c=raster.getContext('2d')
  c.fillStyle='#807e75';c.fillRect(0,0,size,size)
  c.translate(size/2,size/2);c.scale(q,q)
  const lines=[],pixels=[]
  let seed=87227
  const rng=()=> {seed=Math.imul(seed,1664525)+1013904223|0;return (seed>>>0)/4294967296}
  for(let x=Math.floor(u-edge/w);x<=Math.floor(u+edge/w);x++)for(let y=Math.floor(v-edge/w);y<=Math.floor(v+edge/w);y++){
    const path=cache+'/'+template.split('/')[4]+'-'+x+'-'+y+'.pbf'
    if(!fs.existsSync(path)){
      const r=await get(template.replace('{x}',x).replace('{y}',y).replace('{z}',zoom))
      const bytes=new Uint8Array(await r.arrayBuffer())
      total+=bytes.length;if(total>46000000)throw Error('Over scenery budget')
      fs.writeFileSync(path,bytes)
    }
    const l=new VectorTile(new PbfReader(fs.readFileSync(path))).layers
    const ox=(x-u)*w, oz=(y-v)*w
    c.save(); c.beginPath(); c.rect(ox-1,oz-1,w+2,w+2);c.clip()
    function geometry(f,closed){
      const scale=w/f.extent
      c.beginPath()
      for(const line of f.loadGeometry()){
        for(let i=0;i<line.length;i++){
          const px=ox+line[i].x*scale,pz=oz+line[i].y*scale
          if(!i)c.moveTo(px,pz)
          else c.lineTo(px,pz)
        }
        if(closed)c.closePath()
      }
    }
    for(const k of ['landuse','landcover','park','water'])features(l[k],f=>{
      if(f.type!==3)return
      const cls=f.properties.class,green=['grass','wood','cemetery','park','pitch','sports_centre','forest','garden','recreation_ground','meadow','golf_course'].includes(cls)
      c.fillStyle=green?'#515f43':cls==='sand'?'#b1a693':k==='park'?'#556147':cls==='industrial'?'#87857f':'#88847d'
      if(k==='water'){c.globalCompositeOperation='destination-out';c.fillStyle='#ffffff'}
      geometry(f,true);c.fill('evenodd');c.globalCompositeOperation='source-over'
    })
    for(const k of ['transportation'])features(l[k],f=>{
      const {class:cl,brunnel}=f.properties
      if(f.type!==2||brunnel==='tunnel'||['track','minor_construction','service','path','ferry','aerialway','transit','pier'].includes(cl))return
      const width=cl==='motorway'?22:cl==='trunk'?19:cl==='primary'?16:cl==='secondary'?13:cl==='tertiary'?11:8
      c.strokeStyle=brunnel==='bridge'?'#73736e':'#515252'; c.lineWidth=width;c.lineJoin='round'
      geometry(f,false);c.stroke()
      if(width>13){c.strokeStyle='#a29880';c.lineWidth=1.2;c.stroke()}
      if(cl==='motorway'||brunnel==='bridge'||cl==='rail')return
      for(const ln of f.loadGeometry()) for(let i=1;i<ln.length;i++){
        const s=w/f.extent,a=ln[i-1],b=ln[i]
        lines.push([ox+a.x*s,oz+a.y*s,(b.x-a.x)*s,(b.y-a.y)*s,width])
      }
    })
    c.restore()
  }
  // Pack the mask before tonal noise so only valid ground can sprout distant buildings.
  const data=c.getImageData(0,0,size,size)
  const raw=data.data
  const valid=(x,z)=>{
    const a=Math.floor((x+edge)*q),b=Math.floor((z+edge)*q),i=(a+b*size)*4
    return a>1&&b>1&&a<size-2&&b<size-2&&raw[i+3]>245&&raw[i]>105&&raw[i]>=raw[i+1]
  }
  const seen=new Set(), lots=[]
  // nearest blocks generated first
  lines.sort((a,b)=>a[0]*a[0]+a[1]*a[1]-b[0]*b[0]-b[1]*b[1])
  const centers=({nyc:[[2600,-5750,1,1100],[1750,-4800,.65,850],[-2280,-540,.62,460],[3300,2050,.63,600],[-2920,-2450,.4,1100],[700,-2100,.33,1000]],
    chicago:[[220,-1840,.54,800],[-1220,1550,.46,650],[-2200,-250,.27,730]],sf:[[-1640,350,.35,600],[-950,1550,.25,500]]})[id]||[]
  for(const [px,pz,dx,dz,width] of lines){
    const len=Math.hypot(dx,dz)
    if(!len||lots.length>27000*6)continue
    const t=Math.atan2(dz,dx)
    const gap=34+Math.max(0,(Math.sqrt(px*px+pz*pz)-2000)*.005)
    for(let a=rng()*gap;a<len;a+=gap){
      for(const side of [1,-1]){
        const breadth=14+rng()*18,off=(width/2+breadth*.5+6)*side
        const x=px+(a*dx-dz*off)/len,z=pz+(a*dz+dx*off)/len
        const dist=Math.hypot(x,z)
        if(dist>edge-60||Math.max(Math.abs(x),Math.abs(z))<city.radius+18||!valid(x,z)||!valid(x+8,z-8)||!valid(x-8,z+8))continue
        let boosted=0
        for(const [cx,cz,b,r] of centers)boosted+=Math.exp(-((x-cx)**2+(z-cz)**2)/(r*r))*b
        const X=Math.round(x/23),Z=Math.round(z/23),key=X*4096+Z
        if(seen.has(key)||seen.has(key-1)||seen.has(key-4096))continue
        const strip=rng()>.24?1:.72
        let height=Math.max(6,(9+rng()**2*43)*(1-.48*Math.min(1,dist/6600))+boosted*(12+rng()**3*205))*strip
        const bw=height>88?24+rng()*19:14+rng()*19
        seen.add(key)
        lots.push(Math.round(x),Math.round(z),Math.round(bw),Math.round(breadth),Math.round(height),Math.round(-t*1000))
      }
    }
  }
  for(let i=0;i<raw.length;i+=4){
    const noise=35*(rng()-.5)
    for(let j=0;j<3;j++)raw[i+j]+=noise
  }
  // The game supplies the detailed central district, which occupies this cutout.
  fs.writeFileSync(out+'/'+id+'.bin',new Uint8Array(new Int16Array(lots).buffer))
  await sharp(Buffer.from(raw.buffer),{raw:{width:size,height:size,channels:4}}).webp({quality:76,effort:4,alphaQuality:75}).toFile(out+'/'+id+'.webp')
  console.log(id,lines.length,'lines',lots.length/6,'lots',total+' traffic bytes',template)
}
