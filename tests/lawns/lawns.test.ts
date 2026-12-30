import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {Group,PerspectiveCamera,type BufferGeometry,type Mesh} from 'three'
import {prepareCity} from '../../src/core/city'
import {PropGrid} from '../../src/core/props'
import type {Context,Frame,MapData,XZ} from '../../src/core/types'
import {verges} from '../../src/systems/lawns/parcels'
import {groundLayers} from '../../src/systems/ground/roads'
import {sweep} from '../../src/systems/ground/sweep'
import type {Plan} from '../../src/systems/homes/contract'
import {homeSites,prepareHomes} from '../../src/systems/homes/layout'
import create from '../../src/systems/lawns'
import {Edges} from '../../src/systems/lawns/field'
import {Finish} from '../../src/systems/lawns/finish'
import {parcels,sod} from '../../src/systems/lawns/parcels'

const rect=(x:number,z:number,w:number,d:number):XZ[]=>[[x,z],[x+w,z],[x+w,z+d],[x,z+d]]
const site={seed:25,x:0,z:0,w:10,d:8,yaw:0,front:14,left:4,right:4,drive:1,porchDepth:1.24,pathX:-2} as Plan
const base={
  id:'evanston',radius:40,
  buildings:[{height:8,outline:rect(-5,-4,10,8),kind:'landmark:residence'}],
  roads:[{width:8,kind:'residential',path:[[-50,22],[50,22]]}],
  areas:[],
} as unknown as MapData

// The packed fourth attribute stores style in the integral part and seed below it.
function at(g:BufferGeometry,x:number,z:number){
  const p=g.getAttribute('position'),uv=g.getAttribute('yardUV'),idx=g.index!.array
  const side=(a:number,b:number)=>(p.getX(b)-p.getX(a))*(z-p.getZ(a))-(p.getZ(b)-p.getZ(a))*(x-p.getX(a))
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i],b=idx[i+1],c=idx[i+2]
    const kind=uv?Math.floor(uv.getW(a)/4096):-1
    if(kind===4)continue
    if(side(a,b)<=0&&side(b,c)<=0&&side(c,a)<=0)return kind
  }
}

test('private walks join the sidewalk, twin tracks leave turf and a tree blocks the driveway ramp',()=>{
  const {grass,paving,aprons}=parcels(base,[site])
  assert.equal(aprons,1)
  assert.equal(at(paving,-2,7),0)
  assert.equal(at(paving,-2,15.74),0)
  assert.equal(at(paving,-2,16.5),undefined)
  assert.equal(at(paving,6.64+ .87,4.1),2)
  assert.equal(at(paving,6.64,4.1),undefined)
  assert.equal(at(grass,6.64,4.1),-1)
  assert.equal(at(grass,-2,7),undefined)
  assert.equal(at(grass,0,0),undefined)
  assert.equal(at(grass,0,16.72),undefined)
  assert.equal(at(grass,0,22),undefined)
  assert.equal(at(paving,6.65,18.28),3)
  const props=new PropGrid()
  props.put(6.65,17.3,0,.37,.37,5,()=>true)
  assert.equal(parcels(base,[site],props).aprons,0)
})

test('parks, sand, water and interior rings clip the lawn and the walking distance field together',()=>{
  const {grass}=parcels({...base,areas:[
    {kind:'water',outline:rect(2,4,10,11),holes:[rect(5,6,3,4)]},
    {kind:'park',outline:rect(-11,6,3,5)},
    {kind:'plaza',outline:rect(-7,9,3,5)},
    {kind:'sand',outline:rect(-1,11,4,4)},
  ]},[{...site,drive:0}])
  const e=new Edges(grass)
  assert.ok(e.update(0,9))
  for(const [x,z] of [[9,9],[7,11],[1,12],[-6,10],[-10,8],[-2,8]]){
    assert.equal(e.depth(x,z),0)
    assert.equal(at(grass,x,z),undefined)
  }
  assert.ok(e.depth(6,8)>.8)
  assert.ok(e.depth(.5,8)>.8)
  assert.ok(!e.update(.12,9.02))
  e.update(25,29)
  assert.equal(e.depth(.5,8),0)
  e.dispose()
})

