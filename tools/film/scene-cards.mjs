// Generate the six in-game disaster thumbnails from captured gameplay.
// node tools/film/scout.mjs scene-cards thames lattice esplanade shinjuku vortex pinnacle
// node tools/film/scene-cards.mjs scene-cards
import shots from '../../src/core/skyline-shots.json' with {type:'json'}
import sharp from 'sharp'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const [dir='scene-cards']=process.argv.slice(2)
const frames={thames:74,lattice:23,esplanade:103,vortex:190,shinjuku:161,pinnacle:85}
for(const [k,s] of Object.entries(shots)){
  const p='artifacts/'+dir+'/'+k
  const index=frames[k]
  const info=JSON.parse(readFileSync(p+'.json','utf8'))
  assert.ok(info.some(x=>x.id===index),'Shot '+index+' missing from '+k)
  const data=await sharp(p+'-'+index+'.jpg').resize(720,405).webp({quality:91,effort:5})
    .toFile('public/ui/'+s.map+'-scene.webp')
  console.log(s.place,k,index,data.size)
}
