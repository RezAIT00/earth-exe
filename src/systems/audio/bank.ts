import { rng } from '../../core/math'

// Short transients get first use of the decoder. The bed and the rarer variations
// follow. Every entry has a fallback so the first gesture doesn't wait for I/O.
export const recordings = [
  'blast', 'crack', 'slab1', 'traffic', 'glass', 'stones1', 'boom', 'siren',
  'gust', 'roll', 'surf', 'howl', 'clap', 'wall', 'inferno', 'distant', 'plate', 'steel1',
  'tinkle1', 'slab2', 'stones2', 'steel2', 'tinkle2', 'slab3', 'stones3',
  'slab4', 'stones4', 'steel3',
] as const

export type Recording = (typeof recordings)[number]
type Synthetic = 'sub' | 'snap' | 'air' | 'fly' | 'click' | 'shock' | 'shear' | 'warning' | 'beam' | 'ice' | 'links' | 'main' | 'pellets'
export type Sound = Recording | Synthetic | 'reverse'
const beds = new Set<Sound>(['traffic', 'gust', 'surf', 'howl', 'roll', 'inferno'])

// Fold a short piece of the head under the tail, leaving adjacent PCM samples
// across the loop boundary. Ignore encoder padding even on non-gapless decoders.
function fold(ac: AudioContext, input: AudioBuffer) {
  const hz = input.sampleRate
  const margin = Math.floor(.055 * hz), overlap = Math.floor(.94 * hz)
  const n = input.length - 2 * margin - overlap
  if (n <= overlap) return input
  const out = ac.createBuffer(input.numberOfChannels, n, hz)
  for (let i = 0; i < input.numberOfChannels; ++i) {
    const x = input.getChannelData(i), y = out.getChannelData(i)
    y.set(x.subarray(margin + overlap, margin + overlap + n))
    for (let j = 0; j < overlap; ++j) {
      const phase = (Math.PI / 2) * j / (overlap - 1)
      const k = n - overlap + j
      y[k] = y[k] * Math.cos(phase) + x[margin + j] * Math.sin(phase)
    }
  }
  return out
}

// Non-musical pressure, electrical transients and turbulent air. A small amount
// of upper harmonics carries the sub sweep on narrow phone speakers.
function synth(ac: AudioContext, kind: Synthetic) {
  const random = rng(2152)
  const duration = { sub: 1.26, snap: .39, air: 3.41, fly: .65, click: .072, shock: 2.2, shear: 2.63, warning: 5.7, beam: 2.1, ice: .29, links: .71, main: 2.27, pellets: 2.77 }[kind]
  const hz = 24000
  const out = ac.createBuffer(1, Math.round(hz * duration), hz)
  const x = out.getChannelData(0)
  const speed = 2 * Math.PI / hz
  let pole = 0, low = 0, dc = 0, phase = 0
  let next = 0, attack = 0, strikeHz = 1000, amplitude = 0
  for (let i = 0; i < x.length; ++i) {
    const t = i / hz, u = t / duration, noise = random() * 2 - 1
    pole += .32 * (noise - pole)
    low += .066 * (pole - low)
    dc += .01 * (low - dc)
    const body = low - dc
    const fade = Math.min(1, i / 30, (x.length - i - 1) / 180)
    let v: number
    switch (kind) {
      case 'main': {
        // Cavitation sputter and a thin, pressurised hiss above the surf.
        phase += speed * (92 + low * 320 + 27 * Math.sin(22 * t))
        const flutter = 1 + .14 * Math.sin(phase) + .62 * body
        v = (.059 * (noise - pole) + .172 * pole + .34 * body) * flutter
        break
      }
      case 'beam': {
        // Electrical discharge. Modulate the carrier with noise so it
        // scatters into a broad band instead of sustaining a pure note.
        phase += speed * (147 + 49 * low + 107 * body + 4 * Math.sin(21 * t))
        const arc = Math.sin(phase) + .39 * Math.sin(phase * 2.061 + .8 * pole)
        const plasma = .33 * (pole - low) + .17 * body + .018 * noise
        v = (.076 * arc + plasma) * (.82 + .17 * Math.cos(t * 184) + .32 * low)
        break
      }
      case 'pellets':
      case 'ice':
      case 'links': {
        // Scatter independent, short inharmonic impacts over a single
        // buffer. A hail cell always spends one voice on roof patter.
        const metal=kind==='links', patter=kind==='pellets'
        if(t>=next) {
          attack=t
          next=t+(metal?.071:patter?.006:.025)*(1+3.2*random())
          strikeHz=(metal?448:patter?538:1257)*(.66+random()*1.64)
          amplitude=(patter?.35:1)*(.27+.73*random())*(patter?1:Math.exp(-t*(metal?3:10)))
          if(i===0&&!patter)amplitude=1
          phase=0
        }
        phase+=speed*strikeHz
        const age=t-attack
        const ping=.21*Math.sin(phase)+.15*Math.sin(phase*1.475)+.086*Math.sin(phase*2.424)
        const tap=.13*noise+.19*(pole-low)+.12*body
        const ring=ping*Math.exp(-age*(metal?19:patter?172:79))
        v=amplitude*(ring+tap*Math.exp(-age*265))*Math.min(1,age*6700)
        break
      }
      case 'sub':
        phase += speed * (36 + 85 * Math.exp(-t * 14))
        v = (.32 * Math.sin(phase) + .088 * Math.sin(phase * 2.03) +
          .046 * Math.sin(phase * 4.1) + .26 * body) * Math.exp(-t * 4.1)
        break
      case 'snap':
        v = (.29 * noise + .34 * pole) * Math.exp(-t * 41) +
          .42 * pole * Math.exp(-t * 14) * (.67 + .33 * Math.cos(130 * t))
        break
      case 'click':
        phase += speed * (490 + 1300 * Math.exp(-220 * t))
        v = (.22 * pole + .17 * Math.sin(phase) + .08 * noise) * Math.exp(-t * 83)
        break
      case 'fly':
        phase += speed * (280 + 1200 * (1 - u) ** 2)
        v = (.34 * (pole - low) + .042 * Math.sin(phase) * (1 + 2 * low)) *
          Math.sin(Math.PI * u) ** 3
        break
      case 'shock':
        v = (.82 * body + .22 * pole * Math.exp(-9 * t)) * Math.exp(-2.1 * t)
        break
      case 'shear':
        phase += speed * (60 + 240 * u ** 2 + low * 35)
        v = (.48 * body + .074 * Math.sin(phase + pole) + .028 * Math.sin(phase * 2.07)) *
          Math.min(1, t * 10, (duration - t) * 10)
        break
      case 'warning': {
        // The motor spins up, sweeps past the listener, then coasts to a stop.
        const rpm = (1 - .67 * Math.exp(-t * 1.43)) * Math.exp(-.46 * Math.max(0, t - 3.06))
        phase += speed * (482 * rpm + .2 * body)
        v = (.16 * Math.sin(phase) + .055 * Math.sin(phase * 2) + .019 * Math.sin(phase * 3)) *
          rpm * Math.sin(Math.PI * u) * (.71 - .28 * Math.cos(t * 3.1))
        break
      }
      case 'air':
        v = .49 * body + .075 * pole
        break
    }
    x[i] = fade * v
  }
  return out
}

