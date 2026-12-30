import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Vector3 } from 'three'
import { contains } from '../../src/core/city'
import { rng } from '../../src/core/math'
import { limits } from '../../src/systems/debris/batch'
import { type Kind, model, surfaces } from '../../src/systems/debris/models'
import { Source } from '../../src/systems/debris/sources'
import { setup } from './fixture'

test('closed, oriented geometry with finite normals, usable UV derivatives and a triangle budget', () => {
  for (const low of [true,false]) {
    let budget = 0
    for (const k of Object.keys(limits) as Kind[]) {
      const g = model(k,low)
      const {position:p, normal, color, uv} = g.attributes
      const edges = new Map<string,number>()
      let volume = 0
      for (let i=0; i<p.count; i+=3) {
        const [a,b,c] = [0,1,2].map(j => new Vector3().fromBufferAttribute(p,i+j))
        const det = (uv.getX(i+1)-uv.getX(i))*(uv.getY(i+2)-uv.getY(i))
          - (uv.getX(i+2)-uv.getX(i))*(uv.getY(i+1)-uv.getY(i))
        assert.ok(Math.abs(det)>1e-10, k+' UV triangle '+i/3)
        const v = [a,b,c].map(q => q.toArray().join(','))
        for (let j=0; j<3; j++) {
          const x = v[j], y = v[(j+1)%3], key = x < y ? x+'/'+y : y+'/'+x
          edges.set(key,(edges.get(key)??0)+(x < y ? 1 : -1))
          assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal,i+j).length()-1)<1e-5)
        }
        volume += a.dot(b.cross(c))/6
      }
      for (const n of edges.values()) assert.equal(n,0,k+' open or reversed edge')
      assert.ok(volume>0,k+' nonpositive signed volume')
      assert.ok(uv.array.every(v => v>=0 && v<=1))
      assert.ok(color.array.every(v => v>0 && v<2))
      const [fly,park] = limits[k]
      const contacts = k==='splinter' || k==='pane' ? 0 : park*2
      budget += ((fly+park)*p.count/3 + contacts)*(low ? .25 : 1)
      g.dispose()
    }
    assert.ok(budget < (low ? 43000 : 198000),String(budget))
    const material = surfaces(low)
    assert.ok(material.glass.anisotropy > 0)
    assert.equal(material.stone.map?.name,'concrete_debris-diff')
    assert.equal(material.stone.normalMap?.name,'concrete_debris-nor')
    material.dispose()
  }
})

test('near prototypes have physical scale, clean triangle data and a bounded total pool', () => {
  for (const tier of ['low','high'] as const) {
    const {group,mesh,system}=setup(tier)
    let triangles=0
    const tags=new Set<number>()
    for (const node of group.children) {
      const instance=mesh(node.name.slice(7)), g=instance.geometry
      triangles+=instance.instanceMatrix.count*(g.index?.count??g.attributes.position.count)/3
      if(node.name==='debris/contact') continue
      for(const attr of Object.values(g.attributes)) assert.ok(attr.array.every(Number.isFinite),node.name)
      const {normal,salvage}=g.attributes
      for(let i=0;i<normal.count;i+=3) {
        assert.ok(Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i))>.999,node.name)
        assert.equal(salvage.getX(i),salvage.getX(i+1))
        assert.equal(salvage.getX(i),salvage.getX(i+2))
        tags.add(salvage.getX(i))
      }
    }
    assert.deepEqual(tags,new Set([0,1,2,3]))
    assert.ok(triangles <= (tier==='low'?83000:420000),String(triangles))
    system.dispose()
  }
})

test('stepped towers sample the inset plan on release and after tipping', () => {
  const {b,s,send,draw,mesh,pos,system,ctx}=setup()
  const source=new Source()
  s.plan=[[-5,-3],[5,-3],[5,3],[-5,3]]
  assert.ok(source.bind(b,s,s.matrix,0,18,-3))
  const random=rng(891)
  for(let i=0;i<60;i++){
    source.sample(random,true,false)
    assert.ok(Math.abs(source.point.x)<=5.001 && Math.abs(source.point.z)<=3.001)
  }
  s.phase='settled'
  b.collapsed=true
  // Rotate the right-hand facade into the ground. The left wall is now up.
  s.matrix.makeRotationZ(-Math.PI/2).premultiply(new Matrix4().makeScale(.9,.25,.72))
  s.matrix.setPosition(20,1.37,10)
  ctx.camera.position.set(32,8,16)
  ctx.camera.lookAt(32,2,10)
  send({kind:'settle',x:32,y:.12,z:10,seed:483,b,s,force:1})
  draw()
  assert.ok(mesh('strata').count)
  for(let i=0;i<mesh('strata').count;i++) {
    const p=pos('strata',i)
    assert.ok(p.x>=20+.9*s.y0 && p.x<=20+.9*s.y1)
    assert.ok(Math.abs(p.y-2.46)<.01 && Math.abs(p.z-10)<=2.16)
  }
  system.dispose()
})

test('sample the true perimeter with a transformed orthogonal basis under either winding', () => {
  for (const reverse of [false,true]) {
    const {b,s,system} = setup('high',reverse)
    const source = new Source()
    const m = new Matrix4().makeRotationX(.47).premultiply(new Matrix4().makeScale(.7,.29,.7))
    m.setPosition(30,8,-47)
    const contact = new Vector3(0,16,-8).applyMatrix4(m)
    assert.ok(source.bind(b,s,m,contact.x,contact.y,contact.z))
    const inverse = m.clone().invert()
    const random = rng(7530)
    let near = 0
    for (let i=0; i<1000; i++) {
      source.sample(random,true,false)
      const p = source.point.clone().applyMatrix4(inverse)
      const n = source.normal.clone().transformDirection(inverse)
      assert.ok(p.y >= s.y0-.00001 && p.y <= s.y1+.00001)
      if (p.z < -7.99 && Math.abs(p.x) < 5) near++
      assert.ok(contains(p.x-n.x*1e-5,p.z-n.z*1e-5,b.outline))
      assert.ok(!contains(p.x+n.x*1e-5,p.z+n.z*1e-5,b.outline))
      assert.ok(new Vector3(0,0,1).applyQuaternion(source.rotation).distanceTo(source.normal)<.00001)
    }
    assert.ok(near > 900)
    system.dispose()
  }
})

test('the emission uses a snapshot, even if the slab has moved before display', () => {
  const {b,s,send,draw,pos,mesh,system} = setup()
  s.matrix.makeTranslation(80,-1,19)
  send({kind:'glass',b,s,x:80,y:17,z:11,force:1,seed:483})
  s.matrix.makeTranslation(130,65,54)
  draw()
  assert.ok(mesh('splinter').count > 40)
  for (let i=0; i<mesh('splinter').count; i++) {
    const p = pos('splinter',i)
    assert.ok(p.x>65 && p.x<93 && p.y>=s.y0-1 && p.y<=s.y1-1 && p.z>=10.9 && p.z<28)
  }
  system.dispose()
})
