import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'

export const cache='artifacts/canopy/scans/'
export const barks=['trident_maple_bark','bark_willow_02','sakura_bark']
export const leafSets=['LeafSet027','LeafSet016']

export async function prepare() {
  await mkdir(cache,{recursive:true})
  await mkdir('public/canopy',{recursive:true})
  const get=async (url:string,file:string)=>{
    try { return await readFile(cache+file) } catch { /* empty cache */ }
    const res=await fetch(url,{headers:{'User-Agent':'Evanston-canopy/1.0 (offline art preparation)'}})
    if(!res.ok)throw new Error(res.status+' '+url)
    const bytes=Buffer.from(await res.arrayBuffer())
    await writeFile(cache+file,bytes)
    return bytes
  }
  for(const id of leafSets) {
    const base=id+'_1K-JPG'
    const data=await get('https://ambientcg.com/get?file='+base+'.zip',base+'.zip')
    const zip=unzipSync(data,{filter:f=>/(Color|Opacity|NormalGL)\.jpg$/.test(f.name)})
    for(const suffix of ['Color','Opacity','NormalGL']){
      const file=base+'_'+suffix+'.jpg'
      if(!zip[file])throw new Error(file+' missing in '+Object.keys(zip).join(' '))
      await writeFile(cache+id+'_'+suffix+'.jpg',zip[file])
    }
  }
  for(const id of [...barks,'wood_chip_path']) for(const kind of ['diff','ao','nor_gl']) {
    if(id==='wood_chip_path'&&kind==='nor_gl')continue
    const file=id+'_'+kind+'_1k.jpg'
    await get('https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'+id+'/'+file,file)
  }
}
