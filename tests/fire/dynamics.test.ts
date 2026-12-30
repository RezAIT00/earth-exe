import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { concrete, explode, Fires } from '../../src/systems/fire/emission'
import { DUST, EMBER, FLAME, Particles, SMOKE, WISP } from '../../src/systems/fire/particles'
import { fixture, impact } from './fixture'

function dynamics(low = false) {
  const f = fixture(low)
  const fx = new Particles(low), fires = new Fires(f.ctx,low)
  const data = new Float32Array(16*fx.capacity)
  function run(n: number, dt = 1/60) {
    let count = 0
    f.frame.dt = dt
    for (let i = 0; i < n; i++) {
      f.frame.time += dt
      fires.update(fx,f.frame)
      count = fx.project(f.camera,f.frame,data)
    }
    return count
  }
  return {...f,fx,fires,data,run}
}

test('a flash in the first frame gives way to streaks, secondary fire and a long soot tail', () => {
  for (const low of [false,true]) {
    const {fx,fires,data,run,dispose} = dynamics(low)
    explode(fx,impact,low)
    fires.ignite(impact)
    const count = run(1)
    assert.ok(count > 0 && data.subarray(0,count*16).every(Number.isFinite))
    assert.ok(fx.impact.items.some(p => p.temperature>1.9 && p.width>20 && p.opacity>.32))
    run(14)
    assert.ok(fx.embers.items.some(p => p.kind===EMBER && p.height>3*p.width && p.temperature>1))
    assert.ok(fx.trails.items.some(p => p.life>0 && p.age<0))
    run(105)
    assert.ok(fx.impact.items.some(p => p.life>0 && p.age>0 && p.kind===SMOKE && p.temperature>1.1))
    assert.ok(fx.impact.items.some(p => p.life>0 && p.kind===SMOKE && p.temperature===0))
    run(120,1/12)
    assert.ok(fx.vents.items.some(p => p.life>0 && p.kind===SMOKE && p.y>10 && p.temperature===0))
    assert.equal(run(252,1/12),0)
    dispose()
  }
})

test('flames track an already burning bay during collapse, airborne soot stays in the air', () => {
  const {section,fx,run,dispose} = dynamics()
  section.heat = .92
  run(10)
  const flame = fx.plumes.items.find(p => p.life>0 && p.kind===FLAME)!
  const soot = fx.plumes.items.find(p => p.life>0 && p.kind===SMOKE)!
  const x = flame.x, y = flame.y, smokeX = soot.x
  section.phase = 'falling'
  section.matrix.makeTranslation(7,-3,0)
  run(1,0)
  assert.equal(flame.x,x)
  run(1)
  assert.ok(Math.abs(flame.x-x-7)<.3 && Math.abs(flame.y-y+3)<.3)
  assert.ok(Math.abs(soot.x-smokeX)<.3)
  dispose()
})

test('late dust breaks off from the moving seam, then stops following it', () => {
  const {section,building,fx,run,dispose} = dynamics(true)
  section.phase = 'falling'
  section.matrix.makeTranslation(2,30,0)
  concrete(fx,{kind:'break',s:section,b:building,seed:878,x:2,y:33,z:0,force:1},true,5)
  const dust = fx.dust.items.find(p => p.kind===DUST && p.age<-.2 && p.vy<0)!
  const x = dust.x
  section.matrix.makeTranslation(12,23,0)
  run(1)
  assert.equal(dust.x,x+10)
  run(92)
  const off = dust.x
  section.matrix.makeTranslation(29,16,0)
  run(1)
  assert.ok(dust.life>0 && Math.abs(dust.x-off)<.5)
  dispose()
})

test('soot rises and thins while gusts change its path consistently at 20 and 60 Hz', () => {
  function trace(hz: number) {
    const {fx,frame,run,dispose} = dynamics(true)
    frame.wind.set(12,0)
    const p = fx.plumes.add(SMOKE,.713,0,8,0,6,9)
    p.vy = p.buoyancy = 7
    run(hz,1/hz)
    const initial = {height:p.y,width:p.width,opacity:p.opacity}
    run(3*hz,1/hz)
    assert.ok(p.x>25 && p.y>initial.height+10 && Math.abs(p.z)>.12)
    frame.wind.set(-12,0)
    run(3*hz,1/hz)
    assert.ok(p.vx<-6 && p.height>initial.width && p.opacity<initial.opacity*.6)
    const result = [p.x,p.y,p.z]
    dispose()
    return result
  }
  const a = trace(60), b = trace(20)
  assert.ok(a.every((v,i) => Math.abs(v-b[i])<.35))
})

test('mixed rings keep airborne soot when expired flames are available', () => {
  const {fx,run,dispose} = dynamics(true)
  const plume = fx.plumes.add(WISP,.321,0,4,0,6,8)
  for (let i=1; i<fx.plumes.items.length; i++) fx.plumes.add(FLAME,.1,0,4,0,1,.5)
  run(8,.1)
  fx.plumes.add(FLAME,.11,0,4,0,1,.5)
  assert.equal(plume.kind,WISP)
  assert.ok(plume.age>.7 && plume.y>4)
  dispose()
})

test('a rising hot lobe breaks through a cold layer without a one-frame order flash', () => {
  const {fx,aim,data,run,dispose} = dynamics()
  aim(0,15,90,15)
  const shell = fx.impact.add(SMOKE,.12,0,15,0,16,9)
  const hot = fx.impact.add(SMOKE,.27,0,15,-10,16,9)
  shell.age = hot.age = .65
  shell.growth = hot.growth = 7
  hot.heat = 1.65; hot.cool = 4
  let previous = 0
  for (let i=0; i<=80; i++) {
    hot.z = -10+i*.25
    assert.equal(run(1,0),2)
    // Opaque centre samples of the two quads composited in actual draw order.
    const visible = data[8]>1 ? data[6]*(1-data[22]) : data[22]
    assert.ok(Math.abs(visible-previous)<.12)
    previous = visible
  }
  assert.ok(previous>.85)
  dispose()
})
