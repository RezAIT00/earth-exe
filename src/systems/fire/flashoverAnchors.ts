import { Mesh, Vector3, type BufferGeometry, type Group } from 'three'
import { clamp, rng } from '../../core/math'
import type { Building, Section } from '../../core/types'
import { moduleSize, panelFor, ring, styleKey } from '../facades/geometry'
import { bayCount, measured } from '../facades/layout'
import { coreTriangles, distantTriangles, Finish } from '../facades/wreckGeometry'

/** Each anchor is in the rest-world space used by the section transform. */
export class Vent {
  readonly point = new Vector3()
  readonly direction = new Vector3()
  threshold = 0
  age = 0
  depth = 0
  energy = 0
  span = 0
  height = 0
  constructor(readonly origin: Vector3, readonly normal: Vector3, readonly width: number,
              readonly seed: number, readonly onset: number, readonly jet: number) {}
}

// Mirror the red channel of fRandom3 and the damage threshold in fShards.
// The cladding shader gets a packed snorm16 normal and a float32 style key.
function paneThreshold(col: number, row: number, key: number, nx: number, nz: number) {
  const f = Math.fround
  const fract = (x: number) => x - Math.floor(x)
  const packed = (n: number) => f(Math.round(32767*n)/32767)
  const u = f(col + f(61*key))
  const v = f(row + f(f(packed(nx)*f(31.84)) + f(packed(nz)*f(14.27))))
  const x = fract(f(u*f(.1031))), y = fract(f(v*f(.103))), z = fract(f(u*f(.0973)))
  const d = f(f(f(x*f(y+f(33.33)))+f(y*f(x+f(33.33))))+f(z*f(z+f(33.33))))
  return .83*fract(f(f(f(x+d)+f(y+d))*f(z+d)))+.09
}

export function wallVents(b: Building, s: Section, contact: Vector3 | undefined, exposed: boolean) {
  const ringPoints = ring(s.plan ?? b.outline)
  const random = rng(b.seed ^ Math.imul(s.id+1,0x8fc374d))
  const packed = panelFor(b), layer = packed>=128 ? 1 : Math.floor(packed/16)
  const [xs,ys] = measured[layer], key = styleKey(b)%1
  const {level,levels} = moduleSize(b), base = b.sections[0].y0
  const first = Math.max(0,Math.floor((s.y0-base)/level))
  const last = Math.min(levels,Math.ceil((s.y1-base)/level))
  const wreck = s.phase !== 'intact' && s.integrity<=.23
  const vents: Vent[] = []
  for (let i=0; i<ringPoints.length; i++) {
    const a = ringPoints[i], end = ringPoints[(i+1)%ringPoints.length]
    const dx = end[0]-a[0], dz = end[1]-a[1], length = Math.hypot(dx,dz)
    if (length<1.25) continue
    const tx = dx/length, tz = dz/length
    const cols = bayCount(length,packed), bay = length/cols
    const u = contact ? clamp((contact.x-a[0])*tx+(contact.z-a[1])*tz,0,length) : random()*length
    const y = contact?.y ?? s.y0+(.2+.65*random())*(s.y1-s.y0)
    const col = Math.min(cols-1,Math.floor(u/bay)), row = clamp(Math.floor((y-base)/level),first,last-1)
    const bias = contact ? Math.min(.33,Math.hypot(a[0]+tx*u-contact.x,a[1]+tz*u-contact.z)*.014) : .09
    const normal = new Vector3(tz,0,-tx)
    const point = (along: number, h: number) => new Vector3(a[0]+tx*along,h,a[1]+tz*along)
    // Cluster the vents into rooms near the strike. Avoid iterating through
    // every bay of a long survey wall or every storey of a large section.
    if (!wreck) {
      for (let r=Math.max(first,row-1); r<=Math.min(last-1,row+2); r++) {
        const glass = ys[r%ys.length]
        const low = Math.max(s.y0,base+(r+glass.start)*level)
        const high = Math.min(s.y1,base+(r+glass.end)*level)
        if (high-low<.62) continue
        for (let c=Math.max(0,col-3); c<=Math.min(cols-1,col+3); c++) {
          const seed = random(), pane = xs[c%xs.length]
          const distance = Math.abs(c-col)+1.35*Math.abs(r-row)
          const onset = .145+bias+.064*distance+seed*seed*.37
          if (onset>.82 || (distance>1 && seed>.52)) continue
          const center = point((c+pane.center)*bay,low+(high-low)*(.49+.24*seed))
          const threshold = paneThreshold(c,r,key,tz,-tx)
          const vent = new Vent(center,normal,clamp(pane.size*bay,.67,2.55),seed,onset,1)
          vent.threshold = threshold
          vents.push(vent)
        }
      }
    }
    if ((exposed || wreck) && length>2.6) {
      const width = Math.min(3.55,length*.46)
      const lip = clamp(u+(random()-.5)*5,width*.5,length-width*.5)
      const top = s.index===b.sections.length-1
      const origin = point(lip,s.y1-(top && !wreck ? .32 : .67))
      vents.push(new Vent(origin,normal,width,random(),(wreck ? .14 : .24)+bias+.27*random(),.51))
      if (wreck) vents.push(new Vent(point(length*(.19+.62*random()),s.y0+.73),normal,
        width*.82,random(),.18+.25*random(),.76))
    }
  }
  return vents
}

