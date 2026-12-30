import type { Orbit } from './orbit'

interface Contact {
  x: number
  y: number
  startX: number
  startY: number
  time: number
  moved: boolean
}

/** No document handlers. Pointer capture is also released on mode changes. */
export function controls(canvas: HTMLCanvasElement, orbit: Orbit, pick: (lat: number, lon: number) => void) {
  const contacts = new Map<number, Contact>()
  let active = false, touchAction = ''
  const local = (e: MouseEvent) => {
    const rect = canvas.getBoundingClientRect()
    return {
      x: (e.clientX - rect.left) * orbit.width / Math.max(1, rect.width),
      y: (e.clientY - rect.top) * orbit.height / Math.max(1, rect.height),
    }
  }
  function down(e: PointerEvent) {
    if (orbit.travel > 0 || e.button !== 0 || contacts.size >= 2) return
    const { x, y } = local(e)
    orbit.stop()
    canvas.setPointerCapture(e.pointerId)
    for (const contact of contacts.values()) contact.moved = true
    contacts.set(e.pointerId, { x, y, startX: x, startY: y, time: e.timeStamp, moved: contacts.size > 0 })
  }
  function move(e: PointerEvent) {
    const c = contacts.get(e.pointerId)
    if (!c || orbit.travel > 0) return
    const { x, y } = local(e)
    const dx = x - c.x, dy = y - c.y
    if (!(dx || dy)) return
    if (!c.moved && Math.hypot(x - c.startX, y - c.startY) < 4) return
    c.moved = true
    const dt = (e.timeStamp - c.time) / 1000
    if (contacts.size === 1) {
      orbit.drag(x, y, dx, dy, dt)
    } else {
      for (const other of contacts.values()) {
        if (other === c) continue
        const before = Math.max(8, Math.hypot(c.x - other.x, c.y - other.y))
        const after = Math.max(8, Math.hypot(x - other.x, y - other.y))
        const cx = (x + other.x) * .5, cy = (y + other.y) * .5
        orbit.drag(cx, cy, dx * .5, dy * .5, dt)
        orbit.zoomBy(Math.log(after / before), cx, cy)
      }
    }
    c.x = x
    c.y = y
    c.time = e.timeStamp
  }
  function up(e: PointerEvent) {
    const c = contacts.get(e.pointerId)
    if (!c) return
    contacts.delete(e.pointerId)
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
    if (orbit.travel > 0) return
    if (e.type !== 'pointerup' || e.timeStamp - c.time > 90) orbit.stop()
    if (e.type !== 'pointerup' || c.moved) return
    const { x, y } = local(e)
    if (Math.hypot(c.startX - x, c.startY - y) >= 4) return
    const location = orbit.pick(x, y)
    if (location) pick(location.lat, location.lon)
  }
  function wheel(e: WheelEvent) {
    if (orbit.travel > 0) return
    e.preventDefault()
    const { x, y } = local(e)
    const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? orbit.height : 1
    orbit.zoomBy(Math.max(-.55, Math.min(.55, -e.deltaY * scale * .0019)), x, y)
  }
  function release() {
    for (const id of contacts.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    contacts.clear()
  }
  function setActive(value: boolean) {
    if (active === value) return
    active = value
    if (value) {
      touchAction = canvas.style.touchAction
      canvas.style.touchAction = 'none'
      canvas.addEventListener('pointerdown', down)
      canvas.addEventListener('pointermove', move)
      canvas.addEventListener('pointerup', up)
      canvas.addEventListener('pointercancel', up)
      canvas.addEventListener('lostpointercapture', up)
      canvas.addEventListener('wheel', wheel, { passive: false })
    } else {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('lostpointercapture', up)
      canvas.removeEventListener('wheel', wheel)
      if (canvas.style.touchAction === 'none') canvas.style.touchAction = touchAction
      orbit.stop(false)
      release()
    }
  }
  return { setActive, release, dragging: () => contacts.size > 0 }
}
