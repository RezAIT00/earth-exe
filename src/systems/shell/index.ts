import { clamp } from '../../core/math'
import { Finish as F, type Builder, type Home } from '../homes/contract'
import { design, masonry, type Elevation, type House, type Storey } from './design'
import { Plane, tint } from './plane'
import { bay, windowGroup } from './window'
import { entry, garageDoor } from './entry'
import { courtyard, oriel, serviceEntrance } from './yard'

/** Cut strips around the opening schedule, one storey at a time. The inner
 * lining closes the reveal when viewing the far shell at grazing incidence.
 * No face crosses the floor where the physics section can separate. */
function field(p:Plane,half:number,s:Storey) {
  const {openings,wall,paint,y,top}=s
  if(!openings.length){
    p.face(-half,y,half,top,0,wall,paint)
    return
  }
  let base=top,head=y
  for(const o of openings) {
    if(o.kind==='window')base=Math.min(base,o.b)
    head=Math.max(head,o.t)
  }
  if(base>head)base=y
  let cursor=-half
  for(const o of openings)if(o.b<base){
    p.face(cursor,y,o.l,base,0,wall,paint)
    cursor=o.r
  }
  p.face(cursor,y,half,base,0,wall,paint)
  p.face(-half,head,half,top,0,wall,paint)
  cursor=-half
  for(const o of openings) {
    p.face(cursor,base,o.l,head,0,wall,paint)
    p.face(o.l,base,o.r,o.b,0,wall,paint)
    p.face(o.l,o.t,o.r,head,0,wall,paint)
    cursor=o.r
  }
  p.face(cursor,base,half,head,0,wall,paint)
}

function banding(p:Plane,h:Home,house:House,e:Elevation,s:Storey) {
  const half=e.length*.5,stone=masonry(s.wall)
  if(s.top<h.eave-.001&&house.belt){
    const finish=stone?F.Stone:F.Paint
    const c=stone?0xc5b8a6:h.trim
    if(p.g.level===0){
      p.face(-half,s.top-.165,half,s.top-.019,.068,finish,c)
    }else if(p.g.level===1){
      p.ledge(-half,half,s.top-.019,-.003,.068,finish,c)
      p.ledge(-half,half,s.top-.165,.068,-.003,finish,tint(c,.71))
    }
  }
  if(p.g.level===0)return
  const exit=s.openings.find(o=>o.kind==='service')
  const spans=exit?[[-half,exit.l],[exit.r,half]]:[[-half,half]]
  if(p.g.level===1){
    if(!stone)for(const x of [-half,half-.114]){
      p.face(x,s.y,x+.114,s.top,.038,F.Paint,h.trim)
    }
    if(s.y===h.foundation&&!h.garage) {
      // A thin projecting stone water table above the raised basement.
      const c=stone?0xb3a492:tint(h.trim,.87)
      for(const [a,b] of spans)p.slab(a,h.foundation-.093,b,h.foundation-.014,.069,-.006,stone?F.Stone:F.Paint,c,'rail')
    }
  }else{
    if(!stone) {
      for(const edge of [-1,1]){
        const x=edge*half
        const u=edge*(half-.114)
        p.return(u,s.y,s.top,edge===1?.038:.0,edge===1?.0:.038,F.Paint,tint(h.trim,.85))
        p.return(x,s.y,s.top,edge===1?.0:.038,edge===1?.038:.0,F.Paint,h.trim)
        p.face(Math.min(x,u)+.013,s.y,Math.max(x,u)-.013,s.top,.043,F.Paint,tint(h.trim,.96))
      }
    }
    if(s.top<h.eave-.001&&house.belt){
      p.slab(-half,s.top-.058,half,s.top-.004,.101,.004,F.Flashing,
        stone?0xaa9c84:tint(h.trim,.93),'rail')
      p.face(-half,s.top-.19,half,s.top-.165,.017,F.Metal,tint(s.paint,.67))
    }
    if(s.y===h.foundation&&!h.garage){
      for(const [a,b] of spans){
        p.slab(a,s.y-.046,b,s.y-.004,.095,.021,F.Flashing,tint(h.trim,.81),'rail')
        p.face(a,.149,b,Math.min(.255,s.y-.123),.007,F.Concrete,tint(house.baseTone,.68))
      }
    }
    if(stone&&!h.garage && (h.w>14 || (h.seed>>>8)%4===1)){
      // Bonded corner quoins alternate long bed and short header faces on
      // adjacent walls. Leave room for louvres at the ends of tight rows.
      const n=Math.round(h.floorHeight/.344),pitch=(s.top-s.y)/n
      const cast=h.w>19&&!house.prairie
      const colour=cast?0xc0ad93:tint(s.paint,1.19)
      for(const end of [-1,1]){
        const last=end===1?s.openings.at(-1):s.openings[0]
        const free=last?half+(end===1?-last.r:last.l)-last.shutters-.201:half
        if(free<.244)continue
        for(let j=0;j<n;j++){
          const len=Math.min(free,(j+e.side)%2===0?.504:.305)
          const a=end===1?half-len:-half
          const y=s.y+j*pitch
          const tone=tint(colour,.91+(h.seed+j*3)%5*.033)
          if(e.side===0 && house.detail<46){
            p.panel(a,y+.008,a+len,y+pitch-.008,.004,.042,.016,cast?F.Stone:F.Brick,tone)
          }else{
            p.face(a,y+.008,a+len,y+pitch-.008,.012,cast?F.Stone:F.Brick,tone)
          }
        }
      }
    }
    if(e.side===0&&!h.garage&&s.top===h.eave && h.w>10&&!house.prairie){
      const color=stone?0xcabda6:h.trim,m=stone?F.Stone:F.Paint
      const n=Math.floor(e.length/.383),pitch=e.length/n
      p.slab(-half,s.top-.079,half,s.top-.014,.134,-.001,m,color,'rail')
      for(let i=0;i<n;i++){
        const u=-half+pitch*(i+.5)
        if(house.detail>42)p.face(u-.064,s.top-.15,u+.064,s.top-.079,.093,m,color)
        else p.slab(u-.064,s.top-.15,u+.064,s.top-.079,.093,-.003,m,color,'post')
        p.ledge(u-.064,u+.064,s.top-.15,.093,0,m,tint(color,.85))
      }
    }
  }
}

