import fs from 'node:fs'
import sharp from 'sharp'
fs.mkdirSync('artifacts/photogrammetry',{recursive:true})
const credits=[]
const headers={'User-Agent':'EarthExeGameAssets/1.0 (independent realtime simulation)'}
async function local(url) {
  const dest='artifacts/photogrammetry/'+url.split('/').pop()
  if(!fs.existsSync(dest)){
    const res=await fetch(url,{headers})
    if(!res.ok)throw Error(res.status+' '+url)
    fs.writeFileSync(dest,new Uint8Array(await res.arrayBuffer()))
  }
  return dest
}
for(const [name,tier] of [['concrete_debris','1k'],['rubble','1k'],['worn_asphalt','2k']]){
  const m=await(await fetch('https://api.polyhaven.com/info/'+name,{headers})).json()
  credits.push(m.name+' by '+Object.keys(m.authors).join(', ')+', Poly Haven, CC0 1.0. https://polyhaven.com/a/'+name)
  const j=await(await fetch('https://api.polyhaven.com/files/'+name,{headers})).json()
  for(const [id,mode] of [['Diffuse','diff'],['nor_gl','nor'],['AO','ao'],['Displacement','height']]){
    const path=j[id][tier].jpg?.url||j[id][tier].png?.url
    if(!path)continue
    const source=await local(path)
    if(mode==='diff'||mode==='nor'){
      const output='public/materials/'+name+'-'+mode+'.webp'
      const s=await sharp(source).resize(mode==='nor'?768:1024).webp({quality:mode==='nor'?84:90,effort:5}).toFile(output)
      console.log(output,s.size)
    }
  }
}
fs.writeFileSync('art/CC0.txt',credits.join('\n')+'\n')
