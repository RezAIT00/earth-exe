import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import type {SimEvent} from '../../src/core/types'
import {model} from '../../src/systems/debris/models'
import {slopeLimit} from '../../src/systems/debris/cover'
import {Air,Body,integrate,Pavement,supportPoints} from '../../src/systems/debris/physics'
import {setup} from './fixture'

const meteor:SimEvent={kind:'hit',hit:{x:0,y:0,z:0,seed:723,radius:110,energy:1.2,type:'meteor'}}

test('loose fragments land in dry basins below sea level and on sloped crater rims',()=>{
  const {ctx,system}=setup()
  const ground=new Pavement(ctx.city,ctx), air=new Air(ctx)
  const g=model('wall',false), points=supportPoints(g)
  ctx.frame.wind.setScalar(0)
  air.read(ctx.frame)
  for(const surface of [()=>-1.04,(x:number,z:number)=>3.66-.36*x+.42*z]) {
    ctx.groundDamage=surface
    const b=new Body()
    b.size.set(3.1,1.97,.32)
    b.p.set(0,17,1.2)
    b.radius=3.8
    b.keep=true
    b.spin.set(1,-3,5)
    let state
    for(let tick=0;tick<450;tick++) {
      state=integrate(b,1/60,air,ground,points,false)
      if(state!=='moving') break
    }
    assert.equal(state,'park')
    assert.equal(b.ground,surface(b.p.x,b.p.z))
    const n=ground.normal(b.p.x,b.p.z,b.size.x,new Vector3())
    const origin=new Vector3(b.p.x,b.ground,b.p.z)
    let clearance=Infinity
    for(let i=0;i<points.length;i+=3) {
      const p=new Vector3().fromArray(points,i).multiply(b.size).applyQuaternion(b.rotation).add(b.p)
      clearance=Math.min(clearance,p.sub(origin).dot(n))
    }
    assert.ok(Math.abs(clearance-.001)<1e-5,String(clearance))
  }
  g.dispose()
  system.dispose()
})

test('new impacts move the supporting fill, loose debris and contact masks together',()=>{
  for (const tier of ['high','low'] as const) {
    const {ctx,b,s,send,draw,mesh,pos,matrix,event,system}=setup(tier)
    b.collapsed=true
    s.phase='settled'
    s.matrix.makeTranslation(0,.12-s.y0,0)
    send(event('settle'))
    draw()
    assert.ok(mesh('pile').count && mesh('apron').count)
    const extra=mesh('contact').count-mesh('pile').count
    assert.ok(extra>0 && extra<=slopeLimit(tier==='low'))
    for(const surface of [()=>-1.04,(x:number,z:number)=>3.66-.13*x+.12*z,()=>0]) {
      ctx.groundDamage=surface
      send(meteor)
      draw()
      for(const [kind,bias] of [['contact',.004],['pile',0],['apron',-.08]] as const) {
        assert.ok(mesh(kind).count)
        for(let i=0;i<mesh(kind).count;i++){
          const p=pos(kind,i)
          assert.ok(Math.abs(p.y-surface(p.x,p.z)-bias)<.00001,kind)
        }
      }
      const mask=new Vector3().setFromMatrixColumn(matrix('contact'),2).normalize()
      const axis=new Vector3().setFromMatrixColumn(matrix('pile'),1).normalize()
      assert.ok(mask.distanceTo(axis)<.00001)
      assert.ok(Math.abs(axis.x-(surface(0,0)-surface(1,0))*axis.y)<.00001)
    }
    system.dispose()
  }
})

test('near-camera details return at the same anchors and follow subsequent support loss',()=>{
  for(const tier of ['high','low'] as const) {
    const {ctx,b,s,draw,send,event,mesh,matrix,system,advance}=setup(tier)
    b.collapsed=true
    s.phase='settled'
    s.matrix.makeTranslation(0,.12-s.y0,0)
    const details=['salvage-0','salvage-1','salvage-2','salvage-3','cascade']
    const snapshot=()=>details.map(k=>Array.from({length:mesh(k).count},(_,i)=>matrix(k,i).elements))
    const near=()=>{
      ctx.camera.position.set(2,8,32)
      ctx.camera.lookAt(0,6,0)
      draw()
    }
    send(event('settle'))
    near()
    const first=snapshot()
    assert.ok(first.slice(0,4).some(a=>a.length>0) && mesh('cascade').count)
    const revision=mesh('strata').instanceMatrix.version
    near()
    assert.equal(mesh('strata').instanceMatrix.version,revision)
    ctx.camera.position.set(0,340,400)
    ctx.camera.lookAt(0,0,0)
    draw()
    assert.ok(mesh('strata').count && mesh('apron').count)
    assert.ok(details.every(k=>mesh(k).count===0))
    near()
    assert.deepEqual(snapshot(),first)
    s.phase='falling'
    advance(16)
    for(const k of ['strata','apron',...details]) assert.equal(mesh(k).count,0,k)
    s.phase='settled'
    send(event('settle'))
    draw()
    assert.deepEqual(snapshot(),first)
    send(event('break'))
    draw()
    for(const k of ['strata','apron',...details]) assert.equal(mesh(k).count,0,k)
    system.dispose()
  }
})
