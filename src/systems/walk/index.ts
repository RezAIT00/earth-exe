import RBush, { type BBox } from 'rbush'
import { Matrix4, Triangle, Vector3 } from 'three'
import { bounds, contains, containsArea, signedArea } from '../../core/city'
import { clamp, saturate } from '../../core/math'
import type { Building, City, Context, Frame, Section, System, XZ } from '../../core/types'

/**
 * Street mode integration
 *
 * - Call enter with a world XZ position and optional world XZ look target.
 *   Roof and sea picks search nearby sidewalks first. Teleport preserves aim.
 * - Run step after fracture on each fixed tick. Call update before picking or
 *   rendering even while time is paused, since pointer look runs in real time.
 *   Camera position is the eye, 1.67 m above the feet when standing still.
 * - Call suspend(true) while a menu owns input and leave before resuming orbit.
 *   The host owns the mode, clock, crosshair, click actions and survival rules.
 * - WASD moves, either Shift sprints and Space jumps. The outer third of the
 *   touch stick engages sprint. Sprinting vaults low, fallen trunks.
 *   Mouse and right-thumb drags turn the view.
 *
 * Buildings collide independently of draw distance. Gone sections, decorative
 * pieces in flight and particle debris have no body collider. Static props,
 * parked traffic and porch railings share a spatial collision grid.
 * Swimming has no ground support. Holding toward the bank climbs out of water.
 */
export interface Walk extends System {
  enter(x:number, z:number, lookX?:number, lookZ?:number):void
  leave():void
  suspend(value:boolean):void
  teleport(x:number, z:number):void
  jump():void
  zoom():number
  kneel():boolean
  readonly lowView:boolean
  grounded():boolean
  step(dt:number):void
  update(frame:Frame):void
}

const R = .43, HEIGHT = 1.94, EYE = 1.67, SKIN = .001
const WALK = 3.65, RUN = 7.25, DRAFT = 1.08
const ease = (rate:number, dt:number) => -Math.expm1(-rate * dt)
const around = (x:number,z:number,r:number) => ({minX:x-r, maxX:x+r, minY:z-r, maxY:z+r})

interface Street extends BBox {
  x:number; z:number; ux:number; uz:number; length:number; half:number; edge:number; bridge:boolean
}

// Use the same centreline and width as the street mesh. Keep road queries local.
function streets(city:City) {
  const lines:Street[] = []
  for (const road of city.map.roads) {
    const {kind,width}=road
    const path=/^(pedestrian|footway|path|cycleway|sidewalk|walkway|steps|trail)$/.test(kind)
    const express=/^(motorway|trunk|motorway_link|trunk_link)$/.test(kind)
    const service=/^(service|living_street)$/.test(kind)
    const margin=path ? 0 : express ? .66 : service ? 1.05 : road.parkway ? 3.34 : clamp(.8+width*.18,1.8,3.6)
    const half=path ? 0 : width*.5, edge=width*.5+margin
    for (let i=1; i<road.path.length; ++i) {
      const [x,z] = road.path[i-1], [bx,bz] = road.path[i]
      const length=Math.hypot(bx-x,bz-z)
      if (length < .01 || !(width>0)) continue
      lines.push({x,z,ux:(bx-x)/length,uz:(bz-z)/length,length,half,edge,bridge:!!road.bridge,
        minX:Math.min(x,bx)-edge, maxX:Math.max(x,bx)+edge,
        minY:Math.min(z,bz)-edge, maxY:Math.max(z,bz)+edge})
    }
  }
  return new RBush<Street>().load(lines)
}

function along(s:Street,x:number,z:number) {
  return clamp((x-s.x)*s.ux + (z-s.z)*s.uz,0,s.length)
}

