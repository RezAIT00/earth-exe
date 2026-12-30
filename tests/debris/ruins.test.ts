import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Ray, Vector3 } from 'three'
import { Aggregate, Fines, Steel, Window } from '../../src/systems/debris/finish'
import { setup } from './fixture'

test('street rays see both structural members and gaps through the crushed storey',()=>{
  const ray=new Ray(new Vector3(),new Vector3(0,0,-1))
  const a=new Vector3(), b=new Vector3(), c=new Vector3(), hit=new Vector3()
  for(const tier of ['high','low'] as const){
    const {mesh,system}=setup(tier)
    for(const layer of ['strata','apron','cascade']){
      const batch=mesh(layer)
      assert.ok(batch.castShadow&&batch.receiveShadow,layer)
      const g=batch.geometry, {position:p,salvage,lip}=g.attributes
      const materials=new Set(salvage.array)
      assert.ok(materials.has(Aggregate)&&materials.has(Steel))
      if(layer==='cascade')assert.ok(materials.has(Window)&&materials.has(Fines))
      assert.ok(lip.array.includes(0))
      g.computeBoundingBox()
      const span=g.boundingBox!.getSize(new Vector3())
      assert.ok(span.x<11&&span.z<8&&span.y<5,layer)
      let clear=0
      for(let ix=0;ix<16;ix++)for(let iy=0;iy<8;iy++){
        ray.origin.set((ix-7.5)*.4,.7+iy*.38,8)
        let blocked=false
        for(let i=0;i<p.count;i+=3){
          a.fromBufferAttribute(p,i)
          b.fromBufferAttribute(p,i+1)
          c.fromBufferAttribute(p,i+2)
          if(ray.intersectTriangle(a,b,c,false,hit)){blocked=true;break}
        }
        if(!blocked)clear++
      }
      assert.ok(clear>24&&clear<102,layer+' clear rays '+clear+'/128')
    }
    system.dispose()
  }
})

test('stacked floors share one exposed layer and reveal the original when the top breaks',()=>{
  for(const tier of ['low','high'] as const){
    const {b,s,mesh,event,send,draw,pos,system}=setup(tier)
    b.collapsed=true
    const lower=b.sections[0]
    lower.phase=s.phase='settled'
    lower.matrix.makeScale(1,.21,1).setPosition(0,.12,0)
    s.matrix.makeScale(1,.21,1).setPosition(0,1.42-.21*s.y0,0)
    const landing=event('settle')
    assert.equal(landing.kind,'settle')
    send({...landing,s:lower})
    draw()
    const strata=mesh('strata')
    const foot=mesh('apron').count
    const points=()=>Array.from({length:strata.count},(_,i)=>pos('strata',i))
    const first=points()
    assert.ok(foot>1&&first.length>1)
    const weights=strata.morphTexture!.image
    assert.equal(weights.height,strata.instanceMatrix.count)
    const data=weights.data
    assert.ok(data)
    const folds=Array.from({length:first.length},(_,i)=>data[i*2+1])
    assert.ok(Math.max(...folds)-Math.min(...folds)>.5)
    for(let i=0;i<4;i++){
      send(event('settle'))
      draw()
      assert.equal(strata.count,first.length)
      assert.equal(mesh('apron').count,foot)
      for(const p of points())assert.ok(first.some(a=>Math.abs(a.x-p.x)<1e-5&&
        Math.abs(a.z-p.z)<1e-5&&p.y>a.y+1))
    }
    send(event('break'))
    draw()
    assert.deepEqual(points(),first)
    system.dispose()
    assert.equal(strata.morphTexture,null)
  }
})

test('every intermediate deck pose keeps its finite normals and conservative bounds',()=>{
  const a=new Vector3(), b=new Vector3(), c=new Vector3(), target=new Vector3()
  for(const tier of ['high','low'] as const){
    const {mesh,system}=setup(tier)
    const g=mesh('strata').geometry
    const {position,normal}=g.attributes
    const alt=g.morphAttributes.position![0], n=g.morphAttributes.normal![0]
    const s=g.boundingSphere!
    assert.equal(alt.count,position.count)
    for(const t of [0,.25,.5,.75,1]){
      const vertex=(v:Vector3,i:number)=>{
        v.fromBufferAttribute(position,i).lerp(target.fromBufferAttribute(alt,i),t)
        assert.ok(v.distanceTo(s.center)<=s.radius+.00001)
      }
      for(let i=0;i<position.count;i+=3){
        a.fromBufferAttribute(normal,i).lerp(target.fromBufferAttribute(n,i),t)
        assert.ok(a.lengthSq()>.001)
        vertex(a,i)
        vertex(b,i+1)
        vertex(c,i+2)
        assert.ok(b.sub(a).cross(c.sub(a)).lengthSq()>1e-12)
      }
    }
    system.dispose()
  }
})

test('the low-tier cache retains early streets when one late collapse fills the ring',()=>{
  const {b,s,mesh,event,send,draw,pos,system}=setup('low')
  b.collapsed=true
  const first=b.sections[0]
  first.phase=s.phase='settled'
  const landing=event('settle')
  assert.equal(landing.kind,'settle')
  first.matrix.makeScale(1,.21,1).setPosition(0,.12,0)
  send({...landing,s:first})
  draw()
  s.matrix.makeScale(1,.21,1).setPosition(53,.12-.21*s.y0,0)
  for(let i=0;i<220;i++){
    send({...landing,x:53,seed:i+90})
    draw()
  }
  const positions=()=>Array.from({length:mesh('strata').count},(_,i)=>pos('strata',i).x)
  assert.ok(positions().some(x=>x>38))
  assert.ok(positions().some(x=>x<14))
  send({...landing,kind:'break',s:first})
  draw()
  assert.ok(positions().every(x=>x>38))
  system.dispose()
})
