import { Mesh, Vector3 } from 'three'
import { contains } from '../../../core/city'
import { clamp } from '../../../core/math'
import type { Building, Context, Hit, Section, XZ } from '../../../core/types'
import { moduleSize, panelFor, ring } from '../../facades/geometry'
import { bayCount, hasCondenser, measured } from '../../facades/layout'
import { faces } from '../../cap/face'
import { Finish, localAt, worldAt, type Builder, type Home, type Plan } from '../../homes/contract'
import shell from '../../shell'
import { Surface as Shop } from '../../shops/material'

export interface Surface {
  center: Vector3
  right: Vector3
  up: Vector3
  normal: Vector3
  width: number
  height: number
  section?: Section
  kind: 'wall' | 'roof' | 'ground' | 'water'
}

// The picker's ground plane is at zero even on the raised sidewalk. Read
// the rendered pavement triangles only on impact, without installing a probe.
export function pavement(ctx: Context, x: number, z: number) {
  const grade = ctx.groundDamage?.(x,z) ?? ctx.walkSurface?.(x,z) ?? ctx.soilHeight?.(x,z)
  if (grade !== undefined) return grade
  const pieces = ctx.root.getObjectByName('Ground')?.children
  if (!pieces) return
  for (const mesh of pieces) {
    if (!(mesh instanceof Mesh) || !mesh.geometry.hasAttribute('stationLimits')) continue
    const { index, attributes, drawRange, boundingBox: box } = mesh.geometry
    if (!index || (box && (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z))) continue
    const v = attributes.position.array, ids = index.array
    const end = Math.min(ids.length, drawRange.start + drawRange.count)
    for (let i = drawRange.start; i < end; i += 3) {
      const a = 3*ids[i], b = 3*ids[i+1], c = 3*ids[i+2]
      const ax = v[a]-x, bx = v[b]-x, cx = v[c]-x
      if ((ax>0 && bx>0 && cx>0) || (ax<0 && bx<0 && cx<0)) continue
      const az = v[a+2]-z, bz = v[b+2]-z, cz = v[c+2]-z
      // Upward winding in XZ.
      if (ax*bz <= az*bx && bx*cz <= bz*cx && cx*az <= cz*ax) return v[a+1] as number
    }
  }
}

interface Panel { x:number; y:number; z:number; width:number; height:number; nx:number; nz:number }

// Openings are described by their bottom left corner as seen from outside.
// Select by distance to the actual glass, not to the centre of a bay.
function nearest(h: Hit, normal: Vector3) {
  let panel: Panel | undefined, best = 1.15**2
  function offer(x:number,y:number,z:number,width:number,height:number,nx:number,nz:number) {
    if (width < .28 || height < .28 || nx*normal.x+nz*normal.z < .56) return
    const u = (h.x-x)*nz-(h.z-z)*nx, v = h.y-y
    const depth = (h.x-x)*nx+(h.z-z)*nz
    const score = Math.max(0,-u,u-width)**2 + Math.max(0,-v,v-height)**2 + .05*depth**2
    if (Math.abs(depth) > .85 || score >= best) return
    best = score
    panel = { x,y,z,width,height,nx,nz }
  }
  return { offer, get panel(){return panel} }
}
type Offer = ReturnType<typeof nearest>['offer']

function storefront(ctx: Context, offer: Offer) {
  const shops = ctx.root.getObjectByName('Street shops')
  if (!(shops instanceof Mesh) || !shops.visible) return
  const { attributes, index, drawRange } = shops.geometry
  const { position: p, normal: n, shopFace: face } = attributes
  if (!face || !index) return
  // Only the compact draw list is live. Unassigned lots retain stale vertices.
  const end = Math.min(index.count, drawRange.start + drawRange.count)
  for (let i = drawRange.start; i < end; i += 6) {
    const j = index.getX(i), kind = face.getX(j) & 31
    if (kind !== Shop.Display && kind !== Shop.Door && kind !== Shop.Upstairs) continue
    const width = face.getZ(j), trade = face.getY(j)%8
    // The display is one continuous quad behind several real mullions.
    const count = kind===Shop.Display ? Math.max(1,Math.round(width/(trade===3?2.15:1.82))) : 1
    for (let k=0;k<count;k++) {
      const u = width*k/count
      offer(p.getX(j)+n.getZ(j)*u,p.getY(j),p.getZ(j)-n.getX(j)*u,
        width/count,face.getW(j),n.getX(j),n.getZ(j))
    }
  }
}

