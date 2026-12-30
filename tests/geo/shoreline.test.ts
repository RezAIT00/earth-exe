import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import {containsArea,prepareCity} from '../../src/core/city'
import type {MapData} from '../../src/core/types'
import {rng} from '../../src/core/math'

for(const id of ['nyc','chicago','sf','evanston']){
  test(id+' indexed coastline matches exact polygon tests at edges, islands, piers and open water',()=>{
    const map:MapData=JSON.parse(readFileSync('public/geo/'+id+'.json','utf8'))
    const water=map.areas.filter(a=>a.kind==='water')
    const city=prepareCity({...map,buildings:[]})
    function check(x:number,z:number){
      assert.equal(city.waterAt(x,z),water.some(a=>containsArea(x,z,a)),id+' at '+x+', '+z)
    }
    const random=rng(1293)
    for(let i=0;i<4000;i++)check((random()*2-1)*map.radius,(random()*2-1)*map.radius)
    for(const area of water)for(const ring of [area.outline,...(area.holes??[])]){
      for(let i=0,j=ring.length-1;i<ring.length;j=i++){
        const [x,z]=ring[i],[u,v]=ring[j]
        check(x,z)
        for(const delta of [-1e-7,0,1e-7])check((x+u)*.5+delta,(z+v)*.5-delta)
      }
    }
    for(const value of [NaN,Infinity,-Infinity])assert.equal(city.waterAt(value,value),false)
  })
}
