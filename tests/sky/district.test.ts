import assert from 'node:assert/strict'
import test from 'node:test'
import {Group} from 'three'
import {prepareCity} from '../../src/core/city'
import {PropGrid} from '../../src/core/props'
import type {Context,Frame,MapData} from '../../src/core/types'
import {createDistrictField} from '../../src/systems/sky/district'

for(const low of [false,true])test('whole neighbourhood shade follows destruction, including overlapping crowns ('+(low?'mobile':'desktop')+')',()=>{
  const map={id:'evanston',radius:1110,areas:[],roads:[],buildings:[
    {outline:[[-36,-33],[-17,-33],[-17,6],[-36,6]],height:14},
    {outline:[[28,24],[28,50],[38,50],[38,36],[57,36],[57,24]],height:12},
  ]} as unknown as MapData
  const root=new Group(), props=new PropGrid(), city=prepareCity(map)
  const grove=new Group(),streets=new Group()
  grove.name='canopy'
  streets.name='streets'
  grove.userData.sites=[{x:0,z:0,height:21,spread:10,yaw:0}]
  streets.userData.sites=[{kind:'tree',x:7,z:0,width:1.45,height:1,yaw:0}]
  root.add(grove,streets)
  let alive=true
  props.put(0,0,0,.6,.6,4,()=>alive)
  const context={root,props,city} as Context
  const d=createDistrictField(context,low)
  const f={realTime:1} as Frame
  d.update(f)
  const image=d.texture.image, bytes=image.data!, size=image.width
  assert.equal(size,low?896:1792)
  const pixel=(x:number,z:number,ch:number)=>bytes[4*(Math.floor((z/d.span+.5)*size)*size+Math.floor((x/d.span+.5)*size))+ch]
  const source=bytes.slice(),version=d.texture.version
  assert.equal(pixel(-29,-22,0),14*5)
  assert.equal(pixel(31,42,0),12*5)
  assert.equal(pixel(44,42,0),0)
  assert.ok(pixel(-16,-18,3)>0)
  assert.ok(pixel(0,0,1)>98&&pixel(0,0,2)>200)
  assert.ok(pixel(7,0,2)>190)
  d.update(f)
  assert.equal(d.texture.version,version)
  const b=city.buildings[0],s=b.sections[0]
  d.texture.onUpdate!(d.texture)
  alive=false
  s.phase='falling'
  d.onEvent({kind:'break',s,b,x:b.x,y:1,z:b.z,force:1,seed:12})
  d.update(f)
  assert.equal(pixel(-29,-22,0),0)
  assert.equal(pixel(-8,0,2),0)
  assert.ok(pixel(7,0,2)>190)
  assert.ok(pixel(0,0,1)<65)
  assert.ok(d.texture.updateRanges.length>0)
  for(const r of d.texture.updateRanges)assert.equal(Math.floor(r.start/(size*4)),Math.floor((r.start+r.count-1)/(size*4)))
  s.phase='intact'
  alive=true
  d.onEvent({kind:'ui',action:'reset'})
  d.update(f)
  assert.deepEqual(bytes,source)
  let freed=0
  d.texture.addEventListener('dispose',()=>freed++)
  d.dispose()
  assert.equal(freed,1)
})
