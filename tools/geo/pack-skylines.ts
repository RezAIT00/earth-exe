// Rebuild the editable district snapshots. The default mode is cache-only.
// node --import tsx tools/geo/pack-skylines.ts [--fetch-missing] [--ship]
import {statSync,existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {skylineCities} from '../../src/core/catalog'
import {fetchMap} from '../../src/systems/geo'
import {agent,planet} from '../../src/systems/geo/tiles'
import {panorama,panoramaGrid} from './panorama'
import {contextGrid} from '../../src/systems/geo/background'
const root=process.argv.includes('--ship')?'public/geo':'artifacts/district-packs'
mkdirSync(root,{recursive:true})
const missing=new Set<string>()
const dataset='artifacts/catalog/tiles/'
function cacheKey(url:string){
  assert(url===planet||url.startsWith(planet+'/'),'Unexpected map request')
  return url.slice(url.indexOf('/planet')+1).replace(/[^a-zA-Z0-9_-]/g,'_')
}

// Download into a snapshot-specific cache *before* decoding. The live loader
// returns as soon as the foreground finishes, which can race a slow coast.
if(process.argv.includes('--fetch-missing')){
  mkdirSync(dataset,{recursive:true})
  async function prime(url:string){
    const file=dataset+cacheKey(url)
    if(existsSync(file))return
    const response=await fetch(url,{headers:{'User-Agent':agent},credentials:'omit',signal:AbortSignal.timeout(30000)})
    assert.equal(response.status,200,'Could not download '+url+' ('+response.status+')')
    const body=new Uint8Array(await response.arrayBuffer())
    assert(body.length>0 && body.length<=45000000,'Invalid tile size')
    if(url===planet) JSON.parse(new TextDecoder().decode(body))
    writeFileSync(file,body)
  }
  await prime(planet)
  const template=JSON.parse(readFileSync(dataset+cacheKey(planet),'utf8')).tiles?.[0]
  assert(typeof template==='string' && template.startsWith(planet+'/') && template.includes('{z}/{x}/{y}'),'Unsupported map tile source')
  for(const info of skylineCities){
    const tiles=[...panoramaGrid(info,template).tiles,...contextGrid(info,template).tiles]
    assert(tiles.length<=68)
    console.log('Checking',tiles.length,'cached tiles for',info.name)
    let bytes=0
    for(const tile of tiles){
      await prime(tile.url)
      bytes+=statSync(dataset+cacheKey(tile.url)).size
      assert(bytes<=45000000,'Area exceeds its offline download budget')
    }
  }
}

globalThis.fetch=async url=>{
  const key=cacheKey(String(url))
  try{return new Response(new Uint8Array(readFileSync(dataset+key)))}
  catch(e){missing.add(key);throw Error('Missing cached tile '+key+'. Run with --fetch-missing.',{cause:e})}
}
const template=JSON.parse(readFileSync(dataset+cacheKey(planet),'utf8')).tiles[0]
const terrain=process.argv.includes('--ship')?'public/fringe':root+'/fringe'
mkdirSync(terrain,{recursive:true})
const packs=[]
for(const info of skylineCities){
  const {fringe:f,...map}=await fetchMap(info,new AbortController().signal)
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(f&&map.buildings.length>=15&&map.roads.length)
  assert.equal(missing.size,0,'Run with --fetch-missing to cache '+[...missing])
  assert.ok(f.background?.length,'Missing surrounding terrain for '+info.name)
  const {high,low,result}=await panorama(info,template,url=>readFileSync(dataset+cacheKey(url)))
  assert(result.count>=100&&result.count<=13800)
  f.records=result.records;f.count=result.count
  const records=Array.from(new Uint8Array(f.records.buffer,f.records.byteOffset,f.records.byteLength))
  const fringe={bounds:f.bounds,count:f.count,records,land:Array.from(f.land),roads:Array.from(f.roads),
    ...(f.background?{background:Array.from(f.background)}:{})}
  const file=Buffer.from(JSON.stringify({...map,offline:true,fringe}))
  packs.push({file,id:info.id,high,low})
  console.log(info.name,map.buildings.length,map.roads.length,map.areas.length,f.count,f.background?.length,file.length)
}
for(const {file,id,high,low} of packs){
  writeFileSync(root+'/'+id+'.json',file)
  writeFileSync(terrain+'/'+id+'.webp',high)
  writeFileSync(terrain+'/'+id+'-low.webp',low)
}
console.log('Pack bytes',packs.reduce((n,b)=>n+b.file.length,0))