// Signed distance and outward unit normal in the footprint plane. Concave rings,
// reversed winding and duplicated closing vertices all occur in imported maps.
function boundary(poly:XZ[],x:number,z:number,n:Vector3) {
  let inside=false, best=Infinity, dx=0, dz=0, ex=0, ez=0, area=0
  for (let i=0,j=poly.length-1; i<poly.length; j=i++) {
    const a=poly[j], b=poly[i], u=b[0]-a[0], v=b[1]-a[1]
    const px=x-a[0], pz=z-a[1], len2=u*u+v*v
    if (len2 < 1e-12) continue
    area += a[0]*v - a[1]*u
    if ((a[1]>z)!==(b[1]>z) && px < u*pz/v) inside=!inside
    const t=clamp((px*u + pz*v)/len2,0,1)
    const tx=px-t*u, tz=pz-t*v, d=tx*tx+tz*tz
    if (d < best) { best=d; dx=tx; dz=tz; ex=u; ez=v }
  }
  if (best < 1e-16) {
    n.set(ez,0,-ex).normalize().multiplyScalar(area < 0 ? -1 : 1)
    return 0
  }
  const d=(inside ? -1 : 1)*Math.sqrt(best)
  n.set(dx/d,0,dz/d)
  return d
}

/** Stationary sections use the full disk against their actual outlines. For
 * tumbling sections measure distances to transformed prism faces. A moved
 * floor can be several blocks outside the map's index for its source building.
 * Gather it once per step and reuse scratch storage across contact iterations.
 */
class Solids {
  private fixed:Building[]=[]
  private moved:Section[]=[]
  private readonly inverse=new Matrix4()
  private readonly point=new Vector3()
  private readonly local=new Vector3()
  private readonly nearest=new Vector3()
  private readonly axis=new Vector3()
  private readonly extrusion=new Vector3()
  private readonly side=new Triangle()
  private readonly normal=new Vector3()
  readonly push=new Vector3()
  depth=0

  constructor(private city:City,private props?:Context['props']) {}

  gather(x:number,z:number,sections=this.city.sections) {
    this.fixed=this.city.nearby(x,z,2)
    this.moved.length=0
    for (let i=0; i<sections.length; ++i) {
      const s=sections[i]
      if (s.phase!=='falling' && s.phase!=='settled') continue
      const b=this.city.buildings[s.buildingId], m=s.matrix.elements
      const y=(s.y0+s.y1)*.5, half=(s.y1-s.y0)*.5, span=(b.w+b.d)*.5
      const cx=m[0]*b.x+m[4]*y+m[8]*b.z+m[12]
      if (Math.abs(cx-x)>2+span*(Math.abs(m[0])+Math.abs(m[8]))+half*Math.abs(m[4])) continue
      const cz=m[2]*b.x+m[6]*y+m[10]*b.z+m[14]
      if (Math.abs(cz-z)>2+span*(Math.abs(m[2])+Math.abs(m[10]))+half*Math.abs(m[6])) continue
      this.moved.push(s)
    }
  }

  private contact(dist:number,r:number) {
    if (r-dist > this.depth) {
      this.depth=r-dist
      this.push.copy(this.normal)
    }
  }

  private standing(poly:XZ[],low:number,high:number,x:number,y:number,z:number,r:number,floor:number) {
    if (low>=high || high<=y || low>=y+HEIGHT) return
    const edge=boundary(poly,x,z,this.normal)
    if (edge>=r) return
    // Land on roofs and stop jumps under overhangs. Side contacts retain their
    // horizontal tangent so sprinting diagonally slides along the facade.
    const top=high-y, bottom=y+HEIGHT-low
    if (top < r-edge && top <= bottom) {
      this.normal.set(0,1,0)
      this.contact(r-top,r)
    } else if (bottom < r-edge && low>=floor+HEIGHT) {
      this.normal.set(0,-1,0)
      this.contact(r-bottom,r)
    } else this.contact(edge,r)
  }

