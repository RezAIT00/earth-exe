// Run from the checkout root with Node. See docs/credits-lawns.txt for sources.
// The site survey is the local output of tools/geo/aerial.mjs.
import sharp from 'sharp'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
const cache='artifacts/lawns/scans/',out='public/lawns/'
await mkdir(cache,{recursive:true})
await mkdir(out,{recursive:true})
async function scan(asset,channel,n){
  const key=asset+'-'+channel+'.jpg'
  let data
  for(const dir of [cache,'artifacts/ground/scan/']) {
    try { data=await readFile(dir+key);break } catch {}
  }
  if(!data){
    const url='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'+asset+'/'+asset+'_'+channel+'_1k.jpg'
    const response=await fetch(url,{headers:{'User-Agent':'EarthEXE/1.0 (local landscape material preparation)'}})
    if(!response.ok)throw new Error(response.status+' '+url)
    data=Buffer.from(await response.arrayBuffer())
    await writeFile(cache+key,data)
  }
  return sharp(data).resize(n,n).toColourspace('srgb').removeAlpha().raw().toBuffer()
}
function normalize(a){
  let m=0,s=0
  for(let i=1;i<a.length;i+=3){m+=a[i];s+=a[i]**2}
  m/=a.length/3
  s=Math.sqrt(s/(a.length/3)-m*m)
  return i=>(a[i]-m)/Math.max(1,s)
}
const byte=x=>Math.round(Math.max(0,Math.min(255,x)))
async function save(name,b,n,q){
  const f=await sharp(b,{raw:{width:n,height:n,channels:3}}).webp({quality:q,effort:5}).toBuffer()
  await writeFile(out+name+'.webp',f)
  console.log(name,f.length)
}

const n=1024,grass=await scan('leafy_grass','diff',n)
await save('bentgrass',grass,n,89)
// Detailed grass normals and unsaturated multi-metre moisture variation.
const m=768,normal=await scan('leafy_grass','nor_gl',m)
const meadow=normalize(await scan('grass_ground','diff',m))
for(let i=0;i<normal.length;i+=3)normal[i+2]=byte(128+meadow(i+1)*39)
await save('sward',normal,m,85)

// Pack the concrete pore map, aggregate reflectance and slab weathering into one texture.
const k=640,cement=await scan('brushed_concrete','diff',k)
const grain=normalize(cement),rough=normalize(await scan('brushed_concrete','rough',k))
const mottling=normalize(await scan('grass_ground','diff',k))
for(let i=0;i<cement.length;i+=3){
  cement[i]=byte(128+rough(i+1)*44)
  cement[i+1]=byte(128+grain(i+1)*39)
  cement[i+2]=byte(128+mottling(i+1)*36)
}
await save('aggregate',cement,k,87)

// North up. Keep only broad changes in local canopy cover, dryness and light.
// None of the aerial rooftops, cars or road paint are projected into the scene.
const s=768
const field=await sharp('artifacts/aerial/evanston-1110-4096.jpg').resize(s,s).blur(1.12).removeAlpha().raw().toBuffer()
for(let i=0;i<field.length;i+=3){
  const r=field[i],g=field[i+1],b=field[i+2]
  field[i]=byte((g-r)*5.4+(g-b)*2.6+53)
  field[i+1]=byte((.25*r+.6*g+.15*b)*1.7-46)
  field[i+2]=byte((r-b)*4+85)
}
await save('site',field,s,76)

// Eight hand-parameterised ribbons of fescue. Green stores cutout coverage,
// red the chlorophyll variation and blue bleed-through in the fine leaf tips.
let state=926574
function random(){
  state=(Math.imul(state,1664525)+1013904223)>>>0
  return state/4294967296
}
const paths=[]
for(let j=0;j<8;j++){
  const bend=(random()-.5)*43
  for(let i=0;i<75;i++){
    const x=28+200*random()
    const root=144
    const height=(46+random()*87)*(.87+.11*Math.sin(x*.052+j))*(1-.29*Math.abs(x-128)/128)
    const w=1.2+random()*4.2
    const lean=(random()-.5)*57+bend*.71
    const curl=lean*.42+(random()-.5)*26
    const name='rgb('+byte(58+random()*183)+',255,'+byte(30+random()*202)+')'
    paths.push('<path fill="'+name+'" d="M'+(x-w)+' '+root+' Q'+(x+curl-w*.54)+' '+(root-height*.8)+' '+(x+lean)+' '+(root-height)+' Q'+(x+curl+w*.62)+' '+(root-height*.8)+' '+(x+w)+' '+root+'Z" transform="translate('+(j%4)*256+' '+Math.floor(j/4)*144+')"/>')
  }
}
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="288"><path fill="#740074" d="M0 0H1024V288H0Z"/>'+paths.join('')+'</svg>'
await sharp(Buffer.from(svg)).webp({quality:95,effort:5}).toFile(out+'filaments.webp')
