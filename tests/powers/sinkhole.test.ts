import assert from 'node:assert/strict'
import test from 'node:test'
import { DoubleSide, Group, InstancedMesh, Mesh, MeshBasicMaterial, PerspectiveCamera,
  Raycaster, Vector2, Vector3 } from 'three'
import type { Context, Disaster, Hit } from '../../src/core/types'
import create from '../../src/systems/powers/sinkhole'
import { floorAt, opening, pulse, releaseAt } from '../../src/systems/powers/sinkhole/pulse'
import { excavation, fissures } from '../../src/systems/powers/sinkhole/geometry'

function hole(id=1,strength=1):Disaster{
  return {type:'sinkhole',id,radius:79*(.24+.76*strength),strength,age:0,duration:10,
    x:id*16,z:-8,y:0,ox:id*16,oz:-8,dx:.8,dz:-.6,seed:Math.imul(id,878323)>>>0}
}

function fixture(low=false){
  const hits:Hit[]=[]
  const camera=new PerspectiveCamera(48,1,.1,5000)
  camera.position.set(0,110,400)
  const ctx={root:new Group(),camera,tier:low?'low':'high',mobile:false,city:{map:{id:'test',areas:[],roads:[]}},
    frame:{daylight:1,mode:'orbit',sun:new Vector3(.6,.8,0),wind:new Vector2(3,1),
      disasters:[],dt:1/60,time:0,paused:false,reducedMotion:false},
    hit:(h:Hit)=>hits.push(h)} as unknown as Context
  const fx=create(ctx)
  const start=(d:Disaster)=>{
    ctx.frame.disasters.push(d)
    fx.onEvent!({kind:'start',disaster:d})
  }
  const reset=()=>{
    ctx.frame.disasters=[]
    fx.onEvent!({kind:'ui',action:'reset'})
  }
  const update=()=>fx.update!(ctx.frame)
  return {ctx,hits,start,reset,update,fx}
}

test('fixed-step damage and floor follow the six failures at all strengths',()=>{
  const times=[44,60,119,190,258,321,370],energy=[.48,.82,1,1.12,1.18,.94,1.08]
  function simulate(strength:number){
    const {ctx,hits,fx}=fixture()
    const d=hole(3,strength)
    let r=0
    assert.equal(opening(d),0)
    assert.equal(floorAt(d,0),0)
    for(let tick=1;tick<=600;tick++){
      d.age=tick/60
      const before=hits.length
      pulse(ctx,d,tick)
      assert.equal(d.x,d.ox)
      assert.equal(d.z,d.oz)
      const radius=opening(d)
      assert.ok(radius>=r&&radius<=d.radius)
      if(tick<=24)assert.equal(radius,0)
      if(tick>=370)assert.equal(radius,d.radius)
      assert.ok(Math.abs(floorAt(d,0)+.64*radius)<1e-8)
      assert.ok(Math.abs(floorAt(d,radius)+.47*radius)<1e-8)
      const i=times.indexOf(tick)
      assert.equal(hits.length-before,Number(i>=0))
      if(i>=0){
        const h=hits.at(-1)!
        assert.deepEqual(h,{x:d.x,y:0,z:d.z,type:d.type,dx:d.dx,dz:d.dz,
          energy:energy[i]*strength,radius,seed:(d.seed^Math.imul(tick,0x9e3779b1))>>>0})
        assert.ok(h.radius>0)
      }
      r=radius
    }
    assert.equal(new Set(hits.map(h=>h.seed)).size,7)
    for(let i=0;i<=100;i++){
      d.age=releaseAt(i/100)
      assert.ok(Math.abs(opening(d)-d.radius*i/100)<1e-7)
    }
    fx.dispose()
    return hits
  }
  for(const s of [.5,1,1.6])assert.deepEqual(simulate(s),simulate(s))
})

test('actual triangular bed tracks walking height and encloses a vertical cavity',()=>{
  const d=hole(2,1.6)
  for(const low of [false,true]){
    const g=excavation(d.seed,d.radius,low)
    const mesh=new Mesh(g,new MeshBasicMaterial({side:DoubleSide}))
    const ray=new Raycaster()
    for(const age of [.71,2.68,10]){
      d.age=age
      const R=opening(d)
      mesh.scale.setScalar(R/d.radius)
      mesh.updateMatrixWorld(true)
      for(let i=0;i<24;i++){
        const a=i*2.39996+.318,c=Math.cos(a),s=Math.sin(a)
        const r=R*[.003,.21,.39,.61,.76,.81,.92,.995][i%8]
        ray.set(new Vector3(r*c,R,r*s),new Vector3(0,-1,0))
        const floor=floorAt(d,r)
        assert.ok(ray.intersectObject(mesh).some(hit=>Math.abs(hit.point.y-floor)<.001*R))
        ray.set(new Vector3(0,-.25*R,0),new Vector3(c,0,s))
        const wall=ray.intersectObject(mesh)[0]
        assert.ok(wall&&wall.distance>.88*R&&wall.distance<1.13*R)
      }
    }
    g.dispose();mesh.material.dispose()
  }
})

