/** Rebuild the three WebGL array sheets. Run with node tools/homeshader/bake.mjs.
 * Only the derived WebP files ship. Sources and rights in docs/credits-homeshader.txt. */
import sharp from 'sharp'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { FloatType } from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { patina } from './patina.mjs'

const work='artifacts/homeshader/raw'
const out=process.argv.includes('--proof')?'artifacts/housingE/9/out':'public/homeshader'
await mkdir(work,{recursive:true})
await mkdir(out,{recursive:true})
async function original(dir,name) {
  const path=work+'/'+name
  try { return await readFile(path) } catch (err) { if (err.code!=='ENOENT') throw err }
  const file=await fetch('https://dl.polyhaven.org/file/ph-assets/'+dir+'/'+name,
    {headers:{'User-Agent':'Earth-Evanston-Materials/1.0'}})
  if (!file.ok) throw Error(name+' '+file.status)
  const src=new Uint8Array(await file.arrayBuffer())
  await writeFile(path,src)
  return src
}
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v))
const byte=v=>Math.round(clamp(v,0,255))
function hash(i) {
  let x=Math.imul(i^(i>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return ((x^(x>>>16))>>>0)/4294967296
}

const width=768
// Baselines in the source JPEG encoding. Remove broad colour casts so the
// joinery, roof and paint palette can still be chosen independently per lot.
// id, mean luminance, mean AO, albedo contrast, normal gain, roughness
const library=[
  ['coated_pine',64,229,1.51,3.86,.62],
  ['weathered_plank_siding',63,235,.74,1.10,.69],
  ['red_brick_03',88,199,1.36,.99,.82],
  ['stone_brick_wall_001',67,217,1.49,.91,.85],
  ['white_stucco_02',173,211,1.72,.86,.87],
  ['concrete_wall_004',114,198,2.14,1.18,.83],
  ['clean_asphalt',70,227,1.64,2.23,.86],
  ['coated_pine',64,229,1.26,3.35,.79],
  ['white_planks_clean',168,242,1.22,1.19,.63],
]
const raw=(data,width,height)=>sharp(data,{raw:{width,height,channels:3}})
async function sheet(name,pictures,size,h,columns,quality) {
  const stack=[]
  for (let i=0;i<pictures.length;i++) {
    const input=await pictures[i].resize(size,h,{fit:'fill'}).png().toBuffer()
    stack.push({input,left:(i%columns)*size,top:Math.floor(i/columns)*h})
  }
  const image=sharp({create:{width:columns*size,height:h*Math.ceil(stack.length/columns),channels:3,background:'black'}})
  console.log(name,await image.composite(stack).webp({effort:5,quality,smartSubsample:true}).toFile(out+'/'+name+'.webp'))
}

async function scan(id) {
  return await Promise.all(['diff','nor_gl','arm'].map(async map=>{
    const jpg=await original('Textures/jpg/1k/'+id,id+'_'+map+'_1k.jpg')
    // A GL texture array has row zero at the bottom. The normal map is
    // already +Y up. Reverse row order once without reversing that channel.
    return sharp(jpg).resize(width,width).flip().removeAlpha().raw().toBuffer()
  }))
}
const albedos=[],reliefs=[]
for (const [layer,[id,mean,aoMean,contrast,normalGain,roughness]] of library.entries()) {
  const [diff,normal,arm]=await scan(id)
  let roughAvg=0
  for (let i=1;i<arm.length;i+=3) roughAvg+=arm[i]
  roughAvg/=width*width
  const albedo=new Uint8Array(width*width*3), relief=new Uint8Array(albedo.length)
  const shake=layer===7, tabs=layer===6
  const rows=shake?10:16
  for (let y=0;y<width;y++) {
    const h=width/rows
    const course=Math.floor(y/h)
    const rowSeed=8263*(course+13)
    const count=shake?13:9
    const stride=width/count
    const stops=Array.from({length:count+1},(_,i)=>
      Math.round((i+(i===0||i===count?0:(hash(rowSeed+i)-.5)*.72))*stride))
    const offset=Math.floor(hash(rowSeed+252)*width)
    for (let x=0;x<width;x++) {
      const i=(y*width+x)*3
      let k=i, shade=1, rust=0, edgeX=0, edgeY=0
      const fine=hash(i+3248)-.5, fleck=hash(i+8131)-.5
      if (tabs||shake) {
        // Offset courses and cut each tab independently. The fibres of
        // split cedar run down the roof. Shingle mineral granules are isotropic.
        let u=(x+offset)%width, col=0
        while (u>=stops[col+1]) col++
        const tab=rowSeed+col, value=hash(tab+3313)
        const w=stops[col+1]-stops[col]
        let dx=u-stops[col], dy=(y-course*h)
        const nx=(dx+.5)/w
        const l=Math.min(dx,w-dx-1)+fine*.76
        const toe=dy-(shake?hash(tab+1974)*4:hash(tab+1031)*1.9)+fine*.78
        const top=h-dy+fleck
        const du=(x+Math.floor(hash(tab+913)*width))%width
        const dv=(y+Math.floor(hash(tab+615)*width))%width
        k=3*(shake?((width-du-1)*width+dv):dv*width+du)
        shade=1+(value-.5)*(shake?.34:.315)+fine*(shake?.074:.348)
        shade+=shake?.035*Math.cos(nx*7):.07*fleck
        shade*=1-(shake?.69:.54)*Math.exp(-Math.max(0,l)*1.35)
        shade*=1-.48*Math.exp(-top*.43)
        if (toe<0) shade*=.39
        if (toe>=0&&toe<1.1) shade*=1.19
        if (!shake) {
          // Laminated asphalt has a continuous backing strip and irregular
          // raised teeth. A shadow falls below each tooth, with a thin
          // strip of exposed mineral on the lip. Vary the width and depth
          // of the cut to avoid a field of identical rectangular patches.
          const reveal=h*(.14+.28*hash(tab+1561))
          const inside=nx>.06+.195*hash(tab+84) && nx<.71+.27*hash(tab+125)
          const bevel=dy-reveal+fleck*1.74
          if (inside&&bevel>0) shade*=1.028+.139*hash(tab+353)
          else shade*=.814+.167*hash(tab+113)
          if (inside&&bevel<0) shade*=1-.476*Math.exp(bevel*.574)
          if (inside&&Math.abs(bevel)<.86) shade*=1.132
          edgeY-=inside?.615*Math.exp(-Math.abs(bevel)*.737):0
          shade*=.892+.108*dy/h
        }
        rust=(hash(tab+127)-.5)*(shake?.11:.094)
        edgeX=(dx<w*.5?-1:1)*.57*Math.exp(-Math.max(0,l-1)*1.34)
        edgeY+=-.62*Math.exp(-Math.abs(toe-.37)*1.23)+.19*Math.exp(-top*.87)+.039
      }
      const r=diff[k],g=diff[k+1],b=diff[k+2]
      const luma=r*.23+g*.69+b*.08
      const ao=clamp(arm[k]/aoMean,.14,1.11)
      const detail=clamp(1+(luma/mean-1)*contrast,.18,1.76)
      let t=detail*shade*(.22+.78*ao)
      if (layer===1) t*=.97+.03*ao // painted lap siding with original nail heads
      if (layer===3) rust=(r-b-29)*.006
      if (layer===5) rust=(r-b-19)*.008
      if (layer===0) rust=(r-g-47)*.003
      if (layer===2) {
        // Keep the mortar neutral even on heavily pigmented brick.
        const chalk=clamp((.198-(r-g)/(r+10))*7.2)*clamp((g-44)/40)
        const oxide=clamp((r-b-30)/64,-.38,.42)
        albedo[i]=byte(t*127.5)
        albedo[i+1]=byte(chalk*255)
        albedo[i+2]=byte(128+oxide*221)
      } else {
        albedo[i]=byte(t*127.5*(1+rust))
        albedo[i+1]=byte(t*127.5)
        albedo[i+2]=byte(t*127.5*(1-rust))
      }
      // Store tangent slope XY and perceptual roughness. Reconstruct Z
      // after sampling. Correct the small neutral offset of the brick scan.
      const neutral=layer===2?119.4:127.5
      const sx=(normal[k]-neutral)*normalGain
      const sy=(normal[k+1]-neutral)*normalGain
      relief[i]=byte(127.5+(shake?-sy:sx)+edgeX*135)
      relief[i+1]=byte(127.5+(shake?sx:sy)+edgeY*135)
      relief[i+2]=byte(255*roughness+(arm[k+1]-roughAvg)*1.65+(1-ao)*38)
    }
  }
  albedos.push(raw(albedo,width,width))
  reliefs.push(raw(relief,width,width))
}
await sheet('finishes',albedos,width,width,3,88)
reliefs.push(...await patina())
await sheet('relief',reliefs,512,512,3,92)

// HDRLoader returns the panorama in top-down order. Compress exposure
// individually so a single 8-bit array retains readable skies and lamp shades.
const views=[]
for (const id of ['kiara_interior','lythwood_lounge','reading_room','lythwood_room','greenwich_park_02','suburban_garden']) {
  const bytes=await original('HDRIs/hdr/1k',id+'_1k.hdr')
  const {data,width,height}=new HDRLoader().setDataType(FloatType).parse(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
  let sum=0
  for (let i=1;i<data.length;i+=4) sum+=Math.log(.001+data[i])
  const gain=.245/Math.exp(sum/(width*height))
  const rgb=new Uint8Array(width*height*3)
  for (let j=0;j<width*height;j++) for (let c=0;c<3;c++) {
    const x=data[j*4+c]*gain
    rgb[j*3+c]=byte(255*Math.sqrt(x/(1+x)))
  }
  views.push(raw(rgb,width,height).flip())
}
await sheet('views',views,1024,512,3,90)
