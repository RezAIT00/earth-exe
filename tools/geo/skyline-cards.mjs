// Package unaltered game frames from the six bundled international districts for the
// globe menu. To refresh, run node --import tsx tools/geo/skyline-cards.mjs capture
// while the Vite development build is available.
import {skylineCities} from '../../src/core/catalog.ts'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import sharp from 'sharp'
const views=[["Dubai",[-116,454,-67,1164,0.103,1.18],"00"],["Shanghai",[52,318,-121,1115,0.091,-1.23],"01"],["Tokyo",[58,137,-65,371,0.165,-1.221],"02"],["London",[447,37,293,168,0.125,0.844],"03"],["Singapore",[338,113,-43,480,0.16,-1.317],"00"],["Paris",[24,168,-39,507,0.095,-1.26],"02"]]
for(const [name,pose,frame] of views){
  const place=skylineCities.find(c=>c.name===name)
  if(process.argv[3]&&process.argv[3]!==place.id)continue
  const key='skytile-'+name.toLowerCase()
  if(process.argv.includes('capture')){
    const queries=['01::w.rig.lookAt('+pose.join(',')+',true);for(let i=0;i<9;i++)draw(.0333)']
    for(const [i,day] of [.64,.35,.07].entries()){
      queries.push('0'+(i+2)+'::w.configure({volume:0,muted:true,motion:true,sensitivity:1,speed:1,day:'+day+',post:true},true);for(let j=0;j<9;j++)draw(.0333)')
    }
    const run=spawnSync(process.execPath,['tools/photo.mjs',key,'m='+place.id,...queries],
      {env:{...process.env,W:'960',H:'540'},stdio:'inherit'})
    assert.equal(run.status,0)
  }
  const folder='artifacts/'+key+'/'
  const line=readFileSync(folder+'log.txt','utf8').split('\n').find(s=>s.startsWith(frame+' '))
  const info=JSON.parse(line.slice(3))
  assert.equal(info.city,place.id)
  assert(info.info.triangles>100000&&!info.stat.down)
  const data=await sharp(folder+frame+'.png').resize(720,405).webp({quality:89,effort:5}).toFile('public/ui/'+place.id+'.webp')
  console.log(place.name,frame,data.size)
}
