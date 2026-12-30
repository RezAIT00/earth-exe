import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { FloatType } from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import sharp from 'sharp'
const folder='artifacts/sky/'
fs.mkdirSync(folder,{recursive:true})
const headers={'User-Agent':'EarthExeGameAssets/1.0 (independent realtime simulation)'}
async function get(path) {
  const r=await fetch(path,{headers})
  if(!r.ok)throw Error(r.status+' '+path)
  return r
}
const credits=[]
for(const [slug,id] of [['qwantani_sunset_puresky','gold'],['approaching_storm','rain']]){
  const url='https://api.polyhaven.com/'
  const meta=await(await get(url+'info/'+slug)).json()
  credits.push(meta.name+' by '+Object.keys(meta.authors).join(', ')+', Poly Haven, CC0 1.0. https://polyhaven.com/a/'+slug)
  const formats=await(await get(url+'files/'+slug)).json()
  const file=formats.hdri['4k'].hdr, dest=folder+slug+'.hdr'
  if(!fs.existsSync(dest))fs.writeFileSync(dest,new Uint8Array(await(await get(file.url)).arrayBuffer()))
  const bytes=fs.readFileSync(dest)
  if(bytes.length!==file.size)throw Error('Truncated HDR')
  const im=new HDRLoader().setDataType(FloatType).parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
  const {width,height,data}=im,rows=height/2
  let max=0
  const levels=[]
  for(let i=0;i<width*rows;i++){
    const y=data[i*4+1]
    if(y>max)max=y
    if(i%127===0)levels.push(y)
  }
  levels.sort((a,b)=>a-b)
  const mid=levels[Math.floor(levels.length*.5)],top=levels[Math.floor(levels.length*.97)]
  let sx=0,sz=0,sy=0,mass=0
  for(let i=0;i<width*rows;i++){
    const v=data[i*4+1]
    if(v<max*.57)continue
    const a=((i%width)+.5)*Math.PI*2/width
    sx+=v*Math.cos(a);sz+=v*Math.sin(a)
    sy+=v*(Math.floor(i/width)+.5)
    mass+=v
  }
  const centre=Math.round(Math.atan2(sz,sx)*width/(2*Math.PI))+width
  const el=(1-sy/mass/rows)*Math.PI*.5
  const exposure=(id==='gold'?.34:.31)/mid
  console.log(id,createHash('sha256').update(bytes).digest('hex'),{max,mid,top,centre,el,tan:Math.tan(el),exposure})
  const out=Buffer.alloc(width*rows*3),preview=Buffer.alloc(out.length)
  for(let j=0;j<rows;j++)for(let i=0;i<width;i++) {
    const x=(i+centre+width/2)%width
    const row=j/rows
    const source=id==='gold'?j:Math.floor(j*(1-.088*row**3))
    const at=4*(source*width+x)
    for(let c=0;c<3;c++){
      const value=data[at+c]*exposure,off=(j*width+i)*3+c
      out[off]=Math.min(255,Math.round(Math.log2(1+8*value)*(255/6)))
      preview[off]=Math.round(255*Math.sqrt(value/(.9+value)))
    }
  }
  const opts={raw:{width,height:rows,channels:3}}
  await sharp(preview,opts).resize(832).png().toFile(folder+id+'.png')
  for(const size of [1024,2048])await sharp(out,opts).resize(size).webp({quality:96,smartSubsample:true,effort:5}).toFile('public/sky/'+id+'-'+size+'.webp')
}
fs.writeFileSync('art/weather.txt',credits.join('\n')+'\n')
