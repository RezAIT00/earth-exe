import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { prepareCity } from '../../src/core/city'
import { Director, FIXED, MAX_EFFECTS } from '../../src/core/disasters'
import type { Context, Disaster, Frame, Hit, MapData, Tier, XZ } from '../../src/core/types'
import create from '../../src/systems/water'
import { seaGeometry, waveGeometry, impactGeometry, ringDetail, sprayGeometry } from '../../src/systems/water/geometry'
import { coastTexture } from '../../src/systems/water/textures'
import { along, courses } from '../../src/systems/water/harbor'
import { launchGeometry } from '../../src/systems/water/launch'
import { shoreGeometry } from '../../src/systems/water/shore'
import { reflectionSource } from '../../src/systems/water/reflections'
import { impactDuration, profile, SEA, seaLevel, waveLevel } from '../../src/systems/water/surface'

function rect(x:number,z:number,x2:number,z2:number):XZ[] {
  return [[x,z],[x2,z],[x2,z2],[x,z2]]
}
const map:MapData={
  radius:1000,id:'estuary',name:'Estuary',country:'',lat:0,lon:0,roads:[],attribution:'',
  areas:[{kind:'water',outline:rect(-900,-900,0,900),holes:[rect(-650,-50,-550,50)]}],
  buildings:[{height:160,outline:rect(40,-40,120,40).reverse()}]
}

function setup(tier:Tier='high') {
  const root=new THREE.Group(), scene=new THREE.Scene()
  const frame:Frame={
    dt:FIXED,time:0,realDt:FIXED,realTime:0,paused:false,speed:1,mode:'orbit',disasters:[],
    daylight:1,wind:new THREE.Vector2(6,-2),sun:new THREE.Vector3(-.56,.52,.65).normalize(),
    shake:0,reducedMotion:false,muted:true,volume:1
  }
  const hits:Hit[]=[]
  const ctx:Context={
    city:prepareCity(map), scene, root, camera:new THREE.PerspectiveCamera(), tier, mobile:false,frame,
    renderer:{} as THREE.WebGLRenderer,canvas:{} as HTMLCanvasElement,
    emit(e){water.onEvent!(e)},hit(h){hits.push(h)},shake(){},
    waterHeight(x,z):number{return water.height(x,z)}
  }
  const water=create(ctx), director=new Director(ctx)
  const meshes=root.children[0].children as THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>[]
  let tick=0
  function advance(to:number) {
    for (; tick<to; tick++) {
      frame.time=(tick+1)*FIXED
      director.step()
      for (const hit of hits) ctx.emit({kind:'hit',hit})
      hits.length=0
    }
    water.update!(frame)
  }
  return {water,ctx,director,advance,meshes,frame}
}

test('all meshes have finite data, valid 16-bit indices and a smaller phone budget',()=>{
  for (const [make,budget] of [[seaGeometry,28800],[waveGeometry,24400],
    [impactGeometry,9216],[sprayGeometry,2688]] as const) {
    let triangles=0
    for (const low of [false,true]) {
      const g=make(low), index=g.getIndex()!
      assert.ok(index.array instanceof Uint16Array)
      const vertices=g.getAttribute('position').count
      for (const attr of Object.values(g.attributes)) {
        assert.equal(attr.count,vertices)
        assert.ok(attr.array.every(Number.isFinite))
      }
      assert.ok(index.array.every(i=>i<vertices))
      assert.equal(index.count%3,0)
      if (!low) {
        triangles=index.count/3
        assert.ok(triangles<=budget)
      } else assert.ok(index.count/3<=triangles/2)
      if (make===seaGeometry) {
        g.computeBoundingBox()
        assert.ok(g.boundingBox!.min.x< -14000 && g.boundingBox!.max.z>14000)
      }
      g.dispose()
    }
  }
})

