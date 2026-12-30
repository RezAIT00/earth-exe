import { clamp, saturate } from '../../core/math'
import type { Context, Frame } from '../../core/types'
import type { Bank, Sound } from './bank'

export interface Point { x: number; y: number; z: number }
export interface Cue {
  sound: Sound
  gain: number
  rate?: number
  point?: Point
  range?: number
  pan?: number
  sweep?: number
  cutoff?: number
  delay?: number
  bus?: 'impact' | 'field' | 'bed' | 'ui'
}

interface Voice {
  cue: Cue
  source: AudioBufferSourceNode
  pan: StereoPannerNode
  amp: GainNode
  lowpass: BiquadFilterNode
  at: number
  weight: number
  touched: number
  key?: string
}

function compressor(ac: AudioContext, threshold: number, ratio: number, release: number) {
  const node = ac.createDynamicsCompressor()
  node.threshold.value = threshold
  node.ratio.value = ratio
  node.attack.value = .002
  node.release.value = release
  node.knee.value = 4
  return node
}

// Unity through the ordinary range, then a smooth knee. The compressor's
// built-in makeup gain varies by implementation. This is the final ceiling.
const curve = new Float32Array(4097)
for (let i = 0; i < curve.length; ++i) {
  const x = i / 2048 - 1
  curve[i] = Math.abs(x) < .46 ? x : Math.sign(x) * (.46 + .204 * Math.tanh((Math.abs(x) - .46) / .204))
}

function glide(param: AudioParam, value: number, now: number, time: number) {
  if (time) param.setTargetAtTime(value, now, time)
  else param.value = value
}

export class Mixer {
  readonly ac: AudioContext
  readonly low: boolean
  private readonly max: number
  private readonly voices = new Set<Voice>()
  private readonly releasing = new Set<Voice>()
  private readonly loops = new Map<string, Voice>()
  private readonly field: GainNode
  private readonly bed: GainNode
  private readonly impact: DynamicsCompressorNode
  private readonly sum: GainNode
  private readonly master: GainNode
  private readonly reflections: GainNode
  private readonly nodes: AudioNode[] = []
  private generation = 0
  private duckUntil = 0
  private paused = false
  private volume = 0
  private wasDucked = false
  private lastSpace = -Infinity
  private room = .78
  private frame: Frame

  constructor(private readonly ctx: Context, readonly bank: Bank) {
    this.frame = ctx.frame
    this.low = ctx.mobile || ctx.tier === 'low'
    this.max = this.low ? 19 : 35
    const ac = this.ac = bank.ac
    this.bed = ac.createGain()
    this.field = ac.createGain()
    this.sum = ac.createGain()
    this.master = ac.createGain()
    this.master.gain.value = 0
    this.impact = compressor(ac, -7, 14, .11)
    const guard = compressor(ac, -5, 18, .13)
    const highpass = ac.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = 23
    highpass.Q.value = -3
    const clip = ac.createWaveShaper()
    clip.curve = curve
    this.sum.gain.value = this.room
    this.sum.connect(highpass).connect(guard).connect(clip).connect(this.master).connect(ac.destination)
    this.field.connect(this.sum)
    this.bed.connect(this.sum)
    this.impact.connect(this.sum)
    this.nodes.push(this.bed, this.field, this.impact, this.sum, highpass, guard, clip, this.master)

    // Two non-feedback street reflections, coloured and spread across the
    // opposite sides of the canyon. Ambient stereo and UI remain dry.
    const tone = ac.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 2450
    tone.Q.value = -.5
    this.field.connect(tone)
    this.impact.connect(tone)
    this.reflections = ac.createGain()
    this.reflections.gain.value = .14
    this.reflections.connect(this.sum)
    this.nodes.push(tone, this.reflections)
    for (const [time, side, gain] of [[.111, -.66, .92], [.263, .6, .61]]) {
      const echo = ac.createDelay(.3), pan = ac.createStereoPanner(), tap = ac.createGain()
      echo.delayTime.value = time
      pan.pan.value = side
      tap.gain.value = gain
      tone.connect(echo).connect(pan).connect(tap).connect(this.reflections)
      this.nodes.push(echo, pan, tap)
    }
    this.begin(this.frame)
  }