export interface Slabs { geometry: BufferGeometry; start: number; end: number; triangles: number }

// Inspect only the resident prefixes of the two wreck pools. The pooled
// vertices remain in rest space. Read them once on assignment, before the
// owner can move to another slot. No readback or re-triangulation is needed.
export function residentSlabs(root: Group, out: Map<number, Slabs>) {
  out.clear()
  for (const mesh of root.children) {
    if (!(mesh instanceof Mesh) || !mesh.visible) continue
    const triangles = mesh.name==='Fractured floor plates' ? coreTriangles :
      mesh.name==='Distant fractures' ? distantTriangles : 0
    if (!triangles) continue
    const geometry: BufferGeometry = mesh.geometry, tags = geometry.getAttribute('rTag')
    if (!tags) continue
    const count = Math.min(geometry.drawRange.count,tags.count)
    for (let i=0; i<count; i+=triangles*3) {
      out.set(tags.getX(i)>>>8,{geometry,start:i,end:Math.min(i+triangles*3,count),triangles})
    }
  }
}

export function tornVents(b: Building, s: Section, slabs: Slabs, hit?: Vector3) {
  const p = slabs.geometry.getAttribute('position'), tag = slabs.geometry.getAttribute('rTag')
  const random = rng(b.seed ^ Math.imul(s.id+1,53879))
  const vents: Vent[] = []
  for (let i=slabs.start; i+5<slabs.end; i+=3) {
    const code = tag.getX(i)
    if ((code>>>8)!==s.id || ((code>>>4)&15)!==Finish.edge) continue
    // Slab edge quads run lower[i], upper[i], upper[i+1], ... . The
    // vertical pair distinguishes them from columns with the same finish.
    if (p.getX(i)!==p.getX(i+1) || p.getZ(i)!==p.getZ(i+1) || p.getY(i)>=p.getY(i+1)) continue
    const a = new Vector3().fromBufferAttribute(p,i+1)
    const edge = new Vector3().fromBufferAttribute(p,i+2).sub(a)
    i+=3
    const length = Math.hypot(edge.x,edge.z)
    if (length<.94) continue
    const seed = random(), t = .21+random()*.58
    const anchor = a.addScaledVector(edge,t)
    const proximity = hit ? Math.min(1,hit.distanceTo(anchor)/27) : .65
    const onset = .095+.175*proximity+.76*seed*seed
    if (onset>.77) continue
    const width = Math.min(length*.86,2.3+2.7*random())
    const normal = new Vector3(edge.z/length,0,-edge.x/length)
    vents.push(new Vent(anchor,normal,width,random(),onset,.27+.43*random()))
  }
  return vents
}
