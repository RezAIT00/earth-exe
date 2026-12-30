import { clamp, rng } from '../../core/math'
import { Finish as F, type Home } from '../homes/contract'
import { masonry, type House, type Opening, type Storey } from './design'
import { Plane, tint } from './plane'
import { awning, fanlight, ironGuard, rise } from './details'

const glazing=-.088
const lead=0x343635
const lace=[0xd8ceaf,0xd2cec5,0xece1c7,0xb6b4a7,0xc0b9a4,0x9eaaa6]
const glass=[0xb7ced4,0xabbec0,0x97aeb2,0xaac1c9,0xb1bfc1,0xbec8c5]

function shutter(p:Plane,h:Home,house:House,o:Opening) {
  const {l,b,r,t,shutters:w}=o, c=house.shutter
  const solid=(h.seed>>>5)%3===1
  for(const side of [-1,1]){
    const x=side===1?r+.119:l-.119-w
    if(p.g.level!==2){
      p.face(x,b,x+w,t,.046,solid?F.Paint:F.Shutter,c,true)
    }else{
      // Raised stiles and continuous rails cast a thin perimeter shadow.
      p.surround(x,b,x+w,t,-.003,.067,.001,F.Paint,tint(c,.81))
      p.surround(x,b,x+w,t,.067,.056,.039,F.Paint,tint(c,1.09))
      p.face(x+.035,(b+t)*.5-.031,x+w-.035,(b+t)*.5+.031,.061,F.Paint,c)
      if(solid){
        const mid=(b+t)*.5
        for(const y of [b,mid])p.panel(x+.061,y+.054,x+w-.061,y+mid-b-.054,.046,.071,.031,F.Paint,tint(c,1.08))
      }
      if(house.age>.37){
        for(const y of [b+.071,t-.071]){
          const hinge=side===1?x:x+w-.087
          p.face(hinge,y-.016,hinge+.087,y+.016,.076,F.Metal,lead)
        }
      }
    }
  }
}

function header(p:Plane,h:Home,s:Storey,o:Opening,street:boolean) {
  const {l,r,t}=o
  if(masonry(s.wall)){
    // A projecting soldier course with a small fan over the opening.
    const stone=s.wall===F.Stone||((h.seed>>>6)%5===0)
    const c=stone?0xcabca5:tint(s.paint,.94)
    const length=r-l+.28
    p.slab(l-.14,t+.07,r+.14,t+.249,.072,-.008,stone?F.Stone:F.Concrete,
      stone?c:0xb4a18e,'all')
    if(!stone) {
      const n=Math.min(21,Math.round(length/.102))
      const k=length/n
      for(let j=0;j<n;j++){
        const y=t+.078, left=l-.14+j*k+.004, right=left+k-.009
        const splay=.10*((j+.5)/n-.5)
        const face=.079+((o.seed+j*41)%7)*.0016
        p.g.quad(p.p(left,y,face),p.p(right,y,face),
          p.p(right+splay,t+.241,face+.008),p.p(left+splay,t+.241,face+.008),
          F.Paint,tint(c,.87+((j*13+o.seed)%9)*.03))
      }
    }
    if(street){
      const cast=stone?F.Stone:F.Paint
      // Stepped ends of the brick arch and a small projecting drip course.
      for(const u of [l-.125,r+.125]){
        p.slab(u-.059,t+.035,u+.059,t+.089,.099,-.002,cast,tint(c,.97))
        p.slab(u-.088,t+.217,u+.088,t+.264,.104,-.002,cast,tint(c,1.06))
      }
      p.slab(l-.213,t+.257,r+.213,t+.283,.116,.004,cast,tint(c,1.07),'rail')
    }
    if(street && (stone || h.seed%4===0)){
      const mid=(l+r)*.5
      p.panel(mid-.097,t+.043,mid+.097,t+.284,.066,.132,.017,F.Stone,0xc7bda7)
    }
  }else{
    const c=h.trim
    p.slab(l-.127,t+.073,r+.127,t+.127,.091,.004,F.Paint,c)
    p.slab(l-.145,t+.123,r+.145,t+.153,.121,.0,F.Flashing,tint(c,.86),'rail')
  }
}

