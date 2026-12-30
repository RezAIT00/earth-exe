// Repack clean game captures for the four location selectors.
// Cameras use World.rig.lookAt(targetX, targetY, targetZ, radius, pitch, yaw).
import sharp from 'sharp'
import {readFile} from 'node:fs/promises'
const cameras={
  nyc:['01',[-100,150,-100,985,.25,.3]],
  chicago:['02',[-90,78,-144,955,.185,1.67]],
  sf:['05',[54,126,61,1080,.255,-2.78]],
  evanston:['04',[115,3,-364,145,.246,-1.176]],
}
const folder=process.argv[2]||'postcard1'
for(const [city,[frame,pose]] of Object.entries(cameras)){
  const root='artifacts/'+(city==='evanston'&&!process.argv[2]?'postcard2':folder)+'-'+city
  const log=(await readFile(root+'/log.txt','utf8')).split('\n').find(line=>line.startsWith(frame+' '))
  const info=JSON.parse(log.slice(3))
  const [x,y,z,r,pitch,yaw]=pose
  const eye=[x+r*Math.cos(pitch)*Math.sin(yaw),y+r*Math.sin(pitch),z+r*Math.cos(pitch)*Math.cos(yaw)]
  if(info.city!==city || info.stat.down || eye.some((n,i)=>Math.abs(n-info.cam[i])>.1))throw Error('Check capture for '+city)
  const file=await sharp(root+'/'+frame+'.png').resize(416,234).webp({quality:89,effort:5}).toFile('public/ui/'+city+'.webp')
  console.log(city,file.size)
}
