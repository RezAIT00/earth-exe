import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { prepareCity } from '../../src/core/city'
import { Director, FIXED } from '../../src/core/disasters'
import type { Context, Frame, Hit, MapData, SimEvent, Tier, XZ } from '../../src/core/types'
import structure from '../../src/systems/fracture'
import { buildGround } from '../../src/systems/ground/geometry'
import { homeSites, prepareHomes } from '../../src/systems/homes/layout'
import { worldAt } from '../../src/systems/homes/contract'
import { Pool } from '../../src/systems/shops/pool'
import { design } from '../../src/systems/shell/design'
import create from '../../src/systems/powers/shatter'
import { budget, fracture } from '../../src/systems/powers/shatter/fracture'
import { pavement, surface } from '../../src/systems/powers/shatter/surface'

const outline:XZ[] = [[-8,-9],[8,-9],[8,0],[-8,0]]
const hit:Hit = {type:'shatter',x:1.02,y:6.2,z:0,dx:0,dz:-1,seed:100,energy:.075,radius:4.2}
const map = ():MapData => ({
  id:'t',name:'Test',lat:0,lon:0,country:'',radius:200,attribution:'',
  buildings:[{outline,height:16}],areas:[],roads:[],
})
function scene(tier:Tier='high', data=map()) {
  const city=prepareCity(data), camera=new T.PerspectiveCamera(55,1.6,.1,1000)
  city.buildings[0].style = 0
  camera.position.set(0,6,18)
  camera.lookAt(0,4,0)
  camera.updateMatrixWorld()
  const root = new T.Group(), scene = new T.Scene()
  scene.add(root)
  const frame = {time:0,realTime:0,paused:false,disasters:[],mode:'street',daylight:1,
    wind:new T.Vector2(2,4),sun:new T.Vector3(.5,.7,.2).normalize()} as unknown as Frame
  const calls:Hit[] = []
  const ctx = {city,camera,frame,root,scene,tier,mobile:tier==='low',hit:(h:Hit)=>calls.push(h),
    waterHeight:()=>-1.8,shake:()=>assert.fail('No camera shake')} as unknown as Context
  const system = create(ctx)
  ctx.emit=(e:SimEvent)=>system.onEvent!(e)
  const update=(time:number)=>{frame.time=time;system.update!(frame)}
  const strike=(h=hit)=>ctx.emit({kind:'hit',hit:h})
  const meshes=()=> (root.getObjectByName('Shatter')?.children??[]) as T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>[]
  const visible=()=>meshes().filter(m=>m.visible)
  return {ctx,system,calls,update,strike,meshes,visible}
}

test('director emits exactly one low-energy hit on tick 1, reproducible across the full strength range',()=>{
  const {ctx,calls,system}=scene()
  const director=new Director(ctx)
  for (const strength of [.5,1,1.6]) {
    const action=director.plan('shatter',hit.x,hit.y,hit.z,0,-1,strength,70)
    for (let replay=0;replay<2;replay++) {
      calls.length=0
      assert.ok(director.trigger(action))
      assert.equal(calls.length,0)
      for(let tick=1;tick<=165;tick++) {
        director.step()
        assert.equal(calls.length,1)
      }
      assert.equal(director.active.length,0)
      assert.deepEqual(calls[0],{...hit,radius:4.2*(.24+.76*strength),seed:action.seed,energy:.075*strength})
      assert.ok(calls[0].energy > 0 && calls[0].energy < .13)
    }
  }
  system.dispose()
})

test('repeated glass hits leave structural support intact and produce no heat',()=>{
  const {ctx,system}=scene(), physics=structure(ctx), events:SimEvent[]=[]
  ctx.emit=e=>events.push(e)
  for(let i=0;i<48;i++) {
    physics.onEvent!({kind:'hit',hit:{...hit,energy:.12,seed:i}})
    physics.step!(FIXED)
  }
  assert.equal(ctx.city.buildings[0].brokenPanes,48)
  assert.deepEqual(events,[],'a local crack must not broadcast a whole-storey glass event')
  assert.ok(ctx.city.sections.every(s=>s.phase==='intact' && s.heat===0 && s.integrity===1))
  physics.onEvent!({kind:'ui',action:'reset'})
  assert.equal(ctx.city.buildings[0].brokenPanes??0,0)
  physics.dispose()
  system.dispose()
})

