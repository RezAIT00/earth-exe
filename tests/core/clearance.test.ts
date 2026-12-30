import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepareCity } from '../../src/core/city'
import { roofLift } from '../../src/core/clearance'
import { plansFor } from '../../src/systems/roofs/layout'
import { cameraRoofs } from '../../src/systems/roofs/parts'
import type { City, MapData } from '../../src/core/types'

function fixture():City {
  return prepareCity({id:'test',radius:1000,buildings:[{
    height:119,outline:[[-66,-9],[66,-9],[66,9],[-66,9]]
  }],roads:[],areas:[]} as unknown as MapData)
}

test('an orbit clears the housing above a long roof without changing the damage footprint',()=>{
  const city=fixture(),deck=city.sections.at(-1)!
  city.cameraRoofs=new Float32Array(city.sections.length)
  city.cameraRoofs[deck.id]=130
  const over=roofLift(city,62,122,5,280)
  assert.ok(over>=10)
  assert.equal(city.at(62,5,122),undefined)
  assert.equal(roofLift(city,62,148,5,280),0)
  assert.ok(roofLift(city,62,122,20,280)<over)
  assert.equal(roofLift(city,62,122,54,280),0)
  deck.phase='gone'
  assert.equal(roofLift(city,62,122,5,280),0)
  city.buildings[0].collapsed=true
  assert.equal(roofLift(city,62,1,5,280),0)
})

test('a close-up of a storefront keeps the eye in front of the window',()=>{
  const city=fixture()
  assert.equal(roofLift(city,0,4,12,3.8),0)
  assert.ok(roofLift(city,0,4,8,3.8)>114)
})

test('the Chicago hail pass clears real rooftop structures without a camera jump on either tier',()=>{
  const data=JSON.parse(readFileSync(new URL('../../public/geo/chicago.json',import.meta.url),'utf8'))
  for(const tier of ['high','low'] as const){
    const city=prepareCity(data)
    city.cameraRoofs=cameraRoofs(plansFor(city,tier),city.sections.length)
    let last:number|undefined
    for(let i=0;i<280;i++){
      const u=i/280,dist=364-84*u,pitch=.168+.004*u,yaw=1.701-.225*u
      const x=-75+15*u+Math.sin(yaw)*Math.cos(pitch)*dist
      const z=-120+u+Math.cos(yaw)*Math.cos(pitch)*dist
      const y=61+u+Math.sin(pitch)*dist
      const total=y+roofLift(city,x,y,z,dist)
      assert.equal(city.at(x,z,total),undefined)
      if(last!==undefined)assert.ok(Math.abs(total-last)<1.2,'frame '+i+' on '+tier)
      if(tier==='high'&&i===211)assert.ok(total>141)
      last=total
    }
  }
})
