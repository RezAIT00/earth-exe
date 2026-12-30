import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import type { InterleavedBufferAttribute, Mesh, InstancedBufferGeometry } from 'three'
import sharp from 'sharp'
import { DUST, EMBER, FLAME, SMOKE, WISP } from '../../src/systems/fire/particles'
import { fixture, impact } from './fixture'

function rows(mesh: Mesh<InstancedBufferGeometry>) {
  const data = (mesh.geometry.getAttribute('centerRadius') as InterleavedBufferAttribute).data
  return Array.from({length:mesh.geometry.instanceCount},(_,i) =>
    Array.from(data.array.slice(i*data.stride,(i+1)*data.stride)))
}

test('the advancing blast seeds secondary fires once and flooding extinguishes them',()=>{
  for(const low of [true,false]){
    const f=fixture(low)
    f.aim(134,341,618,43)
    const h={...impact,type:'atomic' as const,energy:3.6,radius:42,reach:665,innerRadius:0}
    f.event({kind:'hit',hit:{...h,radius:222,innerRadius:191}})
    f.step(350,1/30)
    assert.equal(rows(f.puffs).length,0)
    f.event({kind:'hit',hit:h})
    f.step(599,1/30)
    assert.ok(rows(f.puffs).some(r=>r[7]===SMOKE||r[7]===FLAME))
    assert.equal(rows(f.fronts).length,0)
    f.ctx.floodFlow=()=>1.8
    f.step(442,1/30)
    assert.equal(rows(f.puffs).length,0)
    f.dispose()
  }
})

test('only a meteor hit starts the two batches, freeze and reset are exact', () => {
  const f = fixture()
  assert.equal(f.root.children.length,2)
  for (const type of ['wave','quake','tornado','lightning','singularity','burn','collapse'] as const) {
    f.event({kind:'hit',hit:{...impact,type}})
  }
  f.step()
  assert.equal(rows(f.puffs).length+rows(f.fronts).length,0)
  f.event({kind:'hit',hit:impact})
  f.step(23)
  const a = rows(f.puffs), b = rows(f.fronts)
  assert.equal(b.length,1)
  assert.ok(a.some(p => p[7]===SMOKE && p[8]>1.2))
  assert.ok(a.some(p => p[7]===EMBER))
  assert.ok(a.some(p => p[7]===DUST))
  f.step(30,0)
  assert.deepEqual(rows(f.puffs),a)
  assert.deepEqual(rows(f.fronts),b)
  f.step(12)
  assert.ok(rows(f.fronts)[0][3]>b[0][3])
  f.step(234)
  assert.equal(rows(f.fronts).length,0)
  assert.ok(rows(f.puffs).some(p => p[7]===SMOKE && p[8]===0 && p[1]>38))
  f.event({kind:'ui',action:'reset'})
  assert.equal(rows(f.puffs).length+rows(f.fronts).length,0)
  f.event({kind:'hit',hit:impact})
  f.step(23)
  assert.deepEqual(rows(f.puffs),a)
  f.step(180,.17)
  assert.equal(rows(f.puffs).length+rows(f.fronts).length,0)
  f.dispose()
  assert.equal(f.root.children.length,0)
})

test('the sun relights stationary billows and trails without advancing the simulation', () => {
  for (const low of [false,true]) {
    const f = fixture(low)
    f.event({kind:'hit',hit:impact})
    f.step(69)
    const initial = rows(f.puffs)
    assert.ok(initial.some(p => p[7]===SMOKE && p[12]<.83 && p[13]>.32))
    assert.ok(initial.some(p => p[7]===WISP && p[9]>=24 && p[9]<31 && Math.abs(p[14])>.01))
    assert.ok(initial.some(p => p[7]===FLAME && p[9]>=32 && p[9]<47))
    f.frame.sun.negate()
    f.frame.storm = .88
    f.frame.daylight = .23
    f.step(1,0)
    const relit = rows(f.puffs)
    assert.deepEqual(relit.map(p => p.slice(0,12)),initial.map(p => p.slice(0,12)))
    assert.ok(relit.some((p,i) => Math.abs(p[12]-initial[i][12])>.25))
    const u = f.puffs.material.uniforms
    assert.equal(u.storm.value,.88)
    assert.equal(u.daylight.value,.23)
    assert.equal(Boolean(f.puffs.material.defines.FIRE_DETAIL),!low)
    f.dispose()
  }
})