test('the curl doubles back, the outer tip is wet and the flood has tapered ends',()=>{
  const w:Disaster={type:'wave',id:1,seed:167,ox:0,oz:0,x:0,y:0,z:0,dx:.6,dz:.8,
    age:10,duration:18,radius:530,strength:1}
  assert.ok(profile.some(([x],i)=>i>0 && x<profile[i-1][0]))
  for (const strength of [.5,1,1.6]) {
    w.strength=strength
    const front=waveLevel(w,0,0)
    assert.ok(front>36 && front<132)
    assert.ok(waveLevel(w,-180,-240)>2)
    assert.equal(waveLevel(w,96,128),0)
    assert.equal(waveLevel(w,-600,-800),0)
    assert.equal(waveLevel(w,-.8*w.radius,.6*w.radius),0)
    assert.ok(waveLevel(w,-.77*w.radius,.5775*w.radius)<front*.1)
  }
  w.age=0
  assert.equal(waveLevel(w,0,0),0)
  w.age=w.duration
  assert.equal(waveLevel(w,0,0),0)
})

test('shore foam faces the water on islands and mainland, omitting open tile edges and overlaps',()=>{
  for (const reverse of [false,true]) {
    const edges=rect(-1000,-1000,0,1000),island=rect(-640,-100,-600,-60)
    if(reverse)edges.reverse()
    else island.reverse()
    const city=prepareCity({...map,areas:[
      {kind:'water',outline:edges,holes:[island]},
      {kind:'water',outline:rect(0,-1000,670,1000)}
    ]})
    let high=0
    for(const low of [false,true]) {
      const g=shoreGeometry(city,low)!,p=g.getAttribute('position'),uv=g.getAttribute('uv')
      assert.ok(g.index!.array.every(i=>i<p.count))
      assert.equal(p.count,uv.count)
      assert.ok(p.array.every(Number.isFinite))
      for(let i=0;i<p.count;i+=2){
        assert.equal(uv.getY(i),0)
        assert.ok(Math.abs(uv.getY(i+1)-7.4)<.00001)
        assert.ok(p.getX(i)<-500 || p.getX(i)===670)
        const [x,z]=[p.getX(i+1),p.getZ(i+1)]
        if(Math.abs(z)<999)assert.equal(city.waterAt(x,z),true)
      }
      if(!low)high=p.count
      else assert.ok(p.count<high)
      g.dispose()
    }
  }
  assert.equal(shoreGeometry(prepareCity({...map,areas:[]}),false),undefined)
})

test('launch geometry has valid indexed fittings, glass, navigation lights and a submerged hull',()=>{
  for(const fittings of [false,true]){
    let high=0
    for(const low of [false,true]){
      const g=launchGeometry(fittings,low)
      const p=g.getAttribute('position'),finish=g.getAttribute('finish')
      assert.ok(g.index!.array instanceof Uint16Array)
      assert.ok(g.index!.array.every(i=>i<p.count))
      for(const attr of Object.values(g.attributes)){
        assert.equal(attr.count,p.count)
        assert.ok(attr.array.every(Number.isFinite))
      }
      if(!fittings){
        g.computeBoundingBox()
        assert.ok(g.boundingBox!.min.y< -1 && g.boundingBox!.max.y>9)
        assert.ok(finish.array.some((v,i)=>!(i%2) && v===2))
        assert.ok(finish.array.some((v,i)=>i%2===1 && v>3))
      }
      if(!low)high=g.index!.count
      else assert.ok(g.index!.count<high)
      g.dispose()
    }
  }
})

