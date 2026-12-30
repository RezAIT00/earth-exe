import sharp from 'sharp'
import {mkdir,access,writeFile} from 'node:fs/promises'
const source = 'artifacts/bridges/'
await mkdir(source,{recursive:true})
await mkdir('public/bridges/',{recursive:true})
for (const map of ['diff','nor_gl']) {
  const local=source+'granite_'+map+'.jpg'
  if(!await access(local).then(()=>true,()=>false)) {
    const url='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/granite_wall/granite_wall_'+map+'_1k.jpg'
    const response=await fetch(url)
    if(!response.ok)throw Error(url)
    await writeFile(local,Buffer.from(await response.arrayBuffer()))
  }
  const image=sharp(local).resize(768)
  if(map==='diff') image.modulate({saturation:.38,brightness:1.28})
  await image.webp({quality:map==='diff'?86:82}).toFile('public/bridges/'+map+'.webp')
}
