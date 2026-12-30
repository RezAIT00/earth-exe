import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { regionFor } from './regions'

const { DEG2RAD, RAD2DEG, clamp, lerp, smoothstep } = MathUtils
export const wrap = (lon: number) => lon - 360 * Math.floor((lon + 180) / 360)
export interface Location { lat: number; lon: number }

// +Y north pole, +Z Greenwich, +X 90° E. The shader uses the inverse
// transform and samples the NASA equirectangular maps with north at V=1.
export function radial(out: Vector3, lat: number, lon: number) {
  const phi = lat * DEG2RAD, lambda = lon * DEG2RAD
  return out.set(Math.sin(lambda) * Math.cos(phi), Math.sin(phi), Math.cos(lambda) * Math.cos(phi))
}

/** A north-up orbit. Distances are in Earth radii, screen coordinates in CSS pixels. */
export class Orbit {
  readonly camera = new PerspectiveCamera(33, 1, .001, 32)
  readonly sun = new Vector3()
  readonly east = new Vector3()
  readonly north = new Vector3()
  readonly normal = new Vector3()
  readonly span = new Vector3()
  private point = new Vector3()
  private ray = new Vector3()
  width = 1
  height = 1
  lat = 40.7095
  lon = -74.0113
  private target: Location | null = null
  private zoom = 0
  private zoomGoal = 0
  private zoomAnchor?: { x: number; y: number; point: Location }
  private latSpeed = 0
  private lonSpeed = 0
  travel = 0
  distance = 1

