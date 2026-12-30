import sharp from 'sharp'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
const side=512
const pixels = Buffer.alloc(side*side*3)
const layers=['granite_tile_04','plastered_stone_wall','green_metal_rust']
await mkdir('artifacts/landmarks',{recursive:true})
await mkdir('public/landmarks',{recursive:true})
async function original(key){
  const path='artifacts/landmarks/'+key+'.jpg'
  try{return await readFile(path)}catch(e){if(e.code!=='ENOENT')throw e}
  const url='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'+key+'/'+key+'_diff_1k.jpg'
  const response=await fetch(url)
  if(!response.ok)throw Error('Unable to read '+url+' ('+response.status+')')
  const jpg=Buffer.from(await response.arrayBuffer())
  await writeFile(path,jpg)
  return jpg
}
for(let k=0;k<layers.length;k++){
  const input=await original(layers[k])
  const v=await sharp(input).resize(side).greyscale().raw().toBuffer()
  const mean=v.reduce((a,b)=>a+b,0)/v.length
  let variance=0
  for(const x of v)variance+=(x-mean)**2
  const scale=34/Math.sqrt(variance/v.length)
  for(let j=0;j<v.length;j++)pixels[3*j+k]=Math.max(0,Math.min(255,Math.round(128+(v[j]-mean)*scale)))
}
await sharp(pixels,{raw:{width:side,height:side,channels:3}}).webp({quality:82,smartSubsample:true,effort:5}).toFile('public/landmarks/surface.webp')
