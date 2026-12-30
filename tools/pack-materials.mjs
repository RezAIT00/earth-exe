import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
await mkdir('public/materials',{recursive:true})
// Subject seams run along masonry piers and spandrels, not edges of windows.
// Each slice is stored bottom-up for WebGL texture arrays.
const crop=[
 ['historic',  16,149,594,413], // 5 x 3 fluted stone
 ['historic', 636,  5,612,570], // 5 x 4 brick
 ['historic',  18,632,594,594], // 6 x 4 white iron
 ['historic', 642,631,605,595], // 6 x 4 brownstone
 ['modern',     2,  4,623,541], // 8 x 4 curtain
 ['modern',   641,135,546,403], // 7 x 3 precast
 ['modern',     3,630,618,603], // 8 x 4 bronze
 ['modern',   637,646,609,581], // 8 x 4 ribbon
]
for(const pixels of [512,256]){
  const patches=await Promise.all(crop.map(async ([name,left,top,width,height],i)=>({
    input:await sharp('art/'+name+'.png').extract({left,top,width,height})
      .resize(pixels,pixels,{fit:'fill'}).flip().png().toBuffer(),left:0,top:pixels*i
  })))
  await sharp({create:{width:pixels,height:pixels*patches.length,channels:3,background:'#000'}}).composite(patches)
    .webp({quality:93,effort:5,smartSubsample:true}).toFile('public/materials/panels-'+pixels+'.webp')
}
await sharp('art/roofs.png').resize(1024,1024).webp({quality:91,effort:5}).toFile('public/materials/roof.webp')
