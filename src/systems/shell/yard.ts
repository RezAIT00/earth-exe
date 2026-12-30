import { Finish as F, type Home } from '../homes/contract'
import { masonry, type Elevation, type House, type Opening, type Storey } from './design'
import { Plane, tint } from './plane'
import { windowGroup } from './window'

/** The kitchen vestibule sits inside the original footprint. All step nosings
 * remain behind the exterior surface, so the walking path in the alley is clear.
 * The step count follows the actual height of the raised first floor. */
export function serviceEntrance(p:Plane,h:Home,house:House,o:Opening) {
  const {l,r,t,b}=o,x=(l+r)/2
  const n=Math.ceil((b-.162)/.18),run=.239,step=(b-.162)/n,d=run*n
  const c=h.seed%5===0?0x885334:h.accent
  const lining=tint(h.trim,.74)
  if(p.g.level===0){
    p.return(l,.13,t,-d,.017,F.Paint,lining)
    p.return(r,.13,t,.017,-d,F.Paint,lining)
    p.ledge(l,r,t,.017,-d,F.Paint,tint(lining,.79))
    p.face(l,.13,r,t,-d,F.Paint,c)
    return
  }
  const a=l+.12,u=r-.12
  const rail=house.age>.46?0x3b3c38:0x575750
  const finish=house.age>.52?F.Wood:F.Concrete
  const tread=finish===F.Wood?0x94806a:0xb5aaa1
  const lite=b+(house.prairie?.81:h.seed%3===0?1.43:1.14)
  if(p.g.level===1){
    for(let i=0;i<n;i++){
      const z=-i*run,y=.162+step*(i+1)
      p.face(l,i===0?.13:y-step,r,y,z,finish,tint(tread,.76))
      p.ledge(l,r,y,z-run,z,finish,tread)
    }
    p.surround(l,b,r,t,.012-d,.077-d,.096,F.Paint,lining)
    p.face(a+.058,lite,u-.058,t-.202,.025-d,h.seed%5===1?F.Frosted:F.Glass,0x9baeb2,true)
    p.surround(a+.028,lite-.03,u-.028,t-.172,.002-d,.059-d,.031,F.Paint,tint(c,1.26))
    if(h.seed%3!==0)p.panel(a+.032,b+.16,u-.032,lite-.091,-d,.049-d,.055,F.Paint,tint(c,1.08))
    else for(const j of [a+.032,x+.022])p.panel(j,b+.16,j+x-a-.054,lite-.091,-d,.049-d,.042,F.Paint,tint(c,1.08))
    for(const j of [l-.104,r])p.face(j,.163,j+.104,t+.022,.046,F.Paint,h.trim)
    p.slab(l-.149,t,r+.149,t+.145,.08,-.017,F.Paint,h.trim,'rail')
    // Short sloped storm hood above the head clearance, with a folded drip edge.
    const depth=house.prairie?.382:.304
    const a0=l-.184,a1=r+.184
    p.g.quad(p.p(a0,t+.132,depth),p.p(a1,t+.132,depth),
      p.p(a1,t+.268,0),p.p(a0,t+.268,0),F.Flashing,rail)
    p.face(a0,t+.091,a1,t+.132,depth,F.Metal,tint(rail,.87))
    return
  }
  for(const s of [-1,1]){
    const j=s===1?r:l
    p.return(j,.164,t,s===1?.046:0,s===1?0:.046,F.Paint,lining)
    const side=j-s*.09
    if(n>=3){
      p.g.tube(p.p(side,1.011,-.026),p.p(side,b+.803,-d+.16),.022,F.Metal,rail,6)
      for(const i of [0,n-1]){
        const z=i===0?-.026:-d+.16,y=i===0?1.011:b+.803
        p.g.tube(p.p(j,y-.035,z),p.p(side,y,z),.016,F.Metal,rail,5)
      }
    }
    p.g.tube(p.p(j,t-.127,.024),p.p(j,t+.142,house.prairie?.361:.285),.021,F.Metal,rail,5)
  }
  for(let i=0;i<n;i++){
    const z=-i*run,y=.162+step*(i+1)
    p.slab(l+.006,y-.031,r-.006,y+.003,z+.021,z-.023,finish,tint(tread,1.08),'rail')
  }
  p.face(x-.019,lite,x+.019,t-.202,.051-d,F.Paint,lining)
  for(const f of (h.seed%3===0?[.5]:[.333,.667])){
    const y=lite+f*(t-.202-lite)
    p.face(a+.055,y-.016,u-.055,y+.016,.056-d,F.Paint,lining)
  }
  p.pin(u-.038,b+.978,-d,.073,.037,F.Shiny,0xad8c5d,8)
  // Small gooseneck porch light to the latch side of the door.
  p.pin(r+.051,b+1.718,.041,.108,.041,F.Metal,rail)
  p.g.tube(p.p(r+.051,b+1.539,.145),p.p(r+.051,b+1.707,.145),.06,F.Lamp,0xffe1b1,6,true,.078)
  p.g.tube(p.p(r+.051,b+1.69,.145),p.p(r+.051,b+1.75,.145),.109,F.Metal,rail,6,true,.042)
}

