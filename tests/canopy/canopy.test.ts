import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,statSync} from 'node:fs'
import * as T from 'three'
import {prepareCity,containsArea} from '../../src/core/city'
import type {Context,Frame,MapData,Tier} from '../../src/core/types'
import {PropGrid} from '../../src/core/props'
import {prepareHomes,homeSites} from '../../src/systems/homes/layout'
import {localAt} from '../../src/systems/homes/contract'
import {layout} from '../../src/systems/streets/layout'
import {crown} from '../../src/systems/canopy/crown'
import {planting,type Plant} from '../../src/systems/canopy/sites'
import create from '../../src/systems/canopy'

const map=JSON.parse(readFileSync('public/geo/evanston.json','utf8')) as MapData
prepareHomes(map)
const city=prepareCity(map),streets=layout(city),sites=planting(city,streets)

test('OSM, municipal and aerial planting is deterministic and clear of structures and public cover',()=>{
  assert.ok(sites.length>1500)
  assert.deepEqual(planting(city,streets),sites)
  assert.equal(new Set(sites.map(t=>t.species)).size,3)
  assert.ok(sites.some(p=>p.zone==='verge'&&p.bedYaw===undefined))
  assert.ok(sites.some(p=>p.zone==='verge'&&Number.isFinite(p.bedYaw)))
  const homes=homeSites(city)
  const streetTrees=streets.filter(a=>a.kind==='tree')
  for(const p of sites){
    assert.ok(!city.at(p.x,p.z)&&!city.waterAt(p.x,p.z))
    assert.ok(!map.areas.some(a=>containsArea(p.x,p.z,a)))
    assert.ok(p.lift>=0&&p.lift<.24)
    assert.ok(!streetTrees.some(q=>(p.x-q.x)**2+(p.z-q.z)**2<4.4**2))
    for(const h of homes){
      if(Math.abs(h.x-p.x)>100||Math.abs(h.z-p.z)>100)continue
      const [u,v]=localAt(h,p.x,p.z),f=v-h.d*.5
      if(h.drive&&v> -h.d*.26&&f<h.front-.55)assert.ok(Math.abs(u-h.drive*(h.w*.5+1.64))>1.44)
      if(f<0||f>h.front-.49)continue
      if(h.garage)assert.ok(Math.abs(u)>Math.min(3.1,h.w*.442))
      else {
        assert.ok(Math.abs(u-h.pathX)>.78)
        if(f<h.porchDepth+1.34)assert.ok(Math.abs(u-h.pathX)>h.porchWidth*.5)
      }
    }
    for(const r of map.roads)for(let i=1;i<r.path.length;i++){
      const [x,z]=r.path[i-1],u=r.path[i][0]-x,v=r.path[i][1]-z
      const t=Math.min(1,Math.max(0,((p.x-x)*u+(p.z-z)*v)/(u*u+v*v||1)))
      const d2=(p.x-x-u*t)**2+(p.z-z-v*t)**2
      assert.ok(d2>(r.width*.5+.76)**2)
      if(p.zone==='verge'&&Math.abs(d2-(r.width*.5+.84)**2)<.00001){
        assert.equal(p.bedYaw===undefined,!!r.parkway)
        assert.ok(!r.bridge)
      }
    }
  }
})

const modelNames=['mature','oak','blossom','near','spreading','middle','broad','distant','horizon']
const batchNames=[...modelNames,'root shade','petals','tree well']
test('branch detail fits the five geometry budgets and local textures fit the payload',()=>{
  for(const level of [0,1,2,3,4] as const)for(const species of [0,1,2]){
    const g=crown(level,species===2,species!==0)
    g.computeBoundingBox()
    const extents=g.boundingBox!.getSize(new T.Vector3())
    assert.ok(extents.y>10&&extents.x>7&&extents.z>7)
    for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite))
    assert.ok(g.index!.array.every(i=>i<g.attributes.position.count))
    // The intermediate silhouette now includes a woody scaffold and
    // individual fork tips. District views retain a 24-triangle ceiling.
    assert.ok(g.index!.count/3<=[75000,10800,1390,216,24][level])
    assert.ok(g.attributes.tag.array.some(i=>i===0))
    assert.ok(g.attributes.tag.array.some(i=>i>0))
    g.dispose()
  }
  const files=['shoots','boughs','bark','relief','mulch','moss','blades'].map(x=>'public/canopy/'+x+'.webp')
  files.push('src/systems/canopy/cover.json')
  assert.ok(files.reduce((n,file)=>n+statSync(file).size,0)<5500000)
})

