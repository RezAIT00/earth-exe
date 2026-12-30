// One square NAIP sample in local Web Mercator metres. Existing district
// imagery is reused without writing into the shared aerial cache.
import fs from 'node:fs'
import sharp from 'sharp'

export async function aerial(id,edge,side){
  if(!['evanston','nyc','sf','chicago'].includes(id) || side>4096 || edge>8200)throw Error('Unexpected image bounds')
  const name=id+'-'+edge+'-'+side+'.jpg'
  const prior='artifacts/aerial/'+name,file='artifacts/outskirts/'+name
  if(fs.existsSync(prior))return prior
  if(fs.existsSync(file))return file
  const {lat,lon}=JSON.parse(fs.readFileSync('public/geo/'+id+'.json'))
  const R=6378137,rad=Math.PI/180,scale=edge/Math.cos(lat*rad)
  const x=lon*rad*R,y=R*Math.asinh(Math.tan(lat*rad))
  const q=new URLSearchParams({bbox:[x-scale,y-scale,x+scale,y+scale].join(','),
    bboxSR:'3857',imageSR:'3857',size:side+','+side,format:'jpg',f:'image'})
  const url='https://imagery.geoplatform.gov/iipp/rest/services/NAIP/NAIP_plus/ImageServer/exportImage?'+q
  const res=await fetch(url,{signal:AbortSignal.timeout(110000),headers:{'User-Agent':'EarthExeDistrict/1.0 (offline horizon bake)'}})
  if(!res.ok || !res.headers.get('content-type')?.startsWith('image/'))throw Error('NAIP unavailable '+res.status)
  const image=Buffer.from(await res.arrayBuffer())
  const info=await sharp(image).metadata()
  if(info.width!==side||info.height!==side)throw Error('Unexpected image dimensions')
  fs.mkdirSync('artifacts/outskirts',{recursive:true})
  fs.writeFileSync(file,image)
  return file
}
