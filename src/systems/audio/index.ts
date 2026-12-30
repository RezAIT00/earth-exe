import { clamp, rng, saturate } from '../../core/math'
import type { Context, Disaster, Frame, Hit, SimEvent, System } from '../../core/types'
import { BLOWS } from '../powers/wrecking/swing'
import { LAST } from '../powers/laser/pulse'
import { discharge, rupture } from '../powers/geyser/pulse'
import { currentBank, unlockAudio } from './bank'
import type { Sound } from './bank'
import { Mixer } from './mixer'
import type { Point } from './mixer'

export { unlockAudio }
export interface AudioSystem extends System {
  unlock(): void
  update(frame: Frame): void
  onEvent(event: SimEvent): void
}

type Debris = Extract<SimEvent, { kind:'vehicle'|'settle'|'break'|'glass' }>
type Material = Debris['kind'] | 'burn'
type Fragment = { point: Point; force: number; seed: number; score: number; metal: boolean }
const spacing = { break: .144, settle: .21, glass: .18, vehicle: .32, burn: .53 }
const taps = { tap: 1.27, mode: .89, go: 1.06, success: 1.59, fail: .48, reset: .77 }

// A take is used once per shuffle. Don't repeat one at the refill boundary.
function bag(random: () => number, ...takes: Sound[]) {
  let n = 0
  return () => {
    if (!n) {
      const prev = takes[0]
      n = takes.length
      for (let i = n - 1; i > 0; --i) {
        const j = Math.floor(random() * (i + 1))
        ;[takes[i], takes[j]] = [takes[j], takes[i]]
      }
      if (takes[n - 1] === prev) {
        ;[takes[n - 1], takes[0]] = [takes[0], takes[n - 1]]
      }
    }
    return takes[--n]
  }
}

