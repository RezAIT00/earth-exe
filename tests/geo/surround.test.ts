import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareCity} from '../../src/core/city'
import type {MapData,XZ} from '../../src/core/types'
import {splitComplex} from '../../src/systems/geo/complex'
import {signedArea} from '../../src/core/city'
import {arrival} from '../../src/core/arrival'
import {backdrop,contextGrid} from '../../src/systems/geo/background'
import {Surround} from '../../src/systems/geo/surround'

const district={lat:0,lon:-180,name:'Dateline',id:'live',country:'',radius:920}
const template='https://tiles.example.test/{z}/{x}/{y}'
test('coastal context spans the date line and stays within four wrapped tiles even near polar districts',()=>{
  for(const lat of [-79.99,-70,0,45,51.53,79.99])for(const lon of [-180,0,42.25,179.999]){
    const {tiles,size}=contextGrid({...district,lat,lon},template)
    assert.ok(size>16400)
    assert.ok(tiles.length>0&&tiles.length<=4)
    assert.equal(new Set(tiles.map(t=>t.url)).size,tiles.length)
    for(const t of tiles){
      const [z,x,y]=new URL(t.url).pathname.slice(1).split('/').map(Number)
      assert.ok(z>=8&&z<=11)
      assert.ok(x>=0&&x<2**z&&y>=0&&y<2**z)
    }
    if(Math.abs(lon)>179.9)assert.ok(tiles.some(t=>t.url.includes('/0/')))
  }
})
test('failed context is optional and shares the total 25 tile cap with the playable district',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async ()=>new Response(null,{status:503}))
  const signal=new AbortController().signal
  assert.equal(await backdrop(district,template,25,{signal}),undefined)
  assert.equal(fetch.mock.callCount(),0)
  assert.equal(await backdrop(district,template,4,{signal}),undefined)
  assert.equal(fetch.mock.callCount(),1)
})

const grid={tiles:[{x:0,y:0,url:'/'},{x:1,y:0,url:'/1'}],cx:.6,cy:.5,size:1800}
function lot(x:number,z:number,height=40,reverse=false){
  const outline:XZ[]=[[x-18,z-8],[x+18,z-8],[x+18,z+4],[x,z+4],[x,z+8],[x-18,z+8]]
  if(reverse)outline.reverse()
  return {outline,minX:x-18,maxX:x+18,minY:z-8,maxY:z+8,size:504,height,base:0}
}
test('a streamed skyline keeps its real footprint and upward-facing roof outside the playable district',()=>{
  const s=new Surround(800,grid)
  s.building(lot(0,0))
  s.building(lot(920,20,148))
  s.building(lot(920,20,148))
  s.building(lot(1300,214,48,true))
  s.road(8,[[[12,3],[50,0]]])
  s.area('water',[[[0,0],[20,0],[20,5]]])
  const f=s.finish(),d=f.records
  assert.deepEqual(f.bounds,[-1080,-900,2520,900])
  assert.equal(f.land.length,0);assert.equal(f.roads.length,0)
  assert.equal(f.count,2)
  assert.equal(d.getUint32(0),0x4f534b31)
  let offset=8
  for(const height of [148,48]){
    const n=d.getUint8(offset)
    assert.equal(n,6)
    assert.ok(d.getUint8(offset+1)&16)
    assert.ok(d.getUint8(offset+1)&128)
    assert.ok(d.getUint8(offset+5)<8)
    assert.equal(d.getInt16(offset+8,true)/4,height)
    offset+=10
    const v=Array.from({length:n},(_,j)=>[d.getInt16(offset+j*4,true)/4,d.getInt16(offset+j*4+2,true)/4])
    if(height===148)assert.deepEqual(v,lot(920,20).outline)
    offset+=4*n
    let area=0
    for(let i=0;i<n-2;i++){
      const [a,b,c]=[v[d.getUint8(offset++)],v[d.getUint8(offset++)],v[d.getUint8(offset++)]]
      const up=(b[1]-a[1])*(c[0]-a[0])-(b[0]-a[0])*(c[1]-a[1])
      assert.ok(up>0);area+=up/2
    }
    assert.equal(area,504)
  }
  assert.equal(offset,d.byteLength)
})
test('outer tile parks, water holes and roads retain their paths under a bounded skyline',()=>{
  const s=new Surround(800,grid)
  s.road(10,[[[10,30],[970,30]]])
  s.area('water',[[[796,120],[1010,120],[1010,160]],[[920,130],[950,130],[950,136]]])
  s.area('park',[[[-900,300],[-700,300],[-700,400]]])
  for(let i=0;i<18500;i++)s.building(lot(840+i%160*9,-800+Math.floor(i/160)*12,12+i%120))
  const f=s.finish()
  assert.ok(f.count>4700&&f.count<=13800)
  assert.ok(f.records.byteLength<=870000)
  assert.deepEqual([...f.roads],[10,1,2,10,30,970,30])
  assert.deepEqual([...f.land.slice(0,3)],[1,2,3])
  assert.deepEqual([...f.land.slice(-9)],[2,1,3,-900,300,-700,300,-700,400])
})
test('a large rotated retail plan can break in sections along its actual walls',()=>{
  const plan:XZ[]=[[-360,-142],[190,-142],[190,-90],[360,-90],[360,185],[-360,185]]
  const outline=plan.map(([x,z]):XZ=>[x*.8-z*.6,x*.6+z*.8])
  const wings=splitComplex({outline,height:22},1170)
  assert.ok(wings.length>12&&wings.length<36)
  const total=wings.reduce((a,w)=>a+Math.abs(signedArea(w.outline)),0)
  assert.ok(Math.abs(total/signedArea(outline)-1)<.001)
  assert.ok(wings.every(w=>w.height===22&&w.outline.length>2))
})
test('generic camera frames tall buildings, aims a map pin at its own center and stays finite for small towns',()=>{
  const m:MapData={id:'g123',name:'City',country:'',lat:22,lon:22,radius:1100,roads:[],areas:[],
    attribution:'',buildings:[lot(-220,31,305),lot(-45,0,15),lot(0,0,16)]}
  const city=prepareCity(m),view=arrival(city)
  assert.deepEqual(view,arrival(city))
  assert.ok(view.x< -130&&view.height>80&&view.distance>570)
  const pin=arrival(prepareCity({...m,id:'p112000-202000'}))
  assert.ok(pin.x===0&&pin.z===0)
  for(const buildings of [[],[lot(22,5,10)]]){
    const p=arrival(prepareCity({...m,radius:400,buildings}))
    assert.ok(Object.values(p).every(Number.isFinite)&&p.distance<330)
  }
})