test('moving a paused camera selects deck fittings without advancing the boats or the wake',()=>{
  const {ctx,frame,water,meshes}=setup()
  const boats=ctx.root.getObjectByName('Water | harbor launches') as THREE.InstancedMesh
  const details=ctx.root.getObjectByName('Water | deck equipment') as THREE.InstancedMesh
  const shore=ctx.root.getObjectByName('Water | shore break') as THREE.Mesh
  const wake=ctx.root.getObjectByName('Water | prop wash') as THREE.Mesh
  const p=new THREE.Matrix4()
  boats.getMatrixAt(0,p)
  const first=boats.instanceMatrix.version
  const vertices=wake.geometry.getAttribute('position') as THREE.BufferAttribute
  const previous=vertices.version
  frame.paused=true
  ctx.camera.position.setFromMatrixPosition(p).addScalar(5)
  water.update!(frame)
  assert.ok(details.count>0)
  assert.ok(meshes[0].material.uniforms.launch.value.z || meshes[0].material.uniforms.launch.value.w)
  ctx.camera.position.y=1000
  water.update!(frame)
  assert.equal(details.count,0)
  assert.equal(shore.visible,false)
  assert.equal(boats.instanceMatrix.version,first)
  assert.equal(vertices.version,previous)
  frame.mode='globe'
  water.update!(frame)
  for(const item of [boats,details,shore,wake])assert.equal(item.visible,false)
  water.dispose()
  assert.equal(ctx.root.children.length,0)
})

test('chart respects island holes, winding, structural changes and unchanged uploads',()=>{
  const city=prepareCity(map)
  const {texture,extent,refresh}=coastTexture(city,true)
  const n=texture.image.width, pixels=texture.image.data!
  function read(x:number,z:number,channel:number) {
    const bin=(value:number)=>Math.floor((value/extent+1)*n/2)
    return pixels[4*(bin(x)+n*bin(z))+channel]
  }
  assert.equal(read(-400,0,3),255)
  assert.equal(read(-600,0,3),0)
  assert.equal(read(200,0,3),0)
  assert.equal(read(80,0,0),80)
  assert.equal(read(23,0,0),0)
  assert.equal(read(23,0,2),80)
  const first=texture.version
  refresh()
  assert.equal(texture.version,first)
  const building=city.buildings[0]
  building.integrity=.5
  building.sections.at(-1)!.phase='falling'
  refresh()
  assert.ok(read(80,0,0)<80)
  building.collapsed=true
  refresh()
  assert.equal(read(80,0,2),0)
  assert.equal(read(-400,0,3),255)
  texture.dispose()
})

test('opaque reflections only copy eligible desktop targets and release owned copies on resize',()=>{
  const {ctx,water}=setup()
  ctx.camera.position.set(-400,24,200)
  ctx.camera.lookAt(-400,0,0)
  ctx.camera.updateMatrixWorld()
  const sky=new THREE.ShaderMaterial({
    name:'City sky',uniforms:{status:{value:new THREE.Vector2(.8,.4)},
      golden:{value:new THREE.Texture()},rain:{value:new THREE.Texture()}}
  })
  const dome=new THREE.Mesh(new THREE.BufferGeometry(),sky)
  ctx.root.add(dome)
  const target=new THREE.WebGLRenderTarget(800,600,{type:THREE.HalfFloatType,depthTexture:new THREE.DepthTexture(800,600)})
  let copies=0,released=0,drawDirect=false,wet=true
  const renderer={
    getRenderTarget(){return drawDirect ? null : target},
    copyFramebufferToTexture(t:THREE.FramebufferTexture) {
      assert.equal(t.image.width,target.width)
      assert.equal(t.type,THREE.HalfFloatType)
      copies++
    }
  } as unknown as THREE.WebGLRenderer
  const low=reflectionSource(ctx,true,()=>true)
  low.capture(renderer,ctx.scene,ctx.camera)
  assert.equal(low.uniforms.cityColour.value,null)
  low.dispose()
  const high=reflectionSource(ctx,false,()=>wet), {uniforms}=high
  const draw=()=>high.capture(renderer,ctx.scene,ctx.camera)
  ctx.scene.fog=new THREE.FogExp2(0x477184,.00041)
  high.update()
  assert.ok(uniforms.horizon.value.equals(ctx.scene.fog.color))
  assert.equal(uniforms.stormCloud.value,sky.uniforms.rain.value)
  assert.equal(uniforms.lowCloud.value,sky.uniforms.golden.value)
  assert.notEqual(uniforms.weatherReady.value,sky.uniforms.status.value)
  draw()
  assert.equal(copies,1)
  assert.equal(uniforms.useCityColour.value,true)
  const first=uniforms.cityColour.value!
  first.addEventListener('dispose',()=>released++)
  draw()
  assert.equal(uniforms.cityColour.value,first)
  assert.equal(copies,2)
  drawDirect=true
  draw()
  assert.equal(uniforms.useCityColour.value,false)
  drawDirect=false
  wet=false
  draw()
  wet=true
  target.samples=4
  draw()
  target.samples=0
  target.setSize(4000,3200)
  draw()
  assert.equal(copies,2)
  target.setSize(640,360)
  draw()
  assert.equal(released,1)
  assert.equal(copies,3)
  const second=uniforms.cityColour.value!
  second.addEventListener('dispose',()=>released++)
  high.dispose()
  assert.equal(released,2)
  assert.equal(uniforms.cityColour.value,null)
  target.dispose()
  dome.geometry.dispose()
  sky.uniforms.rain.value.dispose()
  sky.uniforms.golden.value.dispose()
  sky.dispose()
  dome.removeFromParent()
  water.dispose()
})

