import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import sharp from 'sharp'
import {Group,Texture,TextureLoader} from 'three'
import {skylineCities} from '../../src/core/catalog'
import {fetchHorizon,horizon} from '../../src/core/horizon'
import type {Context} from '../../src/core/types'

for(const place of skylineCities)test(place.name+' keeps a mapped, bounded panorama on both tiers',async()=>{
  const map=JSON.parse(readFileSync('public/geo/'+place.id+'.json').toString())
  const f=map.fringe
  const b=new DataView(Uint8Array.from(f.records).buffer)
  let p=8,low=0,lowFar=0,maxDistance=0
  const sectors=new Set<number>()
  assert.equal(b.getUint32(4,true),f.count)
  assert.ok(f.count>5000&&f.count<=13800)
  for(let i=0;i<f.count;i++){
    const n=b.getUint8(p),flags=b.getUint8(p+1)
    const sector=b.getUint8(p+5)
    assert.ok(sector<8&&n>=3&&n<=96&&(flags&15)<8)
    assert.ok(b.getInt16(p+8,true)>b.getInt16(p+6,true))
    sectors.add(sector)
    const x=b.getInt16(p+10,true)*.25,z=b.getInt16(p+12,true)*.25
    const d=Math.max(Math.abs(x),Math.abs(z))
    maxDistance=Math.max(maxDistance,d)
    if(flags&16){low++;if(d>3200)lowFar++}
    p+=10+4*n
    if(flags&128)for(let j=0;j<3*(n-2);j++)assert.ok(b.getUint8(p++)<n)
  }
  assert.equal(p,b.byteLength)
  assert.equal(sectors.size,8)
  assert.equal(low,4700)
  assert.ok(lowFar>=4&&maxDistance>=4050)
  for(const small of [true,false]){
    const name=place.id+(small?'-low':'')+'.webp'
    const data=readFileSync('public/fringe/'+name)
    const {width,height,hasAlpha}=await sharp(data).metadata()
    assert.equal(width,small?1536:3072)
    assert.ok(height===width&&hasAlpha)
    assert.ok(data.length<(small?500000:1700000))
  }
})

test('international cities load one local ground texture, skip synthetic blocks and release texture storage',async()=>{
  const {signal}=new AbortController(),paths:string[]=[]
  const load=TextureLoader.prototype.loadAsync
  let disposed=0
  try{
    TextureLoader.prototype.loadAsync=async path=>{
      paths.push(path)
      const image=new Texture()
      image.addEventListener('dispose',()=>disposed++)
      return image
    }
    const city=skylineCities[0]
    assert.equal(await fetchHorizon('p1111-2222',signal),undefined)
    assert.equal(await fetchHorizon(city.id,AbortSignal.abort()),undefined)
    for(const low of [true,false]){
      const bake=await fetchHorizon(city.id,signal,low)
      assert.ok(bake&&bake.blocks.length===0)
      const ctx={root:new Group(),city:{map:{...city,fringe:{}}},tier:low?'low':'high'} as Context
      const scene=horizon(ctx,bake,true)
      assert.equal(ctx.root.getObjectByName('Regional tower blocks'),undefined)
      scene.dispose();scene.dispose()
      assert.equal(ctx.root.children.length,0)
    }
    assert.deepEqual(paths,['/fringe/'+city.id+'-low.webp','/fringe/'+city.id+'.webp'])
    assert.equal(disposed,2)
  }finally{
    TextureLoader.prototype.loadAsync=load
  }
})