test('dense trunk rings close across the bark cut, with blade tips and shared shadow displacement',()=>{
  for(const level of [0,1,2] as const){
    const g=crown(level)
    const {position:p,normal,tag,uv,barkDepth:depth}=g.attributes
    assert.equal(depth.normalized,true)
    assert.equal(depth.count,p.count)
    let displaced=0,leaves=0,rings=0
    let prev=-Infinity
    for(let i=0;i<p.count;i++){
      if(tag.getX(i)>0){
        assert.equal(depth.getX(i),0)
        if(level<2)assert.equal(tag.getX(i),1,'no large clusters in close trees')
        if(uv.getX(i)<.2&&tag.getX(i)===1){
          if(leaves%9===0){
            // The middle row folds across the vein. The tip bends away
            // along the length, even in an otherwise flat projection.
            const at=(j:number)=>new T.Vector3().fromBufferAttribute(p,i+j)
            const center=at(4)
            assert.ok(at(3).lerp(at(5),.5).distanceTo(center)>.002)
            assert.ok(at(1).lerp(at(7),.5).distanceTo(center)>.003)
          }
          leaves++
        }
        continue
      }
      if(depth.getX(i)>0)displaced++
      if(uv.getX(i)!==0||level!==0||p.getY(i)>3.8||i!==rings*57)continue
      // The main stem is emitted first with a duplicated U seam. Height,
      // phase and normal must agree so applying the scan cannot open it.
      const j=i+56
      assert.equal(uv.getX(j),1)
      assert.equal(uv.getY(i),uv.getY(j))
      assert.ok(uv.getY(i)>prev)
      prev=uv.getY(i)
      for(const a of [p,normal,depth])
        assert.deepEqual(a.array.slice(i*a.itemSize,(i+1)*a.itemSize),a.array.slice(j*a.itemSize,(j+1)*a.itemSize))
      rings++
    }
    if(level===0){
      assert.ok(g.index!.array instanceof Uint16Array,'keep 16-bit geometry indices')
      assert.ok(rings>110)
      assert.ok(displaced>14000)
      assert.ok(leaves>=27000&&leaves%9===0,'at least 3,000 individually cupped leaves')
    }else if(level===1)assert.ok(displaced>500)
    else assert.equal(displaced,0)
    g.dispose()
  }
})

test('maple and oak share their lower forks across LODs and retain small curved boughs',()=>{
  const variants=[]
  for(const broad of [false,true]){
    const forks=[]
    for(const level of [0,1,2,3] as const){
      const g=crown(level,false,broad)
      const {position:p,tag,uv}=g.attributes
      const sides=new Set<number>()
      let first=Infinity,highest=0,lowest=Infinity
      const vertices=new Set<string>()
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
        if(tag.getX(i)===0){
          if(Math.hypot(x,z)>.83&&y>1.5){
            first=Math.min(first,y)
            if(y<5.7)sides.add(Math.floor((Math.atan2(z,x)+Math.PI)*4/Math.PI))
          }
        }else{
          highest=Math.max(highest,y)
          lowest=Math.min(lowest,y)
          assert.ok(uv.getY(i)>=2/3&&uv.getY(i)<=1)
          if(tag.getX(i)===2)vertices.add([x,y,z].join(','))
        }
      }
      assert.ok(first<4.1&&sides.size>=3,'visible, staggered lower forks')
      assert.ok(highest-lowest>7,'crown must have vertical depth')
      forks.push(first)
      if(level===2){
        assert.ok(vertices.size>=900,'individual terminal clusters')
        const at=(i:number)=>new T.Vector3().fromBufferAttribute(p,g.index!.getX(i))
        for(let i=0;i<g.index!.count;i+=3){
          if(tag.getX(g.index!.getX(i))!==2)continue
          const a=at(i),b=at(i+1),c=at(i+2)
          assert.ok(Math.max(a.distanceTo(b),a.distanceTo(c),b.distanceTo(c))<3.4,'no crown-sized planes')
        }
        variants.push(p.array.slice(0,600))
      }
      g.dispose()
    }
    assert.ok(Math.max(...forks)-Math.min(...forks)<.85)
  }
  assert.notDeepEqual(variants[0],variants[1])
})

