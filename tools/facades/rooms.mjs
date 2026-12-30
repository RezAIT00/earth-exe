/** Four equirectangular captures in two square GPU layers. See docs/credits-facades.txt. */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { FloatType } from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import sharp from 'sharp'

const work = 'artifacts/facades/scans'
await mkdir(work, { recursive: true })
await mkdir('public/facades', { recursive: true })
const panels = []
for(const id of ['hotel_room','kiara_interior','reading_room','poly_haven_studio']) {
  const file=id+'_1k.hdr', path=work+'/'+file
  const bytes=await readFile(path).catch(async()=>{
    const response=await fetch('https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/'+file,
        {headers:{'User-Agent':'EarthExeGameAssets/1.0'}})
    if(!response.ok)throw Error(response.status+' fetching '+file)
    const buffer=new Uint8Array(await response.arrayBuffer())
    await writeFile(path,buffer)
    return buffer
  })
  const {data,width,height}=new HDRLoader().setDataType(FloatType).parse(
      bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
  // Independent median exposure keeps interiors coherent under a single
  // building lighting rig. Roll off the captured windows and bright lamps.
  const samples=[]
  for(let i=1;i<data.length;i+=284)samples.push(data[i])
  samples.sort((a,b)=>a-b)
  const gain=.32/samples[samples.length>>1]
  const rgb=new Uint8Array(width*height*3)
  for(let j=0;j<width*height;j++)for(let c=0;c<3;c++){
    const linear=data[4*j+c]*gain
    rgb[3*j+c]=Math.round(255*Math.sqrt(linear/(1+linear)))
  }
  const input=await sharp(rgb,{raw:{width,height,channels:3}}).resize(512,256).png().toBuffer()
  panels.push({input,left:0,top:256*panels.length})
}
console.log(await sharp({create:{width:512,height:1024,channels:3,background:'black'}})
  .composite(panels).webp({quality:91,effort:5,smartSubsample:true}).toFile('public/facades/rooms.webp'))
