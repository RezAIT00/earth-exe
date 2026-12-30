import {resolve} from 'node:path'

const [dir='check',tier='high',...requested]=process.argv.slice(2)
const shots={
  luke:[-264,1.76,-22,-238,8.3,-22,58],
  portal:[-253,1.78,-22,-238,4.4,-22,58],
  nave:[-252,12,-53,-221,8.6,-19,52],
  court:[-257,24,12,-217,7,-13,49],
  hem:[-396,1.8,16,-373,6.8,14,66],
  chicago:[-411,27,-4,-365,10,26,52],
  saint:[-960,1.8,281,-994,12,289,65],
  spire:[-937,39,337,-1002,19.8,289,48],
  lake:[-462,1.78,-1008,-503,10,-1015,63],
  presbyterian:[-475,1.85,-976,-445,8,-966,53],
  arcade:[-465,1.85,-958,-433,5.8,-966,57],
  park:[-381,21,-1036,-296,15,-1017,39],
  peal:[-324,25.6,-1030,-291,25,-1015,31],
  path:[-258,1.7,-20,-243,1.99,-22,59],
  door:[-248,1.84,-21,-240,2.8,-22,52],
  lights:[-253,2,-23,-239,5.4,-22,56,.015],
  gables:[-279,7.7,-41,-230,8,-20,35],
  pair:[-449,36,-909,-462,13,-989,53],
  clock:[-319,2,-1029,-287,10,-1012,62],
  columns:[-314,1.82,-1015,-290,6.9,-1017,64],
  square:[-321,62,-937,-440,12,-996,54],
  sunset:[-264,1.76,-22,-238,8.3,-22,58,.35],
  night:[-264,1.76,-22,-238,8.3,-22,58,.028],
  beacon:[-391,22,-1042,-289,15,-1017,39,.06],
  blast:[-263,26,-50,-222,7.2,-15,52],
  reset:[-264,1.76,-22,-238,8.3,-22,58],
}
const setup=`(async()=>{
if(w.city.map.id!=='evanston')throw Error(w.city.map.id);
if(!('steeples' in w.timings))throw Error('Steeples missing from world')
const count=w.city.buildings.filter(b=>b.landmark==='steeple').length
if(count!==6)throw Error('Expected six steeples, saw '+count)
console.log('Steeples',count,w.timings.steeples);
window.cam=(x,y,z,a,b,c,fov,day=1)=>{
  w.camera.position.set(x,y,z);w.camera.lookAt(a,b,c);
  w.camera.fov=fov;w.camera.near=.148;w.camera.updateProjectionMatrix();w.camera.updateMatrixWorld();
  w.configure({volume:0,muted:true,motion:true,sensitivity:1,speed:1,day,post:true},true);
  w.frame.realDt=.07;w.frame.dt=0;w.frame.mode=y<3?'street':'orbit';
  for(const s of w.systemsWithUpdate)s.update(w.frame)
  w.ctx.renderer.info.reset();w.render()
};`
const labels=requested.length?requested:Object.keys(shots)
const actions={
  blast:`w.aerial(false);w.impact('meteor',-219,13,-25,1.2);for(let i=0;i<35;i++)w.update(.065,false);
    console.log('Steeples impact',w.city.buildings.find(b=>b.landmark==='steeple'&&b.x>-230).sections.map(s=>s.phase).join(','));`,
  reset:`w.reset();w.update(.02,false);
    if(w.city.buildings.some(b=>b.landmark==='steeple'&&b.sections.some(s=>s.phase!=='intact'||s.integrity!==1)))throw Error('Reset failed');
    console.log('Steeples reset checked');`,
}
const steps=labels.map((name,i)=>{
  if(!(name in shots))throw Error('Unknown church camera '+name)
  return name+'::'+(i===0?setup:'')+(actions[name]??'')+'cam('+shots[name]+')'+(i===0?';})()':'')
})
process.argv=[process.execPath,resolve('tools/photo.mjs'),'steeples/'+dir,'m=evanston'+(tier==='low'?'&low=1':''),...steps]
await import('../photo.mjs')