function harness(tier:Tier){
  const camera=new T.PerspectiveCamera(64,16/9,.15,14000)
  const root=new T.Group(),props=new PropGrid(),streetGroup=new T.Group()
  streetGroup.name='streets';streetGroup.userData.sites=streets;root.add(streetGroup)
  const frame:Frame={time:1,dt:.016,realTime:1,realDt:.016,mode:'street',paused:false,speed:1,
    reducedMotion:false,muted:true,volume:0,shake:0,disasters:[],sun:new T.Vector3(),wind:new T.Vector2(6,-2),daylight:1}
  const ctx={camera,props,root,city,frame,tier,mobile:tier==='low'} as Context
  const p=sites.find(a=>a.species===2)!
  camera.position.set(p.x,1.77,p.z+2.3);camera.lookAt(p.x,3,p.z)
  const sys=create(ctx)
  const group=root.getObjectByName('canopy')!
  return {frame,ctx,camera,p,root,props,sys,group,batches:group.children as T.InstancedMesh[]}
}

test('residential flyover uses both crown forms and bounded batches, including low tier',()=>{
  const counts=[]
  for(const tier of ['high','low'] as const){
    const {frame,sys,camera,batches}=harness(tier)
    frame.mode='orbit'
    camera.fov=48
    camera.updateProjectionMatrix()
    camera.position.set(-832.006,48.656,527.687)
    camera.lookAt(-731,6,493)
    sys.update!(frame)
    const caps=tier==='high'?[4,16,65,324,4640]:[2,7,24,119,1760]
    const seen=new Set<string>()
    const used=[0,0,0,0,0]
    let faces=0
    for(const [j,b] of batches.slice(0,modelNames.length).entries()){
      assert.equal(b.visible,b.count>0)
      assert.ok(b.count<=b.instanceMatrix.count)
      used[[0,0,0,1,1,2,2,3,4][j]]+=b.count
      faces+=b.count*b.geometry.index!.count/3
      for(let k=0;k<b.count;k++){
        const pos=new T.Vector3().fromArray(b.instanceMatrix.array,k*16+12)
        const key=pos.toArray().join(',')
        assert.ok(!seen.has(key),'a tree must appear at only one detail level')
        seen.add(key)
        const species=Math.floor(b.geometry.getAttribute('growth').getX(k))
        if(j<3)assert.equal(species,j)
        if(j>=3&&j<=6)assert.equal(species===0,j===3||j===5)
      }
    }
    assert.ok(used.every((n,i)=>n<=caps[i]))
    assert.ok(batches[5].count&&batches[6].count&&used[3]&&used[4])
    assert.ok(faces<=(tier==='high'?145000:105000),tier+' '+faces)
    counts.push(faces)
    sys.dispose()
  }
  assert.ok(counts[1]<counts[0])
})

test('a late tree field takes distant trees only and hands back falling trunks and the fallback',()=>{
  const {ctx,frame,sys,p,batches}=harness('low')
  const trees=batches.slice(0,modelNames.length)
  const count=()=>trees.reduce((n,b)=>n+b.count,0)
  const fallback=count()
  const visible=new Set<string>(),key=(x:number,z:number)=>Math.fround(x)+','+Math.fround(z)
  let restarts=0
  ctx.treeField={
    restart(kind){
      assert.equal(kind,'grove')
      restarts++
      visible.clear()
    },
    use(q,distance){
      if(distance<=31)return false
      visible.add(key(q.x,q.z))
      return true
    },
  }
  // The atlas can finish loading while the camera remains stationary.
  sys.update!(frame)
  assert.equal(restarts,1)
  assert.ok(visible.size>0&&count()>0&&count()<fallback)
  for(const b of trees)for(let j=0;j<b.count;j++){
    const m=b.instanceMatrix.array
    assert.ok(!visible.has(key(m[16*j+12],m[16*j+14])))
  }
  sys.update!(frame)
  assert.equal(restarts,1)
  // Once a tree falls it must keep its physical model even where the
  // atlas usually owns the view. Reset returns the site to the field.
  ctx.camera.position.set(p.x,6,p.z+49)
  ctx.camera.lookAt(p.x,2,p.z)
  sys.update!(frame)
  const target=key(p.x,p.z)
  assert.ok(visible.has(target))
  sys.onEvent!({kind:'hit',hit:{x:p.x,y:0,z:p.z,type:'wave',radius:2,energy:2,seed:343}})
  sys.update!(frame)
  assert.ok(!visible.has(target))
  assert.ok(trees.some(b=>Array.from({length:b.count},(_,j)=>{
    const m=b.instanceMatrix.array
    return key(m[16*j+12],m[16*j+14])
  }).includes(target)))
  sys.onEvent!({kind:'ui',action:'reset'})
  sys.update!(frame)
  assert.ok(visible.has(target))
  ctx.treeField=undefined
  const local=count()
  sys.update!(frame)
  assert.ok(count()>local)
  sys.dispose()
})

