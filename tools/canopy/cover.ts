// Estimate tree cover, not individual tree positions, from the shared USDA
// orthophoto. Hue plus local texture separates leafy crowns from lawns.
import sharp from 'sharp'
import { mkdir, writeFile } from 'node:fs/promises'
import { clamp } from '../../src/core/math'

const size=222
const raw=await sharp('artifacts/aerial/evanston-1110-4096.jpg').resize(size*16).removeAlpha().raw().toBuffer()
const cells:string[]=[]
for(let j=0;j<size;j++) {
  let row=''
  for(let i=0;i<size;i++) {
    let sum=0
    for(let y=j*16;y<j*16+16;y++)for(let x=i*16;x<i*16+16;x++) {
      const p=3*(y*size*16+x),r=raw[p],g=raw[p+1],b=raw[p+2]
      const green=clamp((g-r-2)*.089,0,1)*clamp((g-b+5)*.07,0,1)
      const bright=clamp((g-36)*.036,0,1)*clamp((158-g)*.022,0,1)
      const contrast=Math.abs(g-(raw[p+4]??g))+Math.abs(g-(raw[p+1+size*48]??g))
      sum+=green*bright*(.62+.38*clamp(.045*contrast,0,1))
    }
    row+=Math.min(15,Math.round(22*sum/256)).toString(16)
  }
  cells.push(row)
}
await mkdir('src/systems/canopy',{recursive:true})
await writeFile('src/systems/canopy/cover.json',JSON.stringify(cells,null,2)+'\n')
