import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { prepareCity } from '../../src/core/city'
import { Director, FIXED } from '../../src/core/disasters'
import type { Context, Disaster, Frame, MapData, SimEvent, XZ } from '../../src/core/types'
import flood from '../../src/systems/flood'
import { FloodField } from '../../src/systems/flood/solver'
import { GRADE, RUBBLE, SEA, STREET, Terrain } from '../../src/systems/flood/terrain'

const rect=(a:number,b:number,c:number,d:number):XZ[]=>[[a,b],[c,b],[c,d],[a,d]]
const map:MapData={
  id:'inlet',name:'Inlet',country:'',radius:400,lat:0,lon:0,attribution:'',
  areas:[],roads:[],buildings:[{height:48,outline:rect(0,-27,30,27)}]
}
const index=(g:Terrain,x:number,z:number)=>g.cell(x)+g.cell(z)*g.n
const mass=(f:FloodField)=>f.h.reduce((s,h)=>s+h,0)

test('a broken main adds a finite volume per second on both grids, including near a wall',()=>{
  for(const low of [true,false])for(const x of [-134,-2]){
    const g=new Terrain(prepareCity(map),low),f=new FloodField(g)
    const amount=(32+.56*29)*1.14
    f.jet(x,0,29,1.14,.05)
    assert.ok(Math.abs(mass(f)*g.spacing**2-.05*amount)<1e-5)
    f.jet(x,0,29,1.14,.08)
    assert.ok(Math.abs(mass(f)*g.spacing**2-.13*amount)<1e-5)
    assert.ok(f.air.some(a=>a>.24&&a<.84))
    const before=mass(f)
    f.jet(x,0,29,0,.08)
    assert.equal(mass(f),before)
    for(let j=0;j<f.h.length;j++)if(g.solid[j])assert.equal(f.h[j],0)
  }
})

test('current samples blend mass and momentum, respecting closed and dry cells',()=>{
  const g=new Terrain(prepareCity(map),false),f=new FloodField(g)
  const vel={x:0,z:0}
  const x=g.cell(-108),z=g.cell(70),a=x+g.n*z
  f.fill(a,1,8,2,.1)
  f.fill(a+1,3,-4,6,.3)
  assert.equal(f.flow(g.center(x)+g.spacing*.5,g.center(z),vel),2)
  assert.deepEqual(vel,{x:-1,z:5})
  for(const [px,pz] of [[10,5],[-200,-300],[9000,190],[NaN,1]]){
    assert.equal(f.flow(px,pz,vel),0)
    assert.deepEqual(vel,{x:0,z:0})
  }
})

test('surveyed outlines, islands, overpasses and overlapping foundations survive collapse and reset',()=>{
  const city=prepareCity({...map,buildings:[
    {height:38,outline:[[0,0],[60,0],[60,10],[15,10],[15,70],[0,70]]},
    {height:55,outline:rect(0,20,16,40)},
    {height:40,minHeight:7,outline:rect(25,20,75,55)}
  ],areas:[{kind:'water',outline:rect(-380,-380,-120,380),holes:[rect(-210,-40,-160,40)]}],
  roads:[{kind:'main',width:10,path:[[-40,-130],[-40,130]]}]})
  const g=new Terrain(city,false)
  assert.ok(g.land[index(g,-230,24)]&SEA)
  assert.equal(g.land[index(g,-180,24)]&SEA,0)
  assert.ok(g.land[index(g,-40,18)]&STREET)
  assert.equal(g.solid[index(g,30,30)],0)
  assert.equal(g.solid[index(g,5,30)],2)
  city.buildings[0].collapsed=true
  g.refreshWalls()
  assert.equal(g.solid[index(g,5,30)],1)
  assert.equal(g.solid[index(g,5,50)],0)
  assert.ok(g.land[index(g,5,50)]&RUBBLE)
  city.buildings[0].collapsed=false
  g.refreshWalls()
  assert.equal(g.solid[index(g,5,30)],2)
  assert.equal(g.solid[index(g,5,50)],1)
})

