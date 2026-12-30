// Offline build step. Source files are CC0. Only the WebP files ship.
import sharp from 'sharp'
import fs from 'node:fs/promises'
const target='public/lakeshore', cache='artifacts/lakeshore'
await Promise.all([target,cache].map(p=>fs.mkdir(p,{recursive:true})))
const jobs=[
  ['sand_03','beach',1536,84,83],
  ['coast_sand_01','shingle',1024,76,74],
  ['rock_face_03','stone',1024,78,77],
  ['weathered_planks','drift',1024,85,79],
]
let sum=0
for (const [id,name,size,colour,normal] of jobs) {
  for (const kind of ['diff','nor_gl']) {
    const tier=size>1024?'2k':'1k'
    const file=id+'_'+kind+'_'+tier+'.jpg'
    const url='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/'+tier+'/'+id+'/'+file
    const local=cache+'/'+file
    let src=await fs.readFile(local).catch(()=>null)
    if(!src){
      const response=await fetch(url,{headers:{'User-Agent':'Earth neighborhood game/1.0 (local asset build)'}})
      if(!response.ok)throw Error(response.status+' '+url)
      src=Buffer.from(await response.arrayBuffer())
      await fs.writeFile(local,src)
    }
    const picture=sharp(src).resize(size)
    if(kind==='diff')await picture.clone().resize(320).png().toFile(cache+'/'+name+'.png')
    const out=target+'/'+name+(kind==='diff'?'':'-normal')+'.webp'
    const info=await picture.webp({quality:kind==='diff'?colour:normal,effort:5,smartSubsample:true}).toFile(out)
    sum+=info.size
    console.log(out,info.size)
  }
}
console.log('Total bytes',sum)
if(sum>2000000)throw Error('Material budget exceeded')
