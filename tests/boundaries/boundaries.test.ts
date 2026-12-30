import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {Group, InstancedMesh, PerspectiveCamera, Vector3} from 'three'
import {prepareCity} from '../../src/core/city.ts'
import {PropGrid} from '../../src/core/props.ts'
import type {Context, MapData, SimEvent, Tier} from '../../src/core/types.ts'
import {Finish, localAt} from '../../src/systems/homes/contract.ts'
import {prepareHomes, homeSites} from '../../src/systems/homes/layout.ts'
import boundaries from '../../src/systems/boundaries/index.ts'
import {ground, isPanel, planBoundaries, type Piece} from '../../src/systems/boundaries/plan.ts'

const map:MapData=JSON.parse(readFileSync('public/geo/evanston.json','utf8'))
prepareHomes(map)
const city=prepareCity(map)
const homes=homeSites(city)
const yards=planBoundaries(city,homes)
const pieces=yards.flatMap(y=>y.pieces)
const panel=pieces.find(p=>p.kind==='scallop')!

function fixture(tier:Tier='high'){
  const ctx={city,root:new Group(),camera:new PerspectiveCamera(64,16/9,.15,5000),
    props:new PropGrid(),tier,mobile:tier==='low',frame:{time:0,daylight:1,storm:0}} as unknown as Context
  const sys=boundaries(ctx)
  const models=ctx.root.getObjectByName('Garden boundaries')!.children as InstancedMesh[]
  function tick(time:number){ctx.frame.time=time;sys.update!(ctx.frame)}
  return {ctx,sys,models,tick}
}

test('the district has varied, deterministic frontages and some entirely open lawns',()=>{
  const fronts=yards.filter(y=>y.pieces.some(p=>isPanel(p.kind)&&p.kind!=='cedar'))
  const count=homes.filter(h=>!h.garage).length
  assert.ok(fronts.length>count*.21&&fronts.length<count*.52)
  assert.ok(yards.length<count*.9)
  assert.equal(new Set(pieces.map(p=>p.kind)).size,13)
  const again=planBoundaries(city,homes)
  assert.equal(again.length,yards.length)
  for(let i=0;i<yards.length;i++){
    assert.equal(yards[i].site,again[i].site)
    assert.deepEqual(yards[i].pieces,again[i].pieces)
  }
  const dummy={city:{map:{id:'elsewhere'}}} as unknown as Context
  const idle=boundaries(dummy)
  assert.equal(idle.update,undefined)
  idle.dispose()
})

test('panels clear the full walk and drive widths, lot edges, structures and curb',()=>{
  for(const {site:h,pieces} of yards){
    assert.ok(!h.garage)
    const number=Number(h.b.name?.match(/^\s*(\d{1,5})\b/)?.[1]??100+(h.seed>>>4)%2070)
    for(const p of pieces){
      const [x,z]=localAt(h,p.x,p.z)
      const a=Math.abs(Math.cos(p.yaw-h.yaw)),b=Math.abs(Math.sin(p.yaw-h.yaw))
      const rx=(a*p.length+b*p.depth)*.5,rz=(b*p.length+a*p.depth)*.5
      const id=h.b.id+' '+p.kind
      assert.equal(p.number,number,id)
      assert.equal(city.waterAt(p.x,p.z),false,id)
      assert.equal(city.at(p.x,p.z),undefined,id)
      assert.ok(x-rx>=-h.w/2-h.left&&x+rx<=h.w/2+h.right,id+' lot')
      assert.ok(z+rz<=h.d/2+h.front-3.05,id+' sidewalk')
      if(z+rz>h.d/2)assert.ok(Math.abs(x-h.pathX)-rx>=.775,id+' walk')
      if(h.drive&&z+rz>-h.d*.26)assert.ok(Math.abs(x-h.drive*(h.w/2+1.64))-rx>=1.44,id+' driveway')
    }
  }
})

test('Hamilton Street opens on a picket fence and the numbered posts face a clear approach',()=>{
  assert.ok(pieces.some(p=>['scallop','picket','round'].includes(p.kind)&&Math.hypot(p.x+52.6,p.z+442.1)<12))
  for(const {site:h,pieces} of yards){
    for(const sign of pieces){
      if(sign.kind!=='mail'&&sign.kind!=='standard'&&sign.kind!=='marker')continue
      const [x,z]=localAt(h,sign.x,sign.z)
      for(const p of pieces){
        if(p===sign)continue
        const [u,v]=localAt(h,p.x,p.z)
        const sideways=Math.abs(p.yaw-h.yaw)>1
        if(v+(sideways?p.length:p.depth)*.5<z)continue
        assert.ok(Math.abs(u-x)>(sign.length+(sideways?p.depth:p.length))*.5,h.b.id+' '+sign.kind+' blocked by '+p.kind)
      }
    }
  }
})

