// Export the exact render meshes, after all map and section preparation.
import {mkdirSync,writeFileSync} from 'node:fs'
import {district as loadDistrict} from './district'
import {Group,Mesh,PerspectiveCamera,type BufferGeometry} from 'three'
import {featured,skylineCities} from '../../src/core/catalog'
import {hash} from '../../src/core/math'
import create from '../../src/systems/landmarks'
import {meshSignature} from '../../src/systems/landmarks/skylight'
import type {Context} from '../../src/core/types'
const base='artifacts/cavity'
const filter=process.argv.slice(2)
for(const district of [...skylineCities,...featured]){
  const id=district.id
  if(id==='evanston'||filter.length&&!filter.includes(id))continue
  const city=loadDistrict(id)
  for(const tier of ['high','low'] as const){
    const root=new Group()
    const kit=create({city,root,tier,camera:new PerspectiveCamera(),mobile:tier==='low'} as Context)
    const out=base+'/'+id+'-'+tier
    mkdirSync(out,{recursive:true})
    const models=[]
    for(const m of root.children){
      if(!(m instanceof Mesh)||m.userData.buildingId===undefined)continue
      const g=m.geometry as BufferGeometry
      const key:string=m.userData.skylightId??city.buildings[m.userData.buildingId].landmark
      if(!key)throw Error('Missing local model id')
      const pos=g.getAttribute('position'),normal=g.getAttribute('normal')
      const index=Uint32Array.from(g.index!.array)
      const signature=meshSignature(g)
      const chunk=[pos.array,normal.array,index].map(a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength))
      writeFileSync(out+'/'+key+'.mesh',Buffer.concat(chunk))
      models.push({key,hash:hash(key),count:pos.count,indices:index.length,signature})
    }
    writeFileSync(out+'/scene.json',JSON.stringify(models,null,2))
    console.log(id,tier,models.length,models.reduce((s,b)=>s+b.count,0),'vertices')
    kit.dispose()
  }
}
