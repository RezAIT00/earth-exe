/** Small control-rate stand-in for browser audio nodes. For tests only.
 * The optional offline meter evaluates the graph attached by the real Mixer.
 */
class Param {
  current = 0
  goal = 0
  tau = 0
  set value(n: number) {
    if (!Number.isFinite(n)) throw new RangeError('non-finite parameter')
    this.current = this.goal = n
  }
  get value() { return this.current }
  setTargetAtTime(n: number, _time: number, tau: number) {
    if (!Number.isFinite(n)) throw new RangeError('non-finite target')
    this.goal = n
    this.tau = tau
  }
  advance(dt: number) {
    this.current += (this.goal - this.current) * (this.tau ? -Math.expm1(-dt / this.tau) : 1)
  }
}

export class PCM {
  readonly channels: Float32Array[]
  readonly duration: number
  constructor(readonly numberOfChannels: number, readonly length: number, readonly sampleRate: number) {
    this.duration = length / sampleRate
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length))
  }
  getChannelData(i: number) { return this.channels[i] }
}

export class Device {
  outputs: Device[] = []
  type = 'lowpass'
  gain = new Param()
  frequency = new Param()
  Q = new Param()
  pan = new Param()
  delayTime = new Param()
  threshold = new Param()
  ratio = new Param()
  attack = new Param()
  release = new Param()
  knee = new Param()
  playbackRate = new Param()
  curve?: Float32Array
  constructor(readonly kind: string) { this.gain.value = this.playbackRate.value = 1 }
  connect(n: Device) { this.outputs.push(n); return n }
  disconnect() { this.outputs.length = 0 }
  advance(dt: number) {
    this.playbackRate.advance(dt)
    this.gain.advance(dt)
    this.frequency.advance(dt)
    this.pan.advance(dt)
  }
}

export class Emitter extends Device {
  at = Infinity
  until = Infinity
  offset = 0
  buffer!: PCM
  loop = false
  onended: (() => void) | null = null
  constructor(private ac: TestContext) { super('source') }
  start(at = this.ac.currentTime, offset = 0) {
    this.at = at
    this.offset = offset
    this.ac.starts++
    this.ac.playing.add(this)
    this.ac.max = Math.max(this.ac.max, this.ac.playing.size)
  }
  stop(at = this.ac.currentTime) { this.until = at }
}

export class TestContext {
  currentTime = 0
  sampleRate = 24000
  state = 'suspended'
  resumes = 0
  starts = 0
  max = 0
  readonly playing = new Set<Emitter>()
  readonly destination = new Device('out')
  async resume() { this.state = 'running'; this.resumes++ }
  createBuffer(n: number, size: number, hz: number) { return new PCM(n, size, hz) }
  createBufferSource() { return new Emitter(this) }
  createGain() { return new Device('gain') }
  createBiquadFilter() { return new Device('filter') }
  createStereoPanner() { return new Device('pan') }
  createDelay() { return new Device('delay') }
  createDynamicsCompressor() { return new Device('compressor') }
  createWaveShaper() { return new Device('clip') }
  async decodeAudioData(_: ArrayBuffer) { return this.createBuffer(1, this.sampleRate * 3, this.sampleRate) }
  advance(dt: number) {
    const seen = new Set<Device>()
    function advanceTree(d: Device) {
      if (seen.has(d)) return
      d.advance(dt)
      seen.add(d)
      d.outputs.forEach(advanceTree)
    }
    for (const src of this.playing) {
      advanceTree(src)
      const step = Math.max(0, Math.min(src.until, this.currentTime + dt) - Math.max(src.at, this.currentTime))
      src.offset += src.playbackRate.value * step
      if (src.loop) src.offset %= src.buffer.duration
      if (src.until <= this.currentTime + dt || src.offset >= src.buffer.duration) {
        this.playing.delete(src)
        src.onended?.()
      }
    }
    this.currentTime += dt
  }
}
