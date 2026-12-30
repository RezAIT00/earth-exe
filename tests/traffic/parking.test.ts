import {strict as assert} from 'node:assert'
import {test} from 'node:test'
import type {InstancedMesh} from 'three'
import {contains,prepareCity} from '../../src/core/city'
import {PropGrid} from '../../src/core/props'
import type {XZ} from '../../src/core/types'
import {localAt} from '../../src/systems/homes/contract'
import {homeSites,prepareHomes} from '../../src/systems/homes/layout'
import {layout} from '../../src/systems/streets/layout'
import create from '../../src/systems/traffic'
import {buildLanes} from '../../src/systems/traffic/network'
import {parking,type Berth} from '../../src/systems/traffic/parking'
import {Traffic,fleet} from '../../src/systems/traffic/simulation'
import {fixture} from './fixture'

function evanston(){
  const {ctx}=fixture('evanston')
  const map=ctx.city.map
  prepareHomes(map)
  ctx.city=prepareCity(map)
  return ctx
}

// Independent polygon check, including the side mirrors and bumper trim.
function footprint(c:Berth):XZ[]{
  const {w,l}=fleet[c.model]
  return [[1,1],[-1,1],[-1,-1],[1,-1]].map(([i,j])=>{
    const u=i*(w*.5+.18),v=j*(l*.5+.08)
    return [c.x+u*c.dz+v*c.dx,c.z-u*c.dx+v*c.dz]
  })
}
const side=(a:XZ,b:XZ,p:XZ)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])
function overlap(a:XZ[],b:XZ[]){
  if(a.some(([x,z])=>contains(x,z,b))||b.some(([x,z])=>contains(x,z,a)))return true
  for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){
    const p=a[i],q=a[(i+1)%a.length],s=b[j],t=b[(j+1)%b.length]
    if(side(p,q,s)*side(p,q,t)<0 && side(s,t,p)*side(s,t,q)<0)return true
  }
  return false
}

test('Evanston cars fit rotated driveways and clear buildings, tree trunks and one another',()=>{
  const {city}=evanston(),lanes=buildLanes(city)
  const drives=homeSites(city).filter(h=>h.drive)
  const trees=layout(city).filter(t=>t.kind==='tree')
  const props=new PropGrid()
  for(const t of trees)props.put(t.x,t.z,t.yaw,.39*t.width,.39*t.width,4,()=>true)
  const lots=parking(city,lanes,props),boxes=lots.map(footprint)
  const elevated=lots.filter(c=>c.surface!==undefined)
  assert.ok(elevated.length>drives.length*.4 && elevated.length<drives.length)
  assert.ok(lots.some(b=>b.surface===undefined))
  assert.deepEqual(new Set(elevated.map(b=>b.model)),new Set(['suv','compact','sedan']))
  let outward=0
  for(const [i,lot] of lots.entries()){
    assert.ok(lanes.includes(lot.lane) && !lot.lane.bridge && lot.s>=0 && lot.s<=lot.lane.length)
    const p=boxes[i]
    for(const [x,z] of p)assert.ok(!city.waterAt(x,z))
    for(const b of city.nearby(lot.x,lot.z,4))assert.ok(!overlap(p,b.outline),'building '+b.id)
    for(let j=0;j<i;j++) {
      const other=lots[j]
      if((other.x-lot.x)**2+(other.z-lot.z)**2<36)assert.ok(!overlap(p,boxes[j]),'cars '+i+' and '+j)
    }
    for(const t of trees){
      const x=t.x-lot.x,z=t.z-lot.z
      if(x*x+z*z>16)continue
      const width=Math.max(0,Math.abs(x*lot.dz-z*lot.dx)-fleet[lot.model].w*.5-.18)
      const length=Math.max(0,Math.abs(x*lot.dx+z*lot.dz)-fleet[lot.model].l*.5-.08)
      assert.ok(Math.hypot(width,length)>.20*t.width,'trunk at '+[t.x,t.z])
    }
    if(lot.surface===undefined)continue
    assert.equal(lot.surface,.18)
    const h=drives.find(h=>p.every(([x,z])=>{
      const [u,v]=localAt(h,x,z)
      return Math.abs(u-h.drive*(h.w*.5+1.64))<1.44 && v> -h.d*.26 && v<h.d*.5+h.front-2.54
    }))
    assert.ok(h,'off driveway at '+[lot.x,lot.z])
    const alignment=lot.dx*Math.sin(h.yaw)+lot.dz*Math.cos(h.yaw)
    assert.ok(Math.abs(alignment)>.999)
    if(alignment>0)outward++
  }
  assert.ok(outward>elevated.length*.15 && outward<elevated.length*.55)
  // Simulate a previously unregistered trunk in an occupied driveway.
  const target=elevated[0]
  props.put(target.x,target.z,0,.42,.42,4,()=>true)
  assert.ok(!parking(city,lanes,props).some(b=>Math.hypot(b.x-target.x,b.z-target.z)<2))
})

