import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DataTexture, Group } from 'three'
import type { Mesh } from 'three'
import create from '../../src/systems/ground/index'
import { buildGround, subgrade } from '../../src/systems/ground/geometry'
import { Hardware } from '../../src/systems/ground/hardware'
import { Frontage } from '../../src/systems/ground/frontage'
import { Turf } from '../../src/systems/ground/turf'
import { groundLayers } from '../../src/systems/ground/roads'
import { sweep } from '../../src/systems/ground/sweep'
import type { Surface } from '../../src/systems/ground/sweep'
import type { Area, Building, City, Context, MapData, Road, XZ } from '../../src/core/types'
import { rng } from '../../src/core/math'

function rectangle(x: number, z: number, w: number, h: number): XZ[] {
  return [[x,z],[x+w,z],[x+w,z+h],[x,z+h]]
}
function inside([x,z]: XZ, p: XZ[]) {
  let hit = false
  for (let i=0,j=p.length-1; i<p.length; j=i++) {
    const [a,b] = p[i], [c,d] = p[j]
    if ((b>z) !== (d>z) && x < a+(z-b)*(c-a)/(d-b)) hit = !hit
  }
  return hit
}
function area(ring: XZ[]) {
  let sum=0
  for (let i=0,j=ring.length-1; i<ring.length; j=i++) sum+=ring[j][0]*ring[i][1]-ring[j][1]*ring[i][0]
  return Math.abs(sum)*.5
}
function measure(radius: number, areas: Area[], roads: Road[] = []) {
  type Cell = { face: Surface; wet: boolean; points: XZ[] }
  const cells: Cell[] = []
  let dry=0, deck=0, quay=0
  sweep(radius, groundLayers(areas,roads), {
    top(face, wet, ...points) {
      if (wet) deck+=area(points)
      else dry+=area(points)
      cells.push({ face, wet, points })
    },
    edge(a,b,_c,_d,m,p) {
      if (m !== p) quay+=Math.hypot(b[0]-a[0],b[1]-a[1])
    },
  })
  function at(x: number,z: number) {
    const matches=cells.filter(c=>inside([x,z],c.points))
    assert.ok(matches.length<=1, 'multiple owners at '+x+','+z)
    return matches[0]
  }
  return {dry,deck,quay,at}
}

test('concave coast, overlapping areas, reversed holes, duplicate vertices and boundary clipping',()=>{
  const water: Area[] = [
    { kind:'water', outline:[[-240,-68],[-240,116],[-120,116],[-120,110],[60,110],[60,42],[0,42],[0,-68],[-240,-68]],
      holes:[rectangle(-99,10,31,49).reverse(),rectangle(-40,-49,31,61)] },
    { kind:'water', outline:rectangle(-27,-19,100,86) },
    { kind:'water', outline:rectangle(95,-125,76,147).reverse() },
    { kind:'water', outline:rectangle(-90,30,8,4) },
  ]
  const result=measure(120,water)
  const random=rng(421)
  for (let i=0;i<12000;i++) {
    const point:XZ=[random()*240-120,random()*240-120]
    const wet=water.some(w=>inside(point,w.outline)&&!w.holes?.some(h=>inside(point,h)))
    assert.equal(!!result.at(...point),!wet)
  }
  assert.equal(result.at(-80,20).face.y,0)
  assert.equal(result.at(-86,32),undefined)
  assert.equal(result.at(146,19),undefined)
})

test('contiguous water tiles have no wall at the shared seam, open map edge or across an island',()=>{
  const sea: Area[] = [
    {kind:'water',outline:rectangle(-190,0,190,114),holes:[rectangle(-90,15,18,26)]},
    {kind:'water',outline:rectangle(0,0,190,114)},
  ]
  const {quay,dry}=measure(190,sea)
  assert.ok(Math.abs(quay-(380*2+(18+26)*2))<1e-6)
  assert.ok(Math.abs(dry-(380*380-380*114+18*26))<1e-6)
})

