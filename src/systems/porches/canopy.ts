import { Finish as F } from '../homes/contract'
import type { Joinery } from './joinery'
import { shade, sides } from './plan'

/** Closed roof planes tied to the wall. A shallow porch can use a three-
 * slope hip with both hips meeting the wall instead of a separate ridge. */
function cover(m: Joinery) {
  const { canopy, h, spring: y, rise, reach: d, roofHalf: w, cream, post, style, head } = m.plan
  const high = y + rise, c = h.shingles
  const infill = style === 'colonial' ? F.Board : style === 'victorian' ? F.Shake : F.Clapboard
  if (canopy === 'gable') {
    m.quad([-w,y,0],[-w,y,d],[0,high,d],[0,high,0],F.Roof,c)
    m.quad([0,high,0],[0,high,d],[w,y,d],[w,y,0],F.Roof,c)
    m.tri([-w,y,d-.107],[w,y,d-.107],[0,high,d-.107],infill,style === 'colonial' ? cream : h.paint)
  } else if (canopy === 'hip') {
    const x = w-d
    m.tri([-w,y,0],[-w,y,d],[-x,high,0],F.Roof,c)
    m.quad([-w,y,d],[w,y,d],[x,high,0],[-x,high,0],F.Roof,c)
    m.tri([w,y,d],[w,y,0],[x,high,0],F.Roof,c)
  } else {
    m.quad([-w,high,0],[-w,y,d],[w,y,d],[w,high,0],F.Roof,c)
    m.tri([-w,y,0],[-w,y,d],[-w,high,0],infill,h.paint)
    m.tri([w,y,d],[w,y,0],[w,high,0],infill,h.paint)
  }
  const z = canopy === 'gable' ? d-.107 : d-.019
  m.front(0,(head+y)/2,z,2*w,y-head,style === 'prairie' ? F.Wood : F.Paint,post)
}

function eaves(m: Joinery) {
  const { h, axis, line, head, spring: y, rise, reach: d, roofHalf: w, canopy, cream, post,
    dark, style, stained } = m.plan
  const timber = stained ? F.Wood : F.Paint
  const cornice = style === 'prairie' ? h.accent : cream
  const z = canopy === 'gable' ? d-.107 : d-.019
  if (m.g.level === 1) {
    // A shadowed ceiling, enclosed beams and a projecting band at the drip edge.
    m.quad([-w,y-.092,0],[w,y-.092,0],[w,y-.092,d],[-w,y-.092,d],F.Wood,
      stained ? 0x8e7253 : shade(cream,.89))
    m.box(0,head+.071,(z+line-.086)*.5,2*axis+.13,.142,z-line+.076,timber,post)
    m.box(0,head+.029,z+.012,2*w+.011,.058,.039,F.Paint,cornice)
    for (const s of sides) {
      m.box(axis*s,head+.076,line*.5,.152,.152,line,timber,post)
      m.box(s*(w-.019),y-.058,d*.5,.04,.118,d,F.Paint,cornice)
    }
    if (canopy === 'gable') {
      for (const s of sides) {
        m.beam([0,y+rise-.055,d-.064],[s*(w-.025),y-.056,d-.064],.132,.118,F.Paint,cream,true)
      }
      m.box(0,y-.017,z+.014,w*2,.056,.075,F.Paint,cream)
    } else {
      m.box(0,y-.043,d-.012,w*2+.012,.089,.046,F.Paint,cornice)
    }
    return
  }

  m.box(0,head+.087,z+.017,w*2+.014,.018,.038,F.Paint,shade(cornice,.82))
  m.box(0,y-.112,z+.019,w*2,.035,.064,timber,post)
  for (const s of sides) {
    const x = s*(w-.018)
    m.box(x,y-.018,d*.5,.049,.032,d,F.Flashing,shade(h.shingles,.88))
    m.box(x,y-.112,d*.5,.063,.023,d,F.Paint,shade(cornice,.84))
  }
  const n = Math.min(26,Math.floor(w*2/.45))
  if (canopy === 'gable') {
    for (const s of sides) {
      m.beam([0,y+rise-.011,d+.004],[s*(w-.006),y-.011,d+.004],.028,.03,F.Flashing,shade(h.shingles,.91),true)
      m.beam([0,y+rise-.102,d+.003],[s*(w-.042),y-.1,d+.003],.02,.029,F.Paint,shade(cream,.91),true)
      // A sloping return over each corner pilaster.
      m.box(s*(w-.157),y-.012,z+.057,.328,.048,.181,F.Paint,cream)
    }
    m.box(0,y+rise+.005,d*.5,.10,.019,d,F.Roof,shade(h.shingles,.86))
    if (style === 'craftsman') {
      m.box(0,y+rise*.46,z+.034,.108,rise*.94,.076,timber,post)
      for (const s of sides) m.beam([0,y+rise*.76,z+.02],[s*w*.4,y+.019,z+.02],.044,.065,timber,post)
    } else {
      // Round attic grille with horizontal louvers under the pediment.
      const r = Math.min(.164,(rise-.145)*.37), cy = y+r+.044
      m.tube([0,cy,z],[0,cy,z+.039],r,F.Paint,shade(cream,.84),16,true)
      m.tube([0,cy,z+.036],[0,cy,z+.044],r*.8,F.Metal,dark,16,true)
      for (let i = -2; i <= 2; i++) {
        const dy = i*.28*r
        m.box(0,cy+dy,z+.052,2*Math.sqrt(.64*r*r-dy*dy),.117*r,.019,F.Paint,cream)
      }
    }
  } else {
    m.box(0,y-.016,d+.013,2*w+.012,.027,.023,F.Flashing,shade(h.shingles,.82))
    if (canopy === 'hip') {
      for (const s of sides) m.beam([s*(w-d+.032),y+rise+.006,.035],[s*(w-.026),y+.009,d-.026],.081,.025,F.Roof,h.shingles)
    } else {
      for (const s of sides) m.beam([s*(w-.019),y+rise-.033,.012],[s*(w-.019),y-.034,d],.048,.074,F.Paint,cream)
    }
  }
  if (style === 'colonial' || style === 'victorian') {
    const count = Math.min(48, Math.round(2*w/.165))
    for (let i = 0; i < count; ++i) {
      const x = (i+.5-count/2)*w*2/count
      m.front(x,y-.158,z+.04,.074,.068,F.Paint,shade(cream,.95))
      m.quad([x-.037,y-.192,z],[x+.037,y-.192,z],[x+.037,y-.192,z+.04],[x-.037,y-.192,z+.04],
        F.Paint,shade(cream,.78))
    }
  } else {
    for (let i = 0; i < n; ++i) {
      const x = (i+.5-n/2)*w*2/n
      m.box(x,head+.055,line-.227,.08,.096,.324,timber,shade(post,.9))
    }
  }
}