  get now() { return this.ac.currentTime }

  distance(p: Point) {
    const eye = this.ctx.camera.position
    return Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z)
  }

  duck(duration = .22) {
    this.duckUntil = Math.max(this.duckUntil, this.now + duration)
  }

  begin(f: Frame) {
    this.frame = f
    this.generation++
    const now = this.now
    const paused = f.paused || (typeof document !== 'undefined' && document.hidden)
    const volume = paused || f.muted || !Number.isFinite(f.volume) ? 0 : saturate(f.volume)
    if (volume !== this.volume) {
      this.master.gain.setTargetAtTime(volume, now, volume === 0 ? .008 : .025)
      this.volume = volume
    }
    if (paused !== this.paused) {
      this.lastSpace = -Infinity
      this.paused = paused
    }
    const duck = now < this.duckUntil
    if (this.wasDucked !== duck) {
      this.bed.gain.setTargetAtTime(duck ? .32 : 1, now, duck ? .011 : .26)
      this.field.gain.setTargetAtTime(duck ? .58 : 1, now, duck ? .012 : .17)
      this.wasDucked = duck
    }
  }

  end() {
    const now = this.now
    for (const v of this.loops.values()) {
      if (v.touched !== this.generation) this.release(v, .17)
    }
    if (now - this.lastSpace < (this.low ? .045 : .025)) return
    this.lastSpace = now
    // Leave extra headroom when several independent powers coincide. Use
    // the power count rather than individual contacts to avoid rapid pumping.
    const room = .78 / Math.sqrt(1 + .18 * Math.max(0, this.frame.disasters.length - 1))
    if (this.room !== room) {
      this.sum.gain.setTargetAtTime(room, now, room < this.room ? .032 : .36)
      this.room = room
    }
    this.reflections.gain.setTargetAtTime(this.frame.mode === 'street' ? .23 : .135, now, .28)
    for (const v of this.voices) this.position(v, now, false)
  }

  private position(v: Voice, now: number, first: boolean) {
    const c = v.cue, p = c.point
    const f = this.frame, street = f.mode === 'street'
    let level = c.gain, pan = c.pan ?? 0, rate = c.rate ?? 1
    let hz = c.cutoff ?? 17200
    if (p) {
      const cam = this.ctx.camera, eye = cam.position, m = cam.matrixWorld.elements
      const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z
      const d = Math.max(1, Math.hypot(dx, dy, dz))
      const side = (dx * m[0] + dy * m[1] + dz * m[2]) / d
      const rear = Math.max(0, (dx * m[8] + dy * m[9] + dz * m[10]) / d)
      const range = c.range ?? 250
      const far = d / (d + range)
      // Compress distance for aerial listening, keeping large scale events in
      // reach of the camera throughout an entire city. Small details fall away.
      const floor = c.bus === 'impact' ? .42 : .015
      level *= Math.max(floor, 1 / (1 + d * (street ? 1 : .72) / range))
      pan += side * (street ? .92 : .78)
      hz = Math.min(hz, (street ? 16000 : 12600) / (1 + d / (115 + .31 * range)) + 560)
      hz *= 1 - rear * .49
      if (c.sound !== 'reverse') rate *= (street ? 1 : .953) - .125 * far
      if (f.mode === 'globe') level *= .08
    }
    if (c.sweep) pan += c.sweep * (2 * saturate((now - v.at) / .56) - 1)
    if (c.bus !== 'ui') {
      const speed = Number.isFinite(f.speed) ? clamp(f.speed, .05, 2) : 1
      // The reversed blast must finish just before the gravity well bursts.
      // Give that one source the exact simulation clock, also during replay.
      rate *= c.sound === 'reverse' ? speed : Math.pow(speed, .53)
      hz *= Math.min(1, Math.sqrt(speed) + .12)
    }
    if (!Number.isFinite(level + pan + hz + rate)) {
      level = 0; pan = 0; hz = 800; rate = 1
    }
    v.weight = level * (c.bus === 'impact' ? 3.5 : 1)
    const smoothing = first ? 0 : .034
    const minimum = c.sound === 'sub' ? .63 : c.sound === 'reverse' ? .04 : .13
    glide(v.source.playbackRate, this.paused ? 0 : clamp(rate, minimum, 3), now, smoothing)
    glide(v.lowpass.frequency, clamp(hz, 100, this.ac.sampleRate * .48), now, smoothing)
    glide(v.pan.pan, clamp(pan, -.97, .97), now, smoothing)
    if (first && v.key) v.amp.gain.value = 0
    glide(v.amp.gain, clamp(level, 0, 2), now, v.key ? .074 : smoothing)
  }

  play(cue: Cue, key?: string) {
    const ac = this.ac, now = ac.currentTime
    if (!key && (this.frame.paused || this.frame.muted)) return
    const sample = this.bank.get(cue.sound)
    if (key) {
      const active = this.loops.get(key)
      if (active?.source.buffer === sample) {
        active.touched = this.generation
        active.cue = cue
        return
      }
      if (active) this.release(active, .16)
    }
    // Includes fades during rapid resets and loop replacement while loading.
    if (this.voices.size + this.releasing.size >= this.max + 6) return
    if (this.voices.size >= this.max) {
      if (this.releasing.size >= 6) return
      let quiet: Voice | undefined
      let lowest = Infinity
      for (const other of this.voices) {
        if (other.key || other.cue.bus === 'ui') continue
        const age = now - other.at
        const hero = other.cue.bus === 'impact'
        const sound = other.cue.sound
        if (sound === 'warning' || sound === 'siren' || sound === 'reverse') continue
        if (hero && age < .4) continue
        const score = other.weight / (1 + Math.max(age, 0) * 3)
        if (score < lowest) { lowest = score; quiet = other }
      }
      if (!quiet || (!key && !cue.bus && lowest > cue.gain)) return
      this.release(quiet, .009)
    }

    const source = ac.createBufferSource(), amp = ac.createGain()
    const lowpass = ac.createBiquadFilter(), pan = ac.createStereoPanner()
    source.buffer = sample
    source.loop = !!key
    lowpass.type = 'lowpass'
    lowpass.Q.value = -2
    const bus = cue.bus === 'bed' ? this.bed : cue.bus === 'ui' ? this.sum :
      cue.bus === 'impact' ? this.impact : this.field
    source.connect(lowpass).connect(pan).connect(amp).connect(bus)
    const at = now + (cue.delay ?? 0)
    const v: Voice = { source, pan, amp, lowpass, cue, at, weight: 0, key, touched: this.generation }
    this.position(v, now, true)
    source.onended = () => this.forget(v)
    this.voices.add(v)
    if (key) this.loops.set(key, v)
    source.start(at, key ? (now * .87 + this.generation * .037 + key.length * 1.37) % sample.duration : 0)
  }

  private release(v: Voice, seconds: number) {
    const now = this.now
    this.voices.delete(v)
    if (v.key) this.loops.delete(v.key)
    this.releasing.add(v)
    v.amp.gain.setTargetAtTime(0, now, seconds / 5)
    v.source.stop(now + seconds)
  }

  private forget(v: Voice) {
    v.source.onended = null
    this.releasing.delete(v)
    this.voices.delete(v)
    if (v.key && this.loops.get(v.key) === v) this.loops.delete(v.key)
    v.source.disconnect()
    v.pan.disconnect()
    v.lowpass.disconnect()
    v.amp.disconnect()
  }

  reset() {
    for (const v of this.voices) if (v.cue.bus !== 'bed') this.release(v, .032)
    this.duckUntil = 0
  }

  dispose() {
    for (const list of [this.voices, this.releasing]) {
      for (const v of list) {
        v.source.stop()
        this.forget(v)
      }
    }
    for (const node of this.nodes) node.disconnect()
  }
}
