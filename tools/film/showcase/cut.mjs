// In and out points are native game frames, with the out point exclusive.
// Both halves of the Earth shot use the same uninterrupted camera move.
import assert from 'node:assert/strict'
export const dir='artifacts/film/earth-showcase'
export const rate=30
export const sceneCount=1350
export const maps='Map data © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright. OpenFreeMap and © OpenMapTiles. Adapted Lower Manhattan aerial photography © City of New York, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. Earth imagery adapted from NASA Earth Observatory.'
export const credit='Earth.exe. A fictional disaster simulator. In-engine footage captured frame by frame with cinematic cameras. '+maps
const arr=[
  // Dawn to dusk. The impact is one continuous shot through the turn in the score.
  ['dive', 87,207,'Earth from orbit to the coast of New York','hook'],
  ['entry', 0,62,'Lower Manhattan from above'],
  ['fern', 19,45,'Evanston, close on fern leaves'],
  ['grove', 26,62,'Evanston, sunlight in the grass'],
  ['bay', 13,69,'Singapore, Marina Bay'],
  ['lake', 0,39,'Chicago, the Loop at sunset'],
  ['tocho', 5,55,'Tokyo, the twin towers of Shinjuku'],
  ['neon', 21,67,'Singapore, the Supertree Grove'],
  ['night', 3,48,'Paris, the Eiffel Tower after dark'],
  ['london', 0,205,'London, a meteor hits Tower Bridge','pivot'],
  ['storm', 16,51,'Paris, lightning on the antenna'],
  ['tidal', 55,145,'Singapore, a wave sweeps over the marina'],
  ['fall', 114,204,'Tokyo, the twin towers fold in an earthquake'],
  ['twister', 151,211,'Chicago, a tornado crosses the Loop'],
  ['neoncut', 17,77,'Singapore, a laser cuts through the Supertrees'],
  ['vortex', 154,274,'Shanghai, skyscrapers spiral into a black hole'],
  ['peak', 11,134,'Dubai, a blast races through downtown'],
  ['dive', 0,87,'Earth from orbit','title'],
]
let frame=0
export const cuts=arr.map(([key,from,to,what,panel])=>{
  const start=frame
  frame+=to-from
  return {key,from,to,start,end:frame,what,panel}
})
assert.equal(frame,sceneCount)
assert.equal(cuts[0].from,cuts.at(-1).to)
assert.equal(cuts.find(c=>c.key==='london').start+120,600)
assert.equal(cuts.at(-1).start,1263)
if(process.argv[1]?.endsWith('cut.mjs'))console.table(cuts.map(c=>({key:c.key,start:c.start,seconds:(c.start/rate).toFixed(2),len:c.end-c.start})))
