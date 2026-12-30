import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import * as T from 'three'
import { contains, prepareCity } from '../../src/core/city'
import type { Context, Frame, Hit, MapData, Road, Tier, XZ } from '../../src/core/types'
import create from '../../src/systems/streets/index'
import { layout } from '../../src/systems/streets/layout'
import { tree } from '../../src/systems/streets/trees'
import { fall, ground, impact, pose } from '../../src/systems/streets/fall'

const box=(a:number,b:number,c:number,d:number):XZ[]=>[[a,b],[a,d],[c,d],[c,b]]
function city() {
  const roads:Road[]=[]
  for(let i=-3;i<=3;i++) {
    roads.push({width:13,path:[[-450,i*94],[450,i*94]],kind:'primary',name:'Grand Street'})
    roads.push({width:11,path:[[i*94,-450],[i*94,450]],kind:'secondary',name:'Union Avenue'})
  }
  const m:MapData={
    id:'test',name:'Test',country:'US',lat:0,lon:0,radius:450,attribution:'',roads,
    buildings:[{outline:box(7.1,7.1,76,72),height:46},{outline:box(-152,-190,-89,-119),height:17}],
    areas:[
      {kind:'park',outline:box(-189,-168,199,156),holes:[box(-54,-46,42,68)]},
      {kind:'water',outline:box(180,-430,390,430),holes:[box(232,40,327,270)]},
    ]
  }
  return prepareCity(m)
}

test('district dressing is reproducible, respects holes, obstacles and asphalt on both axes',()=>{
  const c=city(), a=layout(c)
  assert.deepEqual(a,layout(c))
  assert.equal(new Set(a.map(s=>s.kind)).size,10)
  assert.ok(a.some(s=>s.x>232&&s.x<327&&s.z>40&&s.z<270),'water hole is dry land')
  assert.ok(a.some(s=>s.park&&s.kind==='tree'))
  for(const s of a) {
    assert.ok(!c.at(s.x,s.z))
    assert.ok(!c.waterAt(s.x,s.z))
    if(s.park) assert.equal(contains(s.x,s.z,c.map.areas[0].holes![0]),false)
    for(let i=-3;i<=3;i++) {
      assert.ok(Math.abs(s.x-i*94)>5.5)
      assert.ok(Math.abs(s.z-i*94)>6.5)
    }
  }
  const corners=a.filter(s=>s.kind==='signal'&&Math.abs(s.x)<12&&Math.abs(s.z)<12)
  assert.equal(new Set(corners.map(s=>s.phase)).size,2)
})

test('branch and leaf buffers form rooted 3D crowns across all LODs',()=>{
  let last=25001
  for(const l of [-1,0,1,2] as const) {
    const g=tree(l)
    for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite))
    const {position,tag}=g.attributes
    let trunk=0,crown=0
    const bounds=new T.Box3()
    for(let i=0;i<tag.count;i++) {
      if(tag.getX(i)===1) { crown++;bounds.expandByPoint(new T.Vector3().fromBufferAttribute(position,i)) }
      else trunk++
    }
    assert.ok(trunk>=8&&crown>=32)
    const size=bounds.getSize(new T.Vector3())
    assert.ok(size.x>5&&size.y>4&&size.z>5)
    assert.ok(g.index!.array.every(i=>i<position.count))
    assert.ok(g.index!.count/3<last)
    // Real terminal leaves and the displacement grid need more geometry
    // near eye level. The far impostor still has its original 32 faces.
    assert.ok(g.index!.count/3<=[25000,7000,1500,32][l+1])
    const order=g.getAttribute('bough')
    assert.equal(new Set(order.array).size,13)
    const indices=g.index!.array
    let blades=0
    for(let i=0;i<indices.length;i+=3) {
      const a=indices[i],b=indices[i+1],c=indices[i+2]
      assert.equal(order.getX(a),order.getX(b))
      assert.equal(order.getX(a),order.getX(c))
      if(tag.getX(a)===1&&g.getAttribute('uv').getX(a)<.2)blades++
    }
    if(l===-1)assert.ok(blades>=7500,'modeled blades remain on the outer shoots')
    last=g.index!.count/3
    g.dispose()
  }
})

test('direct hits topple trees and can lift a full shelter, with deterministic landing and attenuation',()=>{
  const a=layout(city())
  for(const kind of ['tree','shelter','lamp','hydrant'] as const) {
    const s=a.find(x=>x.kind===kind)!
    const hit:Hit={x:s.x-2,y:0,z:s.z,type:'meteor',energy:1.7,radius:18,seed:12345}
    assert.ok(impact(s,hit,0)>1)
    assert.equal(impact(s,{...hit,radius:1},0),0)
    const m=fall(s,hit,7,false)
    assert.deepEqual(fall(s,hit,7,false),m)
    const before=pose(new T.Matrix4(),s,undefined,7)
    assert.deepEqual(pose(new T.Matrix4(),s,m,7),before)
    const airborne=pose(new T.Matrix4(),s,m,7+m.duration*.5)
    if(kind==='shelter')assert.ok(airborne.elements[13]>1.3)
    const rest=pose(new T.Matrix4(),s,m,20)
    assert.deepEqual(rest,pose(new T.Matrix4(),s,m,55))
    assert.ok(rest.elements[5]<before.elements[5]*.6)
  }
})

