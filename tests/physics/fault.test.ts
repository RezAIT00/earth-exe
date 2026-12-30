import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Ray,Vector3} from 'three'
import {makeFault} from '../../src/systems/scars/fault'
import {rng} from '../../src/core/math'

const dry={city:{waterAt:()=>false},tier:'high' as const}
const d={ox:-27,oz:16,seed:4591,radius:670,dx:.6,dz:-.8,strength:1.38}
const down=(x:number,z:number)=>new Ray(new Vector3(x,25,z),new Vector3(0,-1,0))

test('fault branches never join the end of the preceding fork or an unrelated slab',()=>{
  for (const tier of ['low','high'] as const)for(const seed of [3,44,d.seed]){
    const f=makeFault({...dry,tier},{...d,seed},10)
    const v=f.geometry.getAttribute('position'),idx=f.geometry.index!
    assert.ok(idx.count>10000&&idx.count<180000)
    let longest=0
    for(let j=0;j<idx.count;j++) {
      const a=idx.getX(j),b=idx.getX(j%3===2?j-2:j+1)
      longest=Math.max(longest,Math.hypot(v.getX(a)-v.getX(b),v.getZ(a)-v.getZ(b)))
    }
    assert.ok(longest<16,'stretched triangle of '+longest.toFixed(1)+'m')
    f.geometry.dispose()
  }
})

test('moving fault supports, buried slabs, and downward picks agree during and after passage',()=>{
  const f=makeFault(dry,d,10),random=rng(713)
  let early=0,last=0,after=0
  for(const time of [10,10.25,10.92,15]){
    for(let i=0;i<480;i++) {
      const along=350*(random()-.5),side=15*(random()-.5)
      const x=d.ox+d.dx*along+d.dz*side,z=d.oz+d.dz*along-d.dx*side
      const h=f.surface(x,z,time),t=f.intercept(down(x,z),100,time)
      if(h===undefined){assert.equal(t,undefined);continue}
      assert.ok(t!==undefined&&Math.abs(25-t-h)<.0002)
      assert.ok(h>.16&&h<6)
      if(time===10)assert.fail('uplift before trigger')
      if(time===10.25)early++
      if(time===10.92)last++
      if(time===15)after++
    }
  }
  assert.ok(early>0&&last>early&&after>=last-45)
  assert.equal(f.intercept(down(4500,6250),100,13),undefined)
  assert.equal(f.intercept(down(d.ox,d.oz),5,13),undefined)
  f.geometry.dispose()
})

test('earthquake breaks skip open water and continue on the far bank without a bridge',()=>{
  const waterAt=(x:number)=>Math.abs(x)<21
  const site={...dry,city:{waterAt}}
  const f=makeFault(site,{...d,dx:1,dz:0,ox:0,oz:0},0)
  assert.ok(f.vents.some(v=>v.x>30)&&f.vents.some(v=>v.x<-30))
  assert.ok(f.vents.every(v=>!waterAt(v.x)))
  for(let z=-80;z<=80;z+=2)for(const x of [-18,-4,0,7,18]){
    assert.equal(f.surface(x,z,9),undefined)
    assert.equal(f.intercept(down(x,z),300,9),undefined)
  }
  const sea=makeFault({...dry,city:{waterAt:()=>true}},d,0)
  assert.equal(sea.geometry.index!.count,0)
  assert.equal(sea.vents.length,0)
  assert.equal(sea.surface(0,0,3),undefined)
  assert.equal(sea.intercept(down(0,0),500,3),undefined)
  f.geometry.dispose();sea.geometry.dispose()
})

test('raised ground masks the buried part of a fault and rejects invalid directions',()=>{
  const f=makeFault({...dry,soilHeight:()=>9},d,10)
  const sample=new Vector3(d.ox,21,d.oz)
  assert.equal(f.intercept(new Ray(sample,new Vector3()),Infinity,13),undefined)
  assert.equal(f.intercept(new Ray(sample,new Vector3(NaN,0,0)),100,13),undefined)
  let raised=0
  for(const t of [10.1,10.27,10.78,15])for(let dx=-15;dx<=15;dx++)for(let dz=-15;dz<=15;dz+=2){
    const y=f.surface(d.ox+dx,d.oz+dz,t)
    const pick=f.intercept(down(d.ox+dx,d.oz+dz),100,t)
    if(y===undefined)assert.equal(pick,undefined)
    else {assert.ok(y>9&&Math.abs(25-pick!-y)<.0001);raised++}
  }
  assert.ok(raised>120)
  f.geometry.dispose()
})

test('fault dust advances away from the epicentre, pauses cleanly and repeats across frame rates',()=>{
  function read(fps:number) {
    const f=makeFault(dry,d,4)
    const vents:number[]=[]
    for(let i=0;i<8*fps;i++) {
      const time=i/fps
      f.vent(time,v=>{
        assert.ok(v.at<=time)
        if(time<4.4)assert.ok(Math.hypot(v.x-d.ox,v.z-d.oz)<112)
        vents.push(v.seed)
      })
      f.vent(time,()=>assert.fail('duplicate emission on a pause'))
    }
    assert.equal(vents.length,f.vents.length)
    assert.ok(vents.length>80&&vents.length<380)
    f.geometry.dispose()
    return vents
  }
  assert.deepEqual(read(19),read(60))
})
