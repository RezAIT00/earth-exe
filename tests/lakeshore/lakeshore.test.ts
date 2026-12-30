import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,statSync} from 'node:fs'
import * as T from 'three'
import {prepareCity} from '../../src/core/city'
import {PropGrid} from '../../src/core/props'
import type {Context,Frame,Hit,MapData,Tier} from '../../src/core/types'
import create from '../../src/systems/lakeshore'
import {beachFloor,beachStrips,sandY,sectionAt} from '../../src/systems/lakeshore/sites'
import {armoredEdges} from '../../src/systems/lakeshore/riprap'
import {shoreMesh} from '../../src/systems/lakeshore/beach'
import {stations} from '../../src/systems/lakeshore/gear'
import {Motion} from '../../src/systems/lakeshore/motion'

const map=JSON.parse(readFileSync('public/geo/evanston.json','utf8')) as MapData
const city=prepareCity(map)
const shore=beachStrips(city,false)
function fixture(tier:Tier='high'){
  const frame={time:0,mode:'street',sun:new T.Vector3(.3,.4,.5),wind:new T.Vector2(4,-1),daylight:1} as Frame
  const camera=new T.PerspectiveCamera(65,16/9,.01,2000)
  camera.position.set(438,2,-157)
  camera.lookAt(433,1,-152)
  camera.updateMatrixWorld()
  const root=new T.Group(),props=new PropGrid()
  const prior=(x:number)=>x===-390?.93:undefined
  const ctx:Context={root,camera,props,city,frame,tier,mobile:tier==='low',walkSurface:prior,waterHeight:()=>-1.8,
    scene:new T.Scene(),renderer:{} as T.WebGLRenderer,canvas:{} as HTMLCanvasElement,emit(){},hit(){},shake(){}}
  return {ctx,frame,props,root,camera,prior}
}
const wave:Hit={type:'wave',seed:71,x:433,y:0,z:-152,energy:.445,radius:530,dx:-1,dz:0}
const meteor:Hit={...wave,x:435,type:'meteor',radius:49,energy:2.42}

test('Evanston sand is continuous to below wave troughs, guard sites are clear and dry',()=>{
  assert.equal(shore.filter(s=>!s.dry).length,4)
  for(const s of shore){
    for(const r of s.rows){
      assert.ok(r.west<r.east)
      assert.ok(sandY(r,r.west)>0)
      if(s.dry)continue
      const h=(u:number)=>sandY(r,r.east+r.width*u)
      assert.ok(Math.abs(h(1)+1.8)<.04)
      assert.ok(h(1.39)<-2.4)
      for(let i=1;i<=20;i++)assert.ok(h(i/20)<h((i-1)/20))
    }
  }
  for(const [x,z] of stations){
    assert.ok((beachFloor(shore,x,z)??-1)>.1)
    assert.equal(city.waterAt(x,z),false)
    assert.equal(city.at(x,z),undefined)
  }
  assert.ok((beachFloor(shore,412,-676)??-1)>.1)
  const edges=armoredEdges(city)
  assert.ok(edges.length>45)
  for(const {x,z,x1,z1,nx,nz} of edges){
    assert.ok(Math.abs(Math.hypot(nx,nz)-1)<1e-8)
    assert.ok(city.waterAt((x+x1)*.5+nx*.18,(z+z1)*.5+nz*.18))
  }
})

test('south groyne contains both the wet sand and the swash at both detail levels',()=>{
  for(const low of [true,false])for(const film of [true,false]){
    const g=shoreMesh([beachStrips(city,low)[3]],low,film)
    const p=g.attributes.position
    for(let i=0;i<p.count;i++)assert.ok(p.getX(i)<=665+(920-p.getZ(i))*44/45)
    g.dispose()
  }
})

test('only activates in the assigned district',()=>{
  const {ctx,root,prior}=fixture()
  ctx.city={...city,map:{...city.map,id:'other'}}
  create(ctx).dispose()
  assert.equal(ctx.walkSurface,prior)
  assert.equal(root.children.length,0)
})