test('sun, storm and lightning lighting follow simulation time and respect reduced motion',()=>{
  const {water,ctx,frame,meshes}=setup()
  const u=meshes[0].material.uniforms
  frame.sun.set(.27,.16,.83).normalize()
  frame.storm=.79
  frame.daylight=.55
  ctx.emit({kind:'hit',hit:{x:240,y:0,z:210,type:'lightning',radius:7,energy:1,seed:8}})
  water.update!(frame)
  assert.ok(u.sun.value.equals(frame.sun))
  assert.equal(u.storm.value,.79)
  assert.ok(u.dusk.value>.98)
  assert.equal(u.flash.value,1)
  frame.realTime+=2
  frame.paused=true
  water.update!(frame)
  assert.equal(u.flash.value,1)
  frame.reducedMotion=true
  water.update!(frame)
  assert.equal(u.flash.value,0)
  frame.reducedMotion=false
  ctx.emit({kind:'ui',action:'reset'})
  water.update!(frame)
  assert.equal(u.flash.value,0)
  water.dispose()
})

test('launch courses close smoothly and clear both sides of the hull',()=>{
  const city=prepareCity(map)
  const coast=coastTexture(city,false)
  const tracks=courses(city,coast.navigable,4)
  assert.ok(tracks.length>0 && tracks.length<=4)
  const sample=new THREE.Vector4(), previous=new THREE.Vector4()
  for (const c of tracks) {
    const loop=2*(c.length+Math.PI*c.radius)
    along(c,loop-1,previous)
    for (let d=0; d<loop; d++) {
      along(c,d,sample)
      const {x,y,z,w}=sample
      assert.ok(Math.abs(Math.hypot(x-previous.x,y-previous.y)-1)<.001)
      assert.ok(Math.abs(Math.hypot(z,w)-1)<1e-6)
      for (const offset of [-4,0,4]) assert.ok(city.waterAt(x+w*offset,y-z*offset))
      previous.copy(sample)
    }
  }
  coast.texture.dispose()
})

test('a launch capsizes after a direct hit, loses its wake and resets to its original pose',()=>{
  const {water,ctx,frame}=setup()
  const craft=ctx.root.getObjectByName('Water | harbor launches') as THREE.InstancedMesh
  const wakes=ctx.root.getObjectByName('Water | prop wash') as THREE.Mesh
  const p=new THREE.Matrix4()
  craft.getMatrixAt(0,p)
  const initial=p.clone()
  const x=p.elements[12],z=p.elements[14]
  ctx.emit({kind:'hit',hit:{x,y:0,z,type:'meteor',radius:160,energy:1.8,seed:10}})
  frame.time=2
  water.step!(FIXED)
  water.update!(frame)
  craft.getMatrixAt(0,p)
  assert.ok(p.elements[13]<-5)
  assert.equal(wakes.geometry.getAttribute('position').getY(0),0)
  frame.time=0
  ctx.emit({kind:'ui',action:'reset'})
  water.update!(frame)
  craft.getMatrixAt(0,p)
  assert.ok(p.equals(initial))
  assert.equal(wakes.geometry.getAttribute('position').getY(0),1)
  water.dispose()
  assert.equal(ctx.root.children.length,0)
})