  private displaced(s:Section,x:number,y:number,z:number,r:number,poly=s.plan??this.city.buildings[s.buildingId].outline) {
    const m=s.matrix
    const inv=this.inverse.copy(m).invert(), e=inv.elements
    // Fracture compacts pieces along WORLD Y after rotation. The transformed
    // local Y direction and face normal need not be parallel. Use the inverse
    // transpose for the caps, and the two world triangles of each side wall.
    const up=this.axis.set(e[1],e[5],e[9]), scale=1/up.length()
    if (!Number.isFinite(scale)) return
    up.multiplyScalar(scale)
    const span=this.extrusion.setFromMatrixColumn(m,1).multiplyScalar(s.y1-s.y0)
    const n=this.normal, nearest=this.nearest, side=this.side
    // Five overlapping probes bound the difference from a smooth capsule to 22 mm.
    for (let i=0; i<=4; ++i) {
      const p=this.point.set(x,y+R+i*(HEIGHT-2*R)/4,z)
      const q=this.local.copy(p).applyMatrix4(inv)
      const above=q.y-s.y1, below=s.y0-q.y, cap=Math.max(above,below)*scale
      if (cap>=r-this.depth) continue
      const inside=cap<0 && contains(q.x,q.z,poly)
      let best=Infinity
      n.copy(up).multiplyScalar(above>below ? 1 : -1)
      nearest.copy(p).addScaledVector(n,-cap).applyMatrix4(inv)
      if (contains(nearest.x,nearest.z,poly)) {
        if (cap>=0) { this.contact(cap,r); continue }
        best=cap*cap
        if (!inside) n.negate()
      }
      for (let j=0,k=poly.length-1; j<poly.length; k=j++) {
        const a=poly[k], b=poly[j]
        if (a[0]===b[0] && a[1]===b[1]) continue
        side.a.set(a[0],s.y0,a[1]).applyMatrix4(m)
        side.b.set(b[0],s.y0,b[1]).applyMatrix4(m)
        side.c.copy(side.a).add(span)
        for (let half=0; half<2; ++half) {
          if (half) { side.a.copy(side.b); side.b.add(span) }
          side.closestPointToPoint(p,nearest)
          const d=nearest.distanceToSquared(p)
          if (d>=best) continue
          best=d
          if (d<1e-16) side.getNormal(n).multiplyScalar(signedArea(poly)>0 ? -1 : 1)
          else n.subVectors(p,nearest).multiplyScalar(inside ? -1 : 1)
        }
      }
      n.normalize()
      this.contact((inside?-1:1)*Math.sqrt(best),r)
    }
  }

  // Only settled logs are vaultable. Anticipate the near edge of the
  // measured trunk, then use normal gravity and capsule collision for the
  // ascent and landing. The log still blocks a walk or a crouch.
  logAhead(x:number,y:number,z:number,dx:number,dz:number) {
    if(!this.props)return 0
    let rise=0
    for(const b of this.props.at(x+dx*.77,z+dz*.77)) {
      if(!b.fallenTrunk||!b.present()||b.top<=y+.14||b.top>y+1.55)continue
      if(boundary(b.outline,x+dx*1.21,z+dz*1.21,this.normal)>R&&
        boundary(b.outline,x+dx*.52,z+dz*.52,this.normal)>R)continue
      rise=Math.max(rise,b.top-y)
    }
    return rise
  }

  overlap(x:number,y:number,z:number,r=R,floor=-Infinity) {
    this.depth=0
    for (const b of this.fixed) {
      const base=b.minHeight ?? 0
      if (!b.sections.length) this.standing(b.outline,base,b.height,x,y,z,r,floor)
      for (const s of b.sections) {
        if (s.phase!=='intact')continue
        if(s.members){
          for(const part of s.members)this.standing(part,s.y0,s.y1,x,y,z,r,floor)
        }else this.standing(s.plan??b.outline,s.y0,s.y1,x,y,z,r,floor)
      }
    }
    if(this.props){
      for(const b of this.props.at(x,z)){
        if(Math.abs(x-b.x)>b.radius||Math.abs(z-b.z)>b.radius||!b.present())continue
        this.standing(b.outline,b.bottom,b.top,x,y,z,r,floor)
      }
    }
    for (const s of this.moved) {
      if(s.members){
        for(const part of s.members)this.displaced(s,x,y,z,r,part)
      }else this.displaced(s,x,y,z,r)
    }
    return this.depth>1e-6
  }
}

