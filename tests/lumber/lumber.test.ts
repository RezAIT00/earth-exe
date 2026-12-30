import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Vector3, type InstancedMesh } from 'three'
import type { SimEvent } from '../../src/core/types'
import { worldAt } from '../../src/systems/homes/contract'
import { makePart, types } from '../../src/systems/lumber/parts'
import { setup } from './fixture'
import createDebris from '../../src/systems/debris'
import fracture from '../../src/systems/fracture'

const reset:SimEvent={kind:'ui',action:'reset'}
const check=(a:number,b:number,eps=.0001)=>assert.ok(Math.abs(a-b)<eps,a+' vs '+b)

test('all joinery has real thickness, usable normals, material tags and correct metric dimensions',()=>{
  for(const low of [true,false]) {
    const tags=new Set<number>()
    for(const k of types){
      const g=makePart(k,low),v=g.attributes.position
      const {normal,stock}=g.attributes
      assert.equal(stock.count,v.count)
      for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite),k)
      const dims=g.boundingBox!.getSize(new Vector3())
      assert.ok(dims.y>.02)
      if(k==='door'){check(dims.z,2.07);check(dims.x,.938,.003)}
      if(k==='sash'){check(dims.z,1.56,.005);check(dims.x,1.114,.005)}
      if(k==='stud')assert.ok(dims.x>2.2&&dims.x<2.6)
      if(k==='porch'||k==='truss') assert.ok(dims.y>1&&dims.x>3.2)
      let vol=0
      const a=new Vector3(),b=new Vector3(),c=new Vector3()
      for(let i=0;i<v.count;i+=3){
        check(a.fromBufferAttribute(normal,i).length(),1)
        vol+=a.fromBufferAttribute(v,i).dot(b.fromBufferAttribute(v,i+1).cross(c.fromBufferAttribute(v,i+2)))/6
        tags.add(stock.getX(i)%16)
        assert.equal(stock.getX(i),stock.getX(i+2))
      }
      assert.ok(vol>0,k)
      g.dispose()
    }
    assert.deepEqual(tags,new Set(Array.from({length:13},(_,i)=>i)))
  }
})

test('only residential structural events trigger the system and garages omit house entrances',()=>{
  const elsewhere=setup('high','nyc')
  assert.equal(elsewhere.ctx.root.children.length,0)
  elsewhere.system.dispose()
  const a=setup()
  a.send(a.event('glass'))
  a.send({kind:'hit',hit:{x:0,y:1,z:6,energy:1,radius:23,seed:67,type:'collapse'}})
  a.h.b.landmark='library'
  a.send(a.event('break'))
  a.draw()
  for(const k of types) assert.equal(a.mesh(k).count,0)
  a.system.dispose()
  const b=setup('low','evanston',1,true)
  b.send(b.event('break'));b.settle();b.draw()
  assert.equal(b.mesh('door').count,0)
  assert.equal(b.mesh('porch').count,0)
  assert.ok(b.mesh('stud').count&&b.mesh('truss').count)
  b.system.dispose()
})

test('release uses captured transforms, original paint and heat and deterministic reset',()=>{
  const {frame,h,mesh,pos,send,advance,event,draw,matrix,system}=setup()
  const s=h.b.sections[0]
  s.matrix.makeRotationY(.43).setPosition(-12,2,3)
  s.heat=.82
  const [x,z]=worldAt(h,h.doorX,h.d*.5+.072)
  const at=new Vector3(x,h.foundation+1.035,z).applyMatrix4(s.matrix)
  frame.paused=true
  send(event('break'))
  draw()
  assert.equal(mesh('door').count,0)
  s.matrix.makeTranslation(48,5,14)
  s.heat=0
  frame.paused=false
  draw()
  assert.ok(pos('door').distanceTo(at)<1e-5)
  const {palette,distress}=mesh('door').geometry.attributes
  check(distress.getX(0),.82)
  assert.equal(palette.getZ(0),h.accent)
  assert.equal(palette.getX(0),h.paint)
  const before=matrix('door')
  frame.paused=true
  advance(22)
  assert.deepEqual(matrix('door'),before)
  send(reset)
  for(const k of [...types,'contact'])assert.equal(mesh(k).count,0)
  s.matrix.makeRotationY(.43).setPosition(-12,2,3);s.heat=.82
  frame.paused=false
  send(event('break'));draw()
  assert.deepEqual(matrix('door'),before)
  system.dispose()
})