test('director drives the advancing front, inundation, recession and pause on both tiers',()=>{
  for (const tier of ['high','low'] as const) {
    const {director,ctx,meshes,frame,water,advance}=setup(tier)
    const [,front,rings,mist]=meshes
    assert.equal(front.geometry.instanceCount,0)
    assert.equal(rings.geometry.instanceCount,0)
    assert.equal(mist.geometry.instanceCount,0)
    director.trigger(director.plan('wave',100,0,100,.6,.8,1,0))
    advance(60)
    assert.ok(ctx.waterHeight(100,100)< -1.5)
    advance(268)
    assert.equal(front.geometry.instanceCount,1)
    assert.equal(mist.geometry.instanceCount,1)
    assert.equal(rings.geometry.instanceCount,0)
    const w=frame.disasters[0]
    const origin=front.geometry.getAttribute('origin') as THREE.InstancedBufferAttribute
    assert.equal(origin.getX(0),Math.fround(w.x))
    assert.equal(origin.getY(0),Math.fround(w.z))
    const crest=ctx.waterHeight(100,100)
    assert.ok(crest>55)
    const version=origin.version
    frame.paused=true
    frame.realTime+=10
    water.update!(frame)
    assert.equal(origin.version,version)
    assert.equal(ctx.waterHeight(100,100),crest)
    frame.paused=false
    advance(268+180)
    const flood=ctx.waterHeight(100,100)
    assert.ok(flood>2 && flood<12)
    advance(268+540)
    assert.equal(ctx.waterHeight(100,100),seaLevel(100,100,frame.time))
    advance(1080)
    assert.equal(front.geometry.instanceCount,0)
    assert.equal(mist.geometry.instanceCount,0)
    water.dispose()
  }
})

test('distant rings share the high detail samples and restore exactly through zoom',()=>{
  for(const low of [false,true]){
    const geo=impactGeometry(low),index=geo.index!
    const original=index.array.slice(),lod=ringDetail(geo,low)
    lod(17)
    const small=geo.drawRange.count
    assert.ok(small<=original.length/4)
    const bounds=geo.getAttribute('position').count
    assert.ok(index.array.slice(0,small).every(i=>i>=0&&i<bounds))
    assert.equal(index.getX(small-1),bounds-1)
    lod(54)
    assert.equal(geo.drawRange.count,small)
    lod(137)
    assert.equal(geo.drawRange.count,original.length/2)
    lod(410)
    assert.equal(geo.drawRange.count,original.length)
    assert.equal(index,geo.index)
    assert.deepEqual(index.array,original)
    geo.dispose()
  }
})

test('a boulder plunge makes one load-bearing ring and a crown of spray on both tiers',()=>{
  for(const low of [true,false]){
    const {water,ctx,meshes,frame,advance}=setup(low)
    const [,,rings,mist]=meshes
    ctx.emit({kind:'plunge',x:-340,y:-1.8,z:0,seed:107,tick:84,force:1,size:111})
    water.update!(frame)
    assert.equal(rings.geometry.instanceCount,1)
    assert.equal(rings.geometry.getAttribute('state').getX(0),111)
    assert.equal(mist.geometry.instanceCount,1)
    advance(24)
    assert.ok(Array.from({length:100},(_,i)=>ctx.waterHeight(-340+i,0)).some(y=>y>0))
    ctx.emit({kind:'ui',action:'reset'})
    water.update!(frame)
    assert.equal(rings.geometry.instanceCount,0)
    water.dispose()
  }
})

