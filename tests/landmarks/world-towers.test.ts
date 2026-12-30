import {test} from 'node:test'
import assert from 'node:assert/strict'
import {MeshStandardMaterial,Ray,Vector3} from 'three'
import {supportContact} from '../../src/systems/fracture/load'
import {roofLift} from '../../src/core/clearance'
import {aimAt,prepareCity,signedArea} from '../../src/core/city'
import type {MapData} from '../../src/core/types'
import {Model} from '../../src/systems/landmarks/model'
import {prepareLandmarks,rect,type Site} from '../../src/systems/landmarks/sites'
import {buildWorldTower} from '../../src/systems/landmarks/world-models'
import {internationalSites} from '../../src/systems/landmarks/world-sites'

function lot(site:Site){
  const map:MapData={lat:site.lat,lon:site.lon,id:'g12345',name:'Test district',country:'',attribution:'',
    radius:220,roads:[],areas:[],buildings:[{height:site.height*.86,outline:rect(25,25)}]}
  prepareLandmarks(map)
  const count=map.buildings.length
  prepareLandmarks(map)
  assert.equal(map.buildings.length,count)
  const city=prepareCity(map)
  const b=city.buildings.find(v=>v.landmark===site.id)!
  assert.ok(b)
  assert.equal(b.height,site.height)
  for(const section of b.sections)assert.ok(signedArea(section.plan??b.outline)>0)
  return {city,b}
}
test('the four iron tower feet leave the concourse open, including when aiming and delivering a localized hit',()=>{
  const {city,b}=lot(internationalSites.find(t=>t.id==='eiffel')!)
  assert.equal(city.at(0,0,2),undefined)
  assert.equal(city.at(.8,-72,2),b)
  const along=new Vector3(-.714,0,.700).normalize()
  const o=along.clone().multiplyScalar(-120)
  o.y=8
  assert.equal(aimAt(city,new Ray(o,along),245),undefined)
  const ceiling=aimAt(city,new Ray(new Vector3(0,2,0),new Vector3(0,1,0)),390)
  assert.equal(ceiling?.building,b)
  assert.equal(ceiling?.point.y,54)
  const p=supportContact(b,b.sections[0],{x:0,z:0,radius:2},false)
  assert.equal(roofLift(city,0,3,0,100),0)
  assert.ok(!p.inside&&p.distance>50)
})
test('a ray crosses the financial center aperture but not the sky bridge or side walls',()=>{
  const site=internationalSites.find(t=>t.id==='swfc')!,{city,b}=lot(site)
  const theta=site.angle*Math.PI/180
  function across(x:number,y:number){
    const dir=new Vector3(-Math.sin(theta),0,Math.cos(theta))
    const eye=new Vector3(Math.cos(theta)*x,y,Math.sin(theta)*x).addScaledVector(dir,-105)
    return aimAt(city,new Ray(eye,dir),210)
  }
  assert.equal(across(0,449),undefined)
  assert.equal(across(0,480)?.building,b)
  assert.equal(across(28,448)?.building,b)
  assert.equal(across(-28,448)?.building,b)
  assert.equal(across(0,420)?.building,b)
})
test('a strike between the twin towers reaches the roof below the gap',()=>{
  const site=internationalSites.find(t=>t.id==='tocho')!,{city,b}=lot(site)
  const theta=site.angle*Math.PI/180
  const down=(x:number)=>aimAt(city,new Ray(new Vector3(Math.cos(theta)*x,290,Math.sin(theta)*x),new Vector3(0,-1,0)),310)
  assert.equal(down(0)?.point.y,154)
  for(const x of [-31.83,31.83]){
    assert.equal(down(x)?.building,b)
    assert.equal(down(x)?.point.y,243)
  }
})
test('the shared hotel roof can be targeted from the gaps without lifting the camera above it',()=>{
  const site=internationalSites.find(t=>t.id==='sands-mid')!,{city,b}=lot(site)
  const a=site.angle*Math.PI/180
  const local=(x:number,y:number,z:number)=>new Vector3(x*Math.cos(a)-z*Math.sin(a),y,x*Math.sin(a)+z*Math.cos(a))
  const eye=local(57,50,-10)
  assert.equal(city.at(eye.x,eye.z,eye.y),undefined)
  assert.equal(roofLift(city,eye.x,eye.y,eye.z,85),0)
  const ceiling=aimAt(city,new Ray(eye,new Vector3(0,1,0)),180)
  assert.equal(ceiling?.building,b)
  assert.equal(ceiling?.point.y,190.5)
  const leg=local(6,130,-10)
  assert.ok(roofLift(city,leg.x,leg.y,leg.z,85)>77)
  for(const [x,which] of [[-95,'sands-north'],[6,'sands-mid'],[125,'sands-south']] as const){
    const at=local(x,256,-1)
    assert.equal(aimAt(city,new Ray(at,new Vector3(0,-1,0)),180)?.building.landmark,which)
  }
  const corridor=local(52,3,5)
  assert.equal(city.at(corridor.x,corridor.z,3),b)
  assert.equal(city.at(corridor.x,corridor.z,12),undefined)
})
test('the museum opens out above a narrow support that begins underwater',()=>{
  const {city,b}=lot(internationalSites.find(t=>t.id==='artscience')!)
  assert.equal(city.at(0,0,-1),b)
  assert.equal(city.at(16,0,2),undefined)
  assert.equal(city.at(16,0,10),b)
})
test('the top of a narrow spire is a much smaller strike target than the podium',()=>{
  const {city,b}=lot(internationalSites.find(t=>t.id==='khalifa')!)
  const target=(x:number,y:number)=>aimAt(city,new Ray(new Vector3(x,y,112),new Vector3(0,0,-1)),210)
  assert.equal(target(0,810)?.building,b)
  assert.equal(target(11,810),undefined)
  assert.equal(target(11,120)?.building,b)
  assert.equal(city.at(0,0,826),b)
  assert.equal(city.at(15,0,812),undefined)
  assert.ok(b.sections.length>30)
})