/** A cantilevered box of windows. The upper projection and soffit stay in
 * the base mesh. The shallow ground-floor returns stream with the casing. */
export function oriel(p:Plane,h:Home,house:House,s:Storey,o:Opening,side:number) {
  const d=o.oriel!,[x,,z]=p.p(0,0,d)
  const q=new Plane(p.g,x,z,p.tx,p.tz)
  const l=o.l-.146,r=o.r+.146,b=o.b-.261,t=o.t+.182
  const body=house.prairie?tint(h.accent,1.27):tint(h.trim,.89)
  const mat=house.prairie?F.Board:F.Paint
  if(p.g.level===0)q.face(l,b,r,t,-.114,mat,body)
  if(p.g.level===(d>.2?0:1)){
    p.return(l,b,t,d-.114,-.167,mat,body)
    p.return(r,b,t,-.167,d-.114,mat,body)
    p.ledge(l,r,t,-.167,d-.114,F.Flashing,0x66635c)
    p.ledge(l,r,b,d-.114,-.167,mat,tint(body,.75))
  }
  if(p.g.level===1){
    q.surround(l,b,r,t,-.114,.015,.079,mat,body)
    q.face(l+.053,b+.035,r-.053,o.b-.056,-.017,mat,body)
    q.slab(l-.036,t-.072,r+.036,t+.027,.089,-.129,F.Flashing,tint(h.accent,1.17),'rail')
    q.face(l-.028,b-.021,r+.028,b+.051,.056,F.Paint,h.trim)
  }else if(p.g.level===2){
    for(const end of [l+.075,r-.075]){
      // Projected returns meet the original wall at the springing point.
      q.slab(end-.038,b+.03,end+.038,t-.054,.044,-.119,F.Paint,h.trim,'post')
      p.g.tube(p.p(end,b-.232,.009),p.p(end,b,d-.033),.055,F.Paint,h.trim,4)
    }
    for(let i=0;i<o.count;i++){
      const a=l+.092+i*(r-l-.184)/o.count
      q.panel(a+.031,b+.061,a+(r-l-.184)/o.count-.031,b+.127,-.016,.019,.017,F.Paint,tint(body,1.18))
    }
  }
  windowGroup(q,h,house,s,o,side,true)
}

