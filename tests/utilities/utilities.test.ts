import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { prepareCity } from '../../src/core/city'
import { PropGrid } from '../../src/core/props'
import type { Context, Frame, MapData, SimEvent } from '../../src/core/types'
import { prepareHomes } from '../../src/systems/homes/layout'
import { layout } from '../../src/systems/streets/layout'
import { catenary } from '../../src/systems/utilities/conductors'
import { offset, routes, type Pole } from '../../src/systems/utilities/layout'
import create from '../../src/systems/utilities'

const map:MapData=JSON.parse(readFileSync('public/geo/evanston.json','utf8'))
prepareHomes(map)
const city=prepareCity(map)
const sites=layout(city)
const {poles,wires}=routes(city,sites)

function setup(mobile=false) {
  const root=new T.Group(),camera=new T.PerspectiveCamera(),props=new PropGrid()
  const streets=new T.Group()
  streets.name='streets'
  streets.userData.sites=sites
  root.add(streets)
  const frame={daylight:1,time:2,paused:false,reducedMotion:false} as Frame
  const ctx={root,city,camera,props,mobile,tier:mobile?'low':'high',frame,canvas:{height:600},
    hit(){assert.fail('a decorative utility must not cause hits')}} as unknown as Context
  const system=create(ctx)
  const layer=root.getObjectByName('utilities')!
  const [base,detail,lines,flash]=layer.children as [
    T.InstancedMesh,T.InstancedMesh,T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>,T.Points]
  function draw(time=frame.time) {
    frame.time=time
    system.update!(frame)
  }
  function focus(p:Pole) {
    camera.position.set(p.x,2,p.z)
    draw()
  }
  function strike(p:Pole) {
    system.onEvent!({kind:'hit',hit:{x:p.x-.2,z:p.z,y:1,type:'lightning',radius:3,energy:1.23,seed:109}})
    draw()
  }
  function reset() {
    system.onEvent!({kind:'ui',action:'reset'})
    draw(0)
  }
  return {root,props,system,frame,camera,base,detail,lines,flash,draw,focus,strike,reset}
}

test('Evanston poles have connected spans, clear approaches and unique house drops',()=>{
  assert.ok(poles.length>150 && poles.length<1200)
  assert.ok(poles.some(p=>p.alley) && poles.some(p=>!p.alley))
  for(const kind of ['transformer','pendant','line'])assert.ok(poles.some(p=>p.fitting===kind))
  assert.ok(wires.some(w=>w.tension===0))
  const fed=new Set<number>(),connected=new Set<Pole>()
  for(const w of wires) {
    assert.ok(w.from)
    const [x,z]=offset(w.from,w.pin[0],w.pin[2])
    const [u,v]=w.to?offset(w.to,w.end[0],w.end[2]):[w.end[0],w.end[2]]
    if(w.to) {
      connected.add(w.from);connected.add(w.to)
      assert.ok(Math.hypot(u-x,v-z)<59)
    }
    if(w.house) {
      assert.equal(fed.has(w.house.b.id),false)
      assert.equal(w.house.garage,false)
      fed.add(w.house.b.id)
    }
    // Independent scan of every installed cable against the physical city.
    for(let i=0;i<=60;i++)assert.equal(city.at(x+(u-x)*i/60,z+(v-z)*i/60,1),undefined)
  }
  assert.equal(connected.size,poles.length)
  assert.ok(fed.size>20)
  const lamps=sites.filter(s=>s.kind==='lamp'||s.kind==='signal')
  for(const p of poles) {
    assert.ok(!city.waterAt(p.x,p.z))
    assert.ok(!lamps.some(s=>Math.hypot(p.x-s.x,p.z-s.z)<3.84))
  }
})

test('reserve the same curb space for existing trees and physical props',()=>{
  const props=new PropGrid()
  const tree=poles[23],fence=poles[42]
  props.put(fence.x,fence.z,.4,4,.12,1.2,()=>true)
  const rerouted=routes(city,sites,props,[tree])
  assert.ok(!rerouted.poles.some(p=>Math.hypot(p.x-tree.x,p.z-tree.z)<2.7))
  assert.ok(!rerouted.poles.some(p=>Math.hypot(p.x-fence.x,p.z-fence.z)<.54))
})