test('late fires use the actual rubble height and stay out of submerged craters', () => {
  for (const height of [2.4,-2]) {
    const f = fixture()
    f.ctx.groundDamage = () => height
    f.event({kind:'hit',hit:impact})
    f.step(72,1/12)
    const flames = rows(f.puffs).filter(p => p[7]===FLAME)
    assert.equal(flames.length>0,height>0)
    assert.ok(flames.every(p => p[15]===Math.fround(height) && p[1]>height))
    f.event({kind:'ui',action:'reset'})
    f.step(100)
    assert.equal(rows(f.puffs).length,0)
    f.dispose()
  }
})

test('glass contact directs a heated setback vent outward for either plan winding', () => {
  for (const reversed of [false,true]) {
    const f = fixture()
    f.aim(0,5,31,5)
    f.section.plan = [[-6,-4],[6,-4],[6,4],[-6,4]]
    if (reversed) f.section.plan.reverse()
    f.event({kind:'glass',b:f.building,s:f.section,x:1,y:5,z:4,force:.67,seed:124})
    f.step(1)
    assert.equal(rows(f.puffs).length,0)
    f.section.heat = .86
    f.event({kind:'hit',hit:{...impact,type:'burn'}})
    f.step(6)
    const jets = rows(f.puffs).filter(p => p[7]===FLAME)
    assert.ok(jets.length>=2)
    assert.ok(jets.every(([x,y,z]) => Math.abs(x)<6 && y>3 && y<8 && z>4.2 && z<6))
    f.dispose()
  }
})

test('a falling section retains a short visual afterburn without changing its heat', () => {
  const f = fixture()
  f.section.heat = 1
  f.section.phase = 'falling'
  f.step(4)
  f.section.phase = 'settled'
  f.section.heat = 0
  f.step(125)
  assert.ok(rows(f.puffs).some(p => p[7]===FLAME))
  assert.equal(f.section.heat,0)
  f.event({kind:'ui',action:'reset'})
  f.step(40)
  assert.equal(rows(f.puffs).length,0)
  f.dispose()
})

test('airburst reaches ground after a delay, water has no concrete wake', () => {
  const f = fixture()
  f.ctx.city.waterAt = () => true
  f.event({kind:'hit',hit:{...impact,y:130}})
  f.step(18)
  assert.equal(rows(f.fronts).length,0)
  assert.ok(rows(f.puffs).some(p => p[1]>130))
  f.step(34)
  assert.equal(rows(f.fronts)[0][7],1)
  assert.ok(rows(f.fronts)[0][1]<0)
  assert.ok(rows(f.puffs).every(p => p[7]!==DUST))
  f.dispose()
})

test('burning sources follow the transformed facade while airborne smoke follows wind', () => {
  const f = fixture()
  f.section.heat = 1
  f.frame.wind.set(19,0)
  f.step(43)
  assert.ok(rows(f.puffs).some(p => p[7]===FLAME))
  const firstSmoke = rows(f.puffs).filter(p => p[7]===SMOKE).sort((a,b) => b[1]-a[1])[0]
  f.section.matrix.makeTranslation(86,20,0)
  f.step(72)
  const now = rows(f.puffs)
  assert.ok(now.some(p => p[7]===FLAME && p[0]>64 && p[1]>20))
  const oldSmoke = now.find(p => p[11]===firstSmoke[11])!
  assert.ok(oldSmoke[0]>firstSmoke[0]+8 && oldSmoke[0]<64)
  assert.equal(f.section.heat,1)
  assert.equal(f.section.integrity,1)
  f.section.phase = 'gone'
  f.step(9,1)
  assert.equal(rows(f.puffs).length,0)
  f.dispose()
})

