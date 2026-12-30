import { Finish as F, type Home } from '../homes/contract'
import { type House, type Opening } from './design'
import { Plane, tint } from './plane'

// Cast-metal house numerals in a condensed signwriter's hand, on a 4 x 7 em grid.
const figures=[
  '103041463717060110','02112027','01103041420747','003041423323334446371706',
  '37300545','400003334446371706','4010010617374644331304','0040422417',
  '13334241301001021304061737464433','1737464130100103143443',
]
function plaque(p:Plane,house:House,center:number,y:number,metal:number) {
  const address=house.streetNumber
  const pitch=.057, left=center-address.length*pitch*.5
  const a=left-.037,b=center+address.length*pitch*.5+.037
  p.slab(a,y-.069,b,y+.069,.041,-.008,F.Metal,0x262d2b)
  p.surround(a+.006,y-.063,b-.006,y+.063,.043,.048,.006,F.Shiny,metal)
  for(let i=0;i<address.length;i++){
    const path=figures[Number(address[i])]
    const ox=left+i*pitch+.008
    for(let n=2;n<path.length;n+=2){
      p.stroke(ox+.009*Number(path[n-2]),y+.042-.012*Number(path[n-1]),
        ox+.009*Number(path[n]),y+.042-.012*Number(path[n+1]),.051,.010,F.Shiny,metal)
    }
  }
  for(const x of [a+.022,b-.022])p.pin(x,y,.041,.006,.005,F.Shiny,metal,5)
}

function lockset(p:Plane,x:number,y:number,c:number,side:number) {
  // Bevelled escutcheon, deadbolt, keyway, neck, knob and curved lever.
  p.panel(x-.038,y-.144,x+.038,y+.201,-.096,-.076,.008,F.Metal,tint(c,.83))
  p.pin(x,y+.135,-.077,.026,.031,F.Shiny,c,10)
  p.face(x-.003,y+.12,x+.003,y+.143,-.048,F.Rubber,0x211e1a)
  p.pin(x,y,-.079,.048,.022,F.Metal,c,9)
  p.g.tube(p.p(x,y,-.04),p.p(x,y,-.012),.026,F.Shiny,c,10,true,.034)
  p.g.tube(p.p(x,y,-.025),p.p(x-.123*side,y-.018,-.012),.015,F.Shiny,c,8,true,.011)
  for(const a of [-.102,.18])p.pin(x,y+a,-.077,.006,.005,F.Shiny,c,5)
}

