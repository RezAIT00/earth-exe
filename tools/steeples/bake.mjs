// Offline CC0 diffuse + tangent normal pack. See docs/credits-steeples.txt.
// R = normalized reflectance, GB = tangent-plane normal components.
import sharp from 'sharp'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
const cache='artifacts/steeples/',out='public/steeples/'
for(const dir of [cache,out])await mkdir(dir,{recursive:true})
const layers=['rustic_stone_wall_02','red_bricks_04','roof_slates_03','stone_wall_02']
async function scan(name,kind){
  const path=cache+name+(kind==='diff'?'':'_'+kind)+'.jpg'
  try{return await readFile(path)}catch(e){if(e.code!=='ENOENT')throw e}
  const url='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'+name+'/'+name+'_'+kind+'_1k.jpg'
  const response=await fetch(url,{headers:{'User-Agent':'Earth-Steeples-material-baker'}})
  if(!response.ok)throw Error(url+' '+response.status)
  const jpg=Buffer.from(await response.arrayBuffer())
  await writeFile(path,jpg)
  return jpg
}
// Wrap north and south through a half-texel of padding even at LOD 5.
// This keeps the normal map continuous where tiles repeat on the nave.
const size=512,pad=16,rows=size-pad*2
const pixels=Buffer.alloc(size*size*3*layers.length)
for(const [i,name] of layers.entries()){
  const plate=async kind=>{
    const photo=sharp(await scan(name,kind))
    // The top course of the slate scan includes a metal ridge flashing.
    // In the model the ridge is built once, above the repeating field.
    if(name==='roof_slates_03')photo.extract({left:0,top:69,width:1024,height:954})
    return photo.resize(size,rows,{fit:'fill'}).flip()
  }
  const grey=await (await plate('diff')).greyscale().raw().toBuffer()
  const norm=await (await plate('nor_gl')).raw().toBuffer()
  const avg=grey.reduce((a,b)=>a+b,0)/grey.length
  const std=Math.sqrt(grey.reduce((a,b)=>a+(b-avg)**2,0)/grey.length)
  const scale=[37,47,30,21][i]/std
  for(let k0=0;k0<size*size;k0++){
    const p=(k0+(rows-pad)*size)%(rows*size)
    const k=i*size*size*3+k0*3
    pixels[k]=Math.min(255,Math.max(0,Math.round(128+(grey[p]-avg)*scale)))
    for(let j=1;j<=2;j++)pixels[k+j]=norm[p*3+j-1]
  }
}
await sharp(pixels,{raw:{width:size,height:size*layers.length,channels:3}}).webp({quality:83,smartSubsample:true,effort:5}).toFile(out+'masonry.webp')
