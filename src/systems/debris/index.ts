import { Group, Quaternion, Vector3 } from 'three'
import type { Context, Frame, Hit, System } from '../../core/types'
import { clamp, rng } from '../../core/math'
import { type Kind, surfaces } from './models'
import { Air, Body, Pavement } from './physics'
import { Batch, limits, Shadows } from './batch'
import { Queue, type Slot, Source } from './sources'
import { Cover, slopeLimit } from './cover'

const tau = Math.PI*2
const up = new Vector3(0,1,0), outward = new Vector3(0,0,1)
const glass = [0x8cb3bf,0xa8c4cc,0xa1bcc9,0x82a7b6,0x96bdb6,0xcedadd]
const metal = [0x888887,0x887671,0x696a6a,0x948981,0x785548]
const rock = [0xbab1a5,0xd7cec2,0x8c857e,0xb8b6b0,0xaaa498,0xe3dbcd]
const facade = [0xb6bfc0,0xedddbd,0xc2957d,0xd3d0c9,0xa3a4a2,0xd2b7a1,0xc5a189]
const kinds = Object.keys(limits) as Kind[]
type Random = () => number

function prepare(p: Body, kind: Kind, style: number, random: Random) {
  const shard = kind === 'splinter' || kind === 'pane'
  const wall = kind === 'wall', beam = kind === 'girder'
  const size = random()**2
  switch (kind) {
    case 'splinter': p.size.set(.082+.37*size, (.04+.147*size)*(.48+random()), .007); break
    case 'pane': p.size.set(.24+1.24*size, (.16+.72*size)*(.43+.87*random()), .014); break
    case 'chip': p.size.set(.085+.65*size, (.064+.42*size)*(.46+random()), .052+.23*size); break
    case 'concrete': p.size.set(.52+1.72*size, .31+1.03*size, (.19+.49*size)*(.62+random()*.7)); break
    case 'wall': p.size.set(1.38+2.7*size, .82+1.64*random(), .33+.48*random()); break
    case 'girder': p.size.set(2.3+5.5*size, .29+.42*size, .18+.23*size); break
  }
  const palette = shard ? glass : beam ? metal : rock
  p.color = !beam && !shard && random() < (wall?.5:.27) && facade[style]
    ? facade[style] : palette[Math.floor(random()*palette.length)]
  p.radius = p.size.length()*.84
  p.resistance = shard ? .028-.014*size : wall ? .014 : beam ? .003 : .012/(.75+p.size.x)
  p.keep = random() < (shard ? .14 : kind === 'chip' ? .72 : 1)
  const spin = (1.9 + 5.8*random()) / Math.sqrt(.15 + p.size.x)
  p.spin.set((random()-.5)*spin*2, (random()-.5)*spin*1.6, (random()-.5)*spin*1.3)
}