test('fracture events emit cool sheets and vehicle events create a compact explosion', () => {
  const f = fixture()
  for (const kind of ['break','settle'] as const) {
    f.event({kind,x:0,y:3,z:0,b:f.building,s:f.section,force:1,seed:413})
    f.step(32)
    const layer = rows(f.puffs)
    assert.ok(layer.length>=5 && layer.every(p => p[7]===DUST && p[8]===0))
    assert.ok(layer.some(p => p[4]<p[3]*.6))
    f.event({kind:'ui',action:'reset'})
  }
  f.aim(3,3,39,3)
  f.event({kind:'vehicle',x:0,y:.4,z:0,force:1.21,seed:15})
  f.step(30)
  const fire = rows(f.puffs)
  assert.ok(fire.some(p => p[7]===SMOKE && p[8]>.5))
  assert.ok(fire.some(p => p[7]===EMBER))
  assert.ok(fire.every(p => p[3]<5))
  assert.equal(rows(f.fronts).length,0)
  f.dispose()
})

test('close overlapping impacts respect tier limits, depth order and finite coordinates', () => {
  for (const low of [false,true]) {
    const f = fixture(low)
    f.aim(7,7,79,27)
    for (let i=0; i<22; i++) {
      f.event({kind:'hit',hit:{...impact,x:i,seed:i*347}})
      f.event({kind:'settle',x:0,y:1,z:0,b:f.building,s:f.section,force:1,seed:i})
      f.event({kind:'vehicle',x:4,y:1,z:7,force:1.6,seed:i})
    }
    f.step(25)
    const m = f.camera.matrixWorldInverse.elements, p = f.camera.projectionMatrix.elements
    const active = rows(f.puffs)
    let prev = Infinity, cost = 0
    for (const row of active) {
      assert.ok(row.every(Number.isFinite))
      const [x,y,z,w,h] = row
      const depth = -(m[2]*x+m[6]*y+m[10]*z+m[14])
      assert.ok(depth <= prev+.0001)
      assert.ok(depth > f.camera.near)
      prev = depth
      cost += Math.min(1,.87*p[0]*p[5]*w*h/(depth*depth))
    }
    assert.ok(cost>1 && cost<=(low ? 3.251 : 6.251))
    assert.equal(rows(f.fronts).length,low ? 3 : 8)
    for (const mesh of f.meshes) {
      assert.equal(mesh.material.depthTest,true)
      assert.equal(mesh.material.depthWrite,false)
      assert.equal(mesh.material.fog,true)
    }
    f.frame.mode = 'globe'
    f.step()
    assert.equal(rows(f.puffs).length+rows(f.fronts).length,0)
    f.dispose()
  }
})

test('all eight simultaneous fireballs survive the pressure wakes', () => {
  for (const low of [false,true]) {
    const f = fixture(low)
    f.aim(0,265,1440,52)
    for (let i=0; i<8; i++) {
      f.event({kind:'hit',hit:{...impact,x:(i-3.5)*235,seed:i+61}})
    }
    f.step(64)
    const smoke = rows(f.puffs).filter(p => p[7]===SMOKE)
    for (let i=0; i<8; i++) {
      assert.ok(smoke.some(p => Math.abs(p[0]-(i-3.5)*235)<71 && p[8]>.5))
    }
    f.dispose()
  }
})

test('all 48 baked frames have signal with transparent borders', async () => {
  const {data,info} = await sharp('public/fire/billows.png').raw().toBuffer({resolveWithObject:true})
  assert.deepEqual([info.width,info.height,info.channels],[8*192,6*192,3])
  for (let j=0; j<48; j++) {
    const start = (Math.floor(j/8)*info.width+(j%8))*192
    let sum = 0, border = 0
    for (let y=0; y<192; y++) {
      for (let x=0; x<192; x++) {
        const coverage = data[3*(start+y*info.width+x)]
        sum += coverage
        if (x<3 || y<3 || x>=189 || y>=189) border += coverage
      }
    }
    assert.ok(sum>192*192*9)
    assert.equal(border,0)
  }
})