function sash(p:Plane,h:Home,house:House,o:Opening,k:number,street:boolean,rich:boolean) {
  const {l,r,b,t,count}=o
  const step=(r-l)/count,x=l+k*step
  const left=x+(k===0?.048:.038),right=x+step-(k===count-1?.048:.038)
  const span=right-left,height=t-b
  const prairie=house.prairie
  const meeting=b+height*(prairie?.675:.487)
  const c=house.grille
  const lateRail=!street && house.detail>43
  if(p.g.level===(lateRail?2:1)){
    p.face(left-.012,meeting-.023,right+.012,meeting+.027,-.028,F.Paint,c)
  }
  if(p.g.level===0){
    const random=rng(o.seed+k*433)
    const frosted=t-b<1.14 && !street
    p.face(x,b,x+step,t,glazing,frosted?F.Frosted:F.Glass,glass[Math.floor(random()*glass.length)],true)
  }else if(p.g.level===1){
    if(k)p.face(x-.039,b,x+.039,t,-.013,F.Paint,h.trim)
  }else{
    // Two sash depths, with the lower meeting rail closest to the street.
    if(k&&rich){
      p.return(x-.039,b,t,-.013,glazing,F.Paint,tint(c,.82))
      p.return(x+.039,b,t,glazing,-.013,F.Paint,tint(c,.82))
      p.face(x-.018,b+.035,x+.018,t-.035,.003,F.Paint,h.trim)
    }
    if(rich||count===1){
      p.surround(left,b+.039,right,t-.039,-.024,rich?-.058:glazing,.026,F.Paint,c)
    }else if(k===0){
      p.surround(l+.048,b+.039,r-.048,t-.039,-.024,glazing,.026,F.Paint,c)
    }
    if(rich)p.surround(left+.026,b+.065,right-.026,t-.065,-.058,glazing,.009,F.Rubber,lead)
    if(rich){
      p.ledge(left,right,meeting+.027,glazing,-.028,F.Paint,c)
      p.ledge(left,right,meeting-.023,-.028,glazing,F.Paint,tint(c,.78))
    }
    // The thin bars meet behind the sash and have independent front depths.
    const m=house.panes
    const split=m===3&&span>.61?3:2
    const grid=rich||m===2||o.oriel||o.shutters
    const bottom=prairie?meeting+.013:b+.064
    if(grid){
      for(let j=1;j<split;j++){
        const xx=left+span*j/split
        p.face(xx-.011,bottom,xx+.011,t-.062,-.044,F.Paint,c)
      }
      if(m===2 || prairie || (k===0&&rich)){
        const h1=prairie?.835:.752
        p.face(left+.025,b+h1*height-.011,right-.025,b+h1*height+.011,-.041,F.Paint,c)
        if(m===2) p.face(left+.025,b+.242*height-.011,right-.025,b+.242*height+.011,-.041,F.Paint,c)
      }
      if(prairie && street){
        // Prairie leaded art glass. Warm corner lights in the upper sash.
        for(const j of [1,split-1]){
          const xx=left+span*j/split,y=b+.835*height
          if(j===1&&split===2)continue
          p.g.quad(p.p(xx,y-.043,-.037),p.p(xx+.033,y,-.037),
            p.p(xx,y+.043,-.037),p.p(xx-.033,y,-.037),F.Shiny,0xbb9652)
        }
      }
    }
    // Selective half-lowered woven shades and a brass weight on the cord.
    // All are behind the glazing bars and above the glass backplane.
    const random=rng(o.seed+k*433)
    const shade=random()
    if(shade<.17){
      const drop=(.13+.51*random())*height
      const y=t-drop, colour=lace[Math.floor(random()*lace.length)]
      p.face(left+.021,y,right-.021,t-.058,-.078,F.Shutter,tint(colour,.87),true)
      p.face(left+.016,y-.023,right-.016,y+.005,-.071,F.Paint,tint(colour,.79))
      if(street&&rich){
        const u=right-.064
        p.face(u,y-.095,u+.007,y,-.073,F.Paint,0xb9ae91)
        p.face(u-.005,y-.119,u+.012,y-.089,-.071,F.Metal,0x796349)
      }
    }else if(shade<.34 && rich){
      const x1=left+.021,x2=right-.021
      const curtain=tint(lace[Math.floor(random()*lace.length)],.81)
      const gather=span*(.096+random()*.124)
      for(const side of [-1,1]){
        const a=side===1?x2-gather:x1
        const d=side===1?x2:x1+gather
        p.face(a,b+.07,d,t-.066,-.077,F.Board,curtain)
        p.face((a+d)*.5-.013,b+.07,(a+d)*.5+.013,t-.066,-.074,F.Paint,tint(curtain,.82))
      }
    }
  }
}

