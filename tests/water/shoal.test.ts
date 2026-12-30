import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepareCity } from '../../src/core/city'
import type { City } from '../../src/core/types'
import { beachSurvey } from '../../src/systems/water/shoal'

const city=prepareCity(JSON.parse(readFileSync(new URL('../../public/geo/evanston.json',import.meta.url),'utf8')))

test('the sand shelf follows the surveyed breakwaters, leaving inland and offshore water untouched',()=>{
  assert.equal(beachSurvey({map:{id:'nyc'}} as City,false),undefined)
  for(const low of [true,false]){
    const {texture,height}=beachSurvey(city,low)!
    const {width,height:h,data}=texture.image
    assert.equal(width,2048)
    assert.equal(h,1)
    assert.equal(data.byteLength,32768)
    for(let i=0;i<data.length;i+=4) {
      if(data[i+3]===0)continue
      assert.ok(data[i+3]>0&&data[i+3]<=1)
      assert.ok(Math.abs(Math.hypot(data[i+1],data[i+2])-1)<1e-5)
      assert.ok(data[i+1]>0)
    }
    for(const [x,z] of [[130,-125],[430,-125],[581,-125],[781,55],[450,-1025],[470,1024]]) {
      assert.equal(height(x,z,11,1),0)
    }
    texture.dispose()
  }
})

test('breaking crests travel toward the beach with stronger swell in a storm',()=>{
  for(const low of [false,true]){
    const {texture,height}=beachSurvey(city,low)!
    for(const [x,z] of [[472,-125],[460,55]]){
      let lo=0,hi=0,delay=0,opposite=0
      for(let tick=0;tick<720;tick++) {
        const time=tick/60
        const h=height(x,z,time,0),storm=height(x,z,time,1)
        assert.ok(Math.abs(h)<.323 && Math.abs(storm)<.468)
        assert.ok(Math.abs(h*(.362/.25)-storm)<1e-6)
        assert.ok(Math.abs(h-height(x,z+.001,time,0))<.002)
        assert.ok(Math.abs(h-height(x,z,time+1/60,0))<.02)
        lo=Math.min(lo,h)
        hi=Math.max(hi,h)
        const future=height(x,z,time+.36,0)
        delay+=(height(x+1,z,time,0)-future)**2
        opposite+=(height(x-1,z,time,0)-future)**2
      }
      assert.ok(lo<-.087 && hi>.161)
      assert.ok(delay<opposite*.15)
    }
    texture.dispose()
  }
})