function setup(tier:Tier) {
  const root=new T.Group(), camera=new T.PerspectiveCamera(64,1.78,.15,14000)
  camera.position.set(0,1.7,0)
  const frame:Frame={time:0,dt:1/60,realTime:0,realDt:1/60,speed:1,paused:false,daylight:1,
    wind:new T.Vector2(6,-2),sun:new T.Vector3(-.56,.52,.65).normalize(),mode:'street',disasters:[],
    shake:0,reducedMotion:false,volume:1,muted:false}
  const ctx={root,camera,tier,frame,city:city()} as Context
  const sys=create(ctx)
  return {sys,root,camera,frame,ctx,meshes:root.children[0].children as T.InstancedMesh[]}
}

test('paired LOD branches share an anchor, variation, orientation and tint',()=>{
  const {sys,meshes}=setup('high')
  const crowns=meshes.filter(m=>/^streets\/(tree|near|mid|far)$/.test(m.name))
  let pairs=0
  for(let i=0;i<crowns.length-1;i++) {
    const a=crowns[i],b=crowns[i+1]
    const start=a.geometry.getAttribute('junction'),end=b.geometry.getAttribute('junction')
    for(let n=0;n<a.count;n++) {
      if(Math.round(start.getY(n))!==i+1)continue
      const matrix=new T.Matrix4(),tint=new T.Color()
      a.getMatrixAt(n,matrix);a.getColorAt(n,tint)
      const other=new T.Matrix4(),color=new T.Color()
      let found=0
      for(let k=0;k<b.count;k++) {
        b.getMatrixAt(k,other)
        if(!matrix.equals(other))continue
        found++
        b.getColorAt(k,color)
        assert.ok(color.equals(tint))
        assert.equal(start.getX(n),end.getX(k))
        assert.ok(Math.abs(start.getY(n)-end.getY(k)-2*(i+1))<1e-6)
      }
      assert.equal(found,1)
      pairs++
    }
  }
  assert.ok(pairs>0)
  sys.dispose()
})

test('bark relief and projected blade normals have the expected coverage',async()=>{
  for(const [name,w,h] of [['bark',2048,1024],['relief',2048,1024],['veins',1600,640]] as const) {
    const texture=sharp('public/streets/'+name+'.webp')
    const info=await texture.metadata()
    assert.deepEqual([info.width,info.height],[w,h])
    const {channels}=await texture.stats()
    assert.ok(channels.slice(0,3).every(c=>c.stdev>9))
  }
})

test('street tree geometry hands off static sites and restores them when the survey is unavailable',()=>{
  const {sys,ctx,frame,meshes}=setup('low')
  const trees=meshes.filter(m=>/^streets\/(tree|near|mid|far)$/.test(m.name))
  const original=trees.map(m=>m.count)
  const visits=new Set<object>()
  let reset=false
  ctx.treeField={
    restart(kind){assert.equal(kind,'street');visits.clear();reset=true},
    use(site){
      assert.ok(reset)
      assert.ok(!visits.has(site))
      visits.add(site)
      return true
    }
  }
  sys.update!(frame)
  assert.ok(visits.size>0)
  assert.ok(trees.every(m=>m.count===0))
  ctx.treeField=undefined
  sys.update!(frame)
  assert.deepEqual(trees.map(m=>m.count),original)
  sys.dispose()
})

test('meteor vapour footprint removes trees and wells, chars nearby survivors and resets both',()=>{
  const {sys,ctx,frame,meshes}=setup('high')
  const trees=meshes.find(m=>m.name==='streets/tree')!,feet=meshes.find(m=>m.name==='streets/feet')!
  const x=trees.instanceMatrix.array[12],z=trees.instanceMatrix.array[14]
  const contains=(mesh:T.InstancedMesh)=>Array.from({length:mesh.count},(_,i)=>i).some(i=>
    Math.abs(mesh.instanceMatrix.array[i*16+12]-x)+Math.abs(mesh.instanceMatrix.array[i*16+14]-z)<.001)
  const tint=trees.instanceColor!.array.slice(0,trees.count*3)
  assert.ok(contains(trees)&&contains(feet)&&trees.count>1)
  ctx.groundDamage=(a,b)=>Math.hypot(a-x,b-z)<.5?-3:undefined
  sys.onEvent!({kind:'hit',hit:{type:'meteor',x,y:0,z,radius:97,energy:1.3,seed:169}})
  sys.update!(frame)
  assert.ok(!contains(trees)&&!contains(feet))
  // A raised variant selects the stripped crown in both the main and depth pass.
  // Surviving leaves carry a copper tint with enough fill to see the bark.
  const junction=trees.geometry.getAttribute('junction')
  const char=trees.instanceColor!
  assert.ok(junction.getX(0)>2.49&&junction.getX(0)<3.51)
  assert.ok(char.getX(0)>char.getY(0)&&char.getY(0)>char.getZ(0)&&char.getZ(0)>.1)
  ctx.groundDamage=undefined
  sys.onEvent!({kind:'ui',action:'reset'})
  sys.update!(frame)
  assert.ok(contains(trees)&&contains(feet))
  assert.ok(Math.abs(junction.getX(0))<=.5)
  assert.deepEqual(trees.instanceColor!.array.slice(0,trees.count*3),tint)
  sys.dispose()
})

