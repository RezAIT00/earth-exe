import assert from 'node:assert/strict'
import test from 'node:test'
import { prepareCity } from '../../src/core/city'
import { Tile } from '../../src/systems/roofs/atlas'
import { bulkhead } from '../../src/systems/roofs/equipment'
import { Builder, Shape, stride } from '../../src/systems/roofs/parts'

test('raised fan curbs clear the beacon and support both close-up hoods',()=>{
  const city=prepareCity({
    id:'test',name:'Fan supports',lat:0,lon:0,radius:1400,country:'',attribution:'',areas:[],roads:[],
    buildings:[{outline:[[-22,-16],[22,-16],[22,16],[-22,16]],height:153}],
  })
  const b=city.buildings[0],section=b.sections.at(-1)!
  const deck={x:0,z:0,yaw:0,width:44,depth:32,gap:0}
  for(const [w,d] of [[7.51,5.41],[10,7],[24,15]]){
    const p=new Builder()
    p.begin(deck,section.y1,false)
    bulkhead(p,0,0,w,d,6,0x888888,false,true,false)
    const {parts,ends}=p.finish(b,section,deck)
    const supports=new Map<number,number>()
    for(let i=0;i<parts.length;i+=stride){
      if(parts[i]===Shape.Mass && (parts[i+2]&255)===Tile.Fan){
        assert.ok(i<ends[2]*stride,'fan housing missing at orbit range')
        assert.ok(Math.abs(parts[i+12])+parts[i+3]*.5 < w*.5)
        assert.ok(Math.abs(parts[i+14])+parts[i+11]*.5 < d*.5)
        assert.ok(Math.abs(parts[i+14])-parts[i+11]*.5 > .21,'beacon lens intersects housing')
        supports.set(parts[i+14],parts[i+13]+parts[i+7]*.5)
      }
    }
    assert.equal(supports.size,2)
    for(let i=ends[3]*stride;i<parts.length;i+=stride)if(parts[i]===Shape.Exhaust){
      const support=supports.get(parts[i+14])
      const bottom=parts[i+13]-parts[i+7]*.5
      assert.ok(support!==undefined && Math.abs(bottom-support)<.01)
      supports.delete(parts[i+14])
    }
    assert.equal(supports.size,0)
  }
})
