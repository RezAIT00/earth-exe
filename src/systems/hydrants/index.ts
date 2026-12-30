import type { Context, System } from '../../core/types'
import type { Site } from '../streets/layout'
import { Main } from './flow'
import { rendering } from './render'

// Install after streets. The street system keeps ownership of the loose
// fixture. These effects only follow the original underground connection.
export default function create(ctx:Context):System {
  if(ctx.city.map.id!=='evanston') return {dispose() {}}
  const mains:Main[]=[], active:Main[]=[]
  function bind() {
    const sites=ctx.root.getObjectByName('streets')?.userData.sites as Site[] | undefined
    if (sites) for(const s of sites) if(s.kind==='hydrant') mains.push(new Main(s))
  }
  bind()
  const display=rendering(ctx)
  return {
    onEvent(e) {
      if (e.kind==='ui' && e.action==='reset') {
        for(const m of mains) { m.damage=0; m.start=Infinity }
        active.length=0
        display.clear()
        return
      }
      if (e.kind!=='hit') return
      const h=e.hit
      if (!(h.energy>0 && h.radius>0 && Number.isFinite(h.x+h.y+h.z+h.energy+h.radius))) return
      if (!mains.length) bind()
      for(const m of mains) {
        if (Math.abs(m.site.x-h.x)>=h.radius || Math.abs(m.site.z-h.z)>=h.radius) continue
        if (m.strike(h,ctx.frame.time)) active.push(m)
      }
    },
    update(frame) {
      if (active.length) display.update(frame,active)
    },
    dispose() {
      active.length=mains.length=0
      display.dispose()
    },
  }
}