export function entry(p:Plane,h:Home,house:House,o:Opening) {
  const {l,r,b,t}=o, x=(l+r)*.5
  const trim=h.trim,garage=h.garage
  const stained=!garage&&(h.seed%7===2||h.wall===F.Stucco)
  const c=garage?tint(h.accent,1.21):stained?0x855337:h.accent,mat=stained?F.Wood:F.Paint
  const accent=house.age<.41?0xbfc0b7:0xc69a56
  const bottom=b+(garage?1.21:house.prairie?1.53:1.135)
  if(p.g.level===0){
    p.face(l,b,r,t,-.096,mat,c)
    if(garage)p.face(l+.16,bottom,r-.16,t-.153,-.079,F.Frosted,0xb6c1b9,true)
    return
  }
  const edge=garage?.066:.091
  const lockSide=h.doorX>0?-1:1
  const topGlass=garage||house.prairie||(o.seed&1)!==0
  if(p.g.level===1){
    p.surround(l,b,r,t,.046,-.096,.054,F.Paint,tint(trim,.86))
    p.slab(l-edge,b,l,t+.084,.062,-.003,F.Paint,trim,'post')
    p.slab(r,b,r+edge,t+.084,.062,-.003,F.Paint,trim,'post')
    p.slab(l-.105,t,r+.105,t+.117,.077,-.005,F.Paint,trim)
    p.slab(l,b-.015,r,b+.041,.1,-.093,F.Flashing,0x716651)
    if(topGlass&&!garage)p.face(l+.16,bottom,r-.16,t-.153,-.079,F.Glass,0xb6c1b9,true)
    const divisions=topGlass?1:2
    for(let i=0;i<divisions;i++){
      const step=((topGlass?bottom:t)-b-.13)/divisions
      for(const x0 of [l+.157,x+.056]){
        const y=b+.147+i*step
        p.panel(x0,y,x0+(r-l)*.5-.209,y+step-.114,-.096,-.073,.032,mat,tint(c,1.10))
      }
    }
    return
  }
  if(topGlass){
    p.surround(l+.129,bottom-.031,r-.129,t-.122,-.093,-.051,.032,mat,tint(c,1.18))
    const n=garage?2:house.prairie?4:3
    for(let i=1;i<n;i++){
      const u=l+.16+(r-l-.32)*i/n
      p.slab(u-.012,bottom,u+.012,t-.153,-.048,-.079,mat,c,'post')
    }
    const v=(bottom+t-.153)*.5
    if(!house.prairie)p.slab(l+.16,v-.013,r-.16,v+.013,-.043,-.079,mat,c,'rail')
  }
  const handleX=x+lockSide*((r-l)*.5-.112)
  lockset(p,handleX,b+.974,accent,lockSide)
  for(const y of [b+.243,b+1.054,t-.21]){
    const u=x-lockSide*((r-l)*.5-.057)
    p.g.tube(p.p(u,y,-.055),p.p(u,y+.098,-.055),.011,F.Metal,tint(accent,.78),6,true)
  }
  p.slab(l+.059,b+.054,r-.059,b+.129,-.077,-.098,F.Metal,tint(accent,.76),'rail')
  if(garage)return
  const bellX=lockSide===1?r+.047:l-.047
  p.panel(bellX-.019,b+1.169,bellX+.019,b+1.285,.062,.078,.005,F.Metal,0x524943)
  p.pin(bellX,b+1.221,.078,.015,.014,F.Frosted,0xe4d8b8,8)
  p.slab(l-.155,t+.102,r+.155,t+.161,.116,.008,F.Paint,trim)
  p.slab(l-.171,t+.153,r+.171,t+.183,.14,-.003,F.Flashing,tint(trim,.89),'rail')
  plaque(p,house,x+lockSide*.904,b+1.568,accent)
  if(!topGlass){
    p.pin(x,b+1.605,-.095,.038,.022,F.Shiny,accent,10)
    p.pin(x,b+1.605,-.058,.006,.011,F.Rubber,0x1b2022,8)
  }
  if((house.prairie||!topGlass) && (h.seed%4!==2 || h.porchDepth<=.85 || h.porchWidth<=3.16)){
    const y=b+1.223
    p.panel(x-.155,y-.037,x+.155,y+.037,-.096,-.044,.009,F.Shiny,accent)
    p.face(x-.133,y-.016,x+.133,y+.019,-.042,F.Rubber,0x232021)
    p.slab(x-.134,y+.009,x+.134,y+.038,-.030,-.052,F.Metal,accent,'rail')
  }
}

