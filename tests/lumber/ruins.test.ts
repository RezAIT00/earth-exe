import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Group,Matrix4,Mesh,MeshStandardMaterial,Vector3} from 'three'
import {Finish as F} from '../../src/systems/homes/contract'
import {DetailKit} from '../../src/systems/homes/builder'
import {wreckage,ruins} from '../../src/systems/homes/ruins'
import {contacts,Footprints,perSection} from '../../src/systems/lumber/contact'
import {occlude,Remains} from '../../src/systems/lumber/remains'
import {distantGeometry} from '../../src/systems/lumber/distant'
import {setup} from './fixture'

test('settled roofs keep the original finishes, tagged section and physical detail on both presets',()=>{
  const {h,system}=setup()
  const kit=new DetailKit(),s=h.b.sections[0]
  s.matrix.makeScale(.69,.24,.72).setPosition(11,.12,-13)
  for(const roof of ['side','hip','gable'] as const){
    h.roof=roof
    h.wall=roof==='side'?F.Clapboard:F.Brick
    for(const detail of [0,1,2] as const){
      const feet=new Footprints()
      const g=wreckage(kit,h,s,detail<2,detail,undefined,feet)
      const {position,normal,partIndex,finish}=g.attributes
      const colors=new Set(finish.array)
      for(const f of [F.Wood,F.Concrete,F.Roof,F.Broken,h.wall,F.Paint])assert.ok(colors.has(f),String(f))
      if(detail){
        for(const f of [F.Flashing,F.Glass,F.Rubber])assert.ok(colors.has(f),String(f))
      }
      assert.ok(Number.isFinite(g.boundingSphere!.radius))
      assert.ok(g.index!.count/3<[1600,5000,10800][detail])
      let minY=Infinity,maxY=-Infinity
      const n=new Vector3()
      for(let i=0;i<position.count;i++){
        assert.equal(partIndex.getX(i),32768+s.id)
        assert.ok(Math.abs(n.fromBufferAttribute(normal,i).length()-1)<.016)
        if(finish.getX(i)===F.Roof){
          minY=Math.min(minY,position.getY(i));maxY=Math.max(maxY,position.getY(i))
        }
      }
      assert.ok(maxY-minY>.62)
      assert.ok(feet.data.length<=perSection*7)
      const again=wreckage(kit,h,s,detail<2,detail)
      for(const [key,v] of Object.entries(g.attributes)){
        assert.ok(v.array.every(Number.isFinite))
        assert.deepEqual(v.array,again.attributes[key].array)
      }
      assert.deepEqual(g.index!.array,again.index!.array)
      g.dispose();again.dispose()
    }
  }
  system.dispose()
})

test('rolled sections use the exposed wide face, preserving translation above the ground',()=>{
  const {h,system}=setup()
  const s=h.b.sections[0],kit=new DetailKit(),feet=new Footprints()
  s.matrix.makeRotationZ(-Math.PI/2).premultiply(new Matrix4().makeScale(.7,.21,.71))
  s.matrix.setPosition(-53,11,30)
  const a=wreckage(kit,h,s,true,1,undefined,feet)
  assert.equal(feet.data.length,0)
  a.computeBoundingBox()
  const size=a.boundingBox!.getSize(new Vector3())
  assert.ok(size.x>.67*s.y1&&size.z>h.d*.68)
  assert.ok(a.boundingBox!.min.y>7)
  s.matrix.premultiply(new Matrix4().makeTranslation(314,7,-91))
  const b=wreckage(kit,h,s,true,1)
  const v=new Vector3(),offset=new Vector3(314,7,-91)
  const p=a.attributes.position,q=b.attributes.position
  assert.equal(p.count,q.count)
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i).add(offset)
    assert.ok(Math.abs(v.x-q.getX(i))+Math.abs(v.y-q.getY(i))+Math.abs(v.z-q.getZ(i))<.0001)
  }
  a.dispose();b.dispose();system.dispose()
})

test('a slab over a crater seats the outside pieces and shadows at terrain height',()=>{
  const {h,system}=setup()
  const s=h.b.sections[0],kit=new DetailKit(),feet=new Footprints()
  const ground=(x:number,z:number)=>-2.17+.022*x-.01*z
  s.matrix.makeScale(.68,.21,.64).setPosition(0,-2.15,0)
  const g=wreckage(kit,h,s,true,1,ground,feet)
  assert.ok(feet.data.length>42)
  for(let j=0;j<feet.data.length;j+=7){
    const [x,y,z]=feet.data.slice(j,j+3)
    assert.ok(Math.abs(y-ground(x,z)-.007)<1e-5)
  }
  g.dispose();system.dispose()
})

test('a second settlement between frames invalidates the old geometry and contact positions',()=>{
  const {ctx,homes,h,system}=setup('low')
  const s=h.b.sections[0],root=new Group(),mat=new MeshStandardMaterial()
  s.phase='settled'
  s.matrix.makeScale(.68,.24,.64).setPosition(0,.12,0)
  const flags=new Uint8Array(ctx.city.sections.length)
  const ruin=ruins(ctx,root,homes,mat,mat,flags)
  ruin.update()
  const a=root.children[0] as Mesh,feet=contacts(ctx).sections.get(s)!
  const x=a.geometry.boundingSphere!.center.x
  s.matrix.elements[12]+=7
  ruin.update()
  const b=root.children[0] as Mesh
  assert.equal(a.parent,null)
  assert.ok(Math.abs(b.geometry.boundingSphere!.center.x-x-7)<1e-4)
  assert.ok(Math.abs(contacts(ctx).sections.get(s)!.data[0]-feet.data[0]-7)<1e-4)
  assert.equal(flags[s.id],1)
  ruin.dispose();mat.dispose();system.dispose()
})

