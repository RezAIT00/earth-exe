import { contains, signedArea } from '../../../core/city'
import { clamp, rng } from '../../../core/math'
import type { PropBody } from '../../../core/props'
import type { Context, Disaster, Section } from '../../../core/types'

// Tick, fraction of the director's radius, heat, signed distance along
// the two advancing fronts in metres (at nominal strength).
const steps = [
  [  5, .045, .026,  0   ],
  [ 28, .074, .046,  .39 ],
  [ 61, .096, .061, -.52 ],
  [104, .120, .081,  1.01],
  [155, .150, .096, -1.26],
  [213, .177, .077,  1.86],
  [283, .200, .057, -2.14],
  [364, .190, .036,  2.77],
] as const

export interface Contact {
  x:number; y:number; z:number; tick:number; seed:number
  radius:number; energy:number
  left:number; right:number
}

export interface Trail {
  kind:'wall'|'roof'|'car'|'ground'
  // Outward normal on walls, lengthwise axis on other surfaces.
  nx:number; nz:number
  section?:Section
  vehicle?:PropBody
  sites:Contact[]
}

function shell(ctx:Context, d:Disaster) {
  if (d.y<=0) return
  for (const b of ctx.city.nearby(d.ox,d.oz,.12)) {
    for (const s of b.sections) {
      if (s.phase!=='intact' || d.y<s.y0-.001 || d.y>s.y1+.001) continue
      const plan=s.plan??b.outline
      if (Math.abs(d.y-s.y1)<.001 && contains(d.ox,d.oz,plan)) {
        const above=b.sections[s.index+1]
        if (above?.phase!=='intact'||!contains(d.ox,d.oz,above.plan??b.outline)) return {section:s,plan}
      }
      // A prism pick lies exactly on a survey edge. An inside/outside
      // query alone can miss half the faces, including all east walls.
      for (let i=0,j=plan.length-1;i<plan.length;j=i++) {
        const a=plan[j], ex=plan[i][0]-a[0], ez=plan[i][1]-a[1]
        const length=Math.hypot(ex,ez)
        if (length<.01) continue
        const u=d.ox-a[0], v=d.oz-a[1], t=(u*ex+v*ez)/length
        if (t<-.001 || t>length+.001 || Math.abs(u*ez-v*ex)>.003*length) continue
        const sign=signedArea(plan)<0 ? -1 : 1
        return {section:s,plan,wall:{nx:sign*ez/length,nz:-sign*ex/length,
          left:sign>0 ? length-t : t,right:sign>0 ? t : length-t}}
      }
    }
  }
}

// Parked traffic contributes oriented collision boxes to PropGrid. Reject
// bollards, benches, trees etc. A ground-plane pick may be inside a car.
function parked(ctx:Context, d:Disaster) {
  if (!ctx.props || d.y>2.1) return
  for (const p of ctx.props.at(d.ox,d.oz)) {
    if (p.bottom!==0 || p.top<1.3 || p.top>2 || !p.present() || !contains(d.ox,d.oz,p.outline)) continue
    const [a,b,c]=p.outline
    const w=Math.hypot(b[0]-a[0],b[1]-a[1]), l=Math.hypot(c[0]-b[0],c[1]-b[1])
    if (w<1.6 || w>2.3 || l<3.7 || l>5.6) continue
    return {body:p,nx:(c[0]-b[0])/l,nz:(c[1]-b[1])/l,w,l}
  }
}

// The two consumers share immutable surface coordinates, even if the first
// strike dislodges its support before the next displayed frame.
const trails=new WeakMap<Disaster,Trail>()
export function trail(ctx:Context,d:Disaster):Trail {
  const known=trails.get(d)
  if (known) return known
  const face=shell(ctx,d), wall=face?.wall, car=face ? undefined : parked(ctx,d)
  const random=rng(d.seed^0x5e2ab381)
  const heading=Math.atan2(d.dx,d.dz)+(.42+random()*1.12)*(random()<.5 ? 1 : -1)
  const nx=wall?.nx??car?.nx??Math.sin(heading), nz=wall?.nz??car?.nz??Math.cos(heading)
  const sites:Contact[]=[]
  const scale=Math.sqrt(d.radius/19)
  for (const [tick,radius,energy,spread] of steps) {
    const run=spread*scale*(.94+.12*random())
    const across=(random()-.5)*Math.min(1.12,Math.abs(run)*.78)
    let x=d.ox, y=d.y, z=d.oz, left=8, right=8
    if (wall) {
      // Compress the front when it approaches a corner. Never turn onto
      // a second face or detonate on the opposite side of a narrow lot.
      const bound=run>0 ? wall.right : wall.left
      const along=run*Math.min(1,Math.max(0,bound)/(3.01*scale))
      x+=nz*along; z-=nx*along
      left=wall.left+along; right=wall.right-along
      if (run && Math.abs(along)<.055) continue
    } else if (car) {
      const {body,w,l}=car
      const u=d.ox-body.x, v=d.oz-body.z
      const a=u*nx+v*nz, b=u*nz-v*nx
      const end=run>0 ? l*.45-a : l*.45+a
      const along=a+run*Math.min(.81,Math.max(0,end)/(3.01*scale))
      const side=clamp(b*(1-.23*Math.abs(spread))+across,-w*.44,w*.44)
      if (run) { x=body.x+nx*along+nz*side; z=body.z+nz*along-nx*side }
      // Follow the roof, glass slopes and hood instead of hovering over
      // both bumpers at full cabin height.
      const roof=clamp((.355-Math.abs(along/l+.045))/.205,0,1)
      y=body.top*(.57+.419*roof-.095*(side/w)**2)+.032
    } else {
      const dx=nx*run+nz*across, dz=nz*run-nx*across
      let t=1
      if (face) {
        while (t>.1 && !contains(x+t*dx,z+t*dz,face.plan)) t*=.67
        if (t<=.1) continue
      }
      x+=dx*t; z+=dz*t
    }
    if (sites.some(p=>(p.x-x)**2+(p.z-z)**2<.04**2)) continue
    sites.push({x,y,z,tick,left,right,radius:radius*d.radius,energy:energy*d.strength,
      seed:(d.seed^Math.imul(tick,0x9e3779b1))>>>0})
  }
  const path:Trail={kind:wall ? 'wall' : face ? 'roof' : car ? 'car' : 'ground',
    section:face?.section,vehicle:car?.body,nx,nz,sites}
  trails.set(d,path)
  return path
}

export function supported(path:Trail) {
  return (!path.section || path.section.phase==='intact') && (!path.vehicle || path.vehicle.present())
}

// A quake or crater may change the support while combustion is advancing.
// Both the fixed step and the renderer follow its current elevation.
export function elevation(ctx:Context,path:Trail,p:Contact,grade=p.y) {
  if (path.kind!=='ground') return p.y
  return ctx.groundDamage?.(p.x,p.z)??ctx.walkSurface?.(p.x,p.z)??ctx.soilHeight?.(p.x,p.z)??grade
}

export function pulse(ctx:Context,d:Disaster,tick:number):void {
  const path=trail(ctx,d)
  for (const p of path.sites) {
    if (p.tick!==tick) continue
    if (!supported(path)) return
    const {x,z,radius,energy,seed}=p
    ctx.hit({type:d.type,x,y:elevation(ctx,path,p),z,radius,energy,seed,dx:d.dx,dz:d.dz})
    return
  }
}
