import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Ray,Vector3} from 'three'
import type {City,Disaster} from '../../src/core/types'
import {Landforms} from '../../src/systems/scars/landforms'
import {Terrain} from '../../src/systems/flood/terrain'
import {bed,opening} from '../../src/systems/powers/sinkhole/pulse'
import {moundAt} from '../../src/systems/powers/volcano/pulse'

const below=(x:number,z:number)=>new Ray(new Vector3(x,310,z),new Vector3(0,-1,0))
const terrain=()=>new Landforms({waterAt:(x,z)=>z>500})
function start(land:Landforms,x=0,z=0,radius=75,type:'sinkhole'|'volcano'='sinkhole'){
  const d:Disaster={x,y:0,z,dx:1,dz:0,id:x+17,age:8,duration:type==='sinkhole'?10:19,
    seed:13496,type,radius,strength:1,ox:x,oz:z}
  land.onEvent({kind:'start',disaster:d})
  land.update()
  return d
}

test('crater, street selection and visible aperture open on one clock',()=>{
  const land=terrain(),h=start(land,7,19)
  const u=land.uniforms
  for(h.age=0;h.age<=7;h.age+=.08){
    land.update()
    const r=opening(h)
    assert.equal(u.pitRings.value[0].z,r*r)
    for(let d=0;d<80;d+=4){
      const x=h.x+d
      const y=land.height(x,h.z)
      const t=land.intercept(below(x,h.z),1000)
      if(d>=r){assert.equal(y,undefined);assert.equal(t,undefined)}
      else{
        assert.equal(y,bed(r,d))
        assert.ok(t!==undefined&&Math.abs((310-t)-y)<.0001)
      }
    }
  }
  assert.equal(land.intercept(below(h.x,h.z),100),undefined)
  assert.equal(land.intercept(new Ray(new Vector3(0,10,0),new Vector3()),Infinity),undefined)
  assert.ok(Number.isFinite(land.intercept(below(h.x,h.z),Infinity)))
  assert.equal(land.height(300,300,16),16)
  land.onEvent({kind:'ui',action:'reset'})
  assert.equal(u.pitCount.value,0)
  assert.equal(land.height(7,19),undefined)
})

test('ground picks continue through intersecting cliffs and stop on the exposed face',()=>{
  for(const xs of [[140,70,0],[0,70,140],[70,140,0]]){
    const land=terrain()
    for(const x of xs)start(land,x,0,60)
    const ray=new Ray(new Vector3(-10,2,0),new Vector3(1,-.08,0).normalize())
    const t=land.intercept(ray,1000)
    assert.ok(t!==undefined&&Math.abs(t*ray.direction.x-210)<.001)
    const inside=new Ray(new Vector3(0,-7,0),new Vector3(1,0,0))
    assert.equal(land.intercept(inside,1000),200)
    const buried=new Ray(new Vector3(-10,40,0),new Vector3(.75,-1,0).normalize())
    const floor=land.intercept(buried,1000)
    const p=buried.at(floor!,new Vector3())
    assert.ok(floor!==undefined&&Math.abs(p.y-land.sink(p.x,p.z)!)<.001)
  }
})

test('a cut through the harbour retains the water surface and the four newest mouths',()=>{
  const land=terrain()
  start(land,0,661)
  assert.equal(land.sink(0,661,true),undefined)
  assert.ok(land.sink(0,661)!<0)
  assert.equal(land.intercept(below(0,661),1000),undefined)
  assert.equal(land.uniforms.pitRings.value[0].w,0)
  for(let i=0;i<4;i++)start(land,i*240)
  assert.equal(land.sink(0,661),undefined)
  assert.equal(land.uniforms.pitCount.value,4)
  assert.ok(land.uniforms.pitRings.value.every(v=>v.w===1))
})

test('live vents keep their own collision while only three old cones persist',()=>{
  const land=terrain(),cones:Disaster[]=[]
  for(let i=0;i<5;i++)cones.push(start(land,i*300,0,100,'volcano'))
  for(const d of cones){
    const y=moundAt(d,d.x,0)!
    assert.equal(land.height(d.x,0),y)
    assert.ok(Math.abs(310-land.intercept(below(d.x,0),900)!-y)<.007)
  }
  for(const d of cones)d.age=d.duration
  land.update()
  assert.equal(land.height(0,0),undefined)
  assert.equal(land.height(300,0),undefined)
  assert.ok(land.height(600,0)!>24)
})

test('partial water-bed refresh is identical to the full scan across both moving landforms',()=>{
  for(const low of [false,true]){
    const city={buildings:[],map:{radius:530,areas:[],roads:[]}} as unknown as City
    const g=new Terrain(city,low),reference=new Terrain(city,low)
    const scene=terrain(),pit=start(scene,81,13,83),cone=start(scene,-120,37,236,'volcano')
    let work=0
    const sample=(x:number,z:number)=>scene.height(x,z)
    for(const t of [.06,.24,.73,1.65,3.22,5.61,6.33,8.07,13.6,16.92]){
      pit.age=cone.age=t
      scene.update()
      reference.refreshBed(sample)
      work=0
      for(const q of [cone,pit])g.refreshArea((x,z)=>{work++;return sample(x,z)},q.x,q.z,q.radius*(q===cone?1.18:1))
      assert.ok(work<.39*g.bed.length)
      assert.deepEqual(g.bed,reference.bed)
    }
  }
})