for(const site of internationalSites)for(const high of [true,false]){
  test(site.name+' '+(high?'desktop':'mobile')+' geometry follows one moving section, separates and restores',()=>{
    const {b}=lot(site)
    const model=new Model(b,high,0,0,site.angle),material=new MeshStandardMaterial()
    assert.ok(buildWorldTower(model,site))
    const {mesh,joints,update}=model.build(material)
    const g=mesh.geometry,idx=g.index!.array,pos=g.attributes.position
    g.computeBoundingBox()
    assert.ok(Math.abs(g.boundingBox!.max.y-site.height)<.045)
    assert.ok(idx.length/3<(high?92000:53000),String(idx.length/3))
    const a=new Vector3(),q=new Vector3(),r=new Vector3(),n=new Vector3()
    for(let i=0;i<idx.length;i+=3){
      a.fromBufferAttribute(pos,idx[i]);q.fromBufferAttribute(pos,idx[i+1]);r.fromBufferAttribute(pos,idx[i+2])
      n.fromBufferAttribute(g.attributes.normal,idx[i])
      const cross=q.sub(a).cross(r.sub(a))
      assert.ok(cross.length()>1e-7&&cross.normalize().dot(n)>.997,'Invalid face '+i/3+' at '+a.toArray())
    }
    update(new Vector3(2400,0,0))
    assert.ok(g.drawRange.count===mesh.userData.shellCount||g.drawRange.count===Infinity)
    const data=pos.array.slice()
    const {fixture,wear}=g.attributes
    for(let j=0;j<pos.count;j++){
      assert.ok(Math.abs(fixture.getY(j)/32-pos.getY(j))<=.015626)
      assert.equal(wear.getZ(j),0)
    }
    assert.ok(joints.length,'No physical seams')
    const section=joints[Math.floor(joints.length*.39)].bottom
    section.phase='falling'
    section.matrix.makeTranslation(8,-12,5)
    update()
    assert.ok(joints.some(j=>j.open>.96&&j.bottom===section))
    let moved=0
    for(let j=0;j<pos.count;j++)if(pos.getX(j)!==data[3*j]){
      const y=data[3*j+1]
      assert.equal(wear.getZ(j),1)
      assert.ok(y>=section.y0-.0002&&y<=section.y1+.0002)
      assert.ok(Math.abs(pos.getY(j)-(y-12))<.0002)
      moved++
    }
    assert.ok(moved>0)
    for(let j=0;j<pos.count;j++){
      const y=data[3*j+1]
      if(y>section.y1+.001)assert.equal(wear.getZ(j),1)
      if(y<section.y0-.001)assert.equal(wear.getZ(j),0)
    }
    section.phase='intact';section.matrix.identity();update()
    assert.deepEqual(pos.array,data)
    for(let j=0;j<pos.count;j++)assert.equal(wear.getZ(j),0)
    material.dispose();g.dispose()
  })
}