test('crossings and a dry bridge approach remain asphalt across both carriageways',()=>{
  const roads:Road[]=[
    {kind:'primary',width:12,path:[[-70,0],[70,0]]},
    {kind:'secondary',width:8,path:[[0,-70],[0,70]]},
    {kind:'secondary',width:7,path:[[29,0],[29,78]],bridge:true},
  ]
  const water:Area[]=[{kind:'water',outline:rectangle(-51,29,102,19)}]
  const {at,deck,dry,quay}=measure(80,water,roads)
  assert.ok(Math.abs(dry-(160*160-102*19))<1e-6)
  assert.ok(Math.abs(deck-(7+2*(.8+7*.18))*19)<1e-6)
  assert.ok(Math.abs(quay-2*(102+19))<1e-6)
  for(const x of [-69,-21.1,-4.11,0,1.1,28.72,32.62,33.11,60.72]) {
    for(const z of [-5.98,-2.46,.06,4.1,5.98]) assert.equal(at(x,z).face.y,.025)
  }
  assert.equal(at(18,6.01).face.y,.16)
  assert.equal(at(18,9.1).face.y,0)
  assert.equal(at(29.3,37.3).wet,true)
  assert.equal(at(.15,37.3),undefined)
  assert.equal(at(34.11,37.2).face.kind,'walk')
})

test('miter joins agree for a single polyline and independently reversed source records',()=>{
  const road = (path:XZ[]): Road => ({kind:'primary',width:8,path})
  const variants=[
    [road([[-40,0],[0,0],[0,40]])],
    [road([[-40,0],[0,0]]),road([[0,0],[0,40]])],
    [road([[0,0],[-40,0]]),road([[0,40],[0,0]])],
    [road([[0,0],[-40,0]]),road([[0,0],[0,40]])],
  ]
  for (const v of variants) {
    const {at}=measure(50,[],v)
    assert.equal(at(3.94,-3.93).face.kind,'asphalt')
    assert.equal(at(4.04,-3.93).face.kind,'walk')
    assert.equal(at(-3.92,3.93).face.kind,'asphalt')
    assert.equal(at(-4.04,4.12).face.kind,'walk')
    assert.equal(at(5.98,-5.93).face.kind,'walk')
  }
})

test('street finishes follow named ways and remain stable when an alley reverses',()=>{
  const way=(path:XZ[],name?:string):Road=>({path,name,width:7.6,kind:name?'residential':'service'})
  const key=(road:Road)=>{
    const layers=groundLayers([],[road],true)
    const keys=new Set(layers.map(l=>l.run?.finish))
    assert.equal(keys.size,1)
    const finish=layers[0].run!.finish!
    assert.ok(Number.isInteger(finish) && finish>=0 && finish<=4095)
    return finish
  }
  const hamilton=key(way([[-80,0],[-25,0],[5,9]],'Hamilton Street'))
  assert.equal(hamilton,key(way([[51,7],[5,9]],'Hamilton Street')))
  assert.notEqual(hamilton,key(way([[51,7],[5,9]],'Monroe Street')))
  const alley=key(way([[0,3],[0,7],[0,15]]))
  assert.equal(alley,key(way([[0,15],[0,3]])))
  assert.notEqual(alley,key(way([[10,15],[10,3]])))
})

test('Evanston packs surface variation without moving triangles, curb edges or paint stations',()=>{
  const map:MapData=JSON.parse(readFileSync(new URL('../../public/geo/evanston.json',import.meta.url),'utf8'))
  for (const road of map.roads) road.parkway=road.kind==='residential' && road.width>5 && !road.bridge
  const raw=buildGround({...map,id:'control'}), local=buildGround(map)
  assert.equal(local.length,raw.length)
  const finishes=new Set<number>(), kinds=new Set<number>()
  for (const [i,{family,geometry:g}] of local.entries()) {
    const before=raw[i].geometry
    assert.equal(family,raw[i].family)
    assert.deepEqual(g.index!.array,before.index!.array)
    for (const name of ['position','normal','groundUV','stationLimits']) {
      assert.deepEqual(g.getAttribute(name)?.array,before.getAttribute(name)?.array)
    }
    const packed=g.getAttribute('groundCode'), original=before.getAttribute('groundCode')
    for (let j=0;j<packed.count;j++) {
      const code=packed.getY(j)
      assert.ok(code>=0)
      assert.equal(packed.getX(j), original.getX(j))
      assert.equal(code & 7, original.getY(j))
      if (family==='masonry' || !packed.getX(j)) assert.equal(code,original.getY(j))
      if (family==='street') finishes.add(code>>3)
      if (family==='paving') kinds.add(code & 7)
    }
    g.dispose()
    before.dispose()
  }
  assert.ok(finishes.size>30)
  assert.ok(kinds.has(7) && kinds.has(1))
})