test('roof aggregate and road grit stay opaque, and only a wall bills a pane',()=>{
  const {ctx,system}=scene()
  const physics=structure(ctx)
  const b=ctx.city.buildings[0]
  const top={...hit,x:0,y:16,z:-4},road={...hit,x:0,y:0,z:6}
  for(const h of [top,road,hit]) {
    const site=surface(ctx,h)
    assert.equal(site.kind,h===top?'roof':h===road?'ground':'wall')
    const {marks,shards}=fracture(site,h,0,0,false,false)
    assert.ok(marks.length&&shards.length)
    for(let i=10;i<marks.length;i+=12)assert.equal(marks[i]>0,h===hit)
    for(let i=18;i<shards.length;i+=20)assert.equal(shards[i]>0,h===hit)
    physics.onEvent!({kind:'hit',hit:{...h,shatterSurface:site}})
  }
  assert.equal(b.brokenPanes,1);assert.equal(b.roofChips,1);assert.equal(b.integrity,1)
  physics.onEvent!({kind:'ui',action:'reset'})
  assert.equal(b.brokenPanes,0);assert.equal(b.roofChips,0)
  physics.dispose();system.dispose()
})

test('a distant crack remains visible to the close-up for its lifetime and clears on view change',()=>{
  const {ctx,strike,update,visible,system}=scene()
  ctx.camera.position.z=1100
  ctx.camera.updateMatrixWorld()
  ctx.frame.mode='orbit'
  strike();update(.3)
  assert.ok(ctx.glassImpact);assert.equal(visible().length,3)
  update(2.75)
  assert.equal(ctx.glassImpact,undefined);assert.equal(visible().length,0)
  strike();update(3);assert.ok(ctx.glassImpact)
  ctx.frame.mode='street'
  update(3.2);assert.equal(ctx.glassImpact,undefined)
  system.dispose()
})

test('pick uses the actual reversed, oblique setback and its exposed roof',()=>{
  const data=map()
  const plan:XZ[]=[[-4,-5],[0,-7],[4,-5],[0,-3]]
  data.buildings[0].steps=[[8,plan.reverse()]]
  const {ctx,system}=scene('high',data)
  const s=surface(ctx,{...hit,x:2,z:-4,y:11})
  assert.equal(s.kind,'wall')
  assert.equal(s.section,ctx.city.sections[1])
  assert.ok(s.normal.distanceTo(new T.Vector3(1,0,2).normalize())<1e-6)
  assert.ok(Math.abs(s.center.x+2*s.center.z+6)<1e-6)
  assert.ok(s.right.clone().cross(s.up).distanceTo(s.normal)<1e-6)
  for(const [x,y,z] of [[0,16,-5],[6,8,-5]]) {
    const roof=surface(ctx,{...hit,x,y,z})
    assert.equal(roof.kind,'roof')
    assert.equal(roof.normal.y,1)
    assert.equal(roof.center.y,y)
  }
  system.dispose()
})

test('residential survey picks resolve to inset glass and a real pitched roof',()=>{
  const data=map()
  data.id='evanston'
  data.buildings[0]={outline,kind:'house',height:8,storeys:2}
  data.roads=[{path:[[-60,16],[60,16]],kind:'residential',width:8}]
  prepareHomes(data)
  const {ctx,system}=scene('high',data)
  const house=homeSites(ctx.city)[0]
  const opening=design(house).elevations[0].floors[1].openings.find(o=>o.kind==='window')!
  const [x,z]=worldAt(house,(opening.l+opening.r)/2,house.d/2)
  const wall=surface(ctx,{...hit,x,z,y:(opening.b+opening.t)/2})
  assert.equal(wall.kind,'wall')
  assert.ok(Math.abs(wall.center.z-z+.088)<.0001)
  const [rx,rz]=worldAt(house,house.w*.25,house.d*.25)
  const roof=surface(ctx,{...hit,x:rx,z:rz,y:house.ridge})
  assert.equal(roof.kind,'roof')
  assert.ok(roof.center.y<house.ridge && roof.center.y>house.eave)
  assert.ok(roof.normal.y>0 && roof.normal.y<1)
  system.dispose()
})

test('active display glass is ahead of the building, stale shop slots are ignored',()=>{
  const {ctx,system}=scene()
  const pool=new Pool(true), shop=new T.Mesh(pool.geometry,new T.MeshBasicMaterial())
  shop.name='Street shops'
  ctx.root.add(shop)
  pool.update([{building:ctx.city.buildings[0], x:0,z:0,nx:0,nz:1,width:8,depth:1,seed:11,
    sign:2,distance:4,coverage:1,trim:1,selected:1,close:true}],1)
  const h={...hit,x:2.4,y:1.47}
  assert.ok(Math.abs(surface(ctx,h).center.z-(.01+.246*.595))<.0001)
  pool.update([],2)
  assert.equal(surface(ctx,h).center.z,0)
  system.dispose()
  assert.equal(shop.parent,ctx.root)
  pool.geometry.dispose()
  shop.material.dispose()
})

