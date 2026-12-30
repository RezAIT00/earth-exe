// node tools/ground/scans.mjs
// CC0 material sources and authors are listed in docs/credits-ground.txt.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const cache = new URL('../../artifacts/ground/scan/',import.meta.url)
const out = new URL('../../public/ground/',import.meta.url)
await mkdir(cache,{recursive:true})
const clamp = n => Math.max(0,Math.min(255,Math.round(n)))
async function load(asset,channel,size) {
  const path = new URL(asset+'-'+channel+'.jpg',cache)
  let data
  try { data = await readFile(path) }
  catch {
    const url = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'+asset+'/'+asset+'_'+channel+'_1k.jpg'
    const r = await fetch(url,{headers:{'User-Agent':'EarthEXE/1.0 (local street material preparation)'}})
    if (!r.ok) throw new Error(r.status+' '+url)
    data = Buffer.from(await r.arrayBuffer())
    await writeFile(path,data)
  }
  const result = await sharp(data).resize(size,size).toColourspace('srgb').removeAlpha().raw().toBuffer()
  if (result.byteLength !== size*size*3) throw new Error(asset+' channel count')
  return result
}

function summary(a) {
  const n = a.length / 3
  let mean = 0, square = 0
  for (let j=1;j<a.length;j+=3) { mean+=a[j]; square+=a[j]**2 }
  return [mean/n,Math.sqrt(square/n-(mean/n)**2)]
}
function normalized(a,target,scale) {
  const [m,sd] = summary(a)
  return p => target+scale*(a[p]-m)/sd
}

async function save(name,buffer,size,quality) {
  const jpg = await sharp(buffer,{raw:{width:size,height:size,channels:3}})
    .jpeg({quality,mozjpeg:true,chromaSubsampling:'4:4:4'}).toBuffer()
  console.log(name,jpg.length,'bytes')
  await writeFile(new URL(name+'.jpg',out),jpg)
}

// Four repeating squares. The 16px border on every edge is wrapped from the other
// side of that tile, keeping anisotropic filtering out of neighbouring materials.
const n = 480
const pigment = Buffer.alloc(1024*1024*3), relief = Buffer.alloc(pigment.length)
async function scan(name) {
  const c = await load(name,'diff',n)
  const normal = await load(name,'nor_gl',n)
  const rough = await load(name,'rough',n)
  const [m,sd] = summary(c), [mr,sr] = summary(rough)
  console.log(name,'green',Math.round(m),Math.round(sd),'rough',Math.round(mr),Math.round(sr))
  return {c, normal, rough, m, sd, orig:normalized(c,0,1), matte:normalized(rough,158,35)}
}
const grit = await scan('concrete_floor')
for (const [slot,name] of ['brushed_concrete','grass_ground','concrete_pavement_02','granite_wall'].entries()) {
  const a = await scan(name)
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    const p=(((y+464)%n)*n+(x+464)%n)*3
    const q=((y+(slot<2?512:0))*1024+x+(slot%2)*512)*3
    const mix = slot===0?.43:0
    const hue = [0.31,.8,.55,.67][slot]
    const contrast = [24,36,24,34][slot]
    const lum = a.orig(p+1)+mix*grit.orig(p+1)
    for (let k=0;k<3;k++) pigment[q+k] = clamp(129+contrast*lum+(a.c[p+k]-a.c[p+1])*hue)
    for (let k=0;k<2;k++) relief[q+k]=clamp(a.normal[p+k]+mix*(grit.normal[p+k]-128))
    relief[q+2]=clamp(a.matte(p+1)+mix*(grit.matte(p+1)-158))
  }
}
await save('mineral',pigment,1024,88)
await save('slopes',relief,1024,86)

// Grit in chipped paint, polished lane patches, actual asphalt roughness.
const m=640, wear = Buffer.alloc(m*m*3)
const tyre = normalized(await load('aerial_asphalt_01','diff',m),132,38)
const chip = normalized(await load('worn_concrete_floor','diff',m),127,69)
const gloss = normalized(await load('worn_asphalt','rough',m),144,41)
for (let i=0;i<wear.length;i+=3) {
  wear[i] = clamp(tyre(i+1))
  wear[i+1] = clamp(chip(i+1))
  wear[i+2] = clamp(gloss(i+1))
}
await save('wear',wear,m,87)