function fallback(name: Sound): Synthetic {
  if (beds.has(name)) return 'air'
  if (name === 'reverse' || name.startsWith('steel')) return 'shear'
  if (name === 'glass' || name === 'plate' || name.startsWith('tinkle')) return 'snap'
  if (name.startsWith('stones')) return 'fly'
  if (name.startsWith('slab')) return 'sub'
  if (name === 'siren') return 'warning'
  if ((recordings as readonly string[]).includes(name)) return 'shock'
  return name as Synthetic
}

export class Bank {
  readonly samples = new Map<Sound, AudioBuffer>()
  constructor(readonly ac: AudioContext) {}

  async load() {
    const todo = Array.from(recordings)
    const worker = async () => {
      while (todo.length) {
        const name = todo.shift()!
        try {
          const response = await fetch((import.meta.env?.BASE_URL ?? '/') + 'audio/' + name + '.mp3')
          if (!response.ok) throw new Error('HTTP ' + response.status)
          const raw = await this.ac.decodeAudioData(await response.arrayBuffer())
          this.samples.set(name, beds.has(name) ? fold(this.ac, raw) : raw)
          if (name === 'blast') {
            const reverse = this.ac.createBuffer(1, raw.length, raw.sampleRate)
            reverse.getChannelData(0).set(raw.getChannelData(0))
            reverse.getChannelData(0).reverse()
            this.samples.set('reverse', reverse)
          }
        } catch (e) {
          console.warn('[audio] Using procedural fallback for ' + name, e)
        }
      }
    }
    await Promise.all([worker(), worker(), worker()])
  }

  get(name: Sound) {
    const loaded = this.samples.get(name)
    if (loaded) return loaded
    const id = fallback(name)
    let value = this.samples.get(id)
    if (!value) {
      value = synth(this.ac, id)
      this.samples.set(id, value)
    }
    return value
  }
}

let shared: Bank | undefined
let warned = false

function explain(err: unknown) {
  if (!warned) console.warn('[audio] Audio unavailable, will retry on the next gesture', err)
  warned = true
}

/** Call synchronously from the gesture, before the world or its assets load. */
export function unlockAudio(): void {
  try {
    if (!shared || shared.ac.state === 'closed') {
      const Context = globalThis.AudioContext ??
        (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Context) return
      const ac = new Context({ latencyHint: 'interactive' })
      shared = new Bank(ac)
      if (ac.state !== 'running') void ac.resume().catch(explain)
      // Prime the hardware in the same activation on older touch devices.
      const prime = ac.createBufferSource()
      prime.buffer = ac.createBuffer(1, 1, ac.sampleRate)
      prime.connect(ac.destination)
      prime.onended = () => prime.disconnect()
      prime.start()
      void shared.load()
    } else if (shared.ac.state !== 'running') {
      void shared.ac.resume().catch(explain)
    }
  } catch (e) { explain(e) }
}

export const currentBank = () => shared
