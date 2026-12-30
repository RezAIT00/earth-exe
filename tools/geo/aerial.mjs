// Sources are georeferenced public-domain USGS/USDA orthophotographs.
// Coordinate scale in sample space is the district tangent plane, in metres.
import fs from 'node:fs'
import sharp from 'sharp'
const base='https://imagery.geoplatform.gov/iipp/rest/services/NAIP/NAIP_plus/ImageServer'
const folder='artifacts/aerial/'
fs.mkdirSync(folder,{recursive:true})
const headers={'User-Agent':'EarthExeGameAssets/1.0 (USGS orthoimagery, offline district bake)'}
const req=async path=>{
  const r=await fetch(path,{headers,signal:AbortSignal.timeout(240000)})
  if(!r.ok)throw Error(r.status+' '+path)
  return r
}
async function sample(id,radius,px){
  const map=JSON.parse(fs.readFileSync('public/geo/'+id+'.json','utf8'))
  const d=Math.PI/180,R=6378137,x=R*d*map.lon,y=R*Math.asinh(Math.tan(map.lat*d)),m=radius/Math.cos(map.lat*d)
  const dest=folder+id+'-'+radius+'-'+px+'.jpg'
  if(!fs.existsSync(dest)){
    const q=new URLSearchParams({bbox:[x-m,y-m,x+m,y+m].join(','),bboxSR:'3857',imageSR:'3857',size:px+','+px,format:'jpg',f:'image'})
    const res=await req(base+'/exportImage?'+q)
    if(!res.headers.get('Content-Type')?.startsWith('image/'))throw Error((await res.text()).slice(0,512))
    const bytes=new Uint8Array(await res.arrayBuffer())
    const im=await sharp(bytes).metadata()
    if(im.width!==px||im.height!==px)throw Error(im.width+'x'+im.height)
    fs.writeFileSync(dest,bytes)
  }
  const s=await sharp(dest).resize(768).png().toFile(folder+id+'-'+radius+'.png')
  console.log(id,radius,s.size,fs.statSync(dest).size)
}
for(const id of process.argv.slice(2)){
  const map=JSON.parse(fs.readFileSync('public/geo/'+id+'.json','utf8'))
  for(const [r,w] of [[map.radius,4096],[8200,4096]])await sample(id,r,w)
}