/** Short horizontal basement windows and galvanised light wells. Leave
 * space for the porch, footpath, car track and narrow neighbouring lots. */
function basement(p:Plane,h:Home,house:House,e:Elevation) {
  if(h.garage||h.foundation<.546||e.clearance<.24)return
  const y0=Math.max(.233,h.foundation-.535),y1=h.foundation-.148
  const front=e.side===0, drive=e.side===1?h.drive===1:e.side===3&&h.drive===-1
  let n=0
  for(const o of e.floors[0].openings){
    if(o.kind!=='window'||o.bay)continue
    const x=(o.l+o.r)*.5
    if(front&&Math.abs(x-h.doorX)<h.porchWidth*.5+.775)continue
    if(n>1||(!front && n>0 && (o.seed&3)!==0))continue
    n++
    const l=x-.419,r=x+.419, trim=tint(house.baseTone,.79)
    const grille=h.foundation<.687
    if(p.g.level===1){
      p.face(l,y0,r,y1,.016,grille?F.Vent:F.Frosted,grille?0x4b4b46:0x75858a,true)
      p.surround(l-.047,y0-.041,r+.047,y1+.041,.056,.022,.049,F.Concrete,trim)
    } else {
      p.slab(l-.067,y0-.057,r+.067,y0-.019,.126,.004,F.Stone,trim,'rail')
      if(!grille){
        for(const dx of [-.14,.14])p.slab(x+dx-.015,y0,x+dx+.015,y1,.054,.013,F.Paint,trim,'post')
      }
      if(!drive && e.clearance>.68 && h.foundation<.94 && h.front>2.5){
        const rim=[[-.543,0],[-.543,.197],[-.426,.352],[-.273,.413],[.273,.413],[.426,.352],[.543,.197],[.543,0]]
        for(let i=1;i<rim.length;i++){
          const [a,d]=rim[i-1],[u,v]=rim[i]
          const A=p.p(x+a,.261,d),B=p.p(x+u,.261,v)
          p.g.quad(p.p(x+a,.139,d),p.p(x+u,.139,v),B,A,F.Metal,0x797b6f)
          p.g.quad(A,B,p.p(x+u*.96,.267,v*.944),p.p(x+a*.96,.267,d*.944),F.Flashing,0x979c8e)
          p.g.tri(p.p(x,.177,0),p.p(x+a,.177,d),p.p(x+u,.177,v),F.Concrete,0x584e40)
        }
      }
    }
  }
}

function elevation(p:Plane,h:Home,house:House,e:Elevation){
  const half=e.length*.5
  if(p.g.level===0){
    const door=e.floors[0].openings.find(o=>o.kind==='service')
    p.face(-half,.13,door?door.l:half,h.foundation,0,house.base,house.baseTone)
    if(door)p.face(door.r,.13,half,h.foundation,0,house.base,house.baseTone)
  }else basement(p,h,house,e)
  if(e.side!==0)courtyard(p,h,house,e)
  for(const s of e.floors){
    // At long range the inner lining doubles as cladding on secondary walls
    // and large upper storeys. Keep every pane in place. At medium range
    // the punched outer skin closes over the lining, flush with the corners.
    const upper=e.side===0&&s.y>h.foundation&&house.detail>28
    const deferred=s.openings.length>0&&(upper||e.side!==0)
    if(p.g.level===0 && s.openings.length){
      const door=s.openings.find(o=>o.kind==='service')
      p.face(-half,s.y,door?door.l:half,s.top,-.167,deferred?s.wall:F.Rubber,deferred?s.paint:0x272529)
      if(door){
        p.face(door.r,s.y,half,s.top,-.167,s.wall,s.paint)
        p.face(door.l,door.t,door.r,s.top,-.167,s.wall,s.paint)
      }
    }
    if(p.g.level===(deferred?1:0))field(p,e.length*.5,s)
    banding(p,h,house,e,s)
    for(const o of s.openings) {
      if(o.kind==='entry')entry(p,h,house,o)
      else if(o.kind==='service')serviceEntrance(p,h,house,o)
      else if(o.kind==='garage')garageDoor(p,h,o)
      else if(o.bay)bay(p,h,house,s,o)
      else if(o.oriel)oriel(p,h,house,s,o,e.side)
      else windowGroup(p,h,house,s,o,e.side)
    }
  }
}

export default function build(g:Builder,h:Home):void {
  const house=design(h)
  const directions=[[1,0],[0,-1],[-1,0],[0,1]]
  for(const e of house.elevations){
    const [tx,tz]=directions[e.side]
    const depth=(e.side%2?h.w:h.d)*.5
    const projection=clamp(e.clearance/.22,.16,1)
    const plane=new Plane(g,-depth*tz,depth*tx,tx,tz,projection)
    elevation(plane,h,house,e)
  }
}