function transform(mesh:InstancedMesh,p:Piece){
  const m=mesh.instanceMatrix.array
  for(let i=0;i<mesh.count*16;i+=16){
    if(Math.abs(m[i+12]-p.x)<.001&&Math.abs(m[i+14]-p.z)<.001)return i
  }
  throw Error('Missing panel')
}

test('the hit disables the collider immediately, respects pause and replays exactly after reset',()=>{
  const {ctx,sys,models,tick}=fixture()
  const p=panel
  ctx.camera.position.set(p.x,1.7,p.z+2)
  ctx.camera.lookAt(p.x,1,p.z)
  tick(0)
  const body=ctx.props!.at(p.x,p.z).find(b=>b.x===p.x&&b.z===p.z)!
  const mesh=models.find(m=>m.name==='Garden / '+p.kind)!
  const i=transform(mesh,p)
  const at=()=>Array.from(mesh.instanceMatrix.array.slice(i,i+16))
  const rest=at()
  assert.ok(Math.abs(rest[13]-ground)<1e-6)
  assert.ok(body.present())
  const hit:SimEvent={kind:'hit',hit:{type:'meteor',x:p.x-.55,y:1,z:p.z,radius:10,energy:2.2,seed:31}}
  sys.onEvent!(hit)
  assert.ok(!body.present())
  tick(.41)
  const mid=at()
  assert.notDeepEqual(mid,rest)
  ctx.frame.paused=true
  ctx.frame.realTime=14
  tick(.41)
  assert.deepEqual(at(),mid)
  ctx.frame.paused=false
  tick(4)
  assert.ok(Math.abs(at()[5])<.15)
  sys.onEvent!({kind:'ui',action:'reset'})
  tick(0)
  assert.deepEqual(at(),rest)
  assert.ok(body.present())
  sys.onEvent!(hit);tick(.41)
  assert.deepEqual(at(),mid)
  sys.onEvent!({kind:'ui',action:'reset'})
  assert.ok(body.present())
  let freed=false
  mesh.geometry.addEventListener('dispose',()=>{freed=true})
  sys.dispose()
  assert.ok(freed&&!body.present())
  assert.equal(ctx.root.children.length,0)
})

for(const tier of ['high','low'] as const)test(tier+' detail uses bounded instancing with outward sheet normals',()=>{
  const {ctx,sys,models,tick}=fixture(tier)
  ctx.camera.position.set(-300,1.7,-150)
  tick(0)
  const triangles=models.reduce((n,m)=>n+m.count*m.geometry.index!.count/3,0)
  assert.ok(triangles>0&&triangles<(tier==='low'?65000:150000),String(triangles))
  assert.ok(models.length<=13)
  const versions=models.map(m=>m.instanceMatrix.version)
  tick(.1)
  assert.deepEqual(models.map(m=>m.instanceMatrix.version),versions)
  for(const m of models){
    assert.ok(m.count<=m.instanceMatrix.count)
    for(const a of [m.instanceMatrix,...Object.values(m.geometry.attributes)])assert.ok(a.array.every(Number.isFinite))
    const {position,normal,finish}=m.geometry.attributes
    const idx=m.geometry.index!
    const a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3()
    for(let k=0;k<idx.count;k+=3){
      const i=idx.getX(k)
      if(finish.getX(i)!==Finish.Frosted)continue
      a.fromBufferAttribute(position,i)
      b.fromBufferAttribute(position,idx.getX(k+1)).sub(a)
      c.fromBufferAttribute(position,idx.getX(k+2)).sub(a)
      n.fromBufferAttribute(normal,i)
      assert.ok(b.cross(c).normalize().dot(n)>.95)
    }
  }
  ctx.camera.position.y=200
  tick(.2)
  assert.ok(models.every(m=>m.count===0&&!m.visible))
  ctx.camera.position.y=1.7
  tick(.3)
  assert.ok(models.some(m=>m.count>0&&m.visible))
  sys.dispose()
})
