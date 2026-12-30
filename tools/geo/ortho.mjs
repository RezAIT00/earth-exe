// Bind the New York 2018 full true ortho to the local tangent plane.
// It fixes camera lean on high-rise roof equipment. Other areas use NAIP.
import fs from 'node:fs'
import sharp from 'sharp'
import {createCanvas} from '@napi-rs/canvas'
const source='artifacts/aerial/'
const web='public/survey/'
fs.mkdirSync(web,{recursive:true})
async function getManhattan(){
  const path=source+'2018-true.jpg'
  if(fs.existsSync(path))return path
  const base='https://orthos.its.ny.gov/arcgis/rest/services/wms/2018/MapServer'
  const map=JSON.parse(fs.readFileSync('public/geo/nyc.json','utf8'))
  const d=Math.PI/180,R=6378137,x=R*d*map.lon,y=R*Math.asinh(Math.tan(map.lat*d)),m=map.radius/Math.cos(map.lat*d)
  const query=new URLSearchParams({bbox:[x-m,y-m,x+m,y+m].join(','),bboxSR:'3857',imageSR:'3857',size:'4096,4096',format:'jpg',f:'image'})
  const r=await fetch(base+'/export?'+query,{signal:AbortSignal.timeout(115000)})
  if(!r.ok||!r.headers.get('content-type').includes('image'))throw Error('New York survey not available')
  const bytes=Buffer.from(await r.arrayBuffer())
  fs.writeFileSync(path,bytes)
  return path
}
const clamp=(x,a=0,b=255)=>Math.min(b,Math.max(x,a))
async function tonemap(path,n,roof) {
  const input=await sharp(path).removeAlpha().resize(n,n).raw().toBuffer()
  const opts={raw:{width:n,height:n,channels:3}}
  const mean=await sharp(input,opts).resize(n/16,n/16).blur(2.7).raw().toBuffer()
  const mid=await sharp(mean,{raw:{width:n/16,height:n/16,channels:3}}).resize(n,n).raw().toBuffer()
  const out=Buffer.alloc(input.length)
  for(let i=0;i<input.length;i+=3){
    const gray=input[i]*.26+input[i+1]*.648+input[i+2]*.092
    const ambient=.26*mid[i]+.648*mid[i+1]+.092*mid[i+2]
    // Control white-balance/exposure changes between neighbouring flight dates.
    const gain=roof?.67:.85
    const retain=roof?.74:.59
    const tone=clamp((roof?124:113)+.26*(ambient-125)+(gray-ambient)*gain,roof?52:31,roof?231:219)
    for(let k=0;k<3;k++){
      const hue=clamp(input[i+k]-gray-.37*(mid[i+k]-ambient),-52,52)
      out[i+k]=clamp(tone+hue*retain+(k===0?2:0))
    }
  }
  return out
}
const req=process.argv.slice(2)
for(const id of req.length?req:['nyc','chicago','sf']){
  const map=JSON.parse(fs.readFileSync('public/geo/'+id+'.json','utf8'))
  const {radius}=map
  const path=id==='nyc'?await getManhattan():source+id+'-'+radius+'-4096.jpg'
  const n=id==='nyc'?4096:3072
  const pixel=n/(2*radius)
  const canopy=await tonemap(path,n,true)
  const mask=createCanvas(n,n),g=mask.getContext('2d')
  g.setTransform(pixel,0,0,pixel,n*.5,n*.5)
  g.fillStyle=g.strokeStyle='white'
  g.lineJoin='round';g.lineWidth=5.5
  for(const b of map.buildings){
    g.beginPath()
    for(let i=0;i<b.outline.length;i++){
      const [x,z]=b.outline[i]
      if(i===0)g.moveTo(x,z);else g.lineTo(x,z)
    }
    g.closePath()
    g.fill();g.stroke()
  }
  const maskBytes=g.getImageData(0,0,n,n).data
  // Restrict roof photography to mapped lots; no duplicate streets under debris.
  for(let i=0;i<n*n;i++)if(maskBytes[4*i+3]<120){
    canopy[3*i]=124;canopy[3*i+1]=121;canopy[3*i+2]=117
  }
  for(const tier of ['high','low']){
    const out=await sharp(canopy,{raw:{width:n,height:n,channels:3}}).resize(tier==='high'?n:1536)
      .webp({quality:tier==='high'?85:80,effort:5}).toFile(web+id+'-'+tier+'.webp')
    console.log(id,tier,out.width,out.size)
  }
  if(id==='evanston')continue // regional terrain baked with the Great Lakes scenery
  // Retain OpenStreetMap's shoreline alpha coverage. The harbour stays live.
  const original='public/fringe/'+id+'.webp'
  const backup=source+id+'-land.webp'
  if(!fs.existsSync(backup))fs.copyFileSync(original,backup)
  const w=3072
  const field=await tonemap(source+id+'-8200-4096.jpg',w,false)
  const out=await sharp(backup).ensureAlpha().resize(w,w).raw().toBuffer()
  for(let i=0;i<w*w;i++){
    if(!out[4*i+3])continue
    const x=(i%w-w/2)*16400/w,z=(Math.floor(i/w)-w/2)*16400/w
    if(Math.max(Math.abs(x),Math.abs(z))<radius-16){out[4*i+3]=0;continue}
    const grass=out[4*i+1]>out[4*i]+6
    for(let j=0;j<3;j++){
      const a=out[4*i+j]
      out[4*i+j]=clamp((grass?.52:.13)*a+(grass?.48:.87)*field[3*i+j])
    }
  }
  const building=await sharp(out,{raw:{width:w,height:w,channels:4}}).webp({quality:83,alphaQuality:86,effort:5}).toFile(original)
  console.log(id,'region',building.size)
}
