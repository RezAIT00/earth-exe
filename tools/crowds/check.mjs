import { spawnSync } from 'node:child_process'

// One browser. The first street sample matches the coast QA camera and time.
// The remaining captures place the eye a short distance ahead of live walkers.
const query=process.argv.includes('--low')?'m=nyc&low=1':'m=nyc'
const first=`
  advance(7,.029);
  w.street(-24.4,-15,[55,33.1]);
  draw(.08);
  window.actors = w.ctx.root.getObjectByName('Pedestrians').children;
  console.log('cast', JSON.stringify(actors.map(m=>[m.name,m.count])));
  const a=w.camera.position.clone();
  const all=[];
  for(const mesh of actors.filter(m=>m.name.includes(' / '))) {
    for(let i=0;i<mesh.count;i++){
      const transform=new T.Matrix4();
      mesh.getMatrixAt(i,transform);
      const position=new T.Vector3().setFromMatrixPosition(transform);
      const direction=new T.Vector3(0,0,1).transformDirection(transform);
      const distance=position.distanceTo(a);
      all.push({position,direction,distance,name:mesh.name});
    }
  }
  all.sort((a,b)=>a.distance-b.distance);
  console.log('closest',JSON.stringify(all.slice(0,6)));
  window.clearance=()=>{
    const bases=w.ctx.root.getObjectByName('streets').children.filter(m=>['streets/tree','streets/near','streets/mid'].includes(m.name));
    let min=Infinity, closest;
    for(const m of actors.filter(m=>m.name.includes(' / '))) for(let k=0;k<m.count;k++) {
      const a=m.instanceMatrix.array,x=a[k*16+12],z=a[k*16+14];
      if((x-w.camera.position.x)**2+(z-w.camera.position.z)**2>900)continue;
      for(const base of bases) for(let j=0;j<base.count;j++){
        const b=base.instanceMatrix.array;
        const d=Math.hypot(x-b[j*16+12],z-b[j*16+14]);
        if(d<min){min=d;closest=[x,z,b[j*16+12],b[j*16+14]]}
      }
    }
    console.log('minimum tree distance', min,JSON.stringify(closest));
  };
  clearance();
  window.profiles=all;
  window.focusWalker=(index,range=2.4,bias=.44)=>{
    const p=profiles[index], eye=p.position.clone().addScaledVector(p.direction,range);
    eye.x+=p.direction.z*bias;eye.z-=p.direction.x*bias;
    console.log('focus',p.name,p.position.toArray(),eye.toArray());
    w.street(eye.x,eye.z,[p.position.x,p.position.z]);
    w.update(0,true);
    w.camera.lookAt(p.position.x,p.position.y+(range>1.6?1.03:1.44),p.position.z);
    w.camera.updateMatrixWorld();
    w.crowd.update(w.frame);
    w.ctx.renderer.info.reset();
    w.render()
  };
`
const steps=['street::'+first,'portrait::focusWalker(0,1.36,.29)','body::focusWalker(0,2.35,.55)']
if (!process.argv.includes('--low')) {
  steps.push('tree::focusWalker(1,2.8,.73)')
  steps.push('guard::focusWalker(1,1.82,2.83)')
  for(const [i,slug] of ['hiker','woman-in-sweater','business-woman','man-in-t-shirt'].entries()) {
    steps.push('actor'+i+'::focusWalker(Math.max(0,profiles.findIndex(x=>x.name.includes("'+slug+'"))),1.95,-.27)')
  }
  steps.push('walk::w.street(-24.4,-15,[55,33.1]);advance(5,.05);clearance()')
  steps.push('run::w.impact("meteor",w.camera.position.x,0,w.camera.position.z,.6);advance(23,.05);clearance()')
}
steps.push('storm::w.street(-24.4,-15,[55,33.1]);w.configure({day:.38,post:true,muted:true,volume:0,motion:true,sensitivity:1,speed:1},true);w.impact("lightning",-12,0,-14,.48);advance(17,.05);clearance()')
const result=spawnSync(process.execPath,['tools/photo.mjs','crowds/'+(process.argv[2]||'people'),query,...steps],
{stdio:'inherit',env:{...process.env,W:'1160',H:'723'}})
process.exitCode=result.status??1
