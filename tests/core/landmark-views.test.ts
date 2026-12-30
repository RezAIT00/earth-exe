import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Ray,Vector3} from 'three'
import {Gazetteer,offline} from '../../src/core/catalog'
import {landmarkViews} from '../../src/core/landmark-views'
import {prepareCity,aimAt} from '../../src/core/city'
import {roofLift} from '../../src/core/clearance'
import type {MapData} from '../../src/core/types'
import {prepareLandmarks,sites} from '../../src/systems/landmarks/sites'

test('a landmark query is local and never moves the next city or pin',()=>{
  const places=new Gazetteer()
  for(const view of landmarkViews){
    const city=offline(view.map)!
    for(const alias of view.names){
      const [match]=places.find(alias,1)
      assert.equal(match?.id,view.map,alias)
      assert.equal(match?.view,view,alias)
      assert.notEqual(match,city)
    }
    assert.equal(city.view,undefined)
    assert.equal(places.find(city.name)[0].view,undefined)
    assert.equal(places.find(city.lat+','+city.lon)[0].view,undefined)
  }
  assert.equal(places.find('Address Sky V')[0].view?.title,'Address Sky View')
  assert.equal(places.find('Downtown Dubai')[0].view,undefined)
  assert.equal(places.find('Marina Bay')[0].view,undefined)
  assert.equal(places.find('New York')[0].view,undefined)
})

function district(id:string){
  const local=(name:string)=>readFileSync(new URL('../../public/geo/'+name,import.meta.url))
  const raw=local(id+'.json')
  const map=JSON.parse(raw.toString()) as MapData
  if(id==='nyc'){
    const survey=JSON.parse(local('nyc-survey.json').toString())
    for(const k of Object.keys(survey))if(map.buildings[+k])map.buildings[+k].steps=survey[k]
  }
  prepareLandmarks(map)
  return prepareCity(map)
}

test('every named site has an unobstructed, playable camera on the shipped map',()=>{
  assert.deepEqual(landmarkViews.flatMap(v=>v.targets).sort(),sites.map(s=>s.id).sort())
  for(const id of new Set(landmarkViews.map(v=>v.map))){
    const city=district(id)
    for(const {pose,targets,title} of landmarkViews.filter(v=>v.map===id)){
      const {x,height:y,z,distance:d,pitch:p,yaw}=pose,side=Math.cos(p)*d
      const eye=new Vector3(x+Math.sin(yaw)*side,y+d*Math.sin(p),z+Math.cos(yaw)*side)
      assert.equal(roofLift(city,eye.x,eye.y,eye.z,d),0,title)
      assert.ok(Math.max(Math.abs(x),Math.abs(z))<city.map.radius*.94,title)
      const f=new Vector3(x,y,z).sub(eye).normalize(),up=new Vector3(0,1,0)
      const right=new Vector3().crossVectors(f,up).normalize()
      up.crossVectors(right,f).normalize()
      const ray=new Ray(eye),seen=new Set<string>()
      for(const i of [-3,-2,-1,0,1,2,3])for(const j of [-4,-2,-1,0,1,2,4]){
        ray.direction.copy(f).addScaledVector(up,i*.08).addScaledVector(right,j*.065).normalize()
        const landmark=aimAt(city,ray,d*1.7)?.building?.landmark
        if(landmark)seen.add(landmark)
      }
      for(const key of targets)assert.ok(seen.has(key),title+' • '+key)
    }
  }
})