test('tension cracks sit just above roads, raised lawns and natural ground',()=>{
  const {ctx,fx}=fixture()
  const d=hole()
  ctx.city.map.id='evanston'
  ctx.city.map.roads.push({kind:'residential',width:12,path:[[-250,d.z],[250,d.z]]})
  ctx.soilHeight=(x,z)=>z>d.z+25?1.2:undefined
  const g=fissures(ctx,d,false),v=g.getAttribute('position')
  const heights=new Set<number>()
  for(let i=0;i<v.count;i+=2){
    const z=(v.getZ(i)+v.getZ(i+1))*.5
    const h=Math.round(v.getY(i)*1000)
    heights.add(h)
    assert.equal(h,z>25?1214:Math.abs(z)<6?39:194)
  }
  assert.equal(heights.size,3)
  g.dispose()
  fx.dispose()
})

test('slab transforms, pause, skip-ahead replay and persistence agree',()=>{
  for(const low of [false,true]){
    const {ctx,start,reset,update,fx,hits}=fixture(low)
    assert.equal(ctx.root.children.length,0)
    const d=hole()
    start(d)
    d.age=1.3;update()
    const group=ctx.root.children[0]
    const rocks=group.children.find(m=>m instanceof InstancedMesh) as InstancedMesh
    const wall=group.getObjectByName('Sinkhole | wall and bed') as Mesh
    assert.ok(group.children.length<8)
    assert.equal(wall.scale.x,opening(d)/d.radius)
    const initial=rocks.count
    d.age=4.2;update()
    assert.ok(initial>0&&rocks.count>initial)
    const before=rocks.instanceMatrix.array.slice(0,rocks.count*16)
    assert.ok(before.every(Number.isFinite))
    assert.ok(before.some((value,i)=>i%16===13&&value<-9))
    const version=rocks.instanceMatrix.version
    ctx.frame.paused=true
    update()
    assert.equal(rocks.instanceMatrix.version,version)
    reset()
    assert.equal(group.visible,false)
    ctx.frame.paused=false
    const again=hole()
    again.age=4.2
    start(again);update()
    assert.deepEqual(rocks.instanceMatrix.array.slice(0,rocks.count*16),before)
    ctx.frame.disasters=[]
    again.age=10;update()
    assert.equal(group.visible,true)
    assert.equal(wall.scale.x,1)
    assert.ok(rocks.count>initial)
    assert.equal(hits.length,0)
    let disposed=false
    wall.geometry.addEventListener('dispose',()=>disposed=true)
    fx.dispose()
    assert.equal(ctx.root.children.length,0)
    assert.ok(disposed)
  }
})

test('start order evicts the oldest active hole even with culled or expired slots',()=>{
  const {ctx,start,reset,update,fx}=fixture(true)
  const visible=()=>ctx.root.children.filter(o=>o.visible).map(o=>o.position.x).sort((a,b)=>a-b)
  for(let i=1;i<=4;i++){
    const d=hole(i)
    if(i===1)d.ox=d.x=3000
    d.age=9
    start(d)
  }
  update()
  assert.deepEqual(visible(),[32,48,64])
  for(let i=5;i<=8;i++){
    const d=hole(i)
    start(d);update()
    assert.deepEqual(visible(),[i-3,i-2,i-1,i].map(n=>n*16))
    d.age=10
  }
  ctx.frame.disasters=[]
  update()
  assert.deepEqual(visible(),[80,96,112,128])
  assert.equal(ctx.root.children.length,4)
  reset();update()
  assert.deepEqual(visible(),[])
  fx.dispose()
})

test('coincident cuts keep one complete lining, then expose a retained inner cut after eviction',()=>{
  const {ctx,start,update,fx}=fixture(true)
  const d=hole(1),smaller=hole(2,.5),twin=hole(3)
  for(const entry of [d,smaller,twin]){
    entry.x=entry.ox=0
    entry.age=10
    start(entry)
  }
  update()
  const groups=ctx.root.children
  assert.deepEqual(groups.map(g=>g.visible),[false,false,true])
  // The smaller and equal-radius pits are both retained. Growing the
  // original deeper than the rest leaves its own wall fully exposed.
  twin.age=1
  update()
  assert.deepEqual(groups.map(g=>g.visible),[true,false,false])
  for(let i=4;i<=5;i++)start({...hole(i),x:3000,ox:3000})
  update()
  assert.deepEqual(groups.map(g=>g.visible),[false,true,false])
  fx.dispose()
})