/** No pointer lock or propagation stops. The host can track taps on the same
 * canvas. Ignore touch IDs that START in its left 38%, even if they cross over.
 * A look drag only begins at 6 CSS pixels of travel from the original press.
 */
function controls(canvas:HTMLCanvasElement,enabled:()=>boolean,turn:(dx:number,dy:number)=>void,brake:()=>void,zoom:(delta:number)=>void) {
  const keys=new Set<string>()
  const state={keys,stickX:0,stickY:0,jump:0}
  const abort=new AbortController(), options={signal:abort.signal}
  const doc=canvas.ownerDocument, win=doc?.defaultView
  let stickId=-1, lookId=-1, sx=0, sy=0, lx=0, ly=0, dragging=false, sensitivity=0
  let base:HTMLDivElement | undefined, knob:HTMLDivElement | undefined
  const stickRadius=46

  function finish(id:number,release=false) {
    if (id===-1) return
    if (id===stickId) {
      stickId=-1
      state.stickX=state.stickY=0
      base?.remove()
    } else if (id===lookId) lookId=-1
    else return
    if (release && canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id)
  }
  function clear() {
    finish(stickId,true)
    finish(lookId,true)
    keys.clear()
    state.jump=0
    brake()
  }
  win?.addEventListener('blur',clear,options)
  doc?.addEventListener('visibilitychange',()=>{ if (doc.hidden) clear() },options)
  win?.addEventListener('keydown',e=>{
    if (!enabled() || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
    if ((e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable=true]')) return
    if (!['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','Space'].includes(e.code)) return
    if (e.code==='Space') {
      e.preventDefault()
      if (!e.repeat && !keys.has(e.code)) state.jump=.14
    }
    if (!e.repeat) keys.add(e.code)
  },options)
  win?.addEventListener('keyup',e=>{keys.delete(e.code)},options)
  canvas.addEventListener('wheel',e=>{
    if(!enabled()||e.altKey||e.ctrlKey||e.metaKey||e.deltaY===0)return
    e.preventDefault()
    zoom(e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?200:1))
  },{...options,passive:false})

  canvas.addEventListener('pointerdown',e=>{
    if (!enabled() || (e.button!==0 && e.button!==2)) return
    const rect=canvas.getBoundingClientRect()
    if (e.pointerType==='touch' && e.clientX-rect.left < rect.width*.38) {
      if (stickId!==-1) return
      stickId=e.pointerId
      sx=e.clientX
      sy=e.clientY
      if (!base) {
        base=doc.createElement('div')
        base.setAttribute('aria-hidden','true')
        base.style.cssText='position:fixed;pointer-events:none;z-index:3;width:92px;height:92px;transform:translate(-50%,-50%);border-radius:50%;background:#10202930;box-shadow:inset 0 0 0 1px #ffffff70'
        knob=doc.createElement('div')
        knob.style.cssText='position:absolute;pointer-events:none;left:28px;top:28px;width:36px;height:36px;background:#ffffff9c;border-radius:50%;box-shadow:0 1px 5px #12171a44'
        base.append(knob)
      }
      base.style.left=sx+'px'
      base.style.top=sy+'px'
      knob!.style.transform=''
      doc.body.append(base)
      e.preventDefault()
    } else {
      if (lookId!==-1) return
      lookId=e.pointerId
      dragging=false
      lx=e.clientX
      ly=e.clientY
      sensitivity=e.pointerType==='touch' ? clamp(3.3/rect.width,.004,.009) : .0036
    }
    try { canvas.setPointerCapture?.(e.pointerId) }
    catch { finish(e.pointerId) } // The pointer may already have been cancelled.
  },options)
  canvas.addEventListener('pointermove',e=>{
    if (!enabled()) return
    if (e.pointerId===stickId) {
      const dx=e.clientX-sx, dy=e.clientY-sy, d=Math.hypot(dx,dy)
      const scale=saturate((d-5)/(stickRadius-5))/(d||1)
      state.stickX=dx*scale
      state.stickY=-dy*scale
      const k=Math.min(1,stickRadius/(d||1))
      knob!.style.transform='translate('+dx*k+'px,'+dy*k+'px)'
    } else if (e.pointerId===lookId) {
      const dx=e.clientX-lx, dy=e.clientY-ly
      if (!dragging && dx*dx+dy*dy<36) return
      dragging=true
      turn(dx*sensitivity,dy*sensitivity)
      lx=e.clientX
      ly=e.clientY
    }
  },options)
  // Let the browser release capture after pointerup bubbles to the host.
  const end=(e:PointerEvent)=>finish(e.pointerId)
  canvas.addEventListener('pointerup',end,options)
  canvas.addEventListener('pointercancel',end,options)
  canvas.addEventListener('lostpointercapture',end,options)
  canvas.addEventListener('contextmenu',e=>{if (enabled()) e.preventDefault()},options)
  return {state,clear,dispose(){ clear(); abort.abort() }}
}

export default function create(ctx:Context):Walk {
  const {city,camera,canvas}=ctx
  const solids=new Solids(city,ctx.props), roads=streets(city)
  const parks=city.map.areas.filter(a=>a.kind==='park' || a.kind==='plaza').map(area=>{
    const {x1,x2,z1,z2}=bounds(area.outline)
    return {minX:x1,minY:z1,maxX:x2,maxY:z2,area}
  })
  const raised=new RBush<typeof parks[number]>().load(parks)
  const limit=Math.max(0,city.map.radius-R)
  const pos=new Vector3(), vel=new Vector3()
  let active=false, suspended=false, disposed=false, onGround=false, buoyant=false
  let yaw=0, pitch=0, stride=0, bob=0, dip=0, curb=0, grace=0, pinned=0
  let savedLens:{fov:number;near:number} | undefined, touchAction=''
  const enabled=()=>active && !suspended && ctx.frame.mode==='street'
  let magnification=1,aim=1,lowView=false,lower=0
  const input=controls(canvas,enabled,(dx,dy)=>{
    yaw-=dx/magnification
    pitch=clamp(pitch-dy/magnification,-1.48,1.48)
  },()=>{vel.x=vel.z=0},delta=>{
    aim=clamp(aim*Math.exp(clamp(-delta*.0028,-.43,.43)),1,3.4)
  })
  const {state}=input

  // A bridge supplies a deck above water, an ordinary road clipped by the
  // shoreline does not. The water system supplies the dynamic surface separately.
  function ground(x:number,z:number,feet?:number) {
    const crater=ctx.groundDamage?.(x,z)
    if(crater!==undefined)return crater
    const landing=ctx.walkSurface?.(x,z,feet)
    if(landing!==undefined)return landing
    const sea=city.waterAt(x,z), point=around(x,z,0)
    let pavement=false
    for (const s of roads.search(point)) {
      if (sea && !s.bridge) continue
      const t=along(s,x,z)
      const d=(x-s.x-t*s.ux)**2+(z-s.z-t*s.uz)**2
      if (s.half && d<=s.half**2) return .025
      if (d<=s.edge**2) pavement=true
    }
    if (pavement) return .16
    if (sea) return -Infinity
    for (const p of raised.search(point)) if (containsArea(x,z,p.area)) return .16
    return city.map.id==='evanston'?.174:0
  }

  function spawn(x:number,z:number,rescue=false) {
    x=clamp(Number.isFinite(x)?x:0,-limit,limit)
    z=clamp(Number.isFinite(z)?z:0,-limit,limit)
    const moved=city.sections.filter(s=>s.phase==='falling'||s.phase==='settled')
    function place(px:number,pz:number,allowSea=false) {
      if (Math.max(Math.abs(px),Math.abs(pz))>limit) return false
      const floor=ground(px,pz)
      if (!Number.isFinite(floor) && !allowSea) return false
      const y=Math.max(floor,ctx.waterHeight(px,pz)-DRAFT)
      solids.gather(px,pz,moved)
      if (solids.overlap(px,y,pz,R+.08)) return false
      if (ctx.treeField?.blocked?.(px,y+EYE,pz,.76)) return false
      pos.set(px,y,pz)
      onGround=y===floor
      return true
    }
    if (place(x,z)) return
    // If both the current and previous pose have been buried by a collapse,
    // search close to the impact before falling back to a street spawn.
    if (rescue||ctx.treeField?.blocked?.(x,ground(x,z)+EYE,z,2.8)) {
      for (let r=.65; r<(rescue?24:5.1); r*=1.48) {
        for (let i=0; i<16; ++i) {
          const a=i*Math.PI/8
          if (place(x+r*Math.cos(a),z+r*Math.sin(a),rescue)) return
        }
      }
    }
    // A roof pick generally wants the closest public right of way. Try the
    // near sidewalk, road, and far sidewalk before a map-independent search.
    const nearby=roads.search(around(x,z,160)).map(s=>{
      const t=along(s,x,z), px=s.x+t*s.ux, pz=s.z+t*s.uz
      return {s,px,pz,d:(x-px)**2+(z-pz)**2}
    }).sort((a,b)=>a.d-b.d)
    for (const {s,px,pz} of nearby.slice(0,32)) {
      const side=((z-pz)*s.ux-(x-px)*s.uz<0?-1:1)*(s.half+Math.min(city.map.id==='evanston'?2.56:1.35,(s.edge-s.half)*.75))
      if (place(px-s.uz*side,pz+s.ux*side) || place(px,pz) || place(px+s.uz*side,pz-s.ux*side)) return
    }
    for (let r=1; r<limit*3; r*=1.42) {
      for (let i=0; i<32; ++i) {
        const a=i*Math.PI/16
        if (place(x+r*Math.cos(a),z+r*Math.sin(a))) return
      }
    }
    // Islands without a dry spawn still permit swimming. In a fully sealed
    // test map keep a clear position above the highest obstruction.
    if (place(x,z,true)) return
    let high=0
    for (const b of city.buildings) high=Math.max(high,b.height)
    pos.set(x,Math.max(high+1,ctx.waterHeight(x,z)-DRAFT),z)
    onGround=false
  }

  function update(frame:Frame) {
    if (!active || frame.mode!=='street') return
    if (!savedLens) {
      savedLens={fov:camera.fov,near:camera.near}
      camera.fov=64
      camera.near=.15
      camera.updateProjectionMatrix()
    }
    // Interpolate focal length, so a given wheel movement feels consistent
    // throughout the zoom range. One tap cycles the three useful lenses.
    if(Math.abs(magnification-aim)>.0001){
      magnification+=frame.reducedMotion?aim-magnification:(aim-magnification)*ease(14,frame.realDt)
      if(Math.abs(magnification-aim)<.002)magnification=aim
      camera.fov=2*Math.atan(Math.tan(32*Math.PI/180)/magnification)*180/Math.PI
      camera.updateProjectionMatrix()
    }
    const target=lowView&&onGround&&!buoyant?.61:0
    lower+=(target-lower)*(frame.reducedMotion?1:ease(13,frame.realDt))
    if(Math.abs(target-lower)<.001)lower=target
    const motion=frame.reducedMotion ? 0 : 1
    const t=frame.time, shake=motion*saturate(frame.shake)**2
    const heave=motion*(Math.sin(stride*2)*bob*.027-dip)
    const roll=motion*Math.sin(stride)*bob*.0025 + shake*.008*Math.sin(t*39)
    camera.position.set(pos.x,pos.y+EYE+curb+heave-lower,pos.z)
    camera.rotation.set(pitch+shake*.012*Math.sin(t*59)-motion*dip*.09,
      yaw+shake*.009*Math.sin(t*47),roll,'YXZ')
    camera.updateMatrixWorld()
  }

  function teleport(x:number,z:number) {
    input.clear()
    vel.set(0,0,0)
    stride=bob=dip=curb=grace=pinned=0
    buoyant=false
    spawn(x,z)
    update(ctx.frame)
  }

  function enter(x:number,z:number,lookX?:number,lookZ?:number) {
    if (disposed) return
    if (!active) {
      touchAction=canvas.style.touchAction
      canvas.style.touchAction='none'
    }
    aim=1;lowView=false;lower=0
    if(!active)magnification=1
    camera.getWorldDirection(vel)
    yaw=Math.atan2(-vel.x,-vel.z)
    pitch=.055
    active=true
    suspended=false
    teleport(x,z)
    if (lookX!==undefined && lookZ!==undefined && Math.hypot(pos.x-lookX,pos.z-lookZ)>.01) {
      yaw=Math.atan2(pos.x-lookX,pos.z-lookZ)
    } else {
      // Preserve the arriving heading but line it up with a nearby avenue.
      const incoming=yaw
      let best=28**2
      for (const s of roads.search(around(pos.x,pos.z,28))) {
        const t=along(s,pos.x,pos.z)
        const d=(pos.x-s.x-t*s.ux)**2+(pos.z-s.z-t*s.uz)**2
        if (d>=best) continue
        best=d
        const sign=Math.sin(incoming)*s.ux+Math.cos(incoming)*s.uz>=0 ? 1 : -1
        yaw=Math.atan2(s.ux*sign,s.uz*sign)
      }
    }
    update(ctx.frame)
  }

  function leave() {
    if (!active) return
    active=false
    input.clear()
    canvas.style.touchAction=touchAction
    if (savedLens) {
      camera.fov=savedLens.fov
      camera.near=savedLens.near
      camera.updateProjectionMatrix()
      savedLens=undefined
    }
  }

  function step(dt:number) {
    if (!enabled() || ctx.frame.paused || !(dt>0)) return
    dt=Math.min(dt,.05)
    const oldX=pos.x, oldY=pos.y, oldZ=pos.z, wasGrounded=onGround
    const depth=ctx.waterHeight(oldX,oldZ)-oldY
    const wet=saturate((depth-.08)/DRAFT)
    const keys=state.keys
    const forward=+keys.has('KeyW')-+keys.has('KeyS')+state.stickY
    const right=+keys.has('KeyD')-+keys.has('KeyA')+state.stickX
    const strength=Math.hypot(forward,right)
    const sprint=keys.has('ShiftLeft') || keys.has('ShiftRight')
    const run=sprint ? 1 : saturate((Math.hypot(state.stickX,state.stickY)-.68)/.32)
    const speed=(lowView?WALK*.61:WALK+(RUN-WALK)*run)*(1-.61*wet)/Math.max(1,strength)
    const response=ease(wet>.6 ? 6 : !onGround ? 4 : strength>0 ? 15 : 21,dt)
    const sn=Math.sin(yaw), cs=Math.cos(yaw)
    vel.x+=((cs*right-sn*forward)*speed-vel.x)*response
    vel.z+=((-sn*right-cs*forward)*speed-vel.z)*response

    grace=onGround ? .1 : Math.max(0,grace-dt)
    const vault=onGround && run>.78 && strength>.65 && !lowView && wet<.26
      ?solids.logAhead(pos.x,pos.y,pos.z,(cs*right-sn*forward)/strength,(-sn*right-cs*forward)/strength):0
    if ((vault||state.jump>0) && grace>0 && depth<DRAFT) {
      vel.y=Math.max(5.45*(1-.45*wet),vault?Math.sqrt(31.6*(vault+.21)):0)
      state.jump=grace=0
      onGround=false
    }
    state.jump=Math.max(0,state.jump-dt)
    if (depth>.7) {
      // Drag tends toward a partially submerged equilibrium. A sudden wave
      // cannot teleport the player through a roof or catapult them on retreat.
      vel.y+=(clamp((depth-DRAFT)*9,-6,16)-vel.y)*ease(13,dt)
    } else {
      if (buoyant) vel.y=Math.min(vel.y,1.6)
      vel.y=Math.max(-24,vel.y-15.8*dt)
    }
    buoyant=depth>.7

    solids.gather(oldX,oldZ)
    const fallingSpeed=-vel.y
    // Keep every advance below half a body radius, including a hitch or a
    // fast descent. Share one correction budget across all passes and substeps.
    const count=Math.max(1,Math.ceil(vel.length()*dt/.17)), h=dt/count
    let budget=vel.length()*dt+.18, contact=false
    for (let i=0; i<count; ++i) {
      const x=pos.x, y=pos.y, z=pos.z
      pos.addScaledVector(vel,h)
      let supported=i>0 && onGround && vel.y===0
      let floor=ground(pos.x,pos.z,y)
      // Climb a broken road lip or a quay in small vertical increments. Keep
      // the downhill snap from undoing that first increment on every tick.
      const ledge=floor>y+.18 && pos.y<floor
      const climbing=ledge && strength>.02
      if (ledge) {
        if (climbing) {
          pos.y=Math.min(floor,y+4.5*h)
          vel.y=0
        }
        pos.x=x
        pos.z=z
        floor=ground(x,z,y)
      }
      pos.y=Math.max(pos.y,floor)
      for (let j=0; j<6 && budget>0; ++j) {
        if (!solids.overlap(pos.x,pos.y,pos.z,R,floor)) break
        contact=true
        const n=solids.push, amount=Math.min(budget,solids.depth+SKIN)
        pos.addScaledVector(n,amount)
        budget-=amount
        const inward=vel.dot(n)
        if (inward<0) vel.addScaledVector(n,-inward)
        if (n.y>.64) supported=true
      }
      pos.x=clamp(pos.x,-limit,limit)
      pos.z=clamp(pos.z,-limit,limit)
      if (contact || Math.abs(pos.x)===limit || Math.abs(pos.z)===limit) floor=ground(pos.x,pos.z,y)
      const snap=!climbing && !supported && onGround && vel.y<=0 && pos.y-floor<.17
      if (pos.y<=floor || snap) {
        pos.y=floor
        vel.y=Math.max(0,vel.y)
        supported=true
      }
      onGround=supported
    }

    // Never resolve a squeeze by slipping below the terrain or through a thin
    // wall. Roll back to the last free pose first. Only re-home a player when
    // a moving solid has swallowed both poses for a sustained interval.
    if (contact && solids.overlap(pos.x,pos.y,pos.z) && solids.depth>.005) {
      if (!solids.overlap(oldX,oldY,oldZ)) {
        pos.set(oldX,oldY,oldZ)
        vel.set(0,0,0)
        onGround=wasGrounded
        pinned=0
      } else if ((pinned+=dt)>.25) {
        spawn(pos.x,pos.z,true)
        vel.set(0,0,0)
        pinned=curb=grace=bob=0
      }
    } else pinned=0

    // Gait follows actual distance. Pushing a wall or swimming creates no bob.
    const travel=Math.hypot(pos.x-oldX,pos.z-oldZ)
    if (onGround) stride+=Math.min(travel,R)*Math.PI/(1.23+.64*run)
    bob+=((onGround?saturate(travel/(WALK*dt))*(1-wet):0)-bob)*ease(14,dt)
    if (wasGrounded && onGround && Math.abs(oldY-pos.y)<.18) curb=clamp(curb+oldY-pos.y,-.16,.16)
    curb*=Math.exp(-17*dt)
    dip*=Math.exp(-11*dt)
    if (!wasGrounded && onGround) dip=Math.max(dip,clamp((fallingSpeed-2)*.015,0,.095))
  }

  return {
    enter, leave, teleport, step, update,
    grounded:()=>active && onGround,
    jump(){ if(enabled())state.jump=.14 },
    get lowView(){return lowView},
    kneel(){if(enabled())lowView=!lowView;return lowView},
    zoom(){if(enabled())aim=aim<1.58?2:aim<2.67?3.4:1;return aim},
    suspend(value) {
      suspended=value
      if (value) input.clear()
    },
    dispose() {
      leave()
      input.dispose()
      roads.clear()
      raised.clear()
      disposed=true
    }
  }
}