export default function create(ctx: Context): System {
  const low = ctx.tier === 'low' || ctx.mobile
  const group = new Group()
  group.name = 'Debris'
  ctx.root.add(group)
  const materials = surfaces(low)
  const capacity = kinds.reduce((n,k) => k==='splinter' || k==='pane' ? n : n+limits[k][1],0)*(low ? .25 : 1)
  const ao = new Shadows(group,materials.shadow,capacity+slopeLimit(low))
  const batches = {} as Record<Kind, Batch>
  for (const kind of kinds) {
    const shiny = kind === 'splinter' || kind === 'pane'
    batches[kind] = new Batch(kind,low,group,shiny ? materials.glass : materials.stone,ao)
  }
  const ground = new Pavement(ctx.city,ctx)
  const paving=ctx.pavingHeight=(x,z)=>ground.paving(x,z)
  const cover = new Cover(ctx,group,ground,materials.stone,low,
    [batches.wall,batches.girder,batches.concrete,batches.chip],ao)
  let terrainChanged = false
  const normal = new Vector3()
  const air = new Air(ctx)
  const source = new Source()
  const mound = new Body()
  const stream = new Vector3()
  const tilt = new Quaternion()
  const queues = {
    hit:new Queue(low ? 2 : 4), glass:new Queue(low ? 4 : 12),
    break:new Queue(low ? 4 : 10), settle:new Queue(low ? 3 : 8),
  }
  const streams = Object.values(queues)

  function impact(h: Hit, count: number, random: Random) {
    // A free-air storm pulse has no substrate to excavate. Elevated direct
    // strikes remain valid even when fracture has already removed the roof.
    // Shatter owns the pane prisms and chips at the exact contact point.
    // Do not also throw simulated chunks of asphalt from a low window.
    if (h.type === 'shatter' || h.type==='ignite' || h.type === 'burn' || (h.y > 2 && h.type !== 'meteor' && h.type !== 'lightning' && h.type !== 'collapse')) return
    const blast=h.type==='atomic'
    if (!blast && h.y < 2 && ground.water(ground.level(h.x,h.z),h.x,h.z)) return
    const radius = clamp(h.radius*.12,.6,16)
    const energy = Math.sqrt(clamp(h.energy,.03,2))*(h.type === 'meteor' ? 1.55 : 1)
    for (let i=0; i<count; i++) {
      const kind = i%8 === 0 && h.energy > .42 ? 'concrete' : 'chip'
      let px=h.x,pz=h.z
      // Lift loose masonry at the advancing pressure front once. Each
      // band uses a fresh seed so the grit does not form fixed spokes.
      let angle=0,x=0,z=0
      if(blast){
        angle=random()*tau;x=Math.cos(angle);z=Math.sin(angle)
        const inside=h.innerRadius??0,range=inside+random()*(h.radius-inside)
        px+=x*range;pz+=z*range
        if(ground.water(ground.level(px,pz),px,pz))continue
      }
      const p = batches[kind].acquire()
      if (!p) continue
      prepare(p,kind,-1,random)
      if(!blast){
        angle=random()*tau;x=Math.cos(angle);z=Math.sin(angle)
        const r = random()*radius
        px+=x*r;pz+=z*r
      }
      const speed = energy*(6+23*random())/(1+p.size.x*.36)
      p.p.set(px,Math.max(ground.level(px,pz),h.y)+.18+p.size.z*.5,pz)
      p.v.set((x+(h.dx ?? 0)*.5)*speed,(.35+.83*random())*speed,(z+(h.dz ?? 0)*.5)*speed)
      p.rotation.setFromAxisAngle(up,angle).multiply(tilt.setFromAxisAngle(outward,random()*tau))
    }
  }

  function talus(style: number, force: number, random: Random) {
    source.sample(random,false,true)
    const p = mound.p.copy(source.point)
    // Bias piles just beyond the compressed hull so the surviving plate
    // doesn't occlude its own scree. Roof landings never create street piles.
    p.addScaledVector(source.normal, .45+random()*1.9)
    p.y = ground.level(p.x,p.z)
    if (ground.water(p.y,p.x,p.z) || ctx.city.at(p.x,p.z,p.y+.5)) return
    const span = (2.4+4.9*random())*(.7+.38*force)
    mound.yaw = Math.atan2(source.normal.x, source.normal.z) + (random()-.5)*1.1
    mound.rotation.setFromAxisAngle(up,mound.yaw)
    mound.rotation.premultiply(tilt.setFromUnitVectors(up,ground.normal(p.x,p.z,span,normal)))
    mound.size.set(span,span*(.12+.14*random()),span*(.48+.38*random()))
    mound.color = random() > .52 && facade[style] ? facade[style] : rock[Math.floor(random()*rock.length)]
    batches.pile.park(mound,p.y)
  }

  function burst(slot: Slot, density: number, frame: Frame) {
    const e = slot.event!
    const factor = clamp(1.24 - Math.sqrt(slot.distanceSq)/1450,.17,1)
    const detail = density*factor*(low ? .46 : 1)*(frame.reducedMotion ? .48 : 1)
    if (e.kind === 'hit') {
      impact(e.hit, Math.ceil(detail*(6+Math.min(54,e.hit.energy*36))), rng(e.hit.seed^Math.imul(Math.floor(e.hit.innerRadius??0),0x6c8e9cf5)))
      return
    }
    const { b,s } = e
    if (!source.bind(b,s,slot.transform,e.x,e.y,e.z)) return
    // Ground-level timber augments the separate house trusses in Evanston.
    // These landings keep their glazing but skip concrete slabs and steel.
    const residence = ctx.city.map.id === 'evanston' && b.landmark === 'residence'
    const settling = e.kind === 'settle', breaking = e.kind === 'break'
    const random = rng(e.seed ^ (settling ? 34923 : breaking ? 8321 : 23563))
    const force = clamp(e.force,.08,1.8)
    if (settling) cover.settle(b,s,slot.transform,e.seed,force)
    if (breaking) cover.release(s)
    const power = Math.sqrt(force)
    const glazed = b.style === 0 || b.style === 4
    const shards = Math.round(detail*(.50+power*.65)*(glazed ? 1 : .64)*(breaking ? 44 : settling ? 9 : 148))
    const chunks = e.kind === 'glass' ? 0 : Math.ceil(detail*(settling ? 21 : 16)*(.7+.62*power))
    const structural = breaking && !residence ? Math.ceil(detail*(3+4*power)) : 0
    const count = structural + chunks + shards
    // Breakage comes off in fans. Let several splinters follow each larger
    // piece with small velocity differences before air drag separates them.
    let tail=0
    for (let i=0; i<count; i++) {
      if(i===structural||i===structural+chunks)tail=0
      const shard = i >= structural + chunks
      const kind: Kind = shard ? (random() < .69 ? 'splinter' : 'pane')
        : i < structural ? (i%3 === 1 ? 'girder' : 'wall')
        : (!residence && random() < .19 ? 'concrete' : 'chip')
      const p = batches[kind].acquire()
      if (!p) continue
      prepare(p,kind,b.style,random)
      const lead=tail===0
      if(lead){
        source.sample(random,shard,settling)
        tail=shard?2+Math.floor(random()*6):kind==='concrete'?2:0
      } else tail--
      const n = source.normal
      p.p.copy(source.point).addScaledVector(n,.036+p.size.z*.39)
      p.p.y = Math.max(p.p.y, p.p.y<12 ? (ground.damage(p.p.x,p.p.z)??.16)+.02 : .18)
      const angle = shard ? random()*tau : (random()-.5)*.51
      p.rotation.copy(source.rotation).multiply(tilt.setFromAxisAngle(outward,angle))
      const speed = (2.2 + random()*(shard ? 19 : 14))*(.62+.55*power)/(1+p.size.x*.3)
      const spread = (random()-.5)*speed
      p.v.copy(n).multiplyScalar(speed*(settling ? .62 : 1))
      p.v.x += n.z*spread
      p.v.z -= n.x*spread
      p.v.y += settling ? 1.4+random()*3.7 : (random()-.5)*speed*(shard?.91:.66)+.93
      if(lead)stream.copy(p.v)
      else p.v.lerp(stream,.63)
    }
    if (settling && !residence && Math.abs(e.y-(ground.damage(e.x,e.z)??.12)) < .85) {
      const piles = Math.ceil((low ? 2 : 5) * (.58+force*.52) * density)
      for (let i=0; i<piles; i++) talus(b.style,force,random)
    }
  }

  function clear() {
    for (const queue of streams) queue.clear()
    for (const k of kinds) batches[k].reset()
    ao.reset()
    cover.reset()
    terrainChanged=false
  }

  return {
    onEvent(event) {
      if (event.kind === 'ui' && event.action === 'reset') clear()
      if (event.kind === 'hit' && (event.hit.type==='meteor'||(event.hit.type==='atomic'&&!event.hit.innerRadius))) terrainChanged=true
      if (event.kind === 'glass' || event.kind === 'break' || event.kind === 'settle' || event.kind === 'hit')
        queues[event.kind].accept(event,ctx)
    },
    step(dt) {
      if (!(dt > 0)) return
      air.read(ctx.frame)
      for (const k of kinds) batches[k].step(dt,air,ground)
    },
    update(frame) {
      if (!frame.paused && terrainChanged) {
        for (const k of kinds) batches[k].refreshGround(ground,mound)
        terrainChanged=false
        cover.invalidate()
      }
      if (!frame.paused) for (const queue of streams) {
        if (!queue.count) continue
        const density = Math.min(1,1.45/Math.sqrt(queue.count))
        for (let i=0; i<queue.count; i++) burst(queue.slots[i],density,frame)
        queue.clear()
      }
      for (const k of kinds) batches[k].flush()
      cover.update()
      ao.flush()
    },
    dispose() {
      clear()
      group.removeFromParent()
      if(ctx.pavingHeight===paving)ctx.pavingHeight=undefined
      cover.dispose()
      for (const k of kinds) {
        const mesh = batches[k].mesh
        mesh.geometry.dispose()
        mesh.dispose()
      }
      ao.mesh.geometry.dispose()
      ao.mesh.dispose()
      materials.dispose()
    },
  }
}