// Near a parapet, turn the patch parallel to the edge and bring its outer
// lip inside the roof. Shrink at returns or narrow triangular corners.
function roofPatch(plan:XZ[], s:Section, x:number, z:number):Surface {
  const center = new Vector3(x,s.y1,z), right = new Vector3(1,0,0)
  const normal = new Vector3(0,1,0)
  let edge = 1.5
  for (let i=0;i<plan.length;i++) {
    const [ax,az]=plan[i], [bx,bz]=plan[(i+1)%plan.length]
    const len=Math.hypot(bx-ax,bz-az), tx=(bx-ax)/len, tz=(bz-az)/len
    const u=clamp((x-ax)*tx+(z-az)*tz,0,len)
    const d=Math.hypot(x-ax-tx*u,z-az-tz*u)
    if (d>=edge) continue
    edge=d
    right.set(-tx,0,-tz)
  }
  const up = normal.clone().cross(right)
  let width=2.2, height=1.86
  if (edge<1.5) {
    for (let i=0;i<8;i++) {
      center.set(x,s.y1,z).addScaledVector(up,Math.max(0,height/2+.012-edge))
      const inside=(a:number,b:number)=>contains(center.x+right.x*a+up.x*b,center.z+right.z*a+up.z*b,plan)
      if (inside(-width/2,-height/2) && inside(-width/2,height/2) &&
          inside(width/2,-height/2) && inside(width/2,height/2)) break
      width*=.75; height*=.75
    }
  }
  return {kind:'roof',section:s,center,normal,right,up,width,height}
}

// Reuse the house's own cutout and roof builders. A survey prism reaches
// the ridge even on the low side of a hip roof, and misses projecting bays.
function residence(home: Home, h: Hit, s: Section, offer: Offer, roof: boolean): Surface | undefined {
  const g: Builder = {
    level: 0, box(){}, tube(){}, tri(){},
    quad(a,b,_c,d,finish) {
      if (finish !== Finish.Glass && finish !== Finish.Frosted) return
      const [x,z] = worldAt(home,a[0],a[2]), [xx,zz] = worldAt(home,b[0],b[2])
      const width = Math.hypot(xx-x,zz-z)
      if (width > .28) offer(x,a[1],z,width,d[1]-a[1],(z-zz)/width,(xx-x)/width)
    }
  }
  if (!roof) {
    shell(g,home)
    g.level = 1
    shell(g,home)
    return
  }
  const [x,z] = localAt(home,h.x,h.z)
  for (const f of faces(g,home)) {
    if (!f.sloped) continue
    const u = [x,-z,-x,z][f.dir], v = [z,x,-z,-x][f.dir]
    if (v < f.stop-1e-5 || v > f.z || Math.abs(u) > f.span(v)+1e-5) continue
    const yaw = home.yaw + f.dir*Math.PI/2
    const normal = new Vector3(Math.sin(yaw)*f.pitch,1,Math.cos(yaw)*f.pitch).normalize()
    const right = new Vector3(Math.cos(yaw),0,-Math.sin(yaw))
    const up = normal.clone().cross(right)
    const height = Math.min(1.45,f.run/normal.y*.84)
    const half = height*.5*normal.y
    const along = clamp(v,f.stop+half+.05,f.z-half-.025)
    const span = Math.max(.11,f.span(along-half))
    const width = Math.min(1.65,1.96*span)
    const center = new Vector3(h.x,f.at(v),h.z).addScaledVector(up,(v-along)/normal.y)
      .addScaledVector(right,clamp(u,width/2-span,span-width/2)-u)
    return {kind:'roof', section:s, center, normal, right, up, width, height}
  }
}