function column(m: Joinery, x: number, outer: boolean) {
  const { style, head, line: z, floor: y, post, masonry, base, baseColor, stone, cream, pier, stained, h } = m.plan
  const size = outer ? pier : .236
  const plinth = masonry ? y + (style === 'craftsman' ? .746 : .908) : y
  const mat = stained ? F.Wood : F.Paint
  const round = style === 'colonial'
  const width = masonry ? Math.min(size*.81,style === 'prairie' ? .206 : .273) : .143
  if (m.g.level === (outer ? 0 : 1)) {
    if (masonry) m.shaft(x,z,y-.013,plinth,size,base,baseColor)
    if (round) m.tube([x,y-.014,z],[x,head,z],.12,F.Paint,cream,9,false,.097)
    else m.shaft(x,z,plinth-(masonry ? 0 : .013),head,width,mat,post,style === 'craftsman' ? .163 : width)
  }
  if (m.g.level === 1) {
    const foot = masonry ? size+.037 : round ? .292 : .206
    m.box(x,plinth+.043,z,foot,.092,foot,masonry ? F.Stone : mat,masonry ? stone : post)
    const capital = round ? .286 : .242
    m.box(x,head-.042,z,capital,.084,capital,mat,post)
  }
  if (m.g.level !== 2) return
  if (round) {
    // Torus and scotia at the foot, tapered neck below the abacus.
    for (const [bottom,top,r1,r2] of [
      [y+.07,y+.129,.143,.134], [y+.129,y+.163,.133,.12],
      [head-.156,head-.14,.107,.116], [head-.14,head-.111,.119,.123],
      [head-.111,head-.079,.123,.142],
    ]) m.tube([x,bottom,z],[x,top,z],r1,F.Paint,cream,12,false,r2)
  } else {
    const skirt = masonry ? width+.03 : .185
    m.box(x,plinth+.114,z,skirt,.061,skirt,mat,shade(post,.89))
    m.box(x,head-.102,z,.216,.042,.216,mat,shade(post,.84))
    if (masonry) {
      m.box(x,plinth-.031,z,size+.012,.047,size+.012,F.Stone,shade(stone,.79))
      m.box(x,plinth+.073,z,size+.05,.038,size+.05,F.Stone,shade(stone,1.05))
      m.box(x,y+.078,z,size+.014,.152,size+.014,F.Stone,shade(stone,.88))
    } else {
      m.box(x,y+.47,z,.167,.663,.167,mat,post)
      for (const y0 of [y+.808,head-.526,head-.462]) m.box(x,y0,z,.187,.043,.187,F.Paint,cream)
    }
  }
  if (!outer || round) return
  const side = Math.sign(x)
  // Mortised knee braces sit inside the beam, away from the walk opening.
  const free = Math.min(.5, Math.abs(x)-.742)
  if (style === 'craftsman' || style === 'prairie') {
    if (free > .235) m.beam([x,head-.435,z],[x-side*free,head+.025,z],.108,.105,mat,post)
    m.beam([x,head-.472,z],[x,head+.015,z-.47],.101,.105,mat,post)
    for (const y0 of [head-.231,head-.327]) {
      m.tube([x,y0,z+.066],[x,y0,z+(width*.33+.036)],.015,F.Metal,0x524637,6,true)
    }
  } else if (free > .288) {
    // Quarter-circle sawn fretwork with a turned pendant.
    const r = free-.063
    for (let j = 0; j < 6; ++j) {
      const curve = (t: number): [number,number,number] => [
        x-side*(free-r*Math.cos(t)),head-free+r*Math.sin(t)+.065,z,
      ]
      m.beam(curve(j*Math.PI/12),curve((j+1)*Math.PI/12),.066,.054,F.Paint,cream)
    }
    m.tube([x-side*free,head-.157,z],[x-side*free,head,z],.011,F.Paint,h.accent,7,false,.043)
  }
}

export function portico(m: Joinery) {
  const { canopy, axis, posts, postStep } = m.plan
  if (canopy === 'open') return
  if (m.g.level === 0) cover(m)
  else eaves(m)
  for (const s of sides) {
    for (let i = 0; i < posts; ++i) column(m,s*(axis-i*postStep),i===0)
  }
}