test('grass, plaza and footprint holes respect roads and water',()=>{
  const areas:Area[]=[
    {kind:'park',outline:rectangle(-40,-25,55,50),holes:[rectangle(-27,10,8,12)]},
    {kind:'plaza',outline:rectangle(7,-16,22,24)},
    {kind:'water',outline:rectangle(-11,-11,8,16)},
  ]
  const {at}=measure(50,areas,[{kind:'residential',width:6,path:[[-38,0],[32,0]]}])
  assert.equal(at(-21,14).face.kind,'land')
  assert.equal(at(12,6).face.kind,'plaza')
  assert.equal(at(-21,7).face.kind,'park')
  assert.equal(at(-4,-2),undefined)
  assert.equal(at(12,1).face.kind,'asphalt')
})

test('plaza aprons inherit the street grid and fill only small gaps on dry ground',()=>{
  const roads:Road[]=[{kind:'primary',width:8,path:[[-38,0],[39,0]]}]
  const {at}=measure(40,[
    {kind:'plaza',outline:rectangle(-28,7.3,56,18)},
    {kind:'plaza',outline:rectangle(-28,-29,56,18)},
    {kind:'park',outline:rectangle(11,6.3,5,1.9)},
    {kind:'water',outline:rectangle(-17,6.5,6,3)},
  ],roads)
  const gap=at(5.3,6.82).face
  assert.equal(gap.kind,'walk')
  assert.equal(gap.y,.16)
  assert.equal(gap.run?.s,at(5.3,5.37).face.run?.s)
  assert.equal(gap.run?.half,4)
  assert.equal(at(-14,6.82),undefined)
  assert.equal(at(12.2,6.82).face.kind,'park')
  assert.equal(at(5.3,7.47).face.kind,'plaza')
  assert.equal(at(5.3,-6.82).face.kind,'land')
  assert.equal(at(5.3,3.95).face.kind,'asphalt')
})

test('hardware derives a single relief mesh from the winning faces and respects the camera window',()=>{
  const texture=new DataTexture()
  const h=new Hardware({value:texture},{value:0},20)
  const road:Surface={kind:'asphalt',y:.025,run:{x:0,z:0,s:0,dx:1,dz:0,half:4,start:-100,end:100,mode:2}}
  const top=()=>h.top(road,false,[0,-4],[0,4],[20,4],[20,-4])
  h.top(road,true,[0,-4],[0,4],[20,4],[20,-4])
  h.update(0,1,0)
  const g=h.mesh.geometry
  assert.equal(g.drawRange.count,0)
  top()
  h.update(5,1,0)
  const count=g.drawRange.count
  assert.ok(count>0)
  const p=g.getAttribute('position')
  const isRaised=(x:number,z:number,y:number)=>{
    for(let i=0;i<g.drawRange.count/1.5;i++)
      if(Math.hypot(p.getX(i)-x,p.getZ(i)-z)<.48 && p.getY(i)>y)return true
    return false
  }
  assert.ok(isRaised(9.49,-1.08,.036))
  assert.ok(isRaised(10.15,3.698,.036))
  top()
  h.update(10,1,0)
  assert.equal(g.drawRange.count,count)
  h.edge([0,4],[20,4],road,{kind:'walk',y:.16},false,false)
  h.edge([0,-11],[20,-11],null,{kind:'land',y:0},true,false)
  h.update(5,1,0)
  assert.ok(isRaised(8,4,.17))
  assert.ok(isRaised(5*1.71,-11,.034))
  const n=g.getAttribute('normal')
  for(let i=0;i<g.drawRange.count/1.5;i++){
    assert.ok(Math.abs(p.getX(i))<=20 && Math.abs(p.getZ(i))<=20)
    assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<.012)
  }
  h.update(5,70,0)
  assert.ok(!h.mesh.visible)
  h.update(-80,1,75)
  assert.equal(g.drawRange.count,0)
  h.dispose()
  texture.dispose()
})