test('the blast excites one water crown across all 24 pressure bands',()=>{
  const {water,ctx,meshes,frame}=setup()
  const [, ,rings,mist]=meshes
  for(let i=0;i<24;i++){
    const hit:Hit={x:-360,y:0,z:0,type:'atomic',energy:3.6,reach:672,innerRadius:i*28,radius:(i+1)*28,seed:33}
    ctx.emit({kind:'hit',hit})
    ctx.emit({kind:'hit',hit:{...hit,x:360}})
  }
  water.update!(frame)
  assert.equal(rings.geometry.instanceCount,1)
  assert.equal(rings.geometry.getAttribute('state').getX(0),208)
  assert.equal(mist.geometry.instanceCount,1)
  ctx.emit({kind:'ui',action:'reset'})
  water.update!(frame)
  assert.equal(rings.geometry.instanceCount,0)
  water.dispose()
})

test('only a water collision triggers a meteor crown and the expanding wave outlives the projectile',()=>{
  const {water,ctx,director,meshes,advance,frame}=setup()
  const [, ,rings,mist]=meshes
  for (const x of [-360,360]) director.trigger(director.plan('meteor',x,0,0,1,0,1,0))
  advance(92)
  assert.equal(rings.geometry.instanceCount,0)
  advance(93)
  assert.equal(rings.geometry.instanceCount,1)
  assert.equal(mist.geometry.instanceCount,1)
  const radius=rings.geometry.getAttribute('state').getX(0)
  const duration=impactDuration(radius)
  advance(158)
  const t=(frame.time-93*FIXED)/duration, x=-360+(.24+3.3*t)*radius
  assert.ok(ctx.waterHeight(x,0)>SEA+6)
  assert.ok(ctx.waterHeight(-360,0)<SEA+3)
  advance(271)
  assert.equal(frame.disasters.length,0)
  assert.equal(rings.geometry.instanceCount,1)
  advance(93+Math.ceil(duration/FIXED)+1)
  assert.equal(rings.geometry.instanceCount,0)
  assert.equal(mist.geometry.instanceCount,0)
  water.dispose()
})

test('impacts stay bounded, reset clears instances, and disposal preserves the sky and other systems',()=>{
  const {water,ctx,director,meshes,advance,frame}=setup('low')
  const sky=new THREE.CubeTexture()
  ctx.scene.environment=sky
  ctx.root.add(new THREE.Group())
  for (let i=0;i<MAX_EFFECTS;i++) director.trigger(director.plan('wave',i,0,0,1,0,1,0))
  advance(180)
  for (let i=0;i<100;i++) ctx.emit({kind:'vehicle',x:-410+i,y:0,z:0,force:1,seed:i})
  water.update!(frame)
  assert.equal(meshes.length,4)
  assert.equal(meshes[1].geometry.instanceCount,MAX_EFFECTS)
  assert.equal(meshes[2].geometry.instanceCount,6)
  assert.equal(meshes[3].geometry.instanceCount,MAX_EFFECTS+6)
  assert.equal(meshes[0].material.uniforms.sky.value,sky)
  frame.disasters.length=0
  frame.time=0
  ctx.emit({kind:'ui',action:'reset'})
  water.update!(frame)
  for (const m of meshes.slice(1)) assert.equal(m.geometry.instanceCount,0)
  for (let i=0;i<100;i++) assert.ok(Math.abs(water.height(i,-i)-SEA)<.27)
  let released=0
  const release=()=>{released++}
  for (const m of meshes) {
    m.geometry.addEventListener('dispose',release)
    m.material.addEventListener('dispose',release)
  }
  for (const key of ['district','waves']) meshes[0].material.uniforms[key].value.addEventListener('dispose',release)
  sky.addEventListener('dispose',()=>assert.fail('disposed a borrowed texture'))
  water.dispose()
  assert.equal(released,10)
  assert.equal(ctx.root.children.length,1)
  assert.equal(ctx.scene.environment,sky)
})