export default function create(ctx: Context): AudioSystem {
  const random = rng(93758)
  const slab = bag(random, 'slab1', 'slab2', 'slab3', 'slab4')
  const stones = bag(random, 'stones1', 'stones2', 'stones3', 'stones4')
  const steel = bag(random, 'steel1', 'steel2', 'steel3')
  const shards = bag(random, 'tinkle1', 'tinkle2')
  const pane = bag(random, 'glass', 'plate')
  const rumble = bag(random, 'boom', 'blast')
  let mixer: Mixer | undefined
  let disposed = false
  const pending = new Map<Material, Fragment>()
  const cooldown = new Map<Material, number>()
  const age = new WeakMap<Disaster, number>()
  let siren: { point: Point; at: number; storm: boolean } | undefined
  const lastContact = new Map<Hit['type'],number>()
  let nextAlarm = -Infinity, nextClick = -Infinity, nextFly = -Infinity, nextCrest = -Infinity

  function attach() {
    const bank = currentBank()
    if (disposed || !bank) return
    if (mixer?.bank !== bank) {
      mixer?.dispose()
      mixer = new Mixer(ctx, bank)
    }
    return mixer
  }

  function reset(m: Mixer) {
    m.reset()
    pending.clear()
    lastContact.clear()
    cooldown.clear()
    nextAlarm = nextFly = nextCrest = nextClick = -Infinity
    siren = undefined
  }

  function start(m: Mixer, d: Disaster) {
    const point = { x: d.x, y: d.y, z: d.z }
    const scale = Math.sqrt(d.strength)
    if (!siren && m.now >= nextAlarm && d.type !== 'shatter' && d.type !== 'geyser' && d.type !== 'wrecking') {
      siren = { point: { x: d.ox - d.dz * 180, y: 8, z: d.oz + d.dx * 180 },
        storm: d.type === 'hail' || d.type === 'atomic' || d.type === 'wave' || d.type === 'tornado' || d.type === 'singularity',
        at: ctx.frame.time + (d.type === 'lightning' ? 1.4 : .38) }
    }
    const gain = scale * .54
    const bus = 'impact'
    switch (d.type) {
      case 'ignite':
        m.play({sound:'snap',point,range:410,rate:.79,gain:.62*scale,bus})
        m.play({sound:'shock',point,range:530,gain:.69*scale,rate:1.61,delay:.095})
        break
      case 'geyser':
        m.play({sound:'steel1',point,range:620,gain,rate:1.15,cutoff:3800,bus})
        break
      case 'wrecking':
        m.play({sound:'links',point,range:720,gain:.72*scale,rate:.79,bus})
        m.play({sound:'steel3',point,range:680,gain,rate:.61,delay:.08})
        break
      case 'boulder':
        m.play({sound:'fly',point,range:1460,rate:.45,sweep:.48,gain:.81*scale,bus})
        break
      case 'sinkhole':
        m.play({sound:'plate',point,range:570,rate:.49,cutoff:2400,gain})
        m.play({sound:'wall',point,range:910,rate:.72,gain,delay:.21,bus})
        break
      case 'laser':
        m.play({sound:'shear',point,gain:.66*scale,rate:1.86,sweep:-.31,range:1200,bus})
        m.play({sound:'snap',point,gain,rate:1.39,range:940,delay:.19})
        break
      case 'hail':
        m.play({sound:'clap',point,gain:.53*scale,rate:.61,range:1750,bus})
        break
      case 'volcano':
        m.play({sound:'distant',point,gain:.91*scale,rate:.55,range:2400,bus})
        break
      case 'atomic': {
        // One pressure front followed by delayed, lower city reflections.
        // Never retrigger the burst on the 24 radial damage samples.
        const delay=.075+.39*saturate(m.distance(d)/1500)
        m.duck(.73)
        m.play({sound:'snap',point,range:2150,gain:.76*scale,rate:1.4,bus})
        m.play({sound:'sub',point,range:2700,gain:1.28*scale,rate:.74,bus,delay})
        m.play({sound:'blast',point,range:2700,gain:1.14*scale,rate:.71,bus,delay:delay+.015})
        m.play({sound:'distant',point,range:2800,gain:.91*scale,rate:.61,bus,delay:delay+.208})
        if(!m.low)m.play({sound:'boom',point,range:2500,gain:.62*scale,rate:.46,cutoff:800,delay:delay+.58,pan:-.23})
        break
      }
      case 'meteor':
        m.play({ sound: 'fly', gain, point, rate: .63, sweep: .46, bus, range: 1550 })
        break
      case 'lightning':
        m.play({ sound: 'snap', gain: gain * .47, point, rate: 1.58, bus, range: 980 })
        break
      case 'singularity':
        m.play({ sound: 'sub', gain, point, rate: .74, bus, range: 1600 })
        m.play({ sound: 'steel3', gain: gain * .63, point, rate: .49, range: 950 })
        break
      case 'quake':
        m.play({ sound: 'distant', gain: gain * 1.6, point, rate: .85, bus, range: 1800 })
        break
      case 'wave':
        m.play({ sound: 'boom', gain, point, rate: .64, bus, range: 1900, cutoff: 820 })
        m.play({ sound: 'shock', gain, point, rate: .45, bus, range: 1450 })
        break
      case 'tornado':
        m.play({ sound: 'fly', gain, point, rate: .45, sweep: -.75, bus, range: 1080 })
        m.play({ sound: 'clap', gain: gain * .82, point, rate: .76, bus, range: 1240 })
        break
    }
  }

  // Main contacts come directly from the simulation. A frame of multiple fixed
  // steps still yields one transient per pulse, including all lightning flashes.
  function impact(m: Mixer, h: Hit) {
    const bus = 'impact', point = h
    const d = m.distance(h), far = d / (650 + d)
    const variation = .94 + (h.seed & 255) * .0005
    // Cooldowns are per material event. Even eight simultaneous powers
    // cannot reserve a loop for every rolling contact or individual hailstone.
    const available = (gap:number) => {
      if ((lastContact.get(h.type)??-Infinity)+gap>m.now)return false
      lastContact.set(h.type,m.now)
      return true
    }
    if (h.type === 'shatter') {
      if(h.shatterSurface&&h.shatterSurface.kind!=='wall'){
        if(h.shatterSurface.kind==='water'){
          m.play({sound:'surf',point,gain:.28,range:175,rate:1.86,bus})
        }else{
          m.play({sound:'crack',point,gain:.59,rate:1.41*variation,range:375,bus})
          m.play({sound:stones(),point,gain:.53,rate:1.18/variation,range:290,delay:.123})
        }
        return
      }
      m.play({sound:pane(),point,gain:.78*variation,rate:1.12*variation,range:445,bus})
      const drop=clamp(Math.sqrt(Math.max(.05,h.y)/4.905),.08,1.24)
      m.play({sound:shards(),point:{x:h.x,y:.2,z:h.z},gain:.62,rate:1.32/variation,delay:drop,range:314})
    } else if (h.type === 'wrecking') {
      m.duck(.12)
      m.play({sound:steel(),point,rate:.68*variation,gain:.78,range:870,bus})
      m.play({sound:slab(),point,rate:.72*variation,gain:.94,delay:.027,range:810,bus})
      m.play({sound:'sub',point,rate:1.31,gain:.53,delay:.01,range:830})
    } else if (h.type==='geyser' && h.energy>.35) {
      m.play({sound:slab(),point,gain:.7,rate:1.18,range:700,bus})
      m.play({sound:'shock',point,rate:.94,gain:.72,range:690,delay:.04})
    } else if (h.type==='boulder' && available(.21)) {
      const hit=h.y<h.radius*.29
      m.play({sound:hit?'boom':stones(),point,gain:hit?.81:.45,range:hit?1120:675,rate:variation*(hit?.63:.87),bus})
      if(hit)m.play({sound:slab(),point,rate:variation,gain:.75,delay:.029,range:860})
    } else if (h.type==='sinkhole') {
      m.play({sound:slab(),point,range:880,gain:.78,rate:.72*variation,bus})
      m.play({sound:stones(),point,range:770,gain:.64,rate:.68*variation,delay:.16,pan:(variation-1)*4})
      if(h.energy>.69)m.play({sound:'sub',point,range:1120,rate:.8,gain:.63,delay:.088})
    } else if (h.type==='laser' && available(.16)) {
      m.play({sound:'snap',point,gain:.37,range:620,rate:variation*1.72})
      if((h.seed&3)===0)m.play({sound:steel(),point,gain:.33,range:710,rate:variation*1.13})
    } else if (h.type==='hail' && available(m.low?.19:.095)) {
      const giant=h.energy>.6
      m.play({sound:'ice',point,range:910,rate:(giant?.6:1.2)*variation,gain:giant?.95:.59,bus})
      if(giant)m.play({sound:slab(),point,gain:.57,range:985,rate:1.64,delay:.011})
    } else if (h.type==='volcano' && available(.21)) {
      const burst=h.radius>39||h.energy>1.18
      m.play({sound:burst?rumble():stones(),point,range:burst?1680:856,rate:variation*(burst?.74:1.08),gain:burst?.76:.44,bus})
      if(burst)m.play({sound:'shock',point,gain:.48,range:1480,delay:.066,rate:variation})
    } else if (h.type === 'meteor' || (h.type === 'singularity' && h.energy >= .5)) {
      const implosion = h.type === 'singularity'
      const power = clamp(Math.sqrt(h.energy / (implosion ? 1.1 : 1.88)), .72, 1.23)
      const rate = variation * (implosion ? .72 : .91)
      m.duck(.31)
      m.play({ sound: implosion ? 'crack' : 'snap', point, range: 1380, gain: .82 * power,
        rate: implosion ? .61 : .86, bus })
      m.play({ sound: implosion ? 'boom' : 'blast', point, range: 2000, gain: 1.21 * power,
        rate, bus, delay: .011 })
      m.play({ sound: 'sub', point, range: 2200, gain: .86 * power, rate: implosion ? .9 : 1.08,
        delay: .025, bus })
      m.play({ sound: 'distant', point, range: 2200, gain: (.36 + far) * power,
        rate: rate * .86, delay: .096 + .15 * far, bus })
      m.play({ sound: 'wall', point, range: 890, gain: .88 * power, rate: rate * .68, delay: .15 })
      m.play({ sound: 'fly', point, range: 710, gain: .58 * power, rate: 1.15, delay: .095, sweep: -.86 })
      if (!m.low) m.play({ sound: stones(), point, gain: .74, rate: .85, delay: .28, pan: .29, range: 750 })
    } else if (h.type === 'lightning') {
      const power = clamp(Math.sqrt(h.energy), .53, 1.08)
      m.duck(.135)
      m.play({ sound: 'snap', point, gain: power, rate: variation * 1.43, range: 1130, bus })
      m.play({ sound: h.energy > .55 ? 'clap' : 'crack', point, range: 1750,
        gain: power * 1.28, rate: variation / power, bus, delay: .024 + .13 * far })
      if (h.energy > .54) m.play({ sound: 'sub', point, range: 1460,
        gain: .49 * power, rate: 1.27, delay: .07 + far * .14, bus })
    } else if (h.type === 'quake') {
      const power = clamp(Math.sqrt(h.energy / .264), .73, 1.24)
      m.duck(.078)
      m.play({ sound: slab(), point, gain: .88 * power, rate: .76 * variation, range: 1650, bus })
      m.play({ sound: 'sub', point, gain: .59 * power, rate: variation, range: 1900, bus, delay: .032 })
      if ((h.seed & 8) === 0) m.play({ sound: 'wall', point, gain: .57, rate: variation * .67, range: 920 })
    } else if (h.type === 'tornado' && m.now >= nextFly) {
      nextFly = m.now + .57 + random() * .49
      m.play({ sound: 'fly', point, gain: .56, rate: .94 + random() * .44, range: 720, sweep: random() < .5 ? .9 : -.9 })
      m.play({ sound: stones(), point, gain: .41, delay: .22, range: 560, rate: 1.14 })
    } else if (h.type === 'wave' && m.now >= nextCrest) {
      nextCrest = m.now + 1.5 + random() * 1.2
      m.play({ sound: 'shock', point, gain: .83, rate: .57 + random() * .36, range: 1550, bus })
      m.play({ sound: rumble(), point, gain: .43, rate: .69 * variation, range: 1350, cutoff: 620 })
    } else if (h.type === 'collapse' || h.type === 'burn') {
      fragment(m, h.type === 'collapse' ? 'settle' : 'burn', h, h.energy, h.seed, false)
    }
  }

  // Collapse notifications can number in the hundreds on one display frame.
  // Select the most substantial close contact of each material, never a backlog.
  function fragment(m: Mixer, kind: Material, point: Point, force: number, seed: number, metal: boolean) {
    if (m.now < (cooldown.get(kind) ?? 0)) return
    const score = (force + .25) / (140 + m.distance(point))
    if (score > (pending.get(kind)?.score ?? 0)) pending.set(kind, { point, force, seed, score, metal })
  }

  function flush(m: Mixer) {
    for (const [kind, { point, force, seed, metal }] of pending) {
      cooldown.set(kind, m.now + spacing[kind] * (m.low ? 1.72 : 1) * (.9 + .35 * random()))
      const g = clamp(.4 + .52 * force, .38, 1.14)
      const pitch = .85 + .29 * ((seed >>> 8) & 255) / 255
      const far = m.distance(point) > 570
      switch (kind) {
        case 'glass':
          m.play({ sound: pane(), point, gain: .6 * g, rate: .88 * pitch, range: 315, cutoff: 9100 })
          if (!far || !m.low) m.play({ sound: shards(), point, gain: .48 * g, rate: pitch,
            range: 190, delay: .097 + .21 * random(), pan: .28 - random() * .56, cutoff: 10200 })
          break
        case 'settle':
          m.play({ sound: far && random() < .55 ? 'distant' : slab(), point,
            gain: .72 * g, rate: .79 * pitch, range: 615 })
          m.play({ sound: stones(), point, gain: .66 * g, rate: .75 * pitch, delay: .062, range: 430 })
          break
        case 'break':
          m.play({ sound: metal || random() < .32 ? steel() : 'wall', point,
            gain: .55 * g, rate: .67 * pitch, range: 580 })
          m.play({ sound: slab(), point, gain: .54 * g, rate: pitch, range: 510, delay: .018 })
          if (!m.low && random() < .36) m.play({ sound: 'fly', point, gain: .31 * g,
            rate: 1.41 * pitch, range: 280, sweep: random() - .5, delay: .082 })
          break
        case 'vehicle':
          m.play({ sound: 'steel1', point, gain: .42 * g, rate: 1.39 * pitch, range: 190 })
          m.play({ sound: slab(), point, gain: .4 * g, rate: 1.67 * pitch, range: 240 })
          break
        case 'burn':
          m.play({ sound: 'snap', point, gain: .21 * g, rate: .59 * pitch, range: 165 })
          break
      }
    }
    pending.clear()
  }

  function continuous(m: Mixer, f: Frame) {
    const eye = ctx.camera.position
    const height = Math.max(0, eye.y)
    const street = f.mode === 'street', globe = f.mode === 'globe'
    const wind = Math.hypot(f.wind.x, f.wind.y)
    const air = .14 + .13 * saturate(height / 710) + .08 * saturate(wind / 11)
    const city = (.31 + .15 * saturate(f.daylight)) / (1 + height / 480)
    m.play({ sound: 'traffic', gain: globe ? 0 : city, bus: 'bed', rate: street ? 1 : .91,
      cutoff: street ? 12100 : 700 + 5900 / (1 + height / 155) }, 'traffic')
    m.play({ sound: 'gust', gain: globe ? .075 : air, bus: 'bed', rate: .72 + .013 * Math.min(wind, 20),
      cutoff: globe ? 580 : street ? 4200 : 9600 }, 'wind')
    if (globe) return
    if (siren && f.time >= siren.at) {
      m.play({ sound: siren.storm ? 'warning' : 'siren', point: siren.point,
        gain: siren.storm ? .255 : .21, rate: .93 + .14 * random(), range: 1250 })
      nextAlarm = m.now + 10.5
      siren = undefined
    }
    // Reserve room for one-shots, even with the director's maximum eight powers.
    let slots = m.low ? 4 : 9
    // Use the nearest audible radiating group for direction. Burning
    // compartments can outlast the original disaster by many seconds.
    // Share a single voice for the entire field and keep its loop phase as
    // the fire shifts from a high window to a wreck on the pavement.
    const fire = ctx.fireTransfer?.uniforms
    if (fire && fire.citySmoke.value.x > 0) {
      let source: Point | undefined, reach = 0, level = 0, best = 0, total = 0
      const emitters = fire.cityEmbers.value
      for (let i = 0; i < emitters.length; i++) {
        const p = emitters[i], energy = fire.cityEnergy.value.getComponent(i)
        if (p.w <= 0 || energy <= .012) continue
        const size = clamp(p.w, 4, 175)
        const volume = saturate(energy * .87) * (.36 + .57 * saturate(size / 29))
        const range = 16 + size * 1.56
        const audible = volume / (1 + m.distance(p) / range)
        total += audible
        if (audible > best) {
          source = p
          reach = range
          level = volume
          best = audible
        }
      }
      if (source && best > .031) {
        const gain = level * (.79 + .14 * Math.min(2, total / best - 1))
        m.play({ sound: 'inferno', point: source, range: reach, gain,
          rate: 1.022 - .17 * saturate(reach / 145), cutoff: 15400 }, 'fire')
        slots--
      }
    }
    for (let i = f.disasters.length - 1; i >= 0; --i) {
      const d = f.disasters[i]
      const t = d.age, last = age.get(d) ?? 0
      age.set(d, t)
      const scale = Math.sqrt(d.strength) * saturate((d.duration - t) * 1.7)
      const phase = d.seed % 16 + t
      const loop = (sound: Sound, gain: number, rate: number, range: number, pan = 0, point: Point = d) => {
        if (slots-- > 0) m.play({ sound, point, gain: gain * scale, rate, range, pan }, d.id + '-' + sound)
      }
      switch (d.type) {
        case 'ignite':
          if(!fire||fire.citySmoke.value.x===0)loop('inferno',.50*saturate(t*2),1.1,560)
          break
        case 'geyser': {
          const flow=discharge(t-rupture/60)
          if(flow>0)loop('main',.52*flow,1.01+.064*Math.cos(phase*4),750)
          if(t>.35)loop('surf',.94*saturate((10.43-t)*.37),1.41,715)
          break
        }
        case 'wrecking':
          for(const blow of BLOWS){
            const time=blow/60
            if(last<time-.53&&t>=time-.53){
              m.play({sound:'fly',point:d,range:810,rate:.91,gain:.69,sweep:.85})
              m.play({sound:'links',point:d,range:600,rate:.78,gain:.57,delay:.036})
            }
          }
          break
        case 'boulder':
          if(d.plunge===undefined&&t>1.4&&t<8.53)loop('roll',.68*saturate((8.53-t)*.78),1.04+t*-.063,1270)
          break
        case 'sinkhole':
          if(t<7.5)loop('roll',.78*saturate(7.5-t),.7+.068*Math.sin(phase*2.5),1060)
          break
        case 'laser':
          if(t>.13&&t<5.61)loop('beam',.51*saturate((5.61-t)*5),1.12+.09*Math.sin(phase*9),1220)
          if(last<LAST/60&&t>=LAST/60)m.play({sound:'fly',point:d,gain:.41,rate:1.32,range:760})
          break
        case 'hail':
          loop('pellets',.61*saturate(t*1.48),.94,920)
          loop('gust',.43,1.19,1250,.23*Math.sin(phase))
          break
        case 'volcano':
          loop('roll',.64*saturate((19-t)/4),.69+.12*Math.sin(phase),2200)
          if(t>.61)loop('inferno',.53*saturate(t/3),.77,1510)
          break
        case 'atomic':
          if(t>.34)loop('roll',1.1*Math.exp(-t*.156),.59,2750)
          if(t>.69)loop('gust',.83*Math.exp(-.18*t),1.52-.058*t,2460)
          break
        case 'meteor': {
          if (t >= 1.55) break
          const u = t / 1.55
          loop('gust', .31 + .84 * u * u, .66 + .94 * u, 1850, .27 * (1 - u))
          loop('shear', .12 + .49 * u, .78 + 1.2 * u, 1270)
          break
        }
        case 'quake':
          loop('roll', .87 * (1 - .52 * t / d.duration), .73 + .06 * Math.sin(phase * 3.2), 1950)
          break
        case 'tornado': {
          const spin = Math.sin(phase * 2.57)
          loop('howl', .72 + .14 * spin, .87 + .14 * spin, 1140, .35 * spin)
          loop('gust', .92 - .19 * spin, 1.31 - .24 * spin, 1300, -.25 * spin)
          loop('roll', .59, .94, 1090)
          break
        }
        case 'wave': {
          // Follow the nearest part of the front, including its two flanks.
          const edge = clamp((eye.x - d.x) * d.dz - (eye.z - d.z) * d.dx, -d.radius, d.radius)
          const front = { x: d.x + d.dz * edge, y: 12, z: d.z - d.dx * edge }
          loop('surf', 1.38, .79 + .065 * Math.cos(phase * 1.23), 1610, 0, front)
          loop('roll', .84, .71, 1430, 0, front)
          break
        }
        case 'singularity': {
          if (t >= 8) break
          const u = t / 8
          const grip = saturate((7.85 - t) / .53)
          loop('shear', (.42 + .61 * u) * grip, .53 + 1.25 * u ** 3, 1340, .27 * Math.sin(phase * 1.4))
          loop('howl', (.41 + .37 * u) * grip, .55 + .24 * u, 1200)
          if (last < 4.1 && t >= 4.1 && t < 7.5) m.play({ sound: 'reverse', point: d,
            gain: .97, rate: m.bank.get('reverse').duration / (7.8 - t), range: 1710 })
          break
        }
      }
    }
  }

  return {
    unlock() {
      if (disposed) return
      unlockAudio()
      attach()
    },
    update(f) {
      const m = attach()
      if (!m) return
      m.begin(f)
      continuous(m, f)
      if (!f.paused && !f.muted) flush(m)
      else pending.clear()
      m.end()
    },
    onEvent(event) {
      const m = attach()
      if (!m) return
      if (event.kind === 'ui' && event.action === 'reset') reset(m)
      if (ctx.frame.muted || ctx.frame.paused) return
      if (event.kind === 'ui') {
        if (event.action === 'tap' && m.now < nextClick) return
        nextClick = m.now + .04
        m.play({ sound: 'click', gain: event.action === 'tap' ? .34 : .49, rate: taps[event.action], bus: 'ui' })
      } else if (event.kind === 'start') start(m, event.disaster)
      else if (event.kind === 'plunge') {
        const gain=Math.min(1,.37+event.force*.57)
        m.play({ sound:'boom',point:event,rate:.73,gain:gain*.85,range:1290,bus:'impact',cutoff:710 })
        m.play({ sound:'surf',point:event,rate:1.39,gain,delay:.075,range:1020,bus:'impact' })
        m.play({ sound:'surf',point:event,rate:.75,gain:gain*.73,delay:.39,range:915,bus:'impact' })
      }
      else if (event.kind === 'hit') impact(m, event.hit)
      else fragment(m, event.kind, event, event.force, event.seed,
        event.kind !== 'vehicle' && (event.b.style === 4 || event.b.style === 6))
    },
    dispose() {
      disposed = true
      pending.clear()
      cooldown.clear()
      siren = undefined
      mixer?.dispose()
      mixer = undefined
    },
  }
}
