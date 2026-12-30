import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {Group,PerspectiveCamera,Texture,Vector2,Vector3,InstancedMesh} from 'three'
import type {Context,MapData} from '../../src/core/types'
import {PropGrid} from '../../src/core/props'
import {prepareCity} from '../../src/core/city'
import {prepareHomes} from '../../src/systems/homes/layout'
import {layout} from '../../src/systems/streets/layout'
import {meadow} from '../../src/systems/meadow'
import {readLibrary} from '../../src/systems/meadow/atlas'
import {ecology} from '../../src/systems/meadow/scatter'
import {bounds,clearing,edge,footway,ground,inWood,trailX} from '../../src/systems/meadow/trail'
import {shrubGeometry} from '../../src/systems/meadow/brush'
import {woodland} from '../../src/systems/forest'
import {stems} from '../../src/systems/forest/natives'

const map=JSON.parse(readFileSync('public/geo/evanston.json','utf8')) as MapData
prepareHomes(map)
const city=prepareCity(map)
const trees=layout(city).filter(s=>s.native)
const binary=(p:string)=>Uint8Array.from(readFileSync('public/'+p)).buffer

test('park connects to the sidewalk and both worn tracks are free of fixed tree trunks',()=>{
  const {left,right,north,south}=bounds
  assert.ok(trees.length>88)
  for(const t of trees){
    assert.equal(t.kind,'tree')
    assert.ok(inWood(t.x,t.z))
    assert.ok(footway(t.x,t.z)>2.48)
    assert.ok(!city.waterAt(t.x,t.z))
  }
  assert.ok(footway(404.8,196)<.04)
  for(let z=north;z<=south;z+=.25){
    const x=trailX(z)
    assert.equal(footway(x,z),0)
    assert.equal(ground(left,z),.152)
    assert.equal(ground(right,z),.152)
    assert.ok(Math.abs(ground(x,z)-ground(trailX(z+.25),z+.25))<.163)
  }
  assert.ok(ground(387,268)>1)
  assert.equal(clearing(422,217),1)
  assert.equal(edge(right+1,217),0)
})

test('ground vegetation is seeded, respects paths and includes deep and sun-loving plants',()=>{
  const a=ecology(trees),b=ecology(trees)
  assert.ok(a.length>8400)
  assert.equal(a.length,b.length)
  for(const t of a){
    assert.equal(t.y,b[t.id].y)
    assert.equal(t.x,b[t.id].x)
    assert.equal(t.type,b[t.id].type)
    assert.ok(inWood(t.x,t.z))
    if(t.type==='sapling'||t.type==='boulder'||t.type==='stone')assert.ok(footway(t.x,t.z)>1.36)
    if(t.type==='sunburst')assert.ok(clearing(t.x,t.z)>.01)
  }
  for(const kind of ['bracken','fern','bush','boulder','root','ray','sunburst','sapling'])
    assert.ok(a.some(t=>t.type===kind),kind)
})

test('all compressed vegetation meshes have valid indices, finite metric positions and in-tile UVs',()=>{
  const bytes=binary('wood/specimens.bin')
  const bank=readLibrary(bytes)
  for(const {scan} of stems)for(let level=0;level<3;level++){
    assert.ok(bank.has('wood'+scan+'_'+level))
    assert.ok(bank.has('branch'+scan+'_'+level))
  }
  for(const [id,g] of bank){
    const n=g.getAttribute('position').count
    assert.equal(n,g.getAttribute('normal').count)
    assert.equal(n,g.getAttribute('uv').count)
    assert.ok(g.index!.count>30,id)
    assert.equal(g.index!.count%3,0)
    assert.ok(g.index!.array.every(i=>i<n))
    g.computeBoundingSphere()
    assert.ok(g.boundingSphere!.radius>0&&g.boundingSphere!.radius<12,id)
    const uv=g.getAttribute('uv')
    const a=Math.floor(uv.getX(0)*4),b=Math.floor(uv.getY(0)*4)
    for(let i=1;i<n;i++){
      assert.equal(Math.floor(uv.getX(i)*4),a)
      assert.equal(Math.floor(uv.getY(i)*4),b)
    }
    g.dispose()
  }
  assert.throws(()=>readLibrary(bytes.slice(0,-1)))
  assert.equal(binary('forest/branchlets.bin').byteLength,6*6144*12)
})

test('the same scrub plant retains its stems and loses triangles as the camera recedes',()=>{
  let cost=Infinity
  const origin=new Vector3()
  for(let i=0;i<3;i++){
    const g=shrubGeometry(i,91)
    if(!i)origin.fromBufferAttribute(g.getAttribute('position'),0)
    assert.ok(g.index!.count<cost)
    cost=g.index!.count
    const first=new Vector3().fromBufferAttribute(g.getAttribute('position'),0)
    assert.ok(first.distanceTo(origin)<.019)
    g.dispose()
  }
})

test('bombardment removes real limbs and plants, reset restores them, and unloading hands back ground queries',()=>{
  const root=new Group(),sites=new Group(),camera=new PerspectiveCamera(60,1.65,.15,4000)
  camera.position.set(404.8,2.425,196);camera.lookAt(392,3,207)
  const props=new PropGrid(),walkSurface=()=>.41
  sites.name='streets';sites.userData.sites=trees;root.add(sites)
  const frame={mode:'street',time:1,daylight:1,wind:new Vector2(1,1),disasters:[]}
  const ctx={root,camera,props,frame,walkSurface,city,tier:'high',mobile:false} as unknown as Context
  let active=true
  for(const p of trees)props.put(p.x,p.z,p.yaw,.4,.4,9,()=>active)
  const specimens=readLibrary(binary('wood/specimens.bin'))
  const textures=Array.from({length:6},()=>new Texture())
  const images=Array.from({length:4},()=>new Texture())
  const park=meadow(ctx,{specimens,textures,dispose(){
    for(const g of specimens.values())g.dispose()
    for(const t of textures)t.dispose()
  }},images[3])
  const field=woodland(ctx,{images,tips:binary('forest/branchlets.bin'),width:256,dispose(){for(const t of images)t.dispose()}},park.timber)
  const count=(part:string)=>{
    let n=0;root.traverseVisible(o=>{if(o instanceof InstancedMesh&&o.name.startsWith('Grove / '+part))n+=o.count})
    return n
  }
  const update=()=>{park.update!(ctx.frame);field.update!(ctx.frame)}
  const send=(e:Parameters<NonNullable<typeof field.onEvent>>[0])=>{park.onEvent!(e);field.onEvent!(e);update()}
  update()
  assert.equal(ctx.walkSurface!(290,222),.41)
  assert.equal(ctx.walkSurface!(390,283),ground(390,283))
  const living=count('wood'),fronds=count('fern')+count('filix')+count('bracken')
  assert.ok(living>1&&fronds>2)
  active=false
  send({kind:'hit',hit:{x:404,y:1,z:196,radius:126,energy:3,type:'meteor',seed:8}})
  assert.equal(count('wood'),0)
  assert.equal(count('fern')+count('filix')+count('bracken'),0)
  active=true
  send({kind:'ui',action:'reset'})
  assert.equal(count('wood'),living)
  assert.equal(count('fern')+count('filix')+count('bracken'),fronds)
  field.dispose();park.dispose()
  assert.equal(ctx.walkSurface,walkSurface)
  assert.equal(ctx.treeField,undefined)
  assert.equal(root.children.length,1)
})
