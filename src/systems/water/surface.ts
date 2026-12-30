import { clamp, lerp, saturate } from '../../core/math'
import type { Disaster } from '../../core/types'

export const SEA = -1.8
// Amplitude (m), horizontal wave vector (rad/m), angular frequency (rad/s).
// A different fetch on the last two components breaks up the prevailing swell.
export const swell = [
  [.116, .155, -.081, 1.31],
  [.071, .092, .247, 1.61],
  [.048, .428, -.163, 2.12],
  [.027, -.181, -.677, 2.62]
] as const

export function seaLevel(x:number, z:number, t:number) {
  let y = SEA
  for (let i = 0; i < swell.length; i++) {
    const w = swell[i]
    y += w[0] * Math.sin(w[1] * x + w[2] * z - w[3] * t)
  }
  return y
}

// A cross section in metres, from the tailwater across the pitching lip to the
// aerated bore. The third component is entrained air, used for surface foam.
// The turn back on itself is intentional. The physics surface follows the top
// of the barrel, while the mesh also includes its concave inner wall.
export const profile = [
  [-815,-1,0], [-745,.12,.01], [-690,.6,.05], [-630,1.15,.08],
  [-570,1.74,.1], [-515,2.35,.12], [-455,3.3,.15], [-395,4.2,.16],
  [-345,5.5,.18], [-300,6.6,.2], [-260,7.6,.21], [-225,8.5,.24],
  [-192,10.5,.26], [-164,12,.29], [-140,14,.3], [-119,17,.24],
  [-101,20,.18], [-86,24,.11], [-73,29,.09], [-61,35,.06],
  [-50,42,.08], [-40,50,.11], [-31,59,.14], [-24,65,.17],
  [-17,70,.23], [-10,74,.32], [-4,76.5,.48], [2,78,.68],
  [7,78.3,.84], [12,77.6,.95], [16,76,.99], [19,73.5,1],
  [21,70,1], [21.6,66,1], [21.1,61,.97], [19.8,55,.94],
  [17.5,50,.89], [16,54,.8], [15,59,.69], [13,62,.55],
  [10,63.7,.45], [6,64,.32], [2,62.5,.2], [-1,59.5,.13],
  [-3,55,.09], [-4,49,.06], [-4,42,.05], [-2,35,.08],
  [1,28,.14], [6,22,.28], [12,18,.53], [18,16,.84],
  [23,16.4,.99], [29,17,.96], [35,15.7,.88], [42,12,.74],
  [50,8,.67], [60,5,.54], [72,2.8,.38], [87,1.1,.19],
  [102,.18,.03], [114,-1,0]
] as const

function smooth(t:number) {
  t = saturate(t)
  return t*t*(3-2*t)
}

export const phase = (seed:number) => (seed & 65535) * (Math.PI / 32768)

export function waveLevel(w:Disaster, x:number, z:number) {
  const across = (z-w.z)*w.dx - (x-w.x)*w.dz
  const q = across / w.radius
  if (Math.abs(q) >= 1 || w.age >= w.duration) return 0
  const along = (x-w.x)*w.dx + (z-w.z)*w.dz
  const width = .78+.22*w.strength
  // Bound the signed lateral bend before evaluating the two harmonics.
  if (along>profile[profile.length-1][0]*width+8.4 || along<profile[0][0]*width-36.4) return 0
  const t = w.age, p = phase(w.seed)
  const bend = -28*q*q + 6*Math.sin(.026*across + .93*t + p)
    + 2.4*Math.sin(.078*across - 1.7*t + p)
  const s = (along - bend) / width
  if (s < profile[0][0] || s > profile[profile.length-1][0]) return 0
  const gain = (.38+.62*w.strength) * (1-smooth((Math.abs(q)-.68)/.32))
    * smooth((w.duration-t)/2.3) * smooth((t+Math.min(s,0)/95)/1.35)
  const crossChop = 1 + .087*Math.sin(.021*across+.84*t+p)
    + .058*Math.sin(.048*across + 1.6*t + p) + .035*Math.sin(.149*across - 2.14*t + p)
  for (let i = 1; i < profile.length; i++) {
    const [end, h] = profile[i]
    if (s > end) continue
    const [start, h0] = profile[i-1]
    const y = lerp(h0,h,(s-start)/(end-start))
    return Math.max(0, y*gain*(crossChop+.041*Math.sin(.095*s+.12*across-3.1*t)))
  }
  return 0
}

export interface Impact {
  x:number; z:number; start:number; size:number; duration:number; seed:number
}

// Scale the clock as sqrt(length) so a car splash falls sooner than a meteor's.
export function impactDuration(size:number) {
  return clamp(.69*Math.sqrt(size), 1.15, 9)
}

// This is the load-bearing part of an impact. The crown and droplets above it
// are ballistic ejecta and must not lift swimmers or boats.
export function rippleLevel(r:Impact, x:number, z:number, time:number) {
  const t = (time-r.start)/r.duration
  if (t <= 0 || t >= 1) return 0
  const dx=x-r.x, dz=z-r.z, radius=.24+3.3*t
  const distance2 = dx*dx+dz*dz
  const limit = (radius+.24)*r.size
  if (distance2>=limit*limit) return 0
  const u = Math.sqrt(distance2)/r.size - radius
  if (u <= -1.02 || u >= .24) return 0
  return r.size * .088 * smooth(t/.06) * (1-t)**2 *
    smooth((u+1.02)/.31) * smooth((.24-u)/.24) *
    (.5+.5*Math.cos(15*u)) * Math.exp(1.8*Math.min(0,u))
}