  focus(lat: number, lon: number, instant = false) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
    this.stop()
    this.target = { lat: clamp(lat, -90, 90), lon: wrap(lon) }
    if (instant) {
      this.lat = this.target.lat
      this.lon = this.target.lon
      this.target = null
      this.updateCamera()
    }
  }

  stop(cancelFocus = true) {
    this.latSpeed = this.lonSpeed = 0
    this.zoomAnchor = undefined
    this.zoomGoal = this.zoom
    if (cancelFocus) this.target = null
  }

  zoomToCity(t: number) {
    this.travel = clamp(t, 0, 1)
    if (this.travel > 0) {
      this.latSpeed = this.lonSpeed = 0
      this.zoomGoal = this.zoom
      this.zoomAnchor = undefined
      if (this.target && this.travel >= .65) this.focus(this.target.lat, this.target.lon, true)
    }
    this.updateCamera()
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.updateCamera()
  }

  private updateCamera() {
    const cam = this.camera
    // A constant apparent diameter on the short side, including portrait.
    const aspect = this.width / this.height
    const overview = 16 * DEG2RAD
    const radius = .437
    const start = Math.hypot(1, .5 / (radius * Math.tan(overview))) - 1
    const dive = smoothstep(this.travel, 0, 1)
    const pitch = 68 * DEG2RAD * smoothstep(this.travel, .26, 1)
    const destination = this.target ?? this
    const end = regionFor(destination.lat, destination.lon) ? .079 : .27
    this.distance = Math.exp(lerp(Math.log(start) - this.zoom, Math.log(end), dive))
    const tanHalf = lerp(Math.tan(overview) / Math.max(.28, Math.min(1, aspect)), Math.tan(22 * DEG2RAD), dive)
    this.span.set(tanHalf * aspect, tanHalf, -1)
    cam.aspect = aspect
    cam.fov = 2 * Math.atan(tanHalf) * RAD2DEG
    cam.updateProjectionMatrix()

    radial(this.normal, this.lat, this.lon)
    radial(this.east, 0, this.lon + 90)
    this.north.crossVectors(this.normal, this.east)
    cam.position.copy(this.normal).multiplyScalar(1 + this.distance * Math.cos(pitch))
      .addScaledVector(this.north, -this.distance * Math.sin(pitch))
    cam.up.copy(this.north).multiplyScalar(Math.cos(pitch)).addScaledVector(this.normal, Math.sin(pitch))
    cam.lookAt(this.normal)
    cam.updateMatrixWorld()
    // Keep a late-afternoon key as the user rotates the selection into view.
    this.sun.copy(this.east).multiplyScalar(-.89).addScaledVector(this.north, .34)
      .addScaledVector(this.normal, .29 + .15 * dive).normalize()
  }

  project(lat: number, lon: number) {
    const p = radial(this.point, lat, lon)
    // The tangent plane at p separates the facing hemisphere from occluded points.
    const facing = p.dot(this.camera.position) > 1
    p.project(this.camera)
    return {
      x: (p.x + 1) * .5 * this.width,
      y: (1 - p.y) * .5 * this.height,
      visible: facing && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && Math.abs(p.z) <= 1,
    }
  }

  private intersection(x: number, y: number) {
    const origin = this.camera.position
    const dir = this.ray.set((2 * x / this.width - 1) * this.span.x,
      (1 - 2 * y / this.height) * this.span.y, -1).applyQuaternion(this.camera.quaternion).normalize()
    const foot = -origin.dot(dir)
    const disc = foot * foot - origin.lengthSq() + 1
    if (disc < 0 || foot <= 0) return null
    return this.point.copy(origin).addScaledVector(dir, foot - Math.sqrt(disc))
  }

  pick(x: number, y: number): Location | null {
    const p = this.intersection(x, y)
    return p && { lat: Math.asin(clamp(p.y, -1, 1)) * RAD2DEG, lon: Math.atan2(p.x, p.z) * RAD2DEG }
  }

  // Solve the inverse north-up orbit for a grabbed point. In the local frame
  // its world Y is north*cos(latitude) + radial*sin(latitude). Near either
  // pole there may be two valid solutions. Choose the nearest continuation.
  private anchor(point: Location, x: number, y: number) {
    const p = this.intersection(x, y)
    if (!p) return false
    const east = p.dot(this.east), north = p.dot(this.north), up = p.dot(this.normal)
    const sin = Math.sin(point.lat * DEG2RAD) / Math.max(1e-7, Math.hypot(north, up))
    if (Math.abs(sin) > 1) return false
    const angle = Math.asin(sin) * RAD2DEG
    const shift = Math.atan2(north, up) * RAD2DEG
    const a = wrap(angle - shift), b = wrap(180 - angle - shift)
    const lat = Math.abs(a - this.lat) < Math.abs(b - this.lat) ? a : b
    if (Math.abs(lat) > 89.98) return false
    const depth = up * Math.cos(lat * DEG2RAD) - north * Math.sin(lat * DEG2RAD)
    const lon = wrap(point.lon - Math.atan2(east, depth) * RAD2DEG)
    if (Math.abs(wrap(lon - this.lon)) > 45) return false
    this.lat = lat
    this.lon = lon
    return true
  }

  drag(x: number, y: number, dx: number, dy: number, dt: number) {
    const point = this.pick(x - dx, y - dy)
    const lat = this.lat, lon = this.lon
    if (!point || !this.anchor(point, x, y)) {
      const scale = 2 * this.distance * this.span.y * RAD2DEG / this.height
      this.lat = clamp(lat + scale * dy, -89.98, 89.98)
      this.lon = wrap(lon - scale * dx / Math.max(.25, Math.cos(lat * DEG2RAD)))
    }
    dt = Math.max(1 / 180, dt)
    const blend = 1 - Math.exp(-dt * 28)
    this.latSpeed = lerp(this.latSpeed, clamp((this.lat - lat) / dt, -110, 110), blend)
    this.lonSpeed = lerp(this.lonSpeed, clamp(wrap(this.lon - lon) / dt, -165, 165), blend)
    this.updateCamera()
  }

  zoomBy(amount: number, x: number, y: number) {
    this.target = null
    this.latSpeed = this.lonSpeed = 0
    this.zoomGoal = clamp(this.zoomGoal + amount, -.35, 2.23)
    const point = this.pick(x, y)
    this.zoomAnchor = point ? { x, y, point } : undefined
  }

  advance(dt: number, dragging: boolean) {
    if (this.target) {
      const alpha = 1 - Math.exp(-dt * (7 + 32 * this.travel))
      const dLon = wrap(this.target.lon - this.lon)
      const dLat = this.target.lat - this.lat
      this.lat += alpha * dLat
      this.lon = wrap(this.lon + alpha * dLon)
      if (Math.abs(dLon) + Math.abs(dLat) < .0001) this.focus(this.target.lat, this.target.lon, true)
    } else if (!dragging && (this.lonSpeed || this.latSpeed)) {
      const drag = Math.exp(-dt * 4.9)
      const travel = (1 - drag) / 4.9
      this.lon = wrap(this.lon + this.lonSpeed * travel)
      this.lat = clamp(this.lat + this.latSpeed * travel, -89.98, 89.98)
      this.lonSpeed *= drag
      this.latSpeed *= drag
      if (Math.abs(this.lonSpeed) + Math.abs(this.latSpeed) < .005) this.latSpeed = this.lonSpeed = 0
    }
    if (this.zoom !== this.zoomGoal) {
      this.zoom = lerp(this.zoom, this.zoomGoal, 1 - Math.exp(-dt * 15))
      if (Math.abs(this.zoomGoal - this.zoom) < .00001) this.zoom = this.zoomGoal
      this.updateCamera()
      const a = this.zoomAnchor
      if (a && !this.anchor(a.point, a.x, a.y)) this.zoomAnchor = undefined
    }
    this.updateCamera()
  }
}
