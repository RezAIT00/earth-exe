// Poly Haven CC0 sources are cached outside the game. See credits-gardens.txt.
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync} from 'node:fs'
import sharp from 'sharp'

const base='https://dl.polyhaven.org/file/ph-assets/Models/jpg/2k'
const cache='artifacts/foliageD/gardens/scans'
function scan(id:string,map:string){
  const name=`${id}_${map}_2k.jpg`
  const path=cache+'/'+name
  if(!existsSync(path))execFileSync(process.platform==='win32'?'curl.exe':'curl',
    ['-fsSL','--retry','2',`${base}/${id}/${name}`,'-o',path])
  return sharp(path)
}

// Bounds in a 540-unit square. A thin strip of scanned wood at the bottom
// of the shrub sheet is rotated 90 degrees, including its tangent vectors.
const samples=[
  [42,54,90,461], [165,7,84,410], [380,54,76,433],
  [233,8,141,209], [380,210,123,205], [12,507,284,30]
]
export async function woodland(n:number){
  mkdirSync(cache,{recursive:true})
  const width=n*6,height=n*2
  const rgba=Buffer.alloc(width*height*4),relief=Buffer.alloc(width*height*3)
  for(const [i,box] of samples.entries()){
    const fern=i<3,stem=i===5,id=fern?'fern_02':'shrub_01'
    const [left,top,w,h]=box.map(a=>Math.round(a*2048/540))
    const maps=await Promise.all(['diff','alpha','nor_gl','arm'].map(async map=>{
      let image=scan(id,map).extract({left,top,width:w,height:h})
      if(stem)image=sharp(await image.png().toBuffer()).rotate(90)
      return image.resize(n,height,{fit:'fill'}).toColourspace('srgb').removeAlpha().raw().toBuffer()
    }))
    const [diff,alpha,normal,arm]=maps
    for(let y=0;y<height;y++)for(let x=0;x<n;x++){
      const src=(y*n+x)*3,dst=y*width+i*n+x
      // AO also darkens the creases along the veins. Preserve natural leaf
      // damage but suppress JPEG ringing outside the silhouetted teeth.
      const l=.54+.46*arm[src]/255
      const a=alpha[src]
      const trim=i===4&&(y>height*.9&&Math.abs(x/n-.5)>.085||y>height*.56&&x<.042*n)
      const mask=stem?255:trim||x<4||x>=n-4||y<6||y>=height-6||a<48?0:Math.min(255,a*1.19)
      rgba[dst*4]=Math.min(255,diff[src]*l*(fern?1.055:stem?1:.811))
      rgba[dst*4+1]=Math.min(255,diff[src+1]*l*(fern?1.14:stem?1:.905))
      rgba[dst*4+2]=Math.min(255,diff[src+2]*l*(fern?1.092:1))
      rgba[dst*4+3]=mask
      relief[dst*3]=stem?normal[src+1]:normal[src]
      relief[dst*3+1]=stem?255-normal[src]:normal[src+1]
      relief[dst*3+2]=arm[src+1]
    }
  }
  await sharp(relief,{raw:{width,height,channels:3}}).webp({quality:93,effort:5}).toFile('src/systems/gardens/relief.webp')
  return rgba
}