test('tumbling street furniture settles at crater elevation',()=>{
  const site=layout(city()).find(s=>s.kind==='shelter')!
  const motion=fall(site,{type:'meteor',x:site.x,y:0,z:site.z,radius:21,energy:1,seed:5},0,false)
  const normal=pose(new T.Matrix4(),site,motion,10)
  const sunken=pose(new T.Matrix4(),site,motion,10,()=>-4)
  assert.ok(Math.abs(normal.elements[13]-sunken.elements[13]-4-ground)<1e-6)
})

test('photographic foliage preserves dark, transparent gutters under WebP compression',async()=>{
  const {data,info}=await sharp('public/streets/plane.webp').ensureAlpha().raw().toBuffer({resolveWithObject:true})
  assert.deepEqual([info.width,info.height],[2560,1024])
  for(let j=0;j<2;j++)for(let i=0;i<5;i++) {
    let leaves=0,gutter=0,bright=0
    for(let y=0;y<512;y+=2)for(let x=0;x<512;x+=2) {
      const p=((j*512+y)*info.width+i*512+x)*4
      if(data[p+3]>67)leaves++
      else {gutter++;if(data[p]+data[p+1]+data[p+2]>400)bright++}
    }
    assert.ok(leaves>6000&&gutter>100)
    assert.ok(bright/gutter<.001)
  }
})
for(const tier of ['low','high'] as const) test(tier+' instancing, damage, pause, reset, culling, disposal',()=>{
  const {sys,root,camera,frame,meshes}=setup(tier)
  assert.equal(meshes.length,17)
  function budget() {
    let n=0
    for(const m of meshes) {
      assert.ok(m.count<=m.instanceMatrix.count)
      assert.ok(m.instanceMatrix.array.subarray(0,m.count*16).every(Number.isFinite))
      if(m.visible)n+=m.count*m.geometry.index!.count/3
    }
    return n
  }
  // Preserve the original instance and furniture envelope separately
  // from the measured cost of the denser eye-level tree meshes.
  const prior:Record<string,number>={'streets/tree':8992,'streets/near':1482,'streets/mid':280}
  const extra=meshes.reduce((sum,m)=>sum+(prior[m.name]?
    m.count*(m.geometry.index!.count/3-prior[m.name]):0),0)
  assert.ok(budget()-extra<(tier==='low'?115000:295000))
  assert.ok(budget()<(tier==='low'?256000:570000))
  const trees=meshes.find(m=>m.name==='streets/tree')!
  assert.ok(trees.count>0)
  const snapshot=()=>trees.instanceMatrix.array.slice(0,trees.count*16)
  const original=snapshot()
  sys.onEvent!({kind:'hit',hit:{type:'meteor',radius:110,x:0,y:0,z:0,energy:1.84,seed:45}})
  frame.time=.68;sys.update!(frame)
  const toppled=snapshot()
  assert.notDeepEqual(original,toppled)
  frame.dt=0;sys.update!(frame)
  assert.deepEqual(snapshot(),toppled)
  frame.time=9;sys.update!(frame)
  assert.notDeepEqual(snapshot(),toppled)
  sys.onEvent!({kind:'ui',action:'reset'});sys.update!(frame)
  assert.deepEqual(snapshot(),original)
  camera.position.set(50,320,133);camera.lookAt(0,0,0);sys.update!(frame)
  assert.equal(trees.count,0)
  assert.ok(budget()<(tier==='low'?55000:146000))
  frame.mode='globe';sys.update!(frame)
  assert.equal(root.children[0].visible,false)
  let disposed=0
  const hasSnags=meshes.some(m=>m.name==='streets/snag')
  for(const mesh of meshes) mesh.geometry.addEventListener('dispose',()=>disposed++)
  sys.dispose()
  assert.equal(disposed,17+Number(hasSnags))
  assert.equal(root.children.length,0)
})