function trellis(p:Plane,h:Home,x:number) {
  const y=.295,t=h.garage?1.94:2.176
  const c=h.seed%3?0x876e53:tint(h.accent,1.28)
  const a=x-.487,u=x+.487
  if(p.g.level===1){
    for(const j of [a,u])p.face(j-.029,y,j+.029,t+.048,.103,F.Wood,c)
    for(const j of [y+.083,t-.082])p.face(a-.06,j-.034,u+.06,j+.034,.119,F.Wood,c)
    return
  }
  // Clip both families of diagonal battens to the inner rectangle.
  const height=t-y-.164,width=u-a
  for(const sign of [-1,1])for(let i=-4;i*.231<height;i++){
    const v=i*.231,start=Math.max(0,-v),end=Math.min(width,height-v)
    if(end-start<.053)continue
    const at=(offset:number)=>sign>0?a+offset:u-offset
    p.stroke(at(start),y+.082+v+start,at(end),y+.082+v+end,
      sign>0?.074:.087,.032,F.Wood,tint(c,sign>0?.89:1.05))
  }
  for(const j of [a,u])for(const k of [y+.082,t-.082]){
    p.slab(j-.023,k-.026,j+.023,k+.026,.104,-.005,F.Metal,0x554c3f,'rail')
    p.face(j-.009,k-.009,j+.009,k+.009,.124,F.Shiny,0xa8a184)
  }
}

/** Enamel meter cabinet and a short run of galvanized conduit in a free
 * service bay. Nothing is shared with the aerial utility drop. */
function meter(p:Plane,x:number){
  const grey=0x87887e,cap=0x64665e
  if(p.g.level===1){
    p.slab(x-.144,1.054,x+.144,1.461,.124,-.004,F.Metal,grey)
    p.face(x-.025,.18,x+.025,1.055,.073,F.Metal,cap)
    return
  }
  p.slab(x-.159,1.445,x+.159,1.484,.155,-.005,F.Flashing,cap,'rail')
  p.pin(x,1.302,.123,.048,.094,F.Metal,cap,8)
  p.face(x-.065,1.261,x+.065,1.346,.174,F.Paint,0xe1dcbc)
  p.face(x-.039,1.299,x+.039,1.326,.177,F.Rubber,0x262927)
  for(const y of [.299,.936])p.slab(x-.051,y,x+.051,y+.036,.085,.004,F.Metal,grey,'rail')
}

export function courtyard(p:Plane,h:Home,house:House,e:Elevation){
  const half=e.length*.5
  if(e.screen!==undefined&&p.g.level>0){
    if(e.side===(h.drive===-1?3:1))meter(p,e.screen)
    else trellis(p,h,e.screen)
  }
  if(h.garage && e.side===2 && p.g.level>0){
    const door=e.floors[0].openings.find(o=>o.kind==='entry')
    if(door){
      const x=(door.l+door.r)/2,t=door.t+.164
      // Aluminium rain cap and small utility light above the service door.
      if(p.g.level===1){
        p.slab(x-.672,t-.068,x+.672,t-.014,.218,.003,F.Flashing,tint(h.accent,1.25),'rail')
        p.face(x-.12,t+.017,x+.12,t+.092,.098,F.Lamp,0xe9d5b7)
      }else{
        p.surround(x-.14,t-.006,x+.14,t+.115,0,.099,.023,F.Metal,0x4c4d47)
        for(const u of [x-.596,x+.596])p.g.tube(p.p(u,t-.229,.038),p.p(u,t-.064,.203),.021,F.Metal,0x575a55,4)
      }
    }
  }
  if(!h.garage||masonry(h.wall)||h.seed%5===2)return
  const entry=e.floors[0].openings.find(o=>o.kind==='entry')
  const spans=entry?[[-half,entry.l-.067],[entry.r+.067,half]]:[[-half,half]]
  const c=house.age>.55?0x906a55:tint(h.paint,.71)
  const mat=house.age>.55?F.Brick:F.Board
  const top=house.age>.55?.71:.565
  for(const [a,b] of spans){
    if(p.g.level===0)p.face(a,.178,b,top,.004,mat,c)
    if(p.g.level===1)p.slab(a,top-.036,b,top+.041,.066,-.004,F.Flashing,tint(h.trim,.92),'rail')
    if(p.g.level===2)p.face(a,.169,b,.231,.023,F.Concrete,tint(house.baseTone,.73))
  }
}