test('catenaries meet both attachments, including unequal heights and loose ends',()=>{
  for(const [d,dy,tension] of [[39,0,243],[11,-3,90],[34,-8.4,41],[25,6.7,31],[.1,-7,99]]) {
    const a=tension,k=d/(2*a),beta=catenary(d,dy,a)
    const curve=(t:number)=>2*a*Math.sinh(t*k)*Math.sinh((t-1)*k+beta)
    assert.equal(Math.abs(curve(0)),0)
    assert.ok(Math.abs(curve(1)-dy)<1e-8)
    assert.ok(curve(.5)<dy*.5)
    for(const t of [.1,.4,.75]) {
      const exact=a*(Math.cosh((2*t-1)*k+beta)-Math.cosh(beta-k))
      assert.ok(Math.abs(curve(t)-exact)<1e-8)
    }
  }
  assert.equal(catenary(1,7,0),0)
})

test('lighting and shadow batches stay bounded and damage follows simulation time on both tiers',()=>{
  const p=poles.find(s=>s.fitting==='transformer' && s.street==='Hamilton Street')??poles[1]
  for(const mobile of [false,true]) {
    const g=setup(mobile)
    g.focus(p)
    assert.ok(g.base.count>0 && g.base.count<=(mobile?105:220))
    assert.ok(g.detail.count>0 && g.detail.count<=(mobile?14:30))
    assert.ok(g.lines.geometry.instanceCount>0 && g.lines.geometry.instanceCount<=(mobile?520:1060))
    const body=g.props.at(p.x,p.z).find(b=>b.x===p.x && b.z===p.z)!
    const rest=g.base.instanceMatrix.array.slice(0,16)
    const curve=g.lines.geometry.getAttribute('curve') as T.InstancedBufferAttribute
    const version=curve.version
    g.draw(4)
    assert.equal(curve.version,version,'idle wires must not reupload')
    assert.ok(body.present())
    g.strike(p)
    assert.ok(g.flash.visible && !body.present())
    g.draw(4.31)
    const pose=g.base.instanceMatrix.array.slice(0,16)
    assert.notDeepEqual(pose,rest)
    g.frame.paused=true
    g.frame.realTime=123
    g.draw()
    assert.deepEqual(g.base.instanceMatrix.array.slice(0,16),pose)
    g.frame.paused=false
    g.draw(8)
    assert.ok(!g.flash.visible)
    assert.ok(g.base.instanceMatrix.array[5]<.32)
    assert.ok(curve.array.some((n,i)=>i%4===0 && n>0 && n<61))
    g.reset()
    assert.ok(body.present())
    assert.deepEqual(g.base.instanceMatrix.array.slice(0,16),rest)
    g.frame.reducedMotion=true
    g.strike(p)
    assert.ok(!g.flash.visible)
    g.camera.position.y=950
    g.draw()
    assert.ok(!g.lines.visible && !g.base.visible && !g.detail.visible)
    g.reset()
    g.system.dispose()
    assert.equal(g.root.getObjectByName('utilities'),undefined)
    assert.ok(!body.present())
  }
})

test('breaking a home disconnects its service without moving the upstream pole',()=>{
  const g=setup()
  const w=wires.find(s=>s.house)!
  g.focus(w.from)
  const terminal=g.lines.geometry.getAttribute('terminal')
  const read=()=>terminal.array.slice(0,g.lines.geometry.instanceCount*4)
  const before=read()
  const b=w.house!.b
  g.system.onEvent!({kind:'break',b,s:b.sections[0],x:b.x,y:0,z:b.z,force:1,seed:3} as SimEvent)
  g.draw(5)
  assert.notDeepEqual(read(),before)
  assert.ok(g.base.instanceMatrix.array[5]>.95)
  g.reset()
  assert.deepEqual(read(),before)
  g.system.dispose()
})

test('camera streaming always updates both attachments and disposes shared resources once',()=>{
  const g=setup()
  const geo=g.lines.geometry
  const start=geo.getAttribute('post'),end=geo.getAttribute('terminal')
  for(let i=0;i<poles.length;i+=21) {
    g.focus(poles[i])
    for(let k=0;k<geo.instanceCount;k++) {
      const distance=Math.hypot(end.getX(k)-start.getX(k),end.getZ(k)-start.getZ(k))
      assert.ok(distance>.001 && distance<59,'no cable may be drawn to a stale origin')
    }
  }
  const material=g.base.material as T.MeshStandardMaterial
  assert.equal(g.detail.material,material)
  const resources=[g.base.geometry,g.detail.geometry,geo,g.flash.geometry,
    g.base.customDepthMaterial!,material,material.map!,material.normalMap!,g.lines.material]
  let disposed=0
  for(const item of resources)item.addEventListener('dispose',()=>disposed++)
  g.system.dispose()
  assert.equal(disposed,resources.length)
})

test('does not register geometry or collisions in other cities',()=>{
  const city={map:{id:'nyc'}}
  const root=new T.Group()
  const system=create({city,root} as unknown as Context)
  assert.equal(root.children.length,0)
  assert.equal(system.onEvent,undefined)
  system.dispose()
})