test('shared parking pool keeps driveway height and contact through pause, blast and reset',()=>{
  const ctx=evanston()
  for(const tier of ['high','low'] as const){
    ctx.tier=tier
    ctx.mobile=tier==='low'
    const sim=new Traffic(ctx)
    const parked=sim.cars.filter(c=>c.parked)
    const drives=parked.filter(c=>c.y-c.size.h*.5>.16)
    assert.ok(parked.length<=(ctx.mobile?156:515) && drives.length>parked.length*.5)
    const c=drives[0],{id,x,y,z,yaw}=c
    assert.ok(Math.abs(y-c.size.h*.5-.18)<1e-6)
    ctx.camera.position.set(x+4,y+1,z+4)
    ctx.camera.lookAt(x,y,z)
    ctx.frame.mode='street'
    const system=create(ctx)
    const group=ctx.root.getObjectByName('Moving traffic')!
    const pads=group.getObjectByName('Traffic contact') as InstancedMesh
    let slot=-1
    const support=()=>{
      const m=pads.instanceMatrix.array
      for(let i=0;i<pads.count;i++){
        if(Math.hypot(m[i*16+12]-x,m[i*16+14]-z)<.01){
          slot=i
          return m[i*16+13]
        }
      }
      return NaN
    }
    assert.ok(Math.abs(support()-.191)<1e-5)
    // Streaming can replace the stock close mesh without re-creating traffic.
    const batch=group.getObjectByName('Traffic '+c.model+' LOD 0') as InstancedMesh
    const stock=batch.geometry
    const substitute=batch.geometry=stock.clone()
    const axle=substitute.getAttribute('axle')
    for(let i=0;i<axle.count;i++)if(axle.getX(i)<0)axle.setY(i,(axle.getY(i)<0?-.28:.32)*c.size.l)
    system.update!(ctx.frame)
    const marks=pads.geometry.getAttribute('patches')
    assert.ok(Math.abs(marks.getX(slot)-.28)<1e-6 && Math.abs(marks.getY(slot)-.32)<1e-6)
    batch.geometry=stock
    substitute.dispose()
    sim.step(0)
    for(let i=0;i<100;i++)sim.step(1/60)
    assert.deepEqual([c.x,c.y,c.z,c.yaw],[x,y,z,yaw])
    const impact={kind:'hit',hit:{x,y,z,energy:1.6,type:'meteor',radius:4,seed:4}} as const
    sim.onEvent(impact)
    system.onEvent!(impact)
    system.update!(ctx.frame)
    assert.ok(c.loose && !c.parked && c.vy>0)
    assert.ok(Math.abs(support()-.043)<1e-5)
    sim.onEvent({kind:'ui',action:'reset'})
    system.onEvent!({kind:'ui',action:'reset'})
    system.update!(ctx.frame)
    const copy=sim.cars[id]
    assert.deepEqual([copy.x,copy.y,copy.z,copy.yaw,copy.parked],[x,y,z,yaw,true])
    assert.ok(Math.abs(support()-.191)<1e-5)
    system.dispose()
  }
})
