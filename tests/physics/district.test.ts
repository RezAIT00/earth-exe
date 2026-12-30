import test from 'node:test'
import assert from 'node:assert/strict'
import {Ray,Vector3} from 'three'
import {aimAt} from '../../src/core/city'
import type {Frame,Hit} from '../../src/core/types'
import {block,bounds,field,simulation} from '../fracture/city'
import {buildBatches} from '../../src/systems/facades/geometry'
import {sectionTable} from '../../src/systems/facades/sections'
import {crater,surfaceHeight,terrainRay,dryRadius} from '../../src/systems/scars'
import {ashRadius} from '../../src/systems/scars/ejecta'
import {ground} from '../../src/systems/meadow/trail'
import {SEA,swell} from '../../src/systems/water/surface'
import {Weather,solarDirection} from '../../src/systems/sky/weather'

const down=(x:number,y:number,z:number)=>new Ray(new Vector3(x,y,z),new Vector3(0,-1,0))
const stepped=()=>simulation([{...block(0,0,142,56,41),steps:[[34,block(2,1,142,27,24).outline],[108,block(2,2,142,14,13).outline]]}])

test('ray picking, occupancy and local blasts follow the outline of each setback',()=>{
  const {city,b,hit,sections}=stepped()
  assert.equal(city.at(24,0,20),b)
  assert.equal(city.at(24,0,35),undefined)
  for(const [x,y] of [[24,34],[13,108],[4,142]]){
    const pick=aimAt(city,down(x,202,0))
    assert.equal(pick?.building,b)
    assert.equal(pick?.point.y,y)
  }
  hit({x:24,y:119,z:0,radius:5,energy:2})
  assert.ok(sections.every(s=>s.integrity===1))
  hit({x:9.4,y:119,z:0,radius:7,energy:.45})
  assert.ok(sections.some(s=>s.integrity<1&&s.y0>=108))
})

test('a compressed slab is still picked in world metres',()=>{
  const {city,b,sections}=simulation([block(0,0,11)])
  const s=sections[0]
  b.integrity=0;b.collapsed=true;s.phase='settled'
  s.matrix.makeScale(.9,.15,.8).setPosition(5,.2,4)
  const hit=aimAt(city,down(5,112,4))
  assert.equal(hit?.building,b)
  assert.ok(Math.abs(hit!.point.y-bounds(b,s).max)<1e-6)
})

test('static tower geometry is indexed from its real outline and switches on any section damage',()=>{
  const {city,sections}=stepped()
  const batches=buildBatches(city.buildings,city.map.radius,'high',true)
  assert.equal(batches.length,1)
  const b=batches[0],index=b.shell!.index!,vertices=b.geometry.attributes.position
  assert.equal(b.shell!.attributes.position,vertices)
  assert.ok(index.count<b.exteriorCount)
  for(let i=0;i<index.count;i++)assert.ok(index.getX(i)<vertices.count)
  const table=sectionTable(batches,sections.length)
  table.update();assert.equal(b.detailed,false)
  const s=sections.at(-1)!
  s.heat=.3;table.update();assert.equal(b.detailed,true)
  s.heat=0;table.update();assert.equal(b.detailed,false)
  s.matrix.makeTranslation(14,0,-30);table.update();assert.equal(b.detailed,true)
  s.matrix.identity();table.update();assert.equal(b.detailed,false)
  table.texture.dispose();b.geometry.dispose();b.shell!.dispose()
})

