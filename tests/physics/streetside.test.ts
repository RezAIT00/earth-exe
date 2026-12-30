import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {InstancedMesh} from 'three'
import type {MapData,Hit} from '../../src/core/types'
import {prepareCity} from '../../src/core/city'
import {PropGrid} from '../../src/core/props'
import {fixture} from '../traffic/fixture'
import {Traffic} from '../../src/systems/traffic/simulation'
import marina from '../../src/systems/marina'
import {damageHull,moorings,impulse} from '../../src/systems/marina/berths'
import {waterfront} from '../../src/systems/marina/seawall'
import {homeSites,prepareHomes} from '../../src/systems/homes/layout'
import {localAt,worldAt,Finish as F} from '../../src/systems/homes/contract'
import {DetailKit} from '../../src/systems/homes/builder'

const strike=(x:number,z:number):Hit=>({x,z,type:'meteor',y:.13,radius:149,energy:2.3,seed:237})
const lake=JSON.parse(readFileSync('public/geo/evanston.json','utf8')) as MapData
prepareHomes(lake)
const city=prepareCity(lake),homes=homeSites(city)

test('residential walls and ridges are in the same frame as the destruction collider',()=>{
  assert.ok(homes.length>=1200)
  for(const h of homes){
    assert.equal(h.b.landmark,'residence')
    assert.equal(h.b.height,h.ridge)
    assert.ok(h.ridge>h.eave&&h.eave>h.foundation)
    assert.ok(Math.abs(h.b.sections[0].y1-(h.floors===1?h.ridge:h.foundation+h.floorHeight))<1e-6)
    assert.equal(h.b.sections.at(-1)?.y1,h.ridge)
    const [a,b]=localAt(h,...worldAt(h,3.2,h.d/2))
    assert.ok(Math.abs(a-3.2)<1e-5&&Math.abs(b-h.d/2)<1e-5)
    if(h.drive)assert.ok((h.drive>0?h.right:h.left)>=3.27)
  }
})

test('batched trim preserves sub-floor IDs, normalized colors and metric coordinates',()=>{
  const g=new DetailKit(),h=homes.find(a=>a.floors===2)!
  g.start(h)
  for(let i=0;i<3300;i++)g.box(0,.78,0,1.23,.406,.7,F.Paint,0xffffff)
  g.tube([1,h.eave,0],[1,h.ridge,0],.14,F.Metal,0x624d43,12,true,.091)
  const geo=g.build(),part=geo.getAttribute('partIndex'),n=part.count
  assert.equal(part.getX(0),h.b.sections[0].id)
  assert.equal(part.getX(n-1),h.b.sections.at(-1)!.id)
  assert.ok(geo.index?.array instanceof Uint32Array)
  assert.equal(geo.getAttribute('color').getX(1),1)
  assert.ok(Math.abs(geo.getAttribute('uv').getX(1)-.615)<.001)
  assert.equal(g.used,0)
  geo.dispose()
})

test('a prop spanning multiple cells disappears on the same tick as its owner',()=>{
  const g=new PropGrid()
  let fixed=true
  g.put(12,0,.5,2.2,4.9,1.4,()=>fixed)
  assert.ok(g.at(11,-2)[0].present()&&g.at(14,1)[0].present())
  fixed=false
  assert.ok(!g.at(12,.5)[0].present())
  assert.equal(g.at(340,0).length,0)
  g.clear();assert.equal(g.at(12,2).length,0)
})

test('parked cars remain stationary until struck and reappear with their collision on reset',()=>{
  const {ctx}=fixture('nyc')
  ctx.props=new PropGrid()
  const sim=new Traffic(ctx)
  const p=sim.cars.find(c=>c.parked)!
  assert.ok(p)
  const [x,y,z]=[p.x,p.y,p.z]
  const body=ctx.props.at(x,z).find(b=>b.x===x&&b.z===z)!
  for(let t=0;t<65;t++)sim.step(1/60)
  assert.deepEqual([p.x,p.y,p.z],[x,y,z])
  assert.equal(body.present(),true)
  sim.onEvent({kind:'hit',hit:strike(x,z)})
  sim.step(1/60)
  assert.ok(p.loose&&!p.parked&&p.y>y)
  assert.equal(body.present(),false)
  sim.onEvent({kind:'ui',action:'reset'})
  assert.ok(body.present())
  assert.deepEqual([sim.cars[p.id].x,sim.cars[p.id].z],[x,z])
})

test('mooring footprints and rail segments clear the land/water boundary',()=>{
  for(const id of ['nyc','sf','chicago']){
    const {ctx}=fixture(id),c=ctx.city
    const {boats}=moorings(c)
    assert.ok(boats.length>=10)
    for(const b of boats){
      const dx=Math.sin(b.yaw),dz=Math.cos(b.yaw)
      for(const v of [-8.9,8.9])for(const u of [-2.97,2.97]){
        assert.ok(c.waterAt(b.x+b.size*(v*dx+u*dz),b.z+b.size*(v*dz-u*dx)))
      }
    }
    assert.ok(waterfront(c).every(b=>Math.abs(b.x)<c.map.radius&&Math.abs(b.z)<c.map.radius))
  }
})

test('directional surge only tears loose boats in the path of the crest',()=>{
  const {ctx}=fixture('nyc'),b=moorings(ctx.city).boats[0]
  const front:Hit={...strike(b.x,b.z),dx:1,dz:0,type:'wave',energy:.45}
  assert.equal(impulse(b.x+90,b.z,front),0)
  damageHull(b,front,1.3);damageHull(b,front,1.5)
  assert.ok(b.breach>=0&&b.vx>0&&b.vz===0)
})

test('swamped moorings and railings reset without reloading the scene',()=>{
  const {ctx}=fixture('nyc')
  ctx.camera.position.set(-482,6,-343)
  ctx.props=new PropGrid()
  const quay=marina(ctx),root=ctx.root.getObjectByName('Harbor / moored vessels and seawalls')!
  const count=()=>root.children.reduce((n,m)=>n+(m as InstancedMesh).count,0)
  quay.update!(ctx.frame)
  const before=count()
  assert.ok(before>50)
  quay.onEvent!({kind:'hit',hit:strike(-480,-351)})
  ctx.frame.time=13;quay.update!(ctx.frame)
  assert.ok(count()<before)
  quay.onEvent!({kind:'ui',action:'reset'})
  ctx.frame.time=0;quay.update!(ctx.frame)
  assert.equal(count(),before)
  quay.dispose()
  assert.equal(root.parent,null)
})