export function windowGroup(p:Plane,h:Home,house:House,s:Storey,o:Opening,side:number,facet=false) {
  if(side!==0 && p.g.level===0){
    // One continuous plate behind the grouped sashes. The narrow contrasting
    // backing remains visible as a frame until the punched outer wall streams in.
    const frame=house.detail<50||side===2&&s.y===h.foundation||masonry(s.wall)&&house.detail<60
    if(!o.oriel&&!o.shutters&&frame){
      const colour=masonry(s.wall)?h.trim:tint(h.accent,1.21)
      p.face(o.l-.114,o.b-.141,o.r+.114,o.t+.112,-.126,F.Paint,colour)
    }
    const opaque=o.t-o.b<1.14&&(!h.garage || o.t-o.b<.73 || o.seed%3===0)
    p.face(o.l,o.b,o.r,o.t,glazing,opaque?F.Frosted:F.Glass,glass[o.seed%glass.length],true)
    if(o.shutters>0 && house.detail<50)shutter(p,h,house,o)
    return
  }
  if(p.g.level!==0){
    if(o.arch){
      fanlight(p,h,house,s,o)
      o={...o,t:o.t-rise(o)-.042}
    }
    if(o.guard)ironGuard(p,h,o)
    if(o.shade)awning(p,h,o)
  }
  const {l,r,b,t}=o,street=side===0
  const stone=masonry(s.wall), t0=h.trim
  const rich=street||house.detail<=20||(house.detail<32&&side!==2)
  const projection=facet?.032:stone?.023:.052
  const inset=facet?.042:stone?.056:.09
  // Reserve complex stepped jambs for the near pass on very large homes.
  // Even at medium range the inset glazing still has a full, closed reveal.
  const lateCasing=!street&&(house.detail>39||h.garage&&house.detail>27)
  if(p.g.level===(lateCasing?2:1)){
    p.surround(l-inset,b-inset,r+inset,t+inset,lateCasing?0:.013,projection,inset,F.Paint,t0)
    const cap=stone?0xc9bda7:t0
    p.slab(l-inset-.026,b-.113,r+inset+.026,b-.036,.137,-.007,
      stone?F.Stone:F.Paint,cap,'rail')
  }
  if(p.g.level===1){
    // The return starts proud of the siding and terminates at the real
    // inset glass plane. A second, shallower contour is the exterior casing.
    p.surround(l,b,r,t,projection,glazing,.043,F.Paint,tint(t0,.81))
  }
  if(p.g.level===2){
    if(!lateCasing)p.surround(l-inset,b-inset,r+inset,t+inset,-.003,.013,0,F.Paint,tint(t0,.80))
    if(rich||street){
      p.slab(l-inset-.028,b-.14,r+inset+.028,b-.10,.104,.008,F.Paint,tint(t0,.86),'rail')
      for(const sign of [-1,1]){
        const xx=sign===1?r+inset+.026:l-inset-.026
        p.return(xx,b-.113,b-.036,sign===1?-.004:.137,sign===1?.137:-.004,F.Paint,tint(t0,.82))
      }
      if(!facet&&!o.arch&&!o.shade)header(p,h,s,o,street)
    }
  }
  if(o.shutters>0 && (p.g.level===2||p.g.level===1&&(street||house.detail>=50)))shutter(p,h,house,o)
  for(let i=0;i<o.count;i++)sash(p,h,house,o,i,street,rich)
}