test('crater rim, centre and street agree between picking, mesh and walking elevations',()=>{
  const b={x:-62,z:500,size:83,seed:817263}
  const {city}=simulation([])
  city.impactSurface=(ray,limit)=>terrainRay([b],ray,limit)
  for(const dist of [0,3,12,39,62,70,120]){
    const x=b.x+dist,h=surfaceHeight(b,x,b.z)
    const y=aimAt(city,down(x,330,b.z))!.point.y
    assert.ok(Math.abs((h??0)-y)<.004)
    if(dist===0)assert.ok(y<-.7&&y>-1.8)
    if(dist===62)assert.ok(y>1.3)
    if(dist===120)assert.equal(y,0)
  }
  assert.equal(terrainRay([b],down(12,488,-98),800),undefined)
  for(const quality of [false,true]){
    const m=crater(b,1.3,quality),p=m.attributes.position
    let n=0
    for(let i=0;i<p.count;i++){
      const exact=surfaceHeight(b,p.getX(i),p.getZ(i))
      if(exact===undefined)continue
      n++
      assert.ok(Math.abs(exact-p.getY(i))<.11)
      assert.ok(m.attributes.normal.getY(i)>.01)
    }
    assert.ok(n>900)
    m.dispose()
  }
})

test('dry crater vertices clear the highest offshore swell even at the instant of impact',()=>{
  const crest=SEA+swell.reduce((height,s)=>height+s[0],0)
  for(const high of [false,true])for(const seed of [14,371,901113]){
    const g=crater({x:150,z:-252,size:78,seed},1.55,high)
    const {rupture,position}=g.attributes
    for(let i=0;i<position.count;i++){
      assert.ok(rupture.getX(i)<=0)
      assert.ok(Math.min(position.getY(i),.021)>crest+.05)
    }
    g.dispose()
  }
})

test('meteor walls follow park slopes in the mesh, walking collision, and downward picks',()=>{
  const b={x:407,z:229,size:34,seed:5793,terrain:ground}
  const flat={...b,terrain:undefined}
  const g=crater(b,.23,false),p=g.attributes.position
  let mound=0
  for(let j=0;j<p.count;j++){
    const x=p.getX(j),z=p.getZ(j),level=surfaceHeight(b,x,z)
    if(level===undefined)continue
    assert.ok(Math.abs(p.getY(j)-level)<.11)
    if(level>surfaceHeight(flat,x,z)!+.35)mound++
    if(j%31===0){
      const t=terrainRay([b],down(x,240,z),480)
      assert.ok(t!==undefined&&Math.abs(240-t-level)<.004)
    }
  }
  assert.ok(mound>200)
  assert.equal(surfaceHeight(b,b.x,b.z),surfaceHeight(flat,b.x,b.z))
  g.dispose()
})

test('ash extends past a shoreline-limited crater and stays finite at very high energy',()=>{
  assert.ok(ashRadius(21,110)>70)
  assert.equal(ashRadius(20,1e7),74)
  assert.ok(ashRadius(120,220)>210)
})

test('a stone pier does not create an island of ejecta when the bridge fails',()=>{
  assert.equal(dryRadius({waterAt:(x,z)=>Math.abs(x)>7||Math.abs(z)>6},0,0,80),0)
  assert.equal(dryRadius({waterAt:()=>false},0,0,80),80)
  const coast=dryRadius({waterAt:x=>x>48},0,0,80)
  assert.ok(coast>25&&coast<55)
})

test('weather follows simulation time, resets, and respects reduced motion',()=>{
  const weather=new Weather(),f={time:5,disasters:[field('tornado',0,0,0)]} as Frame
  weather.update(f);assert.equal(f.storm,0)
  f.disasters[0].age=5;weather.update(f);assert.equal(f.storm,1)
  f.disasters.length=0
  weather.event({kind:'hit',hit:{type:'lightning',energy:1} as Hit},f)
  weather.update(f);const flash=weather.flash
  assert.ok(flash>0)
  weather.update(f);assert.equal(weather.flash,flash)
  f.reducedMotion=true;weather.update(f);assert.equal(weather.flash,0)
  weather.event({kind:'ui',action:'reset'},f);weather.update(f)
  assert.equal(f.storm,0)
  const v=new Vector3()
  for(let i=0;i<=100;i++)assert.ok(Math.abs(solarDirection(i/100,v).length()-1)<1e-6)
  assert.ok(solarDirection(1,v).y>solarDirection(.54,v).y)
})
