import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'
import { PerspectiveCamera, Vector2 } from 'three'
import type { Context, Frame, Hit, SimEvent } from '../../src/core/types'
import { fireTransfer } from '../../src/systems/fire/transport'
import { Director, powers } from '../../src/core/disasters'
import create, { unlockAudio } from '../../src/systems/audio'
import { currentBank, recordings } from '../../src/systems/audio/bank'
import { TestContext } from './clock'

test('bank manifest is complete', () => {
  const actual = readdirSync('public/audio').filter(p => p.endsWith('.mp3')).sort()
  assert.deepEqual(actual, recordings.map(x => x + '.mp3').sort())
})

test('gesture, direct events, moving powers, reset and bounded polyphony', async t => {
  let ac!: TestContext, creates = 0, fetched = 0
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext')
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: class extends TestContext {
    constructor() { super(); ac = this; creates++ }
  } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'AudioContext', previous)
    else Reflect.deleteProperty(globalThis, 'AudioContext')
  })
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    fetched++
    assert.match(url, /^\/audio\/[a-z0-9]+\.mp3$/)
    return new Response(new Uint8Array([42]))
  })
  const frame = { wind: new Vector2(6, -2), speed: 1, volume: 1, time: 0, mode: 'street',
    paused: false, muted: false, daylight: 1, dt: 1 / 60, disasters: [] } as unknown as Frame
  const camera = new PerspectiveCamera()
  camera.position.set(0, 2, 0)
  camera.updateMatrixWorld()
  const ctx = { camera, frame, mobile: true, tier: 'low', city: { map: { id: 'test' }, waterAt:()=>false },
    emit: (e: SimEvent) => audio.onEvent(e), shake() {},
    hit: (h: Hit) => audio.onEvent({ kind: 'hit', hit: h }) } as unknown as Context
  let audio = create(ctx)
  audio.update(frame)
  assert.equal(creates, 0, 'no eager audio on page load')
  audio.dispose()
  unlockAudio()
  audio = create(ctx)
  audio.unlock()
  assert.equal(creates, 1)
  assert.equal(ac.resumes, 1)
  audio.onEvent({ kind: 'ui', action: 'go' })
  assert.ok(ac.starts >= 2, 'first UI cue precedes sample decode')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(fetched, recordings.length)
  assert.ok(recordings.every(name => currentBank()!.samples.has(name)))
  ac.state = 'interrupted'
  audio.unlock()
  assert.equal(ac.resumes, 2)
  const tick = () => {
    audio.update(frame)
    ac.advance(1 / 60)
    if (!frame.paused) frame.time += frame.speed / 60
  }
  tick()
  const field = ctx.fireTransfer = fireTransfer(true)
  const u = field.uniforms
  u.citySmoke.value.x = 2
  u.cityEmbers.value[0].set(5, 2, -2, 18)
  u.cityEmbers.value[1].set(-318, 40, -2, 22)
  u.cityEnergy.value.set(1.1, 1, 0, 0)
  for (let i = 0; i < 9; i++) tick()
  const fires = () => [...ac.playing].filter(v => v.loop && v.buffer === (currentBank()!.get('inferno') as unknown))
  assert.equal(fires().length, 1)
  const voice = fires()[0]
  assert.ok(voice.outputs[0].outputs[0].pan.value > .5)
  u.cityEmbers.value[0].x = -4
  for (let i = 0; i < 9; i++) tick()
  assert.equal(fires()[0], voice)
  assert.ok(voice.outputs[0].outputs[0].pan.value < -.5)
  field.clear()
  for (let i = 0; i < 20; i++) tick()
  assert.equal(fires().length, 0)
  const director = new Director(ctx)
  for (const type of powers) director.trigger(director.plan(type, 100, 0, -40, 0, -1, 1, 0))
  for (let i = 0; i < 1100; i++) {
    director.step()
    if (i < 240) for (let k = 0; k < 200; k++) {
      for (const kind of ['glass', 'break', 'settle', 'vehicle'] as const)
        audio.onEvent({ kind, b: { style: 4 }, x: 10, y: 0, z: -10, seed: k, force: .8 } as SimEvent)
    }
    tick()
    assert.ok(ac.playing.size <= 25)
  }
  assert.ok(ac.starts > 90)
  frame.paused = true
  for (let i = 0; i < 24; ++i) tick()
  for (const src of ac.playing) assert.ok(src.playbackRate.value < .001)
  frame.paused = false
  frame.muted = true
  const before = ac.starts
  audio.onEvent({ kind: 'ui', action: 'success' })
  tick()
  assert.equal(ac.starts, before)
  frame.muted = false
  frame.speed = .25
  for (let i = 0; i < 100; i++) {
    audio.onEvent({ kind: 'ui', action: 'reset' })
    audio.onEvent({ kind: 'hit', hit: { type: 'meteor', seed: i, x: 1, y: 0, z: -1, energy: 1.88, radius: 210 } })
  }
  assert.ok(ac.max <= 25)
  for (let i = 0; i < 24; ++i) tick()
  assert.ok([...ac.playing].filter(s => s.loop).every(s => s.playbackRate.value < .6))
  for (const action of ['tap', 'go', 'mode', 'fail', 'success', 'reset'] as const)
    audio.onEvent({ kind: 'ui', action })
  audio.dispose()
  audio.dispose()
  ac.advance(.2)
  assert.equal(ac.playing.size, 0)
  const again = create(ctx)
  again.unlock()
  frame.speed = 1
  again.update(frame)
  assert.equal(creates, 1, 'audio hardware and bank survive world reload')
  assert.equal(fetched, recordings.length)
  assert.equal(ac.playing.size, 2)
  const hit: Hit = { type: 'lightning', seed: 55, x: 19, y: 5, z: -6, radius: 85, energy: .84 }
  again.onEvent({ kind: 'hit', hit })
  const strike = [...ac.playing].find(v => !v.loop)!
  const filter = strike.outputs[0], pan = filter.outputs[0], amp = pan.outputs[0]
  const near = { gain: amp.gain.value, hz: filter.frequency.value, rate: strike.playbackRate.value }
  assert.ok(pan.pan.value > .7)
  camera.position.set(1800, 190, 0)
  frame.mode = 'orbit'
  for (let i = 0; i < 9; ++i) { ac.advance(.016); again.update(frame) }
  assert.ok(filter.frequency.value < near.hz * .5)
  assert.ok(strike.playbackRate.value < near.rate)
  assert.ok(amp.gain.value < near.gain)
  assert.ok(pan.pan.value < -.5)
  again.dispose()
})
