import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const [folder='check',city='nyc',...requested]=process.argv.slice(2)
const setup=`window.cam=(x,y,z,tx,ty,tz,f=51,day=1,storm=0)=>{
   w.camera.position.set(x,y,z);w.camera.lookAt(tx,ty,tz)
   w.camera.fov=f;w.camera.near=.16;w.camera.updateProjectionMatrix();w.camera.updateMatrixWorld()
   w.frame.daylight=day;w.frame.storm=storm;w.frame.realDt=.1
   w.configure({volume:0,muted:true,motion:true,sensitivity:1,speed:1,day,post:true},true)
   if(storm)w.frame.disasters.push({
     id:992,type:'tornado',age:3,duration:25,x:1410,y:0,z:606,ox:1410,oz:606,
     radius:100,strength:1,dx:1,dz:0,seed:431
   })
   for(const s of w.systemsWithUpdate) s.update(w.frame)
   w.ctx.renderer.info.reset(); w.render()
   if(storm){
     w.frame.disasters.pop()
     if(w.frame.storm<.7)throw Error('Storm cover was not applied')
   }
 }`
const shots={
  apex:[-42,445,-315,-159,366,-389,45],
  one:[22,289,-226,-159,249,-389,42],
  podium:[-182,1.8,-347,-159,5.5,-389,63],
  canopy:[-178,1.82,-354,-161,6.76,-390,59,.09],
  facade:[-128,124,-345,-160,131,-390,54],
  storm:[-128,124,-345,-160,131,-390,54,.68,.98],
  damaged:[-128,124,-345,-160,131,-390,54],
  restored:[-128,124,-345,-160,131,-390,54],
  gallery:[-219,344,-335,-154,373,-389,56],
  vents:[-143,393,-351,-159,398,-389,52],
  detail:[-171,1.85,-350,-145,16,-394,62],
  wool:[330,233,-235,263,184,-321,48],
  wooltop:[326,248,-256,263,207,-320,49],
  gothic:[315,1.85,-291,250,7,-328,60],
  lobby:[286,1.81,-305,250,4.4,-328,61],
  broadway:[288,1.88,-314,263,6.14,-316,67],
  bank:[111,1.78,323,135,6,282,56],
  oculus:[64,48,-157,-10,18,-237,45],
  terrace:[-120,123,-119,-46,59,-155,53],
  patio:[-88,92,-151,-56,62,-176,50],
  greenwich:[-84,1.85,-189,-69,5,-184,63],
  spire:[-113,459,-335,-160,423,-390,48],
  wall:[203,274,369,135,203,282,46],
  walltop:[180,259,344,135,231,282,51],
  street:[116,1.8,315,135,6,282,58],
  three:[-146,284,-172,-21,247,-160,52],
  dusk:[22,289,-226,-159,249,-389,42,.44],
  night:[-42,445,-315,-159,366,-389,45,.04],
  complex:[-371,301,-29,-130,133,-258,58],
  chicago:[-162,124,-128,-231,98,-230,53],
  river:[-32,118,-179,-51,106,-305,50],
  riverdoor:[-22,1.87,-285,-35,5,-294,59],
  marina:[-260,1.8,-187,-260,3.6,-217,55],
  willisdoor:[-820,1.85,846,-821,4.77,792,54],
  willis:[-526,312,632,-822,260,789,53],
  pyramid:[-180,214,-229,-339,174,-296,39],
  pyramiddoor:[-336,1.8,-259,-341,6.14,-297,56],
  mission:[201,1.8,333,173,5.64,303,54],
  crown:[207,353,339,173,319,303,49],
  salesforce:[451,237,566,174,219,303,43],
}
const labels=requested.length?requested:['one','apex','podium','facade','wool','gothic','wall','street','three','dusk','night']
// Force a reproducible non-identity transform on a single panel group for QA.
const damage=`{
  const b=w.city.buildings.find(b=>b.landmark==='one-wtc')
  const s=b.sections.find(s=>s.y0<131&&s.y1>=131)
  s.matrix.makeRotationZ(.046).setPosition(6,3.7,2.2)
  s.integrity=.18;s.heat=.51;s.phase='falling'
  w.ctx.emit({kind:'break',b,s,x:b.x,y:131,z:b.z,force:1,seed:31})
}`
const steps=labels.map((label,i)=>{
  if(!(label in shots))throw Error('Unknown landmark view '+label)
  const before=label==='damaged'?damage:label==='restored'?'w.reset();':''
  return label+'::'+(i===0?setup+';':'')+before+'cam('+shots[label]+')'
})
process.argv=[process.execPath,resolve(dirname(fileURLToPath(import.meta.url)),'../photo.mjs'),'landmarks/'+folder,'m='+city,...steps]
await import('../photo.mjs')
