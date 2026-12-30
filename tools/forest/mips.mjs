// Small resident mip levels for the opening aerial view. Full scan atlases
// replace them in-place once the city is interactive. Use whole atlas
// tiles to keep leaf borders and UV islands aligned at every level.
import sharp from 'sharp'
const root='public/wood/'
for(const [file,size] of [['bark',384],['bark-relief',384],['path',256],['trail',256],['plant-normal-high',384],['plants-high',384]]){
  const target=file.replace('-high','')+'-distant'
  const info=await sharp(root+file+'.webp').resize(size,size,{kernel:'lanczos3'})
    .webp({quality:86,alphaQuality:94,effort:6}).toFile(root+target+'.webp')
  console.log(target,info.size)
}