for(const tier of ['low','high'] as const)test(tier+' geometry, budgets, walking, damage and cleanup',()=>{
  const {ctx,frame,props,root,camera,prior}=fixture(tier)
  const sys=create(ctx)
  const group=root.getObjectByName('Lakeshore')!
  assert.ok(group.visible)
  const meshes=group.children as T.Mesh[]
  assert.ok(meshes.length<=10)
  const disposals=new Set<T.BufferGeometry>()
  for(const m of meshes){
    const g=m.geometry
    assert.ok(m instanceof T.Mesh)
    assert.equal(g.groups.length,0)
    for(const a of Object.values(g.attributes)){
      assert.equal(a.count,g.attributes.position.count)
      assert.ok(a.array.every(Number.isFinite),m.name)
    }
    assert.ok(!g.index||g.index.array.every(i=>i<g.attributes.position.count))
    g.addEventListener('dispose',()=>disposals.add(g))
  }
  const equipment=group.getObjectByName('Lakeshore | beach equipment') as T.Mesh
  const position=equipment.geometry.attributes.position
  const original=position.array.slice()
  const registered=props.at(433,-152)
  const chair=registered.find(b=>b.x===433&&b.top>2)!
  assert.ok(chair.present())
  assert.equal(ctx.walkSurface!(-390,-152),.93)
  const row=sectionAt(beachStrips(city,tier==='low')[1],-152)
  for(let i=0;i<=20;i++){
    const x=row.east+row.width*i/20
    assert.equal(ctx.walkSurface!(x,-152),sandY(row,x))
  }
  assert.equal(ctx.walkSurface!(820,0),undefined)
  assert.equal(ctx.waterHeight(433,-152),-1.8)
  sys.onEvent!({kind:'hit',hit:wave})
  assert.ok(chair.present(),'a wave pulse on dry land cannot lift the chair')
  ctx.waterHeight=()=>5
  sys.onEvent!({kind:'hit',hit:wave})
  assert.equal(chair.present(),false)
  frame.time=.45
  sys.update!(frame)
  assert.notDeepEqual(position.array,original)
  const hold=position.array.slice()
  frame.paused=true
  sys.update!(frame)
  assert.deepEqual(position.array,hold)
  frame.paused=false
  frame.time=7
  sys.update!(frame)
  assert.equal(chair.present(),false)
  sys.onEvent!({kind:'ui',action:'reset'})
  ctx.waterHeight=()=>-1.8
  sys.update!(frame)
  assert.deepEqual(position.array,original)
  assert.ok(chair.present())
  sys.onEvent!({kind:'hit',hit:meteor})
  frame.time+=.32
  sys.update!(frame)
  assert.ok(!chair.present())
  assert.notDeepEqual(position.array,original)
  sys.onEvent!({kind:'ui',action:'reset'})
  sys.update!(frame)
  assert.deepEqual(position.array,original)
  for(const [x,y,z] of [[430,2,-152],[370,2,-718],[440,18,-33],[565,15,860]]){
    camera.position.set(x,y,z)
    camera.lookAt(437,0,-151)
    sys.update!(frame)
    let triangles=0
    for(const m of meshes)if(m.visible){
      const g=m.geometry
      const n=Math.min(g.drawRange.count,g.index?.count??g.attributes.position.count)
      if(m instanceof T.InstancedMesh){
        assert.ok(m.count<=m.instanceMatrix.count)
        assert.ok(m.instanceMatrix.array.every(Number.isFinite))
      }
      triangles+=n/3*(m instanceof T.InstancedMesh?m.count:1)
    }
    assert.ok(triangles>0&&triangles<(tier==='low'?100000:400000))
  }
  frame.mode='globe'
  sys.update!(frame)
  assert.equal(group.visible,false)
  sys.dispose()
  sys.dispose()
  assert.equal(disposals.size,10)
  assert.equal(root.children.length,0)
  assert.ok(registered.every(b=>!b.present()))
  assert.equal(ctx.walkSurface,prior)
})

test('skipping blast frames produces the same resting pose',()=>{
  function shot(steps:number){
    const {ctx,frame}=fixture()
    const motion=new Motion(ctx,shore)
    const b=motion.body(433,.22,-152,1.7,.2)
    motion.hit(meteor)
    for(let i=1;i<=steps;i++){
      frame.time=8*i/steps
      motion.advance()
    }
    assert.ok(b.done)
    return b.pose.elements
  }
  assert.deepEqual(shot(1),shot(480))
})

test('shipping texture set stays below 2 MB and contains both maps per scan',()=>{
  const files=readdirSync('public/lakeshore')
  for(const name of ['beach','stone','drift','shingle']){
    for(const suffix of ['.webp','-normal.webp'])assert.ok(files.includes(name+suffix))
  }
  assert.ok(files.reduce((n,f)=>n+statSync('public/lakeshore/'+f).size,0)<2_000_000)
})