test('updated Evanston data, storefront regressions, adjacent yards and conservation of dry vacant area',()=>{
  const map:MapData=JSON.parse(readFileSync(new URL('../../public/geo/evanston.json',import.meta.url),'utf8'))
  prepareHomes(map)
  const sites=homeSites(prepareCity(map))
  const before=JSON.stringify(map)
  const {grass,paving}=parcels(map,sites)
  assert.ok(JSON.stringify(map)===before)
  for(const [x,z] of [[-280,-84.4],[272,660],[272,665],[-261,91.5]]){
    assert.equal(at(paving,x,z),5,'shop entrance at '+x+','+z)
    assert.equal(at(grass,x,z),undefined)
  }
  assert.equal(at(grass,-261,82),-1)
  assert.equal(at(grass,21,-456),-1)
  const layers=groundLayers(map.areas,map.roads)
  for(const b of map.buildings)layers.push({kind:'industrial',outline:b.outline,priority:9,y:.13})
  // Grass now also covers a portion of the paved right-of-way. Include
  // those closed strips, with the driveways cut, in the reference area.
  const first=layers.length
  verges(layers,sites)
  const strips=layers.slice(first)
  assert.ok(strips.length>800)
  let planted=0
  for(const strip of strips){
    const [a,b,c]=strip.outline
    const width=Math.hypot(b[0]-a[0],b[1]-a[1])
    assert.ok(Math.abs(width-1.563)<1e-5)
    planted+=width*Math.hypot(b[0]-c[0],b[1]-c[1])
  }
  assert.ok(planted>55000&&planted<87000, 'grass strips in m² '+planted)
  let vacant=0
  sweep(map.radius,layers,{
    top(f,wet,...pts){
      if(f.kind!=='land'||wet)return
      for(let i=0,j=3;i<4;j=i++)vacant+=(pts[i][0]*pts[j][1]-pts[i][1]*pts[j][0])*.5
    },edge(){},
  })
  let placed=0
  for(const g of [grass,paving]){
    const p=g.getAttribute('position'),idx=g.index!.array,uv=g.getAttribute('yardUV')
    for(let i=0;i<p.count;i++){
      assert.ok(Math.max(Math.abs(p.getX(i)),Math.abs(p.getZ(i)))<=map.radius+.001)
      assert.ok(p.getY(i)>=0&&p.getY(i)<.19)
      if(!uv)assert.ok(Math.abs(p.getY(i)-sod)<.000001)
    }
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i],b=idx[i+1],c=idx[i+2],kind=uv&&Math.floor(uv.getW(a)/4096)
      if(kind===3||kind===4)continue
      const twiceArea=(p.getZ(b)-p.getZ(a))*(p.getX(c)-p.getX(a))-
        (p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a))
      assert.ok(twiceArea>0)
      placed+=twiceArea*.5
    }
  }
  assert.ok(Math.abs(placed-vacant)<.45,'vacant area error '+(placed-vacant))
})

test('camera detail, pause, low tier, other districts and teardown',()=>{
  for(const low of [false,true]){
    const root=new Group(),camera=new PerspectiveCamera(),city=prepareCity(base)
    camera.position.set(12,1.82,5)
    const ctx={root,camera,city,mobile:low,tier:low?'low':'high'} as Context
    const sys=create(ctx)
    const f={time:1,daylight:.9,storm:.08,paused:true} as Frame
    sys.update!(f)
    const children=root.getObjectByName('Lawns')!.children as Mesh[]
    assert.equal(children.length,low?3:4)
    const roots=children[2].geometry.getAttribute('position')
    const old=roots.array.slice()
    assert.ok(children[2].visible)
    sys.update!(f)
    assert.deepEqual(roots.array,old)
    camera.position.y=42
    sys.update!(f)
    assert.ok(!children[2].visible)
    let disposed=0
    for(const c of children)c.geometry.addEventListener('dispose',()=>disposed++)
    sys.dispose()
    sys.dispose()
    assert.equal(disposed,low?3:4)
    assert.equal(root.children.length,0)
    create({...ctx,city:{...city,map:{...base,id:'nyc'}}}).dispose()
    assert.equal(root.children.length,0)
  }
})

test('the impact ring rejects water, shares radius with street damage and resets',()=>{
  const edges=new Edges(parcels(base,[]).grass)
  const city=prepareCity(base)
  city.waterAt=x=>x>80
  const surfaces=new Finish(city,edges,false)
  const shader={uniforms:{} as Record<string,{value:any}>,vertexShader:'',fragmentShader:''}
  surfaces.lawn.onBeforeCompile(shader as never,{} as never)
  const hit={type:'meteor' as const,energy:1,radius:85,x:0,y:0,z:0,seed:7}
  surfaces.event({kind:'hit',hit:{...hit,x:115}})
  assert.equal(shader.uniforms.gardenCount.value,0)
  surfaces.event({kind:'hit',hit})
  assert.equal(shader.uniforms.gardenCount.value,1)
  assert.ok(Math.abs(shader.uniforms.gardenCuts.value[0].z-(85*.37*.704)**2)<1e-6)
  surfaces.event({kind:'ui',action:'reset'})
  assert.equal(shader.uniforms.gardenCount.value,0)
  surfaces.dispose()
  edges.dispose()
})