test('overhead pieces darken the covered faces, leaving exposed surfaces lit',()=>{
  const {h,system}=setup()
  const kit=new DetailKit()
  kit.start(h)
  kit.box(0,0,0,1,.2,1,F.Paint,0xffffff)
  kit.box(0,.57,0,2,.2,2,F.Paint,0xffffff)
  const g=kit.build(),c=g.attributes.color
  occlude(g)
  assert.ok(c.getX(0)<.34)
  assert.ok(c.getX(c.count-8)>.96)
  g.dispose();system.dispose()
})

test('a quake streams bounded meshes, evicts contact shadows, and leaves a clean deterministic reset',()=>{
  for(const tier of ['high','low'] as const){
    const {ctx,homes,draw,mesh,system}=setup(tier,'evanston',60)
    const root=new Group(),mat=new MeshStandardMaterial(),low=tier==='low'
    const flags=new Uint8Array(ctx.city.sections.length)
    const ruin=ruins(ctx,root,homes,mat,mat,flags)
    const near=low?4:12,limit=low?13:38
    const update=()=>{ruin.update();draw()}
    const close=()=>root.children.filter(o=>o.name==='Homes wreckage') as Mesh[]
    for(const [i,h] of homes.entries()){
      const s=h.b.sections[0]
      s.matrix.makeScale(.7,.24,.62).setPosition(i%10*9-h.x*.7,.12,Math.floor(i/10)*13-h.z*.62)
      s.phase='settled'
    }
    ctx.camera.position.set(26,3,29)
    for(let i=0;i<32;i++){
      update()
      assert.ok(root.children.length<=limit+1)
      assert.ok(flags.reduce((n,a)=>n+a,0)>=close().length)
    }
    assert.equal(root.children.length,limit+1)
    assert.ok(flags.every(v=>v===1))
    assert.equal(contacts(ctx).sections.size,near)
    assert.ok(mesh('contact').count>0&&mesh('contact').count<=near*perSection)
    const geos=close().map(m=>m.geometry)
    assert.equal(geos.filter(g=>g.index!.count/3>1600).length,near)
    let disposed=0
    for(const g of geos)g.addEventListener('dispose',()=>disposed++)
    const first=geos[0].attributes.position
    const version=mesh('contact').instanceMatrix.version
    for(let i=0;i<4;i++)update()
    assert.equal(mesh('contact').instanceMatrix.version,version)
    ctx.camera.position.set(800,100,110)
    update()
    assert.equal(disposed,limit)
    assert.equal(root.children.length,0)
    assert.equal(mesh('contact').count,0)
    assert.equal(contacts(ctx).sections.size,0)
    ctx.camera.position.set(26,3,29)
    update()
    assert.deepEqual(close()[0].geometry.attributes.position.array,first.array)
    ruin.reset();draw()
    assert.ok(flags.every(n=>n===0))
    assert.equal(mesh('contact').count,0)
    ruin.dispose();mat.dispose();system.dispose()
  }
})

test('distant roofs fit their slots and release exactly the floor that wakes',()=>{
  const {ctx,homes,system}=setup('low','evanston',180)
  const root=new Group(),mat=new MeshStandardMaterial(),kit=new DetailKit()
  const flags=new Uint8Array(ctx.city.sections.length)
  const ruin=ruins(ctx,root,homes,mat,mat,flags)
  ctx.camera.position.set(60,5,212)
  for(const [i,h] of homes.entries()){
    const s=h.b.sections[0]
    s.phase='settled'
    s.matrix.makeRotationX(i*.143).premultiply(new Matrix4().makeScale(.69,.19,.57))
    const center=new Vector3(h.x,(s.y0+s.y1)*.5,h.z).applyMatrix4(s.matrix)
    s.matrix.setPosition(new Vector3(i%20*7,1.5,Math.floor(i/20)*6).sub(center))
    const g=distantGeometry(new Remains(kit,h,s,0))
    assert.ok(g.attributes.position.count<=396&&g.index!.count<=396)
    assert.ok(g.attributes.position.array.every(Number.isFinite))
    g.dispose()
  }
  for(let i=0;i<20;i++)ruin.update()
  assert.equal(root.children.length,1)
  const distant=root.children[0] as Mesh
  const g=distant.geometry
  const visible=()=>{
    const ids=new Set<number>()
    for(let i=0;i<g.drawRange.count;i+=3){
      const index=g.index!
      if(index.getX(i)===index.getX(i+1))continue
      const id=g.attributes.partIndex.getX(index.getX(i))-32768
      assert.equal(flags[id],1)
      ids.add(id)
    }
    return ids
  }
  const ids=visible()
  assert.equal(ids.size,144)
  const s=ctx.city.sections[[...ids][47]]
  s.phase='falling'
  ruin.update()
  const now=visible()
  assert.equal(flags[s.id],0)
  assert.equal(now.size,144)
  assert.equal(now.has(s.id),false)
  assert.equal(root.children[0],distant)
  ruin.dispose()
  assert.ok(flags.every(v=>v===0))
  mat.dispose();system.dispose()
})