test('pavement follows street, raised walk and damaged ground, and leaves no marks on water',()=>{
  const data=map()
  data.roads=[{kind:'residential',path:[[-60,7],[60,7]],width:8}]
  const {ctx,system,strike,update,visible}=scene('high',data)
  const group=new T.Group()
  group.name='Ground'
  ctx.root.add(group)
  for(const p of buildGround(data)) group.add(new T.Mesh(p.geometry))
  assert.ok(Math.abs(pavement(ctx,0,7)!-.025)<.00001)
  assert.ok(Math.abs(pavement(ctx,0,12)!-.16)<.00001)
  strike({...hit,y:0,z:7})
  update(3)
  const [mark]=visible()
  assert.ok(mark.geometry.getAttribute('fracture').getZ(0)<0)
  ctx.groundDamage=()=>-.8
  assert.equal(pavement(ctx,0,7),-.8)
  update(3.1)
  assert.equal(visible().length,0)
  ctx.groundDamage=undefined
  group.removeFromParent()
  ctx.city.waterAt=()=>true
  strike({...hit,y:0,z:7})
  update(6)
  assert.equal(visible().length,0)
  system.dispose()
  for (const o of group.children) if (o instanceof T.Mesh) {o.geometry.dispose();o.material.dispose()}
})

for (const tier of ['low','high'] as const) {
  test(tier+' fractured panels cover the opening once, and ejected triangles match it exactly',()=>{
    const {ctx,system}=scene(tier), low=tier==='low', limits=budget(low)
    const pane=surface(ctx,hit)
    for (const width of [.31,1.87]) for(let seed=0;seed<12;seed++) {
      const site={...pane,width,height:1.99}
      const h={...hit,x:3,y:8,seed}
      const {marks,shards,mist}=fracture(site,h,0,0,low,false)
      assert.ok(marks.length<=limits.vertices*12 && shards.length<=limits.shards*20)
      assert.equal(mist.length,limits.spray*10)
      assert.ok(marks.every(Number.isFinite) && shards.every(Number.isFinite) && mist.every(Number.isFinite))
      let total=0, released=0
      for(let i=0;i<marks.length;i+=36) {
        const area=((marks[i+12]-marks[i])*(marks[i+25]-marks[i+1])-
                    (marks[i+13]-marks[i+1])*(marks[i+24]-marks[i]))*.5
        assert.ok(area>0,'no inverted triangles at narrow corners')
        total+=area
        if (marks[i+9]<0) continue
        for(let j=0;j<3;j++) for(let k=0;k<3;k++)
          assert.equal(shards[released*20+3*j+k],marks[i+12*j+k])
        assert.equal(shards[released*20+16],marks[i+9])
        assert.ok(shards[released*20+11]>0)
        released++
      }
      assert.ok(Math.abs(total-site.width*site.height)<1e-5)
      assert.equal(released*20,shards.length)
    }
    system.dispose()
  })

  test(tier+' lazy allocation, pause, replay, pooled stacking, persistent marks and disposal',()=>{
    const {ctx,system,update,strike,visible,meshes,calls}=scene(tier)
    strike({...hit,type:'burn'})
    update(0)
    assert.equal(meshes().length,0)
    strike()
    update(.2)
    assert.equal(visible().length,3)
    const [web,plates,spray]=meshes()
    const data=web.geometry.getAttribute('position') as T.InterleavedBufferAttribute
    const sample=data.array.slice(0,web.geometry.drawRange.count*12)
    const version=data.data.version
    ctx.frame.paused=true
    ctx.frame.realTime=82
    update(.2)
    assert.equal(data.data.version,version)
    assert.equal(plates.material.uniforms.clockTime.value,.2)
    ctx.frame.paused=false
    update(18)
    assert.deepEqual(visible(),[web])
    ctx.emit({kind:'ui',action:'reset'})
    assert.equal(visible().length,0)
    update(0)
    strike()
    update(.2)
    assert.deepEqual(sample,data.array.slice(0,sample.length))
    for(let i=0;i<20;i++) strike({...hit,x:i*.7-7,seed:i})
    update(.27)
    assert.equal(meshes().length,3)
    assert.equal(visible().length,3)
    assert.equal(spray.geometry.instanceCount,8*budget(tier==='low').spray)
    assert.ok(plates.geometry.instanceCount<=8*budget(tier==='low').shards)
    ctx.frame.mode='globe'
    update(.3)
    assert.equal(visible().length,0)
    ctx.frame.mode='street'
    update(3.2)
    assert.deepEqual(visible(),[web])
    ctx.city.sections[0].phase='falling'
    update(3.3)
    assert.equal(visible().length,0)
    assert.deepEqual(calls,[])
    let disposed=0
    for (const mesh of meshes()) {
      mesh.geometry.addEventListener('dispose',()=>disposed++)
      mesh.material.addEventListener('dispose',()=>disposed++)
    }
    system.dispose()
    assert.equal(disposed,6)
    assert.equal(ctx.root.children.length,0)
  })
}

test('reduced motion suppresses flashes and limits spray',()=>{
  const {ctx,strike,update,meshes,system}=scene()
  ctx.frame.reducedMotion=true
  strike()
  update(.17)
  const [,plates,spray]=meshes()
  assert.equal(plates.material.uniforms.sparkle.value,0)
  assert.ok(spray.geometry.instanceCount<budget(false).spray/2)
  system.dispose()
})
