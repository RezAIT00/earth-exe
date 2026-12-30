import { clamp, saturate } from '../../core/math'
import type { Building, Context, Hit, Section, System } from '../../core/types'
import { contact, failed, pressure, supportContact, vulnerability, waveDepth } from './load'
import { Motion } from './motion'
import type { Notify } from './motion'

function summarize(b: Building) {
  let standing = 0
  for (const s of b.sections) {
    if (s.phase !== 'intact') break
    standing += (s.y1 - s.y0) * s.integrity
  }
  // A sheared tower may still have a solid, targetable stump.
  b.collapsed = b.sections[0].phase !== 'intact'
  b.integrity = saturate(standing / (b.sections[b.sections.length - 1].y1 - b.sections[0].y0))
}

export default function create(ctx: Context): System {
  const { buildings, sections } = ctx.city
  const glass = new Uint8Array(sections.length)
  const hot = new Set<Section>()
  const originX = new Float32Array(sections.length)
  const originZ = new Float32Array(sections.length)
  const limit = ctx.tier === 'low' ? 10 : 28
  const sent = { glass: 0, break: 0, settle: 0 }
  let elapsed = 0

  const notify: Notify = (kind, b, s, x, y, z, force, seed) => {
    if (kind === 'glass') {
      if (glass[s.id]) return
      glass[s.id] = 1
    }
    // Budget particles / audio separately from structural state transitions.
    if (sent[kind]++ < limit) ctx.emit({ kind, b, s, x, y, z, force, seed })
  }
  const motion = new Motion(ctx, notify)

  function warm(s: Section, energy: number, x: number, z: number) {
    if (energy > s.heat || !hot.has(s)) {
      originX[s.id] = x
      originZ[s.id] = z
    }
    s.heat = saturate(s.heat + energy)
    if (s.heat > 0) hot.add(s)
  }

  function strike(h: Hit) {
    if (h.energy <= 0 || h.radius <= 0 || !Number.isFinite(h.x + h.y + h.z + h.energy + h.radius)) return
    if(h.type==='shatter'&&h.shatterSurface){
      const {kind,section}=h.shatterSurface
      if(section?.phase==='intact'){
        const b=ctx.city.buildings[section.buildingId]
        if(kind==='roof')b.roofChips=(b.roofChips??0)+1
        if(kind==='wall')b.brokenPanes=(b.brokenPanes??0)+1
      }
      return
    }
    if (h.type === 'meteor' || h.type === 'quake' || h.type === 'wave' || h.type==='sinkhole' || h.type==='volcano' || h.type==='boulder') motion.disturb(h)
    const band = h.type === 'wave' && h.radius >= 250 && !!(h.dx || h.dz)
    const thermal = h.type === 'lightning' ? 1.16 : h.type === 'meteor' ? 0.9 :
      h.type === 'burn' ? 1.55 : h.type === 'wave' ? -0.9 : h.type==='ignite' ? 2.85 :
      h.type==='laser'?1.5:h.type==='atomic'?.63:h.type==='volcano'?1.28:h.type==='geyser'?-2.2:h.type==='hail'?-.23:0
    // Spend the FX budget at the strike point before processing distant glass.
    // The broad-phase grid returns candidates in cell order, not distance order.
    const nearby = ctx.city.nearby(h.x, h.z, h.radius)
    const focused = h.type === 'meteor' || h.type === 'lightning' || h.type==='wrecking' || h.type==='laser' ||
      h.type==='shatter' || h.type==='ignite'
    const focus = focused ? ctx.city.at(h.x, h.z, h.y) : undefined
    for (let i = focus ? -1 : 0; i < nearby.length; i++) {
      const b = i < 0 ? focus! : nearby[i]
      if (i >= 0 && b === focus) continue
      if (b.collapsed) continue
      if (band) {
        // A broad-phase square around the whole wave contains many blocks
        // far upstream/downstream. Cull by a conservative footprint bound
        // before projecting the detailed outline and all its setbacks.
        const x = b.x - h.x, z = b.z - h.z
        const dx = h.dx ?? 0, dz = h.dz ?? 0
        const margin = (b.w + b.d) * 0.5
        if (Math.abs(x * dx + z * dz) > waveDepth + margin ||
            Math.abs(x * dz - z * dx) > h.radius + margin) continue
      }
      const foot = contact(b, h, band)
      if (foot.distance >= h.radius) continue
      // Each facade receives the blast exactly once as the leading edge
      // passes its first exposed wall, even for a building with setbacks.
      if (h.type==='atomic'&&foot.distance<(h.innerRadius??0))continue
      let outline:typeof b.outline|undefined=b.outline,p=foot
      const load = h.energy * vulnerability(b)
      let damaged = false
      let cut: Section | undefined
      for (const s of b.sections) {
        if (s.phase !== 'intact') break
        const shell=s.plan??b.outline
        if(s.members){
          outline=undefined
          p=supportContact(b,s,h,band)
        }else if (shell!==outline) {
          outline=shell
          p=outline===b.outline ? foot : contact(b,h,band,shell)
        }
        if (p.distance>=(h.reach??h.radius)) continue
        const energy = load * pressure(h, p, b, s)
        if (energy < 0.0001) continue
        damaged = true
        const onRoof = p.inside && h.y >= s.y1 && b.sections[s.index + 1]?.phase !== 'intact'
        const x = onRoof ? h.x : p.x, z = onRoof ? h.z : p.z
        const dy = clamp(h.y, s.y0, s.y1)
        if (thermal && (thermal > 0 || s.heat > 0)) warm(s, energy * thermal, x, z)
        if (h.type==='shatter') {
          // Dedicated fragments and a pane mark are owned by Shatter. The
          // general glass event releases an entire section of storefront.
          b.brokenPanes=(b.brokenPanes??0)+1
          return
        }
        s.integrity = Math.max(0, s.integrity - energy * (1 + 0.1 * (1 - s.integrity)))
        if (s.integrity < (b.style === 0 ? 0.91 : 0.84)) {
          notify('glass', b, s, x, dy, z, clamp(1 - s.integrity, 0.19, 1.4), h.seed ^ s.id)
        }
        if (!cut && failed(b, s)) cut = s
      }
      if (cut) {
        if (cut.members)p=supportContact(b,cut,h,band)
        else if ((cut.plan??b.outline)!==outline) p=cut.plan?contact(b,h,band,cut.plan):foot
        const roof = p.inside && h.y >= cut.y1 && b.sections[cut.index + 1]?.phase !== 'intact'
        motion.fail(b, cut, h, roof ? h.x : p.x, roof ? h.z : p.z)
      }
      if (damaged) summarize(b)
    }
  }

  function conduct(s: Section | undefined, amount: number, x: number, z: number) {
    if (s?.phase === 'intact' && s.heat < 0.76) warm(s, amount, x, z)
  }

  function burn(dt: number) {
    for (const s of hot) {
      const q = s.heat
      s.heat = Math.max(0, q - dt * (s.phase === 'intact' ? 0.044 : 0.13))
      if (!s.heat) hot.delete(s)
      if (s.phase !== 'intact' || q < 0.44) continue
      const b = buildings[s.buildingId], x = originX[s.id], z = originZ[s.id]
      // Hot gases rise faster than heat conducts down through a floor. Losses
      // and a finite ignition threshold prevent runaway city-wide combustion.
      conduct(b.sections[s.index + 1], dt * q * 0.135, x, z)
      conduct(b.sections[s.index - 1], dt * q * 0.063, x, z)
      s.integrity = Math.max(0, s.integrity - dt * q * 0.047)
      if (failed(b, s)) {
        motion.fail(b, s, { type: 'burn', x, y: s.y0, z, energy: q, radius: 1, seed: b.seed ^ s.id }, x, z)
      }
      summarize(b)
    }
  }

  function clear() {
    motion.clear()
    glass.fill(0)
    hot.clear()
    sent.glass = sent.break = sent.settle = elapsed = 0
  }

  return {
    onEvent(event) {
      if (event.kind === 'hit') strike(event.hit)
      if (event.kind === 'ui' && event.action === 'reset') {
        clear()
        for (const b of buildings) {
          b.brokenPanes = 0
          b.roofChips = 0
          b.collapsed = false
          b.integrity = 1
        }
        for (const s of sections) {
          s.phase = 'intact'
          s.integrity = 1
          s.heat = 0
          s.matrix.identity()
        }
      }
    },
    step(dt) {
      if (!(dt > 0)) return
      sent.glass = sent.break = sent.settle = 0
      elapsed = hot.size ? elapsed + dt : 0
      if (elapsed >= 0.2) {
        burn(elapsed)
        elapsed = 0
      }
      motion.step(dt)
    },
    dispose: clear
  }
}