test('doors bounce then seat on the lawn, shift to crater height, float on waves and resettle',()=>{
  const {ctx,h,mesh,pos,send,advance,event,draw,system,matrix}=setup()
  h.b.collapsed=true
  send(event('break'));draw()
  let rising=false,dy=0
  const prev=pos('door')
  for(let i=0;i<340;i++){
    advance(1)
    const now=pos('door')
    if(dy<0&&now.y>prev.y)rising=true
    dy=now.y-prev.y;prev.copy(now)
  }
  assert.ok(rising)
  assert.ok(pos('door').y>.18&&pos('door').y<.23)
  const stamp=mesh('door').instanceMatrix.version
  advance(90)
  assert.equal(mesh('door').instanceMatrix.version,stamp)
  ctx.groundDamage=(x,z)=>-1.02+.052*x-.03*z
  advance(16)
  const v=mesh('door').geometry.attributes.position,p=new Vector3()
  let gap=Infinity
  for(let j=0;j<v.count;j++){
    p.fromBufferAttribute(v,j).applyMatrix4(matrix('door'))
    gap=Math.min(gap,p.y-ctx.groundDamage(p.x,p.z)!)
  }
  check(gap,.002,.0001)
  const start=pos('door')
  ctx.waterHeight=()=>2.14
  advance(110)
  check(pos('door').y,2.14,.014)
  assert.ok(pos('door').x>start.x)
  check(mesh('door').geometry.attributes.distress.getW(0),1)
  ctx.waterHeight=()=>-1.8
  advance(110)
  assert.ok(pos('door').y<0)
  system.dispose()
})

test('settled frames track rotated sections, lose support and cull deterministically',()=>{
  const {ctx,send,event,h,mesh,pos,advance,system,draw}=setup()
  const s=h.b.sections[0]
  h.b.collapsed=true;s.phase='settled'
  s.matrix.makeRotationZ(-Math.PI*.5).premultiply(new Matrix4().makeScale(.85,.23,.6))
  s.matrix.setPosition(-12,1.37,8)
  send(event('settle'));draw()
  assert.ok(mesh('porch').count&&mesh('truss').count)
  const roof=pos('truss')
  assert.ok(roof.x>=-12&&roof.x<-12+.85*s.y1)
  check(roof.y,1.37+5*.23-.27-.012)
  ctx.camera.position.set(300,400,300)
  draw()
  for(const k of types)assert.equal(mesh(k).count,0)
  ctx.camera.position.set(.8,1.62,18)
  draw()
  assert.deepEqual(pos('truss'),roof)
  s.phase='falling'
  advance(2)
  assert.equal(mesh('truss').count+mesh('porch').count,0)
  system.dispose()
})

test('real solver, generic glass and house-specific piles coexist without double structural rubble',()=>{
  const {ctx,h,mesh,send,advance,system}=setup()
  const other=createDebris(ctx),solver=fracture(ctx),seen=new Set()
  ctx.hit=hit=>{const e:SimEvent={kind:'hit',hit};solver.onEvent!(e);other.onEvent!(e);send(e)}
  ctx.emit=e=>{seen.add(e.kind);send(e);other.onEvent!(e)}
  ctx.hit({x:0,y:1,z:6,radius:16,energy:2.65,seed:782,type:'collapse'})
  let glass=0
  const otherCount=(name:string)=>(ctx.root.getObjectByName('debris/'+name) as InstancedMesh).count
  for(let i=0;i<390;i++){
    solver.step!(1/60);other.step!(1/60)
    advance(1);other.update!(ctx.frame)
    glass=Math.max(glass,otherCount('pane'))
  }
  assert.ok(seen.has('break')&&seen.has('settle')&&h.b.collapsed)
  assert.ok(glass>0&&otherCount('chip')>0)
  assert.ok(mesh('truss').count&&mesh('door').count)
  for(const k of ['strata','cascade','apron','girder','wall','pile'])assert.equal(otherCount(k),0,k)
  solver.dispose();other.dispose();system.dispose()
})

test('event storm, seven draw ceiling, bounded triangle counts and disposal on both tiers',()=>{
  for(const tier of ['high','low'] as const){
    const {ctx,send,homes,mesh,advance,settle,event,group,system}=setup(tier,'evanston',60)
    for(let i=0;i<homes.length;i++)settle(i)
    const events=homes.map((_,i)=>[event('break',i),event('settle',i)]).flat()
    for(let j=0;j<15;j++){
      for(let i=0;i<12000;i++)send(events[i%events.length])
      advance(1)
    }
    assert.equal(group.children.length,7)
    let max=0,disposed=0
    for(const k of [...types,'contact']){
      const m=mesh(k),cap=m.instanceMatrix.count
      assert.ok(m.count>0&&m.count<=cap,k)
      max+=cap*(m.geometry.index?.count??m.geometry.attributes.position.count)/3
      assert.ok(m.instanceMatrix.array.every(Number.isFinite))
      m.addEventListener('dispose',()=>disposed++)
      m.geometry.addEventListener('dispose',()=>disposed++)
    }
    assert.ok(max<(tier==='low'?18000:110000),String(max))
    send(reset)
    for(const k of [...types,'contact'])assert.equal(mesh(k).count,0)
    system.dispose()
    assert.equal(disposed,14)
    assert.equal(ctx.root.children.length,0)
  }
})
