// Rebuild with node tools/boundaries/atlas.mjs from the project root.
// Reuse the original CC0 source scans when the local cache is present.
import {existsSync} from 'node:fs'
import {mkdir, writeFile} from 'node:fs/promises'
import sharp from 'sharp'

const output='public/boundaries',cache='artifacts/boundaries'
await mkdir(output,{recursive:true})
await mkdir(cache,{recursive:true})
async function read(name){
  let local='artifacts/roofs/ref/'+name+'.jpg'
  if(!existsSync(local)){
    local=cache+'/'+name+'.jpg'
    if(!existsSync(local)){
      const r=await fetch('https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'+name+'/'+name+'_diff_1k.jpg')
      if(!r.ok)throw Error(name+' '+r.status)
      await writeFile(local,new Uint8Array(await r.arrayBuffer()))
    }
  }
  return sharp(local).resize(1024)
}
const wood=await (await read('wood_planks_grey')).greyscale().raw().toBuffer()
const brick=await (await read('red_bricks_04')).removeAlpha().raw().toBuffer()
const size=512
// A pier already has actual mortar joints. Overlap patches of exposed clay
// with cosine windows so a second, miniature bond never shows up on a brick.
const clay=new Float32Array(size*size),patches=[]
for(let y=8;y<1016;y+=3)for(let x=16;x<1008;x+=5){
  const center=x+y*1024
  let fired=true
  for(let v=-6;v<=6;v+=3)for(let u=-13;u<=13;u+=2){
    const i=3*(center+u+v*1024)
    if(brick[i]-brick[i+1]<22)fired=false
  }
  if(fired)patches.push(center)
}
if(!patches.length)throw Error('No fired clay in scan')
const weight=t=>.5+.5*Math.cos(t*Math.PI)
for(let y=0;y<size;y+=8)for(let x=0;x<size;x+=16){
  const seed=(Math.imul(x+3,73856093)^Math.imul(y+5,19349663))>>>0
  const center=patches[seed%patches.length]
  for(let v=-8;v<8;v++)for(let u=-16;u<16;u++){
    const i=3*(center+u+v*1024)
    const at=((x+u+size)%size)+size*((y+v+size)%size)
    clay[at]+=weight(u/16)*weight(v/8)*(.34*brick[i]+.56*brick[i+1]+.1*brick[i+2])
  }
}
const mean=clay.reduce((a,b)=>a+b,0)/clay.length
// Hand-lettered address digits on two rows. The sign is real inset geometry.
const glyphs=[
  'M50 18 C4 18 4 137 50 137 S96 18 50 18Z',
  'M24 42 L52 18 L52 136 M24 136 H80',
  'M16 50 Q20 18 50 18 C92 18 89 62 71 78 L18 136 H84',
  'M17 37 Q32 9 65 20 C93 32 81 71 48 73 H40 M48 73 C98 76 89 137 51 137 Q22 137 14 111',
  'M84 102 H13 L62 18 H66 V136',
  'M82 20 H26 L19 69 C92 31 103 137 52 137 Q25 137 15 113',
  'M77 33 Q65 13 44 20 C7 30 1 137 51 137 C99 137 91 42 40 67 Q22 73 17 89',
  'M15 37 V20 H85 L33 136',
  'M52 74 C11 60 14 18 50 18 S89 59 48 74 C0 89 10 137 50 137 S100 90 52 74',
  'M21 121 Q33 142 55 135 C93 124 96 18 49 18 C1 18 9 112 60 88 Q76 80 83 66',
]
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 500 500"><rect width="500" height="500" fill="black"/>'+
  glyphs.map((d,i)=>'<path transform="translate('+((i%5)*100)+' '+(48+Math.floor(i/5)*250)+')" d="'+d+'" fill="none" stroke="white" stroke-linecap="round" stroke-linejoin="round" stroke-width="14"/>').join('')+'</svg>'
const numbers=await sharp(Buffer.from(svg)).greyscale().raw().toBuffer()
const data=Buffer.alloc(size*size*3)
const byte=x=>Math.max(0,Math.min(255,Math.round(x)))
for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=y*size+x
  // Sample the clean inner portion of four boards. Avoid the scan's screw
  // line and deep seams. Screw heads and rebates are modeled separately.
  const sourceX=22+205*(x>>7)+Math.floor((x%128)*1.237)
  const sourceY=215+Math.floor(y*1.46)
  data[3*i]=byte(130+2.08*(wood[sourceX+sourceY*1024]-72))
  data[3*i+1]=byte(125+2.32*(clay[i]-mean))
  data[3*i+2]=numbers[i]
}
await sharp(data,{raw:{width:size,height:size,channels:3}}).webp({quality:88,smartSubsample:true}).toFile(output+'/grain.webp')