export function garageDoor(p:Plane,h:Home,o:Opening) {
  const {l,r,b,t}=o,width=r-l
  const warm=h.seed%6===0
  const carriage=warm||h.seed%5<=1
  const c=warm?0x946340:h.seed%5===1?h.accent:h.seed%3===0?tint(h.paint,.74):tint(h.trim,.93)
  const mat=warm?F.Wood:F.Paint
  const trim=h.trim
  const height=(t-b-.068)/4
  const columns=width>4.3?8:width>3.18&&!carriage?5:4
  const pitch=(width-.166)/columns
  const glass=h.seed%4!==1
  if(p.g.level===0){
    p.face(l,b,r,t,-.102,mat,c)
    // A continuous clerestory makes even the distant carriage doors legible.
    if(glass)p.face(l+.125,b+.098+3*height,r-.125,b-.024+4*height,-.085,F.Frosted,0x9eaeaf,true)
    return
  }
  if(p.g.level===1){
    p.surround(l,b,r,t,.041,-.102,.041,F.Paint,tint(trim,.81))
    p.slab(l-.121,b,l,t+.101,.046,-.005,F.Paint,trim,'post')
    p.slab(r,b,r+.121,t+.101,.046,-.005,F.Paint,trim,'post')
    p.slab(l-.146,t,r+.146,t+.139,.085,-.005,F.Paint,trim)
    p.slab(l+.019,b,r-.019,b+.061,-.064,-.115,F.Rubber,0x282521,'rail')
    for(let i=1;i<4;i++){
      const y=b+.037+i*height
      p.face(l+.035,y-.007,r-.035,y+.007,-.094,F.Rubber,0x4b4840)
    }
  }
  for(let i=0;i<4;i++)for(let j=0;j<columns;j++){
    const x=l+.083+j*pitch,y=b+.037+i*height
    const l0=x+.042,r0=x+pitch-.042
    const y0=y+.061,y1=y+height-.061
    const pane=glass && i===3
    if(p.g.level===1) {
      if(pane){
        if(j)p.face(l0-.084,y0,l0,y1,-.072,F.Paint,c)
        p.surround(l0-.022,y0-.022,r0+.022,y1+.022,-.102,-.062,.026,F.Paint,c)
      }else p.panel(l0,y0,r0,y1,-.102,-.074,.036,mat,tint(c,1.035))
    }else if(pane){
      p.slab((l0+r0)*.5-.008,y0,(l0+r0)*.5+.008,y1,-.06,-.087,F.Paint,c,'post')
      p.slab(l0,y0+.211,r0,y0+.23,-.054,-.086,F.Paint,c,'rail')
    }else{
      p.surround(l0+.046,y0+.046,r0-.046,y1-.046,-.068,-.046,.014,mat,tint(c,.81))
      p.panel(l0+.061,y0+.061,r0-.061,y1-.061,-.042,-.035,.02,mat,tint(c,.97))
    }
  }
  if(p.g.level!==2)return
  const mid=(l+r)*.5
  const metal=0x3b3931
  for(const edge of [l+.041,r-.041])p.slab(edge-.012,b+.056,edge+.012,t-.033,-.059,-.102,F.Rubber,0x45423a,'post')
  if(carriage){
    p.slab(mid-.011,b+.062,mid+.011,t-.04,-.06,-.102,F.Metal,tint(c,.55),'post')
    for(const f of [-1,1]){
      const x=mid+f*.126,y=b+.80
      p.pin(x,y,-.101,.119,.021,F.Metal,metal)
      p.pin(x,y+.154,-.101,.119,.021,F.Metal,metal)
      p.g.tube(p.p(x,y,.019),p.p(x,y+.154,.019),.013,F.Metal,metal,6,true)
      const xx=mid+f*(width*.5-.067),end=xx-f*width*.118
      // The upper pintles attach to the top opaque rail, below the glass.
      for(const a of [b+.258,b+.037+height*3-.047]){
        p.g.quad(p.p(xx,a-.032,-.028),p.p(end,a-.012,-.028),
          p.p(end,a+.012,-.028),p.p(xx,a+.032,-.028),F.Metal,metal)
        for(const xx1 of [xx,end])p.pin(xx1,a,-.102,.081,.016,F.Metal,metal,6)
      }
    }
  }else{
    const y=b+.238
    for(const x of [mid-.099,mid+.099])p.pin(x,y,-.103,.114,.018,F.Metal,metal,7)
    p.g.tube(p.p(mid-.104,y,.01),p.p(mid+.104,y,.01),.014,F.Shiny,0x686763,8,true)
    p.pin(mid,b+.83,-.101,.089,.037,F.Shiny,0x9e978b,9)
    p.face(mid-.003,b+.818,mid+.003,b+.848,-.009,F.Rubber,0x211e1a)
  }
  p.slab(l-.153,t+.114,r+.153,t+.167,.113,-.012,F.Flashing,tint(trim,.88))
}
