import { DataTexture, FloatType, RGBAFormat } from 'three'
import { clamp } from '../../core/math'

export const samples = 64
export const slots = 16
const stride = [1.42, 2.42]
// Swing keys, from toe-off to heel strike. Each key gives ankle travel along
// the stride, rise off the pavement, and shoe pitch in radians.
const walk = [
  [-.398, .052, .32], [-.438, .102, .55], [-.403, .133, .65],
  [-.27, .127, .55], [-.077, .083, .30], [.124, .048, .04],
  [.302, .041, -.13], [.403, .027, -.2], [.398, .011, -.14],
]
const run = [
  [-.432, .082, .56], [-.562, .25, .96], [-.524, .38, 1.19],
  [-.343, .36, 1.08], [-.088, .268, .78], [.16, .19, .29],
  [.37, .119, -.02], [.437, .057, -.16], [.33, .008, -.1],
]
function swingKey(keys: number[][], t: number, channel: number) {
  const u = t * (keys.length - 1), i = Math.floor(u), f = u - i
  const a = keys[Math.max(i - 1, 0)][channel], b = keys[i][channel]
  const c = keys[Math.min(i + 1, 8)][channel], d = keys[Math.min(i + 2, 8)][channel]
  return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
}

// Every clip is authored on the same 1.76 m figure. The rigid sagittal
// transforms fit into one texel per joint (cos, sin, y and z translation).
export function poseAtlas() {
  const rows = 2 + samples * 2, data = new Float32Array(rows * slots * 4)
  for (let row = 0; row < rows; row++) {
    function bone(i: number, angle: number, pivot: number, y: number, z: number) {
      const c = Math.cos(angle), s = Math.sin(angle), at = (row * slots + i) * 4
      data[at] = c; data[at + 1] = s; data[at + 2] = y - c * pivot; data[at + 3] = z - s * pivot
    }
    const duck = row === 1, moving = row > 1, sprint = row >= 2 + samples
    const t = moving ? (row - 2) % samples / samples : 0
    const cycle = t * Math.PI * 2, swingArm = moving ? Math.cos(cycle - .14) : 0
    const hip = duck ? .665 : !moving ? .949 : sprint
      ? .848 - .051 * Math.cos(2 * (cycle - .98))
      : .876 + .061 * Math.sin(cycle) ** 2
    const lean = duck ? .64 : sprint ? .242 : moving ? .065 : .021
    const sy = hip + .49 * Math.cos(lean), sz = .49 * Math.sin(lean)
    bone(0, 0, .96, hip, 0)
    bone(1, lean, .96, hip, 0)
    bone(2, duck ? .94 : lean * .39, 1.54, hip + .58 * Math.cos(lean), .58 * Math.sin(lean))
    for (let k = 0; k < 2; k++) {
      const index = 3 + k * 5, p = (t + .5 * k) % 1
      const end = sprint ? .315 : .56, start = sprint ? .33 : .398
      let az = k ? -.043 : .043, ay = .09, pitch = 0
      if (moving && p < end) {
        az = start - p * stride[+sprint]
        const toe = clamp((p / end - .72) / .28, 0, 1) ** 2
        const heel = clamp(1 - p / end * 4, 0, 1) ** 2
        pitch = (sprint ? .56 : .32) * toe - (sprint ? .10 : .14) * heel
        ay += (sprint ? .082 : .052) * toe + (sprint ? .008 : .011) * heel
      } else if (moving) {
        const keys = sprint ? run : walk, u = (p - end) / (1 - end)
        az = swingKey(keys, u, 0); ay += swingKey(keys, u, 1); pitch = swingKey(keys, u, 2)
      }
      // Preserve segment lengths and keep the knee on the forward side of
      // the authored foot track. Never stretch a leg to reach a bad target.
      const span = Math.hypot(hip - ay, az)
      const thigh = -Math.atan2(az, hip - ay) -
        Math.acos(clamp((.45 ** 2 + span ** 2 - .42 ** 2) / (.9 * span), -1, 1))
      const ky = hip - .45 * Math.cos(thigh), kz = -.45 * Math.sin(thigh)
      const calf = Math.atan2(kz - az, ky - ay)
      bone(index, thigh, .96, hip, 0)
      bone(index + 1, calf, .51, ky, kz)
      bone(index + 2, pitch, .09, ay, az)
      const swing = swingArm * (k ? -1 : 1)
      const arm = duck ? -1.49 : sprint ? .393 + .79 * swing : .105 + .318 * swing
      const elbow = duck ? -3.65 : arm - (sprint ? 1.37 - .16 * swing : .285 - .098 * swing)
      bone(index + 3, arm, 1.45, sy, sz)
      bone(index + 4, elbow, 1.128, sy - .322 * Math.cos(arm), sz - .322 * Math.sin(arm))
    }
    const at = (row * slots + 13) * 4
    data[at] = moving ? Math.sin(cycle) * .016 : 0
    data[at + 1] = swingArm * (sprint ? .15 : .085)
    data[at + 2] = duck ? 1 : 0
  }
  const map = new DataTexture(data, slots, rows, RGBAFormat, FloatType)
  map.needsUpdate = true
  return map
}

// Interpolation is between adjacent phases during steady motion and between
// matched phases when easing into a run, stop or protective crouch.
export function clip(out: Float32Array, i: number, phase: number, speed: number, bend: number) {
  const frame = (phase - Math.floor(phase)) * samples, key = Math.floor(frame)
  const a = 2 + key
  if (bend > .02) {
    out[i] = speed > .47 ? a : 0; out[i + 1] = 1; out[i + 2] = bend
  } else if (speed < .92) {
    out[i] = 0; out[i + 1] = a; out[i + 2] = speed / .92
  } else if (speed > 1.65 && speed < 3.23) {
    out[i] = a; out[i + 1] = a + samples; out[i + 2] = (speed - 1.65) / 1.58
  } else {
    const base = speed >= 3.23 ? samples : 0
    out[i] = a + base; out[i + 1] = 2 + base + (key + 1) % samples
    out[i + 2] = frame - key
  }
}
