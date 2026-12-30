import test from 'node:test'
import assert from 'node:assert/strict'
import {measuredTiers} from '../../src/systems/geo/profiles'
import {area} from '../../src/systems/geo/clip'
import {rectangle} from '../../src/systems/landmarks/plan'

function part(base:number,height:number,w:number,d:number,x=0,z=0){
  return {outline:rectangle(w,d,x,z),size:w*d,base,height}
}
test('measured podiums and upper towers retain the actual elevation and location of each setback',()=>{
  const lower=part(0,26,68,58)
  const middle=part(25,148,31,32,15,11)
  const upper=part(148,236,26,20,15,11)
  const body=part(0,236,68,58)
  const steps=measuredTiers(body,[lower,upper,middle,part(205,244,2,6)])
  assert.deepEqual(steps,[[25,middle.outline],[148,upper.outline]])
  assert.deepEqual(measuredTiers(body,[part(0,26,68,58),part(0,236,31,32,15,11)]),[[26,middle.outline]])
})
test('adjacent bays of a tower form a common slab and a gap between separate towers stays open',()=>{
  const podium=part(0,20,100,100),body=part(0,120,100,100)
  const left=part(20,120,25,32,-12.5),right=part(20,120,25,32,12.5)
  const steps=measuredTiers(body,[podium,left,right])!
  assert.equal(steps[0][0],20)
  assert.equal(area(steps[0][1]),1600)
  assert.deepEqual(steps,measuredTiers(body,[right,left,podium]))
  assert.equal(measuredTiers(body,[podium,left,part(20,120,25,32,37.5)]),undefined)
})
test('a tiny roof box, a neighboring tower and a suspended deck cannot replace the building',()=>{
  const body=part(0,120,50,50),ground=part(0,18,50,50)
  assert.equal(measuredTiers(body,[ground,part(18,120,4,4)]),undefined)
  assert.equal(measuredTiers(body,[ground,part(18,120,15,25,22)]),undefined)
  assert.equal(measuredTiers({...body,base:5},[ground,part(18,120,15,25)]),undefined)
  assert.equal(measuredTiers(body,[ground,part(18,62,12,27)]),undefined)
})