for(const tier of ['high','low'] as const)test(tier+' collision, blast, pause, reset, culling and disposal',()=>{
  const {frame,ctx,camera,p,root,props,sys,group,batches}=harness(tier)
  assert.deepEqual(batches.map(b=>b.name),batchNames.map(n=>'canopy/'+n))
  for(const b of batches.slice(0,modelNames.length)){
    assert.ok(b.customDepthMaterial)
    assert.equal(b.geometry.getAttribute('growth').count,b.instanceMatrix.count)
  }
  const trunk=props.at(p.x,p.z).find(a=>a.x===p.x&&a.z===p.z)!
  assert.ok(trunk.present())
  const canopy=group.userData.sites as Plant[]
  assert.equal(canopy.length,sites.length)
  const batch=group.getObjectByName('canopy/blossom') as T.InstancedMesh
  const at=()=>batch.instanceMatrix.array.slice(0,16)
  const initial=at()
  assert.ok(batch.count>0)
  const hit={x:p.x,y:0,z:p.z,type:'tornado' as const,radius:17,energy:1.5,seed:345}
  sys.onEvent!({kind:'hit',hit})
  assert.ok(!trunk.present())
  frame.time+=.55;sys.update!(frame)
  const moving=at()
  assert.notDeepEqual(moving,initial)
  const version=batch.instanceMatrix.version
  frame.dt=0;frame.paused=true;sys.update!(frame)
  assert.deepEqual(moving,at())
  assert.equal(version,batch.instanceMatrix.version)
  frame.time+=6;sys.update!(frame)
  assert.notDeepEqual(at(),moving)
  sys.onEvent!({kind:'ui',action:'reset'});sys.update!(frame)
  assert.deepEqual(at(),initial);assert.ok(trunk.present())
  ctx.groundDamage=(x,z)=>Math.hypot(x-p.x,z-p.z)<2?-5:undefined
  sys.onEvent!({kind:'hit',hit:{...hit,type:'meteor'}});sys.update!(frame)
  assert.ok(!trunk.present())
  assert.ok(!batch.count||at()[12]!==initial[12]||at()[14]!==initial[14])
  ctx.groundDamage=undefined;sys.onEvent!({kind:'ui',action:'reset'});sys.update!(frame)
  assert.ok(trunk.present())
  frame.mode='orbit'
  camera.position.set(0,1520,0);camera.lookAt(0,0,0);sys.update!(frame)
  assert.equal(batch.count,0)
  assert.ok(batches.filter(b=>b.visible).length===1)
  const distant=batches.find(b=>b.visible)!
  assert.equal(distant.name,'canopy/horizon')
  assert.ok(distant.count*distant.geometry.index!.count/3<=(tier==='high'?111360:42240))
  frame.mode='globe';sys.update!(frame);assert.ok(!group.visible)
  let disposed=0
  for(const b of batches)b.geometry.addEventListener('dispose',()=>disposed++)
  sys.dispose()
  assert.equal(disposed,batchNames.length);assert.ok(!trunk.present())
  assert.ok(!root.getObjectByName('canopy'))
})

test('other districts receive no canopy renderer',()=>{
  const root=new T.Group()
  const sys=create({root,city:{map:{id:'nyc'}}} as Context)
  assert.equal(root.children.length,0)
  sys.dispose()
})