export function surface(ctx: Context, h: Hit): Surface {
  const { x,y,z } = h
  let best = .36, roof = false
  let section: Section | undefined, building: Building | undefined
  let tx = 1, tz = 0, along = 0, length = 0, startX = x, startZ = z
  if (y > .18) for (const b of ctx.city.nearby(x,z,1)) {
    for (const s of b.sections) {
      if (s.phase !== 'intact' || y < s.y0-.01 || y > s.y1+.01) continue
      const outline = s.plan ?? b.outline, next = b.sections[s.index+1]
      if (Math.abs(y-s.y1) <= best && contains(x,z,outline) &&
          (!next || next.phase !== 'intact' || !contains(x,z,next.plan ?? b.outline))) {
        best = Math.abs(y-s.y1)
        building = b; section = s; roof = true
      }
      const plan = ring(outline)
      for (let i=0; i<plan.length; ++i) {
        const [ax,az] = plan[i], [bx,bz] = plan[(i+1)%plan.length]
        const len = Math.hypot(bx-ax,bz-az), ux = (bx-ax)/len, uz = (bz-az)/len
        const u = clamp((x-ax)*ux+(z-az)*uz,0,len)
        const distance = Math.hypot(x-ax-ux*u,z-az-uz*u)
        if (distance > best || (distance === best && (h.dx??0)*uz-(h.dz??0)*ux >= 0)) continue
        building = b; section = s; roof = false; best = distance
        tx = ux; tz = uz; along = u; length = len; startX = ax; startZ = az
      }
    }
  }
  const normal = new Vector3(tz,0,-tx), panes = nearest(h,normal)
  if (building && section) {
    const b = building, s = section, dwelling = (b as Building & {dwelling?: Plan}).dwelling
    if (dwelling) {
      const slope = residence({...dwelling,b},h,s,panes.offer,roof || y>dwelling.eave)
      if (slope) return slope
    }
    if (roof) return roofPatch(ring(s.plan??b.outline),s,x,z)
    if (!b.landmark && y < 4.75) storefront(ctx,panes.offer)
    if (!panes.panel && !b.landmark) {
      const packed = panelFor(b), layer = Math.floor(packed/16)
      const [xs,ys] = measured[layer===8 ? 1 : layer]
      const {level,levels} = moduleSize(b), base = b.sections[0].y0
      const cols = bayCount(length,packed), pitch = length/cols
      const col = Math.floor(along/pitch), row = Math.floor((y-base)/level)
      for (let j=Math.max(0,row-1); j<=Math.min(levels-1,row+1); ++j) {
        for (let i=Math.max(0,col-1); i<=Math.min(cols-1,col+1); ++i) {
          const a = xs[i%xs.length], v = ys[j%ys.length]
          const u = (i+a.end)*pitch, ac = layer===1 && hasCondenser(j,i) ? v.size*.26 : 0
          const bottom = Math.max(s.y0,base+(j+v.start+ac)*level)
          const top = Math.min(s.y1,base+(j+v.end)*level)
          panes.offer(startX+tx*u,bottom,startZ+tz*u,a.size*pitch,top-bottom,tz,-tx)
        }
      }
    }
    const p = panes.panel
    if (p) {
      normal.set(p.nx,0,p.nz)
      return {kind:'wall', section:s, normal, right:new Vector3(p.nz,0,-p.nx), up:new Vector3(0,1,0),
        center:new Vector3(p.x+p.nz*p.width/2,p.y+p.height/2,p.z-p.nx*p.width/2),
        width:p.width-.08, height:p.height-.08}
    }
    const width = Math.min(length,1.62), height = Math.min(s.y1-s.y0,1.85)
    const u = clamp(along,width/2,length-width/2)
    return {kind:'wall', section:s, normal, right:new Vector3(-tx,0,-tz), up:new Vector3(0,1,0),
      center:new Vector3(startX+tx*u,clamp(y,s.y0+height/2,s.y1-height/2),startZ+tz*u),width,height}
  }
  const ground = pavement(ctx,x,z)
  const water = ground === undefined && ctx.city.waterAt(x,z)
  const elevation = ground ?? (water ? ctx.waterHeight(x,z) : 0)
  return {kind:water?'water':'ground',center:new Vector3(x,elevation,z),
    normal:new Vector3(0,1,0),right:new Vector3(1,0,0),up:new Vector3(0,0,-1),width:2.2,height:1.86}
}
