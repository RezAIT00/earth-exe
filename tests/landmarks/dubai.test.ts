import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {MeshStandardMaterial,Ray,Raycaster,Vector3} from 'three'
import {aimAt,prepareCity} from '../../src/core/city'
import {roofLift} from '../../src/core/clearance'
import type {Context,MapData} from '../../src/core/types'
import fracture from '../../src/systems/fracture'
import {Model} from '../../src/systems/landmarks/model'
import {origin,prepareLandmarks,sites} from '../../src/systems/landmarks/sites'
import {buildWorldTower} from '../../src/systems/landmarks/world-models'

function district(){
  const pack=readFileSync(new URL('../../public/geo/g292223.json',import.meta.url))
  const map:MapData=JSON.parse(pack.toString())
  prepareLandmarks(map)
  const city=prepareCity(map)
  function coordinates(id:string){
    const site=sites.find(t=>t.id===id)!,[x,z]=origin(map,site)
    const a=site.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
    return (u:number,y:number,v=0)=>new Vector3(x+c*u-s*v,y,z+s*u+c*v)
  }
  return {city,point:coordinates('skyview-west'),lake:coordinates('address-downtown')}
}

test('Dubai replaces the merged lot and the two overlapping hotel parts exactly once',()=>{
  const {city}=district()
  const near=city.nearby(-437,-497,95).filter(b=>b.height>100)
  assert.deepEqual(near.map(b=>b.landmark).sort(),['skyview-east','skyview-west'])
  assert.equal(city.at(-475.6,-468.4,250)?.landmark,'skyview-west')
  assert.equal(city.at(-399.2,-525,234)?.landmark,'skyview-east')
  assert.equal(city.at(-327.7,-454.9,25)?.height,37)
  assert.equal(city.at(-85,-24,650)?.landmark,'khalifa')
  const first=city.map.buildings
  prepareLandmarks(city.map)
  assert.deepEqual(city.map.buildings,first)
})

test('the central void, two halves of the bridge and cantilever match their strike surfaces',()=>{
  const {city,point}=district()
  const forward=point(0,0,1).sub(point(0,0)).normalize()
  for(const sign of [-1,1]){
    const id=sign<0?'skyview-west':'skyview-east'
    const p=point(sign*6,109)
    assert.equal(city.at(p.x,p.z,p.y),undefined)
    assert.equal(roofLift(city,p.x,p.y,p.z,105),0)
    assert.equal(aimAt(city,new Ray(point(sign*6,109,-52),forward),104),undefined)
    const up=aimAt(city,new Ray(p,new Vector3(0,1,0)),160)
    assert.equal(up?.building?.landmark,id)
    assert.equal(up?.point.y,198.75)
    assert.equal(aimAt(city,new Ray(p,new Vector3(0,-1,0)),127)?.point.y,15)
    const top=aimAt(city,new Ray(point(sign*6,280,9),new Vector3(0,-1,0)),120)
    assert.equal(top?.point.y,220.75)
    assert.equal(top?.building?.landmark,id)
  }
  const tip=point(96,100)
  assert.equal(city.at(tip.x,tip.z,100),undefined)
  assert.equal(city.at(tip.x,tip.z,219.5)?.landmark,'skyview-east')
  assert.equal(aimAt(city,new Ray(tip,new Vector3(0,1,0)),131)?.point.y,212)
})

test('a strike through one shaft releases just its span, then reset restores it',()=>{
  const {city,point}=district()
  const context:Partial<Context>={city,tier:'high',emit(){}}
  const model=fracture(context as Context)
  const west=city.buildings.find(b=>b.landmark==='skyview-west')!
  const east=city.buildings.find(b=>b.landmark==='skyview-east')!
  const hit=(u:number)=>{
    const {x,y,z}=point(u,128)
    model.onEvent!({kind:'hit',hit:{type:'wrecking',x,y,z,radius:6,energy:3,seed:62}})
  }
  hit(0)
  assert.equal(west.integrity,1)
  assert.equal(east.integrity,1)
  hit(-47.6)
  assert.equal(west.sections.find(s=>s.y0===198.75)?.phase,'falling')
  assert.ok(east.sections.every(s=>s.phase==='intact'&&s.integrity===1))
  const left=point(-8,206),right=point(8,206)
  assert.equal(city.at(left.x,left.z,left.y),undefined)
  assert.equal(city.at(right.x,right.z,right.y),east)
  model.onEvent!({kind:'ui',action:'reset'})
  assert.equal(city.at(left.x,left.z,left.y),west)
  model.dispose()
})

for(const high of [true,false])test('Sky View mesh and collision leave the same passage open on '+(high?'desktop':'mobile'),()=>{
  const {city,point}=district()
  const material=new MeshStandardMaterial()
  const towers=city.buildings.filter(b=>b.landmark?.startsWith('skyview-')).map(b=>{
    const site=sites.find(t=>t.id===b.landmark)!
    const [x,z]=origin(city.map,site)
    const model=new Model(b,high,x,z,site.angle)
    assert.ok(buildWorldTower(model,site))
    return model.build(material).mesh
  })
  const forward=point(0,0,1).sub(point(0,0)).normalize()
  const up=new Vector3(0,1,0)
  for(const u of [-9,9]){
    const across=new Raycaster(point(u,120,-50),forward,0,100)
    assert.equal(across.intersectObjects(towers).length,0)
    const ceiling=new Raycaster(point(u,120),up,0,150)
    const hit=ceiling.intersectObjects(towers)[0]
    const target=aimAt(city,ceiling.ray,150)!
    assert.equal(hit.object.userData.buildingId,target.building?.id)
    assert.ok(Math.abs(hit.point.y-target.point.y)<.001)
  }
  for(const mesh of towers)mesh.geometry.dispose()
  material.dispose()
})

test('the waterfront podium, upper setbacks and narrow twin spires have distinct roof heights',()=>{
  const {city,lake}=district()
  const down=(x:number,z:number)=>aimAt(city,new Ray(lake(x,340,z),new Vector3(0,-1,0)),380)
  assert.equal(down(34,-73)?.point.y,20)
  assert.equal(down(-37,0)?.point.y,166)
  assert.equal(down(0,12)?.point.y,258)
  for(const x of [27.4,31.8]){
    const hit=down(x,0)
    assert.equal(hit?.building?.landmark,'address-downtown')
    assert.equal(hit?.point.y,307)
  }
  assert.equal(down(29.6,0)?.point.y,286)
})