test('local reflection field follows surviving floors, damage, pause, movement and reset',()=>{
  const front=new Frontage()
  const b={outline:rectangle(-3,-3,6,6),style:2,seed:92160,height:32,integrity:1,collapsed:false,
    sections:[{phase:'intact',y1:12},{phase:'intact',y1:32}]} as Building
  const city={nearby:()=>[b]} as unknown as City
  const read=(x:number,z:number)=>Array.from(front.pixels.slice(4*(z*240+x),4*(z*240+x+1)))
  front.update(city,0,0,1)
  // Alpha is distance to masonry in 20 cm increments, propagated without row wrap.
  assert.deepEqual(read(120,120),[32,80,22,0])
  assert.deepEqual(read(127,120),[32,80,22,9])
  assert.deepEqual(read(1,1),[0,0,0,255])
  b.integrity=.42
  b.sections[1].phase='falling'
  const event={b,s:b.sections[1],x:0,y:17,z:0,force:1,seed:1}
  front.event({kind:'break',...event})
  front.update(city,0,0,1)
  assert.equal(read(120,120)[0],32)
  front.update(city,0,0,1.4)
  assert.equal(read(120,120)[0],12)
  b.collapsed=true
  front.event({kind:'settle',...event})
  front.update(city,0,0,1.8)
  assert.deepEqual(read(120,120),[0,0,0,255])
  b.collapsed=false
  b.integrity=1
  front.event({kind:'ui',action:'reset'})
  front.update(city,0,0,0)
  assert.equal(read(120,120)[0],32)
  front.update(city,118,0,.1)
  assert.equal(front.center.x,120)
  assert.deepEqual(read(120,120),[0,0,0,255])
  front.texture.dispose()
})

test('district lighting travels with the camera and leaves no glow on a collapsed shop',()=>{
  const front=new Frontage(5)
  const b={outline:rectangle(210,-3,6,6),style:2,seed:92160,height:32,integrity:1,collapsed:false,
    kind:'commercial',sections:[{phase:'intact',y1:32}]} as Building
  const city={nearby:()=>[b]} as unknown as City
  const read=(x:number)=>Array.from(front.pixels.slice(4*(120*240+x),4*(120*240+x+1)))
  front.update(city,0,0,1)
  assert.deepEqual(read(190),[32,80,201,0])
  // Three metres per texel. Encoded chamfer distances are in metres here.
  assert.deepEqual(read(187),[32,80,201,9])
  front.update(city,89,0,1.05)
  assert.equal(front.center.x,0)
  front.update(city,106,0,1.1)
  assert.equal(front.center.x,120)
  assert.deepEqual(read(150),[32,80,201,0])
  b.collapsed=true
  front.event({kind:'settle',b,s:b.sections[0],x:213,y:0,z:0,force:1,seed:1})
  front.update(city,106,0,1.2)
  assert.equal(read(150)[0],32)
  front.update(city,106,0,1.43)
  assert.deepEqual(read(150),[0,0,0,255])
  front.texture.dispose()
})

test('mown turf is deterministic and its roots stay inside the clipped park',()=>{
  const pieces=buildGround({radius:15,areas:[
    {kind:'park',outline:rectangle(-12,-12,24,24),holes:[rectangle(1.5,-4,1.5,2)]},
    {kind:'water',outline:rectangle(-6,-12,3,24)},
    {kind:'plaza',outline:rectangle(-5,3,10,3)},
  ],roads:[{kind:'footway',width:2,path:[[-12,0],[12,0]]}]})
  const turf=new Turf(pieces,{value:0},{value:0})
  const g=turf.mesh.geometry,roots=g.getAttribute('position')
  turf.update(0,1.72,0)
  assert.ok(turf.mesh.visible && g.instanceCount>1800 && g.instanceCount<=roots.count)
  const initial=roots.array.slice(0,g.instanceCount*3)
  const positions=new Set<string>()
  for(let i=0;i<g.instanceCount;i++){
    const x=roots.getX(i),z=roots.getZ(i)
    assert.ok(Math.abs(roots.getY(i)-.16)<1e-6)
    assert.ok(Math.abs(z)>1 && !(x>=-6 && x<=-3))
    assert.ok(!(z>=3 && Math.abs(x)<5))
    assert.ok(!(x>=1.5 && x<=3 && z>=-4 && z<=-2))
    positions.add(x+','+z)
  }
  assert.equal(positions.size,g.instanceCount)
  turf.update(0,43,0)
  assert.ok(!turf.mesh.visible)
  turf.update(-28,1,30)
  assert.equal(g.instanceCount,0)
  turf.update(0,1.72,0)
  assert.deepEqual(roots.array.slice(0,g.instanceCount*3),initial)
  turf.dispose()
  for(const piece of pieces)piece.geometry.dispose()
})

