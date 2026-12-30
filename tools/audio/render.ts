/**
 * Offline level check. Drives the production Director and audio module using
 * real decoded PCM. Control values sampled in ~4 ms blocks, RBJ filters and
 * approximate linked compressors. Not a browser capture or a listening test.
 * Run from the project root with tsx tools/audio/render.ts (requires ffmpeg).
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector2 } from 'three'
import { Director, powers } from '../../src/core/disasters'
import type { Context, Frame, Power, SimEvent, Hit } from '../../src/core/types'
import create, { unlockAudio } from '../../src/systems/audio'
import { currentBank, recordings } from '../../src/systems/audio/bank'
import { Device, Emitter, PCM, TestContext } from '../../tests/audio/clock'

const hz = 24000, size = 100
const db = (x: number) => +(20 * Math.log10(Math.max(x, 1e-10))).toFixed(2)
class State {
  samples = new Float32Array(size * 2)
  z = new Float64Array(4)
  line?: Float32Array
  cursor = 0
  reduction = 1
  mono = false

  render(node: Device, now: number) {
    const x = this.samples
    if (node instanceof Emitter) {
      const { channels, sampleRate, length } = node.buffer
      this.mono = channels.length === 1
      for (let i = 0; i < size; i++) {
        const t = now + i / hz
        if (t < node.at || t >= node.until) continue
        const pos = (node.offset + Math.min(t - node.at, i / hz) * node.playbackRate.value) * sampleRate
        const a = Math.floor(pos) % length, b = (a + 1) % length
        for (let ch = 0; ch < 2; ch++) {
          const src = channels[ch] ?? channels[0]
          x[2 * i + ch] = src[a] + (src[b] - src[a]) * (pos % 1)
        }
      }
    } else if (node.kind === 'gain') {
      for (let i = 0; i < x.length; i++) x[i] *= node.gain.value
    } else if (node.kind === 'filter') {
      const w = Math.PI * 2 * node.frequency.value / hz, c = Math.cos(w)
      const alpha = Math.sin(w) / (2 * 10 ** (node.Q.value / 20))
      const sign = node.type === 'highpass' ? -1 : 1
      const b = (1 - sign * c) / (2 + 2 * alpha), a1 = -2 * c / (1 + alpha), a2 = (1 - alpha) / (1 + alpha)
      for (let i = 0; i < x.length; i++) {
        const j = i % 2
        const y = b * x[i] + this.z[j]
        this.z[j] = sign * 2 * b * x[i] - a1 * y + this.z[j + 2]
        this.z[j + 2] = b * x[i] - a2 * y
        x[i] = y
      }
    } else if (node.kind === 'pan') {
      const p = node.pan.value
      const a = (this.mono ? (p + 1) / 2 : p <= 0 ? p + 1 : p) * Math.PI / 2
      const l = Math.cos(a), r = Math.sin(a)
      for (let i = 0; i < x.length; i += 2) {
        const left = x[i], right = x[i + 1]
        x[i] = this.mono ? left * l : p <= 0 ? left + right * l : left * l
        x[i + 1] = this.mono ? left * r : p <= 0 ? right * r : right + left * r
      }
      this.mono = false
    } else if (node.kind === 'delay') {
      const ring = this.line ??= new Float32Array(Math.round(hz * node.delayTime.value) * 2)
      for (let i = 0; i < x.length; i++) {
        const value = ring[this.cursor]
        ring[this.cursor] = x[i]
        this.cursor = (this.cursor + 1) % ring.length
        x[i] = value
      }
    } else if (node.kind === 'compressor') {
      const th = 10 ** (node.threshold.value / 20), slope = 1 - 1 / node.ratio.value
      const makeup = th ** (-.6 * slope)
      const attack = -Math.expm1(-1 / (hz * node.attack.value))
      const release = -Math.expm1(-1 / (hz * node.release.value))
      for (let i = 0; i < x.length; i += 2) {
        const peak = Math.max(Math.abs(x[i]), Math.abs(x[i + 1]))
        const target = peak <= th ? 1 : (th / peak) ** slope
        this.reduction += (target - this.reduction) * (target < this.reduction ? attack : release)
        x[i] *= this.reduction * makeup
        x[i + 1] *= this.reduction * makeup
      }
    } else if (node.curve) {
      const table = node.curve, scale = (table.length - 1) / 2
      for (let i = 0; i < x.length; i++) {
        const k = Math.min(2 * scale - .001, Math.max(0, (x[i] + 1) * scale)), a = Math.floor(k)
        x[i] = table[a] + (table[a + 1] - table[a]) * (k - a)
      }
    }
  }
}

let ac: Renderer
class Renderer extends TestContext {
  constructor() { super(); ac = this }
  stateMap = new WeakMap<Device, State>()
  stateOf(v: Device) {
    let state = this.stateMap.get(v)
    if (!state) { state = new State(); this.stateMap.set(v, state) }
    return state
  }
  block() {
    const ordered: Device[] = [], seen = new Set<Device>()
    const visit = (v: Device) => {
      if (seen.has(v)) return
      seen.add(v)
      this.stateOf(v).samples.fill(0)
      v.outputs.forEach(visit)
      ordered.push(v)
    }
    this.playing.forEach(visit)
    for (const v of ordered.reverse()) {
      const state = this.stateOf(v)
      state.render(v, this.currentTime)
      for (const target of v.outputs) {
        const out = this.stateOf(target)
        out.mono = state.mono
        for (let i = 0; i < out.samples.length; ++i) out.samples[i] += state.samples[i]
      }
    }
    this.advance(size / hz)
    return this.stateOf(this.destination).samples
  }
  async decodeAudioData(input: ArrayBuffer) {
    const file = new TextDecoder().decode(input)
    assert.match(file, /^\/audio\/[a-z0-9]+\.mp3$/)
    const channels = /traffic|gust|surf/.test(file) ? 2 : 1
    const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', 'public' + file, '-ar', String(hz),
      '-ac', String(channels), '-f', 'f32le', '-'], { maxBuffer: 10_000_000 })
    const values = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4)
    const buffer = new PCM(channels, values.length / channels, hz)
    for (let i = 0; i < values.length; i++) buffer.channels[i % channels][Math.floor(i / channels)] = values[i]
    return buffer
  }
}

function simulate(name: string, effects: Power[], distance: number, seconds: number, phone = false) {
  const frame = { daylight: 1, speed: 1, time: 0, realTime: 0, volume: 1, paused: false, muted: false,
    wind: new Vector2(6, -2), mode: distance < 100 ? 'street' : 'orbit', disasters: [] } as unknown as Frame
  const camera = new PerspectiveCamera()
  camera.position.set(0, frame.mode === 'street' ? 2 : distance * .48, distance)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const ctx = { frame, camera, city: { map: { id: 'nyc' }, nearby:()=>[], waterAt:()=>name==='plunge' },
    waterHeight:()=>-1.8,tier: phone ? 'low' : 'high', mobile: phone,
    emit(e: SimEvent) { audio.onEvent(e) }, hit(h: Hit) { audio.onEvent({ kind: 'hit', hit: h }) },
    shake() {} } as unknown as Context
  const audio = create(ctx), director = new Director(ctx)
  const data = new Float32Array(seconds * hz * 2)
  ac.max = 0
  for (let i = 0; i < seconds * 60; ++i) {
    frame.time = frame.realTime = i / 60
    if (i === 60) for (const power of effects)
      director.trigger(director.plan(power, 0, 0, 0, 0, -1, 1, i))
    director.step()
    if (effects.length > 1 && i >= 75 && i < 490) for (const kind of ['vehicle', 'glass', 'break', 'settle']) {
      audio.onEvent({ kind, x: i % 21 - 10, y: 0, z: 0, force: 1, b: { style: i % 6 }, seed: i * 751 } as SimEvent)
    }
    if (name === 'controls') {
      frame.volume = i >= 240 && i < 360 ? .25 : 1
      frame.muted = i >= 120 && i < 240
      frame.paused = i >= 360 && i < 480
    }
    audio.update(frame)
    for (let j = 0; j < 4; ++j) data.set(ac.block(), size * 2 * (4 * i + j))
  }
  audio.dispose()
  ac.advance(.1)
  const values = []
  let peak = 0
  for (let i = 0; i < data.length; i += hz) {
    let total = 0
    for (const sample of data.subarray(i, i + hz)) {
      peak = Math.max(peak, Math.abs(sample))
      total += sample * sample
    }
    values.push(db(Math.sqrt(total / hz)))
  }
  console.log(name, 'peak', db(peak), 'max sources', ac.max, 'half-second RMS dBFS', values.join(' '))
  assert.ok(peak > .01 && peak < .73)
  if (name === 'controls') assert.ok(values[6] < -90 && values[14] < -90 && values[17] > -60)
  writeFileSync('artifacts/audio/' + name + '.f32', Buffer.from(data.buffer))
}

mkdirSync('artifacts/audio', { recursive: true })
Object.defineProperty(globalThis, 'AudioContext', { value: Renderer })
globalThis.fetch = async url => new Response(String(url))
unlockAudio()
await new Promise(resolve => setImmediate(resolve))
assert.ok(recordings.every(name => currentBank()!.samples.has(name)))
simulate('controls', [], 20, 10)
for (const power of powers) simulate(power, [power], 34, power === 'singularity' ? 12 : 7)
simulate('plunge',['boulder'],70,8)
simulate('distant', ['meteor'], 1300, 7)
const stress: Power[]=['meteor','quake','tornado','wave','singularity','lightning','atomic','volcano']
const secondary: Power[]=['shatter','ignite','geyser','wrecking','boulder','laser','hail','sinkhole']
for(const low of [false,true]){
  simulate(low?'phone':'stress',stress,16,11,low)
  simulate(low?'second-phone':'second',secondary,16,11,low)
}