/** A three-sided projecting oriel. The lower panel and head flashing
 * exactly meet all three facets. Its footprint stays outside the porch. */
export function bay(p:Plane,h:Home,house:House,s:Storey,o:Opening) {
  const {l,r,b,t}=o
  const v=clamp((r-l)*.206,.48,.69)
  const depth=.516+(o.seed%8)*.019
  const corners=[[l,0],[l+v,depth],[r-v,depth],[r,0]]
  const base=b-.345,top=t+.177
  const c=h.trim
  if(p.g.level===0) {
    // A single flat sash closes the volume at the far tier.
    p.face(l,b,r,t,glazing,F.Glass,glass[o.seed%glass.length],true)
    return
  }
  if(p.g.level===1){
    p.g.quad(p.p(l,top,0),p.p(l+v,top,depth),p.p(r-v,top,depth),p.p(r,top,0),F.Flashing,0x676057)
    p.g.quad(p.p(r,base,0),p.p(r-v,base,depth),p.p(l+v,base,depth),p.p(l,base,0),F.Paint,tint(c,.69))
  }else{
    // Bracket pairs tie the cantilever back to the raised foundation.
    for(const x of [l+v+.104,r-v-.104]){
      const a=x-.066,d=x+.066,k=depth-.066
      const bottom=base-.328
      p.slab(a-.008,base-.066,d+.008,base,k,-.004,F.Paint,tint(c,.86))
      p.slab(a,bottom,d,base-.066,.122,-.004,F.Paint,tint(c,.82))
      for(const u of [a,d]){
        p.g.tri(p.p(u,bottom+.018,.108),p.p(u,base-.066,k-.017),p.p(u,base-.066,.108),F.Paint,tint(c,.8))
      }
      p.g.quad(p.p(a,bottom+.018,.108),p.p(d,bottom+.018,.108),
        p.p(d,base-.066,k-.017),p.p(a,base-.066,k-.017),F.Paint,tint(c,.72))
    }
  }
  for(let j=0;j<3;j++){
    const [x,z]=corners[j],[u,w]=corners[j+1]
    const width=Math.hypot(u-x,w-z)
    const q=new Plane(p.g,x,p.oz+z,(u-x)/width,(w-z)/width)
    const opening:Opening={...o,l:.096,r:width-.096,bay:false,count:j===1&&width>1.39?2:1,seed:o.seed+3*j}
    if(p.g.level===1){
      q.face(0,base,width,b,0,F.Paint,tint(c,.93))
      q.face(0,t,width,top,0,F.Paint,c)
      q.face(0,b,.096,t,0,F.Paint,c)
      q.face(width-.096,b,width,t,0,F.Paint,c)
      for(let k=0;k<opening.count;k++){
        const pitch=(width-.192)/opening.count
        q.face(.096+pitch*k,b,.096+pitch*(k+1),t,glazing,F.Glass,glass[(o.seed+k+j)%glass.length],true)
      }
    }else{
      q.panel(.066,base+.039,width-.066,b-.154,0,.038,.04,F.Paint,tint(c,.92))
      q.slab(-.016,top-.063,width+.016,top+.018,.078,-.005,F.Flashing,0x827b6c)
    }
    windowGroup(q,h,house,s,opening,0,true)
  }
}
