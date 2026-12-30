import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {coordinates, featured, Gazetteer,hasLocalScript} from '../../src/core/catalog'
import {districtGrid} from '../../src/systems/geo/tiles'

test('decimal locations parse locally and round to a stable neighborhood',()=>{
  const pin=coordinates(' 35.681249, 139.767135 ')!
  assert.equal(pin.offline,false)
  assert.equal(pin.code,'PIN')
  assert.deepEqual([pin.lat,pin.lon],[35.681,139.767])
  assert.deepEqual(pin,coordinates('35.681° N 139.767° E'))
  assert.equal(pin.id,coordinates('35.681 139.767')?.id)
  assert.ok(!featured.some(p=>p.id===pin.id))
  assert.equal(coordinates('34.5°S, 117.1°W')?.lon,-117.1)
  assert.equal(coordinates('34.5°S, 117.1°W')?.lat,-34.5)
  assert.equal(coordinates('0, 180')?.id,coordinates('0, -180')?.id)
  assert.equal(coordinates('−50; 75')?.lat,-50)
  for(const input of ['25,229','90.8,2','-80.0,2','-52 N 23 W','10,20,30','5.30 180.3','4..2 30','Paris 3','23°E,45°S','35.62','0,--3','0,1e3','1-4'])
    assert.equal(coordinates(input),undefined,input)
  const g=new Gazetteer()
  assert.equal(g.find('35.681,139.767')[0].id,pin.id)
  for(const pos of ['45,2','-79.998,-179.999','0,180','0,0','79.9,179.998']){
    const grid=districtGrid(coordinates(pos)!,'/{z}/{x}/{y}')
    assert.ok(grid.tiles.length>0&&grid.tiles.length<=25)
    for(const tile of grid.tiles)assert.match(tile.url,/^\/14\/\d+\/\d+$/)
  }
})

test('city queries rank exact matches and support local scripts without a search service',async t=>{
  const existing=globalThis.fetch,requests:string[]=[]
  t.after(()=>{globalThis.fetch=existing})
  globalThis.fetch=async url=>{
    const path=String(url)
    requests.push(path)
    assert.ok(['/cities.json','/geo/local-names.json'].includes(path))
    return new Response(readFileSync(new URL('../../public'+path,import.meta.url),'utf8'))
  }
  const g=new Gazetteer()
  await g.load()
  assert.deepEqual(requests,['/cities.json'])
  assert.ok(g.count>30000)
  for(const [q,value] of [['Paris, France','Paris'],['Tour Eiffel','Paris'],['Burj Khalifa','Dubai'],['New York','New York'],['Chicago, IL','Chicago'],['New York, NY','New York'],['York','York']]){
    const first=g.find(q)[0]
    assert.equal(first?.name,value,q)
  }
  assert.equal(g.find('Cocoon Tower')[0].id,g.find('Tokyo')[0].id)
  assert.equal(g.find('東京都庁')[0].id,g.find('Tokyo')[0].id)
  assert.equal(g.find('The Shard')[0].id,g.find('London')[0].id)
  assert.equal(g.find('Tower Bridge')[0].id,g.find('London')[0].id)
  assert.equal(g.find('Marina Bay Sands')[0].id,g.find('Singapore')[0].id)
  assert.equal(g.find('ArtScience Museum')[0].id,g.find('Singapore')[0].id)
  assert.equal(g.find('Jin Mao Tower')[0].id,g.find('Shanghai')[0].id)
  assert.equal(g.find('Paris')[0].lat,48.858)
  assert.equal(g.find('Dubai')[0].lon,55.275)
  assert.equal(g.find('Dubai')[0].offline,true)
  assert.equal(hasLocalScript('São Paulo'),false)
  assert.equal(hasLocalScript('서울'),true)
  assert.equal(hasLocalScript('35.45°, 148.6°'),false)
  assert.equal(g.find('São Paulo')[0].id,g.find('Sao Paulo')[0].id)
  await Promise.all([g.localNames(),g.localNames()])
  assert.equal(requests.length,2)
  for(const [q,english] of [['東京','Tokyo'],['서울','Seoul'],['北京','Beijing'],['Москва','Moscow'],['دبي','Dubai'],['मुंबई','Mumbai']]){
    const found=g.find(q)[0]
    assert.equal(found?.name,english,q)
    assert.equal(found?.id,g.find(english)[0]?.id)
  }
  assert.equal(g.find('Tokyo').filter(p=>p.name==='Tokyo').length,1)
  assert.ok(g.find('New',3).length<=3)
  assert.equal(requests.length,2)
})
