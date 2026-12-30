import { Finish as F, type Point } from '../homes/contract'
import type { Joinery } from './joinery'
import { shade, sides } from './plan'

function lantern(m: Joinery, side: number) {
  const { h, style, dark } = m.plan
  // Match the light centre used by the shared entrance shader.
  const x = .879 * side, y = h.foundation + 1.935
  const brass = h.seed % 3 ? 0x9e7540 : 0x77674e
  const metal = style === 'colonial' ? brass : dark
  const square = style === 'prairie' || style === 'craftsman'
  const r = square ? .095 : .086, z = .193, n = square ? 4 : 8
  if (m.g.level === 1) {
    m.box(x,y,.037,.112,.245,.074,F.Metal,metal)
    m.tube([x,y-.116,z],[x,y+.101,z],r*.83,F.Lamp,0xf3e6c6,n,false,r)
    return
  }
  m.tube([x,y+.045,.046],[x,y+.045,z],.024,F.Metal,metal,8)
  m.tube([x,y+.101,z],[x,y+.124,z],r+.028,F.Metal,metal,n,true)
  m.tube([x,y+.124,z],[x,y+.191,z],r+.026,F.Metal,metal,n,false,.017)
  m.tube([x,y+.18,z],[x,y+.214,z],.022,F.Shiny,brass,7,true,.011)
  m.tube([x,y-.132,z],[x,y-.113,z],r*.96,F.Metal,metal,n,true)
  m.tube([x,y-.176,z],[x,y-.132,z],.012,F.Metal,metal,n,false,r*.95)
  for (let k=0; k<4; ++k) {
    const a = k*Math.PI/2, dx = Math.cos(a)*r, dz = Math.sin(a)*r
    m.tube([x+dx*.83,y-.121,z+dz*.83],[x+dx,y+.112,z+dz],.0075,F.Metal,metal,5)
  }
  if (square) m.tube([x,y+.04,z],[x,y+.055,z],r*.99,F.Metal,metal,n)
  for (const offset of [-.095,.095]) m.tube([x,y+offset,.07],[x,y+offset,.081],.007,F.Shiny,brass,5,true)
}

function wallBox(m: Joinery, s: number) {
  const { h, dark } = m.plan
  // Mounted opposite the house number, leaving the shell's doorbell clear.
  const x = s*.969, y = h.foundation + 1.184
  const body = h.seed & 1 ? dark : h.accent
  m.box(x,y,.073,.324,.256,.146,F.Metal,body)
  m.box(x,y+.091,.151,.269,.032,.013,F.Rubber,0x1b1917)
  m.beam([x,y+.158,.014],[x,y+.128,.174],.352,.024,F.Flashing,shade(body,1.21),true)
  m.box(x,y+.113,.174,.355,.028,.012,F.Metal,body)
  m.box(x,y+.003,.15,.132,.051,.01,F.Shiny,0xad8a57)
  m.front(x,y+.003,.156,.104,.029,F.Paint,0xefe1b8)
  for (const dir of sides) {
    const a: Point = [x+.111*dir,y-.105,.067]
    const b: Point = [a[0],y-.204,.086]
    m.tube(a,b,.008,F.Metal,body,6)
    m.tube(b,[a[0],b[1]+.014,.151],.008,F.Metal,body,6)
    m.tube([a[0],b[1]+.014,.151],[a[0],b[1]+.047,.157],.008,F.Metal,body,6)
  }
}

// Outlines are authored in a four by six signwriter's grid.
const welcome = [
  ['0016233640'], ['40000646','0323'], ['000646'], ['40000646'],
  ['0006464000'], ['0600234046'], ['40000646','0323'],
]
function mat(m: Joinery) {
  const { h, depth, floor } = m.plan
  if (depth < .752 || (h.seed & 15) === 7) return
  const z = .408, y = floor+.016, rubber = 0x302924
  const coir = [0xb08959,0xad8150,0x977655,0xbe9460][h.seed & 3]
  m.box(0,y-.009,z,.827,.018,.528,F.Rubber,rubber)
  m.top(0,y+.0018,z,.791,.49,F.Wood,coir)
  if (h.seed % 5 === 2) {
    for (let k = 0; k < 7; ++k) {
      m.top(0,y+.003,z+.061*(k-3),.771,.037,F.Paint,k % 2 ? h.accent : h.trim)
    }
    return
  }
  for (const s of sides) {
    m.top(0,y+.003,z+s*.2,.708,.015,F.Rubber,rubber)
    m.top(.347*s,y+.003,z,.014,.387,F.Rubber,rubber)
  }
  if (h.seed % 5 === 4) return
  for (let i = 0; i < welcome.length; ++i) for (const stroke of welcome[i]) {
    const x0 = (i-3)*.089 - .028
    for (let k = 2; k < stroke.length; k+=2) {
      const a = x0+.014*Number(stroke[k-2]), b = z-.051+.017*Number(stroke[k-1])
      const x = x0+.014*Number(stroke[k]), p = z-.051+.017*Number(stroke[k+1])
      const dx = x-a, dz = p-b, len = Math.hypot(dx,dz)
      const u = .0055*dz/len, v = -.0055*dx/len, y0 = y+.004
      m.quad([a-u,y0,b-v],[x-u,y0,p-v],[x+u,y0,p+v],[a+u,y0,b+v],F.Rubber,rubber)
    }
  }
}

export function entry(m: Joinery) {
  if (m.g.level === 0) return
  const { h, depth, half } = m.plan
  const lock = h.doorX > 0 ? -1 : 1
  lantern(m,lock)
  if (h.seed%3 === 0) lantern(m,-lock)
  if (m.g.level === 2) {
    mat(m)
    if (h.seed%4 === 2 && depth > .85 && half > 1.58) wallBox(m,-lock)
  }
}