for (const city of ['nyc','sf','chicago']) test('packed triangles, coast perimeter and water area for '+city,()=>{
  const map:MapData=JSON.parse(readFileSync(new URL('../../public/geo/'+city+'.json',import.meta.url),'utf8'))
  const before=JSON.stringify([map.roads,map.areas])
  let land=4*map.radius**2, perimeter=0
  for (const shape of map.areas.filter(a=>a.kind==='water')) {
    land-=area(shape.outline)
    for (const hole of shape.holes ?? []) land+=area(hole)
    for (const ring of [shape.outline,...shape.holes ?? []]) {
      for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
        const [x,z]=ring[i],[a,b]=ring[j]
        if ((Math.abs(x)===map.radius&&x===a)||(Math.abs(z)===map.radius&&z===b)) continue
        perimeter+=Math.hypot(x-a,z-b)
      }
    }
  }
  const pieces=buildGround(map)
  assert.ok(pieces.length<=12)
  assert.ok(JSON.stringify([map.roads,map.areas])===before,'map data mutated')
  let total=0,quay=0,bridges=0
  for (const {family,geometry:g} of pieces) {
    const pos=g.getAttribute('position').array
    const idx=g.index!.array, normal=g.getAttribute('normal')?.array
    const codes=g.getAttribute('groundCode').array
    assert.equal(idx.length%3,0)
    const box=g.boundingBox!
    assert.ok(Math.max(Math.abs(box.min.x),Math.abs(box.min.z),box.max.x,box.max.z)<=map.radius+.00015)
    assert.ok(box.min.y>=-3)
    for(let i=0;i<idx.length;i+=3) {
      const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3
      const x=pos[b]-pos[a],y=pos[b+1]-pos[a+1],z=pos[b+2]-pos[a+2]
      const u=pos[c]-pos[a],v=pos[c+1]-pos[a+1],w=pos[c+2]-pos[a+2]
      const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u
      if (family !== 'masonry') {
        if (!(ny>0)) assert.fail('invalid top winding')
        total+=ny*.5
      } else {
        if (!(nx*normal[a]+ny*normal[a+1]+nz*normal[a+2]>0)) assert.fail('invalid wall winding')
        const kind=codes[idx[i]*2+1]
        if (kind===1 && pos[a+1]===-3 && pos[b+1]===-3) quay+=Math.hypot(x,z)
        if (kind===4) { total+=ny*.5; bridges++ }
      }
    }
    g.dispose()
  }
  assert.ok(bridges>0)
  assert.ok(Math.abs(total-land)<.35,'projected land area differs by '+(total-land))
  assert.ok(Math.abs(quay-perimeter)<.1,'quay perimeter differs by '+(quay-perimeter))
  const base = subgrade(map)!
  const pos=base.getAttribute('position').array, idx=base.index!.array
  let baseArea=0
  for (let i=0; i<idx.length; i+=3) {
    const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3
    baseArea+=((pos[b+2]-pos[a+2])*(pos[c]-pos[a])-(pos[b]-pos[a])*(pos[c+2]-pos[a+2]))*.5
  }
  assert.ok(Math.abs(baseArea-land)<.35,'subgrade area differs by '+(baseArea-land))
  base.dispose()
})

test('a fully submerged map creates neither land nor subgrade',()=>{
  const map={radius:25,areas:[{kind:'water' as const,outline:rectangle(-35,-35,70,70)}],roads:[]}
  assert.equal(subgrade(map),undefined)
  assert.equal(buildGround(map).length,0)
})

test('all scene resources are disposed exactly once on teardown',()=>{
  const root=new Group()
  const map={radius:40,roads:[{kind:'primary',width:8,path:[[-35,0],[35,0]]}],areas:[]}
  const system=create({root,city:{map},tier:'high'} as unknown as Context)
  const meshes=root.children[0].children as Mesh[]
  const resources=new Set(meshes.flatMap(m=>[m.geometry,m.material]))
  let disposed=0
  for(const item of resources) if (!Array.isArray(item)) item.addEventListener('dispose',()=>disposed++)
  assert.ok(meshes.length>0)
  system.dispose()
  system.dispose()
  assert.equal(disposed,resources.size)
  assert.equal(root.children.length,0)
})