test('the incident surge is screened behind an intact tower and can cross a failed foundation',()=>{
  const city=prepareCity(map),g=new Terrain(city,false),f=new FloodField(g)
  const wave:Disaster={type:'wave',id:1,x:79,y:0,z:0,ox:0,oz:0,dx:1,dz:0,
    age:6,duration:18,radius:530,strength:1,seed:127}
  f.surge(wave)
  assert.ok(f.h[index(g,36,0)]<.4)
  assert.ok(f.h[index(g,36,53)]>6)
  assert.equal(f.h[index(g,22,0)],0)
  city.buildings[0].collapsed=true
  g.refreshWalls()
  f.surge(wave)
  assert.ok(f.h[index(g,36,0)]>6)
  assert.ok(f.h[index(g,22,0)]>6)
})

test('an incoming pulse divides around a block, shelters its lee, rebounds and conserves volume',()=>{
  const g=new Terrain(prepareCity(map),false), f=new FloodField(g)
  for(let z=-49;z<=49;z+=g.spacing) for(let x=-90;x< -31;x+=g.spacing) {
    f.fill(index(g,x,z),5,12,0,0)
  }
  const start=mass(f)
  for(let tick=0;tick<60;tick++) f.step(1/15,false)
  const front=index(g,-4,0),top=index(g,8,-30),bottom=index(g,8,30)
  assert.ok(f.h[front]>6.5)
  assert.ok(f.v[top]<-.5 && f.v[bottom]>.5)
  assert.ok(f.u[top]>6 && f.u[bottom]>6)
  assert.ok(f.air[top]>.55 && f.air[bottom]>.55)
  assert.equal(f.h[index(g,15,0)],0)
  assert.ok(f.h[index(g,35,0)]<.01)
  for(let tick=0;tick<74;tick++) f.step(1/15,false)
  assert.ok(f.u[front]<0)
  assert.ok(Math.abs(mass(f)/start-1)<1e-6)
  assert.equal(new Set(f.wet.subarray(0,f.count)).size,f.count)
  assert.ok(f.h.every(x=>Number.isFinite(x) && x>=0))
})

test('hydrostatic balance retains a lake over a stepped crater floor below the spill elevation',()=>{
  const g=new Terrain(prepareCity({...map,buildings:[]}),false), f=new FloodField(g)
  g.refreshBed((x,z)=>Math.hypot(x,z)<20?-1:Math.hypot(x,z)<40?-.5:undefined)
  for(let i=0;i<g.bed.length;i++) if (g.bed[i]<0) f.fill(i,-g.bed[i],0,0,0)
  const m=mass(f)
  for(let tick=0;tick<180;tick++) f.step(1/15,false)
  assert.ok(Math.abs(mass(f)-m)<.0001)
  assert.equal(f.h[index(g,0,0)],1)
  assert.equal(f.h[index(g,28,0)],.5)
  assert.equal(f.h[index(g,47,0)],0)
  assert.ok(f.u.every(x=>Math.abs(x)<.00001))
  for(let tick=0;tick<150;tick++) f.step(1/15)
  assert.ok(f.h[index(g,0,0)]>.9)
  g.refreshBed(undefined)
  assert.ok(g.bed.every(y=>Math.abs(y-GRADE)<1e-6))
})

test('a shore impact supplies a run-up on land, with no water creation at inland impacts',()=>{
  const inlet=prepareCity({...map,buildings:[],areas:[{kind:'water',outline:rect(-400,-400,0,400)}]})
  const g=new Terrain(inlet,false), f=new FloodField(g)
  f.overtopping(-89,0,126,.16)
  assert.ok(f.h[index(g,2,0)]>3)
  assert.equal(f.h[index(g,10,0)],0)
  assert.equal(f.h[index(g,-3,0)],0)
  for(let t=0;t<24;t++) f.step(1/15)
  assert.ok(f.h[index(g,13,0)]>.2)
  const before=mass(f)
  f.kick(9,0,31,12)
  assert.equal(mass(f),before)
  assert.ok(f.air[index(g,13,0)]>.75)
  const dry=new FloodField(new Terrain(prepareCity(map),false))
  dry.overtopping(42,35,100,.25)
  assert.equal(dry.count,0)
})

