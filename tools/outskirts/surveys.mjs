// Fetch only missing survey crops, sequentially. The shared aerial
// cache takes precedence over the local outskirts cache.
import {aerial} from './naip.mjs'
const cities=process.argv.slice(2)
for(const id of cities.length?cities:['evanston','nyc','sf','chicago']){
  console.log(await aerial(id,8200,4096))
}
console.log(await aerial('evanston',1110,4096))
console.log(await aerial('evanston',2140,2560))

