import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, Frame, MapData } from '../../src/core/types'
import { PropGrid } from '../../src/core/props'
import { homeSites, prepareHomes } from '../../src/systems/homes/layout'
import { localAt } from '../../src/systems/homes/contract'
import gardens from '../../src/systems/gardens'
import { Clearance, planting, type Kind } from '../../src/systems/gardens/layout'
import { model } from '../../src/systems/gardens/plants'
import { STRIDE } from '../../src/systems/gardens/form'
import { mulch } from '../../src/systems/gardens/mulch'

const map=JSON.parse(readFileSync('public/geo/evanston.json','utf8')) as MapData
prepareHomes(map)
const city=prepareCity(map),homes=homeSites(city)
const clear=new Clearance(city,homes)
const yards=homes.map(h=>planting(h,clear))
const plants=yards.flatMap(y=>y.rows)
const kinds:Kind[]=['lily','salvia','vine','mophead','box','yew','ring','sedge','hosta','bark']
test('Evanston layouts reserve entries, drives, stairs, fencing and streets',()=>{
  assert.ok(yards.filter(y=>y.rows.length).length>600)
  for(const kind of kinds)assert.ok(plants.some(p=>p.kind===kind))
  for(const yard of yards){
    const h=yard.home
    if(h.garage)assert.equal(yard.rows.length,0)
    for(const p of yard.rows){
      const [x,z]=localAt(h,p.x,p.z),r=Math.max(p.radius,p.depth)
      assert.ok(clear.open(p.x,p.z,r))
      assert.ok(z+r<h.d*.5+h.front-3.6)
      assert.ok(x-r> -h.w*.5-h.left && x+r<h.w*.5+h.right)
      if(h.drive)assert.ok(Math.abs(x-h.drive*(h.w*.5+1.64))>1.44+r)
      if(z>=h.d*.5)assert.ok(Math.abs(x-h.pathX)>.775+r)
      if(z>=h.d*.5&&z<h.d*.5+h.porchDepth)assert.ok(Math.abs(x-h.doorX)>h.porchWidth*.5+r)
      assert.ok(!city.at(p.x,p.z,.31)&&!city.waterAt(p.x,p.z))
    }
  }
  const first=yards.find(y=>y.rows.length>15)!
  assert.deepEqual(first,planting(first.home,clear))
  const p=first.rows[0],props=new PropGrid()
  props.put(p.x,p.z,.78,.22,.3,1,()=>true)
  assert.equal(new Clearance(city,homes,props).open(p.x,p.z,.3),false)
})

test('Continuous mulch stays off public ground at both resolutions',()=>{
  let contact=1,edge=0
  for(let j=0;j<yards.length;j+=19){
    const y=yards[j]
    for(const low of [false,true]){
      const m=mulch(y,clear,low)
      for(let i=0;i<m.verts.length;i+=STRIDE){
        assert.ok(Number.isFinite(m.verts[i+3]+m.verts[i+5]))
        if(m.verts[i+1]>.174){
          assert.ok(clear.open(m.verts[i],m.verts[i+2],.01))
          contact=Math.min(contact,m.verts[i+8])
          edge=Math.max(edge,m.verts[i+8])
        }
      }
    }
  }
  assert.ok(contact<edge*.36 && edge>.35)
})

test('Procedural shapes stay within the planned footprint, atlas and index ranges',()=>{
  for(const k of kinds)for(const n of [0,1,2] as const)for(const variant of n?[0]:[0,1,2]){
    const {verts,ids}=model(k,n,variant)
    assert.ok(ids.length>3&&ids.length%3===0&&verts.length%STRIDE===0)
    assert.ok(verts.every(Number.isFinite))
    assert.ok(ids.every(i=>i<verts.length/STRIDE))
    for(let i=0;i<verts.length;i+=STRIDE){
      assert.ok(Math.hypot(verts[i],verts[i+2]*(k==='vine'?.476:1))<=1.00001)
      assert.ok(verts[i+6]>=0&&verts[i+6]<=1&&verts[i+7]>=0&&verts[i+7]<=1)
    }
  }
})
test('No additions in other cities',()=>{
  const root=new T.Group()
  gardens({root,city:{map:{id:'nyc'}}} as Context).dispose()
  assert.equal(root.children.length,0)
})
for(const tier of ['high','low'] as const)test(tier+' draw budget, replay, pause, crater and cleanup',()=>{
  const root=new T.Group(),camera=new T.PerspectiveCamera(64,1.77,.15,14000)
  const frame={time:2.4,daylight:1,wind:new T.Vector2(5,1),sun:new T.Vector3(0,.6,.8),
    disasters:[],mode:'street',paused:true} as unknown as Frame
  const ctx={root,camera,tier,city,frame,mobile:tier==='low'} as Context
  const system=gardens(ctx)
  const pivot=plants.find(p=>p.kind==='ring')!
  camera.position.set(pivot.x,1.65,pivot.z+2)
  camera.lookAt(pivot.x,.47,pivot.z)
  const meshes=root.getObjectByName('Gardens')!.children as T.Mesh[]
  const snap=()=>{
    system.update!(frame)
    return meshes.map(m=>m instanceof T.InstancedMesh?m.count:m.geometry.drawRange.count/3)
  }
  const original=snap()
  assert.ok(original[0]>0 && original[3]>0)
  assert.ok(original.reduce((a,b)=>a+b,0)<(tier==='low'?67000:173000))
  assert.ok(meshes.length+meshes.filter(m=>m.castShadow).length<9)
  const versions=()=>meshes.map(m=>m.geometry.index!.version)
  const before=versions()
  assert.deepEqual(snap(),original)
  assert.deepEqual(versions(),before)
  // A partially cut bed must not leave triangles spanning the crater.
  const soil=meshes[3].geometry,position=soil.getAttribute('position'),index=soil.index!
  const xs=Array.from({length:soil.drawRange.count},(_,i)=>position.getX(index.getX(i))).sort((a,b)=>a-b)
  const cut=xs[Math.floor(xs.length*.5)]
  ctx.groundDamage=x=>x<cut?-2:undefined
  system.onEvent!({kind:'ui',action:'reset'})
  const partial=snap()
  assert.ok(partial[3]>0&&partial[3]<original[3])
  for(let i=0;i<soil.drawRange.count;i++)assert.ok(position.getX(index.getX(i))>=cut)
  ctx.groundDamage=undefined
  system.onEvent!({kind:'ui',action:'reset'})
  assert.deepEqual(snap(),original)
  const hit={type:'meteor' as const,x:pivot.x,y:0,z:pivot.z,radius:95,energy:2.7,seed:500}
  system.onEvent!({kind:'hit',hit})
  const damaged=snap()
  assert.notDeepEqual(damaged,original)
  system.onEvent!({kind:'ui',action:'reset'})
  assert.deepEqual(snap(),original)
  system.onEvent!({kind:'hit',hit})
  assert.deepEqual(snap(),damaged)
  ctx.groundDamage=()=>-2
  system.onEvent!({kind:'ui',action:'reset'})
  assert.ok(snap().every(n=>n===0))
  ctx.groundDamage=undefined
  camera.position.y=410
  assert.ok(snap().every(n=>n===0))
  system.dispose();system.dispose()
  assert.equal(root.children.length,0)
})
