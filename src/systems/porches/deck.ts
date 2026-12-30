import { rng } from '../../core/math'
import { Finish as F } from '../homes/contract'
import type { Joinery } from './joinery'
import { ground, shade, sides } from './plan'

function landing(m: Joinery) {
  const { h, half: w, depth: d, floor: y, timber, stone, wood, cream, base, baseColor } = m.plan
  const back = y - .039, mat = wood ? F.Wood : F.Concrete, color = wood ? timber : stone
  if (m.g.level === 0) {
    // Keep a solid landing beneath the planks and individual stones.
    const f = wood ? F.Board : base, body = wood ? shade(h.paint,.73) : baseColor
    m.front(0,(back+ground)/2,d-.027,2*w-.028,back-ground,f,body)
    for (const s of sides) {
      const x = s * (w-.014), a = s > 0 ? d-.027 : 0, b = s > 0 ? 0 : d-.027
      m.quad([x,ground,a],[x,ground,b],[x,back,b],[x,back,a],f,body)
    }
    m.top(0,y-.012,d/2,2*w,d,mat,shade(color,.67))
    return
  }
  if (m.g.level === 1) {
    m.front(0,y-.047,d,2*w,.084,wood ? F.Paint : F.Stone,wood ? cream : stone)
    for (const s of sides) {
      const a = s > 0 ? d : 0, b = s > 0 ? 0 : d
      m.quad([s*w,y-.089,a],[s*w,y-.089,b],[s*w,y-.005,b],[s*w,y-.005,a],
        wood ? F.Paint : F.Stone,wood ? cream : stone)
    }
    return
  }
  const random = rng(h.seed ^ 0x13495e)
  const rows = Math.max(1,Math.round(d / (wood ? .123 : .54)))
  const pitch = d / rows
  for (let i = 0; i < rows; ++i) {
    const z = (i+.5) * pitch
    const segments = Math.max(1,Math.ceil(2*w / (wood ? 4.21 : .851)))
    const width = w * 2 / segments
    for (let j = 0; j < segments; ++j) {
      const x = -w + (j+.5)*width
      m.top(x,y,z,width-.005,pitch-.004,mat,shade(color,.90 + random()*.16))
    }
    if (wood) {
      // Countersunk fasteners above the two outer joists.
      for (const s of sides) for (const dz of [-.031,.031]) {
        m.top(s*(w-.075),y+.0015,z+dz,.009,.009,F.Metal,0x4c4540)
      }
    }
  }
  m.box(0,y-.011,d+.002,2*w+.014,.022,.027,mat,color)
  const panels = Math.max(1,Math.round((w-.78)/1.09))
  if (wood && w > 1.195) {
    const sw = (w-.81)/panels
    for (const s of sides) for (let j = 0; j < panels; ++j) {
      const x = s * (.81 + sw*(j+.5))
      const height = back - ground - .123, cy = ground + .035 + height*.5
      // Recessed slats in the undercroft, broken up by the frame stiles.
      m.front(x,cy,d-.021,sw-.02,height,F.Board,shade(h.accent,.66))
      m.box(s*(.81 + sw*(j+1)-.04),cy,d-.008,.073,height+.05,.031,F.Paint,shade(cream,.81))
      if (j === 0) m.box(s*.832,cy,d-.009,.058,height+.05,.031,F.Paint,shade(cream,.85))
      m.front(x,cy-height*.5,d-.002,sw,.045,F.Paint,shade(cream,.70))
      const n = Math.ceil(sw/.105)
      for (let k = 1; k < n; ++k) {
        m.front(x-sw*.5+k*sw/n,cy,d-.015,.069,height-.022,F.Wood,shade(h.paint,.78))
      }
    }
  }
}

function steps(m: Joinery) {
  const { floor, depth, treads, run, riser, stone, wood, cream, timber, base, baseColor } = m.plan
  const going = run / treads
  const color = wood ? timber : stone
  const cap = wood ? F.Wood : F.Concrete
  if (m.g.level === 0) {
    // The far ramp is wholly below the real treads, including their noses.
    const high = floor - riser - .013, z = depth+run
    m.quad([-.744,ground,z],[.744,ground,z],[.744,high,depth],[-.744,high,depth],cap,shade(color,.8))
    m.tri([-.744,ground,depth],[-.744,ground,z],[-.744,high,depth],base,baseColor)
    m.tri([.744,ground,z],[.744,ground,depth],[.744,high,depth],base,baseColor)
    return
  }
  for (let i = 0; i < treads; ++i) {
    const z = depth + (i+1)*going, y = floor - (i+1)*riser
    const top = y-.034, face = wood ? F.Paint : base, paint = wood ? cream : baseColor
    if (m.g.level === 1) {
      m.front(0,(top+ground)/2,z,1.512,top-ground,face,paint)
      for (const s of sides) {
        const x = .756*s, a = s > 0 ? z : z-going, b = s > 0 ? z-going : z
        m.quad([x,ground,a],[x,ground,b],[x,top,b],[x,top,a],face,paint)
      }
      const tone = shade(color,1-.028*i)
      m.top(0,y,z-going*.5+.012,1.56,going+.024,cap,tone)
      m.front(0,y-.017,z+.024,1.56,.034,cap,tone)
      for (const s of sides) {
        const x = s*.78, a = s > 0 ? z+.024 : z-going, b = s > 0 ? z-going : z+.024
        m.quad([x,top,a],[x,top,b],[x,y,b],[x,y,a],cap,tone)
      }
    } else {
      m.front(0,top-.009,z+.002,1.51,.019,face,shade(paint,.56))
      m.front(0,y-.005,z+.0255,1.552,.009,cap,shade(color,1.12))
      if (wood) {
        m.top(0,y+.001,z-going*.48,1.547,.005,F.Wood,0x453a31)
        for (const s of sides) for (const t of [.25,.81]) {
          m.top(s*.686,y+.0015,z-going*t,.011,.011,F.Metal,0x564e48)
        }
      } else if (going > .25) {
        for (const t of [.031,.043]) m.top(0,y+.001,z-t,1.535,.004,F.Concrete,shade(stone,.61))
      }
    }
  }
}

export function platform(m: Joinery) {
  landing(m)
  steps(m)
}