test('eight crossing maximum-strength bores remain bounded and finish draining on both grids',()=>{
  for(const low of [false,true]) {
    const g=new Terrain(prepareCity({...map,radius:125}),low), f=new FloodField(g)
    const rate=low?10:15
    let peak=0
    for(let tick=0;tick<rate*70;tick++) {
      const age=tick/rate, distance=age*95-772*.8
      if (age<18) for(let w=0;w<8;w++) {
        const dx=Math.cos(w*Math.PI/4),dz=Math.sin(w*Math.PI/4)
        f.surge({type:'wave',id:w,age,x:dx*distance,z:dz*distance,y:0,dx,dz,
          ox:0,oz:0,duration:18,radius:772,strength:1.6,seed:127+8173*w})
      }
      f.step(1/rate)
      for(let j=0;j<f.count;j++) {
        const k=f.wet[j]
        peak=Math.max(peak,f.h[k])
        assert.ok(f.u[k]**2+f.v[k]**2<22.01**2)
      }
    }
    assert.ok(peak>10 && peak<65)
    assert.equal(f.count,0)
    assert.equal(mass(f),0)
  }
})

function fixture(low:boolean) {
  const root=new THREE.Group()
  const frame:Frame={time:0,paused:false,daylight:1,sun:new THREE.Vector3(0,1,0),
    wind:new THREE.Vector2(6,-2),mode:'orbit',disasters:[],dt:FIXED,realDt:FIXED,
    realTime:0,speed:1,shake:0,reducedMotion:false,muted:true,volume:0}
  const base=(x:number,z:number)=>x>275 && z>275?86:-1.8
  const ctx:Context={city:prepareCity(map),root,frame,mobile:low,tier:low?'low':'high',
    waterHeight:base,emit:(e:SimEvent)=>system.onEvent!(e),hit(){},shake(){},
    scene:new THREE.Scene(),renderer:{} as THREE.WebGLRenderer,canvas:{} as HTMLCanvasElement,
    camera:new THREE.PerspectiveCamera()}
  const system=flood(ctx)
  const mesh=root.getObjectByName('Flood | street currents') as THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>
  function run(ticks:number) {
    const d=new Director(ctx)
    d.trigger(d.plan('wave',-40,0,0,.8,.6,1,0))
    for(let i=0;i<ticks;i++) {
      frame.time=(i+1)*FIXED
      d.step()
      system.step!(FIXED)
    }
    system.update!(frame)
  }
  return {ctx,system,mesh,frame,base,run}
}

for(const low of [false,true]) test(`height wrapper, residual ebb, pause, replay, reset and disposal (${low?'low':'high'})`,()=>{
  const {ctx,system,mesh,frame,base,run}=fixture(low)
  assert.equal(mesh.visible,false)
  assert.equal(ctx.waterHeight(-40,0),-1.8)
  run(19*60)
  assert.equal(frame.disasters.length,0)
  const level=ctx.waterHeight(-40,0)
  assert.ok(level>.45)
  assert.equal(ctx.waterHeight(280,280),86)
  assert.equal(ctx.waterHeight(-900,-900),-1.8)
  assert.ok(mesh.visible && mesh.geometry.instanceCount>0)
  const uniforms=mesh.material.uniforms
  const texture=uniforms.nextState.value as THREE.DataTexture
  const rev=texture.version
  frame.paused=true
  for(let i=0;i<10;i++) {system.step!(FIXED);system.update!(frame)}
  assert.equal(ctx.waterHeight(-40,0),level)
  assert.equal(texture.version,rev)
  frame.paused=false
  for(let i=0;i<5*60;i++) {frame.time+=FIXED;system.step!(FIXED)}
  assert.ok(ctx.waterHeight(-40,0)<level)
  frame.time=0
  ctx.emit({kind:'ui',action:'reset'})
  assert.equal(mesh.visible,false)
  assert.equal(mesh.geometry.instanceCount,0)
  assert.equal(ctx.waterHeight(-40,0),-1.8)
  run(19*60)
  assert.equal(ctx.waterHeight(-40,0),level)
  let disposed=0
  for(const resource of [texture,mesh.geometry,mesh.material]) resource.addEventListener('dispose',()=>disposed++)
  system.dispose()
  system.dispose()
  assert.equal(disposed,3)
  assert.equal(ctx.waterHeight,base)
  assert.equal(ctx.root.children.length,0)
})
