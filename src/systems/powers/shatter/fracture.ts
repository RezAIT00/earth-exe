import { Vector2, Vector3 } from 'three'
import { clamp, rng } from '../../../core/math'
import type { Hit } from '../../../core/types'
import type { Surface } from './surface'

// A fixed upper bound per impact. Each annular cell is two triangles.
export function budget(low: boolean) {
  const rays = low ? 14 : 22, rings = low ? 6 : 8
  return { rays, rings, vertices:(rays+4)*(rings*2-1)*3,
    shards:(rays+4)*(low ? 7 : 9), spray:low ? 72 : 184 }
}

const turn = Math.PI*2
const angle = (x:number,y:number) => (Math.atan2(y,x)+turn)%turn

export function fracture(site: Surface, h: Hit, born: number, floor: number, low: boolean, reduced: boolean) {
  const rand = rng(h.seed ^ 0x5ad771), dust = rng(h.seed ^ 0x7ca0b1)
  const { right, up, normal, center, kind } = site
  const glass = kind==='wall'||kind==='water'
  const power = clamp(Math.sqrt(h.radius/4.2),.74,1.25)
  const { rays, rings, spray } = budget(low)
  const delta = new Vector3(h.x,h.y,h.z).sub(center)
  // The director carries the height of the survey prism, even for sloped roofs.
  if (kind==='roof') delta.y = -(normal.x*delta.x+normal.z*delta.z)/normal.y
  const w = Math.min(site.width*.5, glass ? 1.24*power : .89*power)
  const l = Math.min(site.height*.5, glass ? 1.36*power : .8*power)
  // Shift a patch along a long continuous display. The origin of
  // a radial break can be eccentric while the last ring still meets the seals.
  const cx = clamp(delta.dot(right), w-site.width*.5, site.width*.5-w)
  const cy = clamp(delta.dot(up), l-site.height*.5, site.height*.5-l)
  const x = clamp(delta.dot(right)-cx,-.62*w,.62*w)
  const y = clamp(delta.dot(up)-cy,-.62*l,.62*l)
  const origin = center.clone().addScaledVector(right,x+cx).addScaledVector(up,y+cy).addScaledVector(normal,.008)
  const marks:number[] = [], shards:number[] = [], mist:number[] = []
  const world = (p:Vector2) => origin.clone().addScaledVector(right,p.x).addScaledVector(up,p.y)
  const speed = power*(reduced ? .57 : 1)

  function velocity(u:number,v:number,force:number) {
    return new Vector3().addScaledVector(right,u).addScaledVector(up,v)
      .addScaledVector(normal,force).multiplyScalar(speed)
  }

  // edge bits are opposite A/B/C. Shared diagonals can disappear within a
  // larger plate while the broken edge of a released triangle always shows.
  function piece(a:Vector2,b:Vector2,c:Vector2,loose:boolean,edges:number,layer:number) {
    const seed = rand(), tag = glass ? seed+.01 : -seed-.01
    const mid = a.clone().add(b).add(c).multiplyScalar(1/3), r = mid.length()
    const release = loose ? .018+.093*r+rand()**4*(layer>2 ? .47 : .045) : -1
    const delay = loose && reduced ? .035 : release
    const A = world(a), B = world(b), C = world(c)
    function mark(p:Vector3, q:Vector2, i:number) {
      marks.push(p.x,p.y,p.z,q.x,q.y, i===0 || !(edges&1) ? 1 : 0,
        i===1 || !(edges&2) ? 1 : 0, i===2 || !(edges&4) ? 1 : 0, born,delay,tag,layer/rings)
    }
    mark(A,a,0); mark(B,b,1); mark(C,c,2)
    if (!loose) return
    const outward = (.58+rand()*2.86)/(1+r*2.6)
    const v = velocity(mid.x*3.1+(rand()-.5)*1.67,mid.y*3.1+(rand()-.43)*1.74,
      kind==='wall' ? outward : 1.32+outward)
    if (kind==='wall') v.y += speed*(.25+rand()*.92)
    const axis = new Vector3(rand()-.5,rand()-.5,rand()-.5).normalize()
    const spin = (reduced ? .28 : 1)*(6+rand()*16)/(1+1.8*r)
    shards.push(A.x,A.y,A.z,B.x,B.y,B.z,C.x,C.y,C.z,
      v.x,v.y,v.z,axis.x,axis.y,axis.z,spin,born+delay,floor,tag,born)
  }

  // Irregular spokes, explicitly including the four frame corners. Cross
  // cracks arrest on the spokes. Vary the breakout front independently of
  // the outer crack network to leave long, pointed teeth in the reveal.
  const angles = [angle(w-x,l-y),angle(-w-x,l-y),angle(-w-x,-l-y),angle(w-x,-l-y)]
  for (let i=0; i<rays; ++i) {
    const a = turn*(i+.11+.78*rand())/rays
    if (angles.every(t=>Math.min(Math.abs(t-a),turn-Math.abs(t-a)) > .058)) angles.push(a)
  }
  angles.sort((a,b)=>a-b)
  const count = angles.length
  const depth = angles.map(()=> (low?2:3) + (rand()<.64?1:0) + (rand()<.32?1:0))
  const spoke = angles.map(a=>{
    const end = Math.min(((Math.cos(a)>0?w:-w)-x)/Math.cos(a), ((Math.sin(a)>0?l:-l)-y)/Math.sin(a))
    const reach = glass ? end : end*(.66+.29*rand())
    const points = [new Vector2()]
    for (let j=1; j<=rings; ++j) {
      const r = reach*(j===rings?1:((j+(rand()-.5)*.74)/rings)**1.52)
      points.push(new Vector2(Math.cos(a)*r,Math.sin(a)*r))
    }
    return points
  })
  // Bend the cracks without turning a sliver inside out near a jamb.
  // Six incident triangles must keep their original winding.
  const area = (a:Vector2,b:Vector2,c:Vector2)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
  const bend = new Vector2()
  for (let i=0;i<count;i++) {
    const a = spoke[(i+count-1)%count], b = spoke[i], c = spoke[(i+1)%count]
    for (let j=1;j<rings;j++) {
      const p = b[j], scale = (rand()-.5)*.162
      bend.set(p.x-p.y*scale,p.y+p.x*scale)
      if (area(a[j-1],a[j],bend)<=0 ||
          area(a[j],b[j+1],bend)<=0 || area(b[j-1],bend,c[j])<=0 ||
          area(bend,b[j+1],c[j+1])<=0 || area(bend,c[j+1],c[j])<=0 ||
          (j>1 && area(a[j-1],bend,b[j-1])<=0)) continue
      p.copy(bend)
    }
  }
  for (let i=0; i<count && kind!=='water'; ++i) {
    const a = spoke[i], b = spoke[(i+1)%count]
    const cutoff = Math.min(low ? 4 : 5,depth[i])
    piece(a[0],a[1],b[1],true,7,1)
    for (let j=2; j<=rings; ++j) {
      const split = j<cutoff || (j===cutoff && rand()<.56)
      const loose = j<=cutoff
      const diagonal = loose || rand()<.26
      const cross = loose || rand()<(glass?.74:.33)*(1-(j/rings)**3)
      piece(a[j-1],a[j],b[j],split,4+(cross?1:0)+(diagonal?2:0),j)
      piece(a[j-1],b[j],b[j-1],loose,(loose?3:0)+(diagonal?4:0),j)
    }
  }

  // Fine grit travels a little faster than plates. Several narrow jets
  // follow the initial stress directions, with a second veil of finer dust.
  const amount = reduced ? Math.floor(spray*.32) : spray
  for (let i=0; i<amount; ++i) {
    const a = angles[(i*7)%count]+(dust()-.5)*.35, c = Math.cos(a), s = Math.sin(a)
    const powder = i%5===1, r = .018+dust()**2*.18
    const p = world(new Vector2(r*c,r*s))
    const push = (powder ? .16 : .53)+dust()**2*(powder ? 1.4 : 4.3)
    const v = velocity(c*push,s*push,(kind==='wall'?.55:1.14)+dust()*(powder ? .94 : 3.5))
    const tag = (glass?1:-1)*(.01+dust())
    mist.push(p.x,p.y,p.z,v.x,v.y,v.z,born+dust()**3*.18,tag,powder ? 1 : 0,floor)
  }
  return { marks:new Float32Array(marks), shards:new Float32Array(shards), mist:new Float32Array(mist) }
}
