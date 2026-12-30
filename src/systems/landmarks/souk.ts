import type {XZ} from '../../core/types'
import {rng} from '../../core/math'
import {finish,lobby,iron,warm,steel,louver,type Model,type Point,type Finish} from './model'
import {court,loggia,rimPlans,souk,roofHouses,towers} from './souk-site'
import {palm} from './marina'
import {rectangle} from './plan'

const shell=finish(0xc6a578,37,1.09,2),limestone=finish(0xe4c99e,37,1.23,1.6)
const clay=finish(0xb38e65,37,1.2,1.37),gypsum=finish(0xe7d5b4,37,1.28,1.5)
const walnut=finish(0x553526),screens=finish(0x593e2e,5,.37,.205),lintel=finish(0x88613e)
const flint=finish(0x594e43),shade=finish(0x332d25),membrane=finish(0x987f64,15)
const glass=finish(0x345162,16,1.39,4.54)
const gold=finish(0xb89355,1),rail=finish(0x425963,1)
const chalk=finish(0xe1d7c6,37,1.3,2.2)

export function frontage(m:Model,a:XZ,b:XZ){
  const dx=b[0]-a[0],dz=b[1]-a[1],width=Math.hypot(dx,dz)
  const u=dx/width,v=dz/width
  const pt=(s:number,y:number,d:number):Point=>[a[0]+u*s+v*d,y,a[1]+v*s-u*d]
  function face(l:number,r:number,bottom:number,top:number,d:number,f:Finish){
    m.face([pt(l,bottom,d),pt(l,top,d),pt(r,top,d),pt(r,bottom,d)],f,
      [l,l,r,r],[bottom,top,top,bottom])
  }
  function band(l:number,r:number,y:number,f:Finish,h:number,outer:number,inner=0){
    m.beam(pt(l,y,(outer+inner)/2),pt(r,y,(outer+inner)/2),outer-inner,f,h)
  }
  return {pt,width,face,band}
}

// A row of cut stone arches. The intrados runs all the way to the shopfront,
// so the lips catch sunlight and leave the glazing in shade at grazing angles.
function bay(m:Model,F:ReturnType<typeof frontage>,l:number,r:number,y:number,level:number){
  const {pt,face,band}=F
  const deep=level===0?1.2:1.49
  const a=(r+l)*.5,span=(r-l)*.405
  const h=y+4.4,spring=y+2.18
  const f=level===0?limestone:shell
  const steps=m.high?10:6
  const arch=(t:number)=>{
    const rad=Math.abs(2*t-1)
    return [a+span*(2*t-1),spring+1.91*Math.sqrt(Math.max(0,(1-rad)*(1+.375*rad)))]
  }
  band(l,a-span,(y+h)*.5,f,h-y,deep,.14)
  band(a+span,r,(y+h)*.5,f,h-y,deep,.14)
  for(let j=0;j<steps;j++){
    const [x,p]=arch(j/steps),[z,q]=arch((j+1)/steps)
    m.face([pt(x,p,deep),pt(x,h,deep),pt(z,h,deep),pt(z,q,deep)],f)
    m.face([pt(x,p,.16),pt(x,p,deep),pt(z,q,deep),pt(z,q,.16)],clay)
    if(m.high)m.detail(()=>m.face([pt(x,p,deep+.026),pt(x,p+.127,deep+.026),pt(z,q+.127,deep+.026),pt(z,q,deep+.026)],gypsum))
  }
  if(level){
    band(l,r,y+.58,walnut,.79,deep+.065,deep-.18)
    band(l,r,y+1.01,lintel,.105,deep+.13,deep-.17)
    face(l+.12,r-.12,y+.28,y+.88,deep+.076,screens)
  }
  if(m.high)m.detail(()=>{
    for(const sign of [-1,1]){
      const x=a+sign*(span+.09)
      m.strut(pt(x,y+.13,deep),pt(x,spring,deep),.175,gypsum)
      band(x-.161,x+.161,spring-.06,limestone,.18,deep+.14,deep-.19)
      band(x-.18,x+.18,y+.26,clay,.48,deep+.145,deep-.26)
    }
    if(!level){
      m.strut(pt(a,h-.35,.69),pt(a,y+3.19,.69),.054,iron)
      m.strut(pt(a,y+2.84,.69),pt(a,y+3.2,.69),.238,warm,.27)
    }else for(let j=0;j<5;j++){
      const s=l+(.5+j)*(r-l)/5
      m.strut(pt(s,y+.16,deep+.111),pt(s,y+.985,deep+.111),.049,lintel)
    }
  })
}

function parapet(m:Model,plan:XZ[],y:number,height:number,crenels:boolean){
  for(let i=0;i<plan.length;i++){
    const {band,width:w}=frontage(m,plan[i],plan[(i+1)%plan.length])
    band(0,w,y+height*.5,shell,height,.13,-.4)
    band(-.06,w+.06,y+height,gypsum,.165,.24,-.51)
    if(crenels){
      const n=Math.max(2,Math.round(w/1.9)),step=w/n
      for(let k=0;k<n;k++){
        const x=step*(k+.5)
        band(x-.34,x+.34,y+height+.24,limestone,.396,.077,-.35)
      }
    }
  }
}
function windTower(m:Model,x:number,z:number,h:number){
  const shellPlan=rectangle(6.3,6.3,x,z)
  m.loft(shellPlan,shellPlan,20.1,h-.91,shade,flint)
  for(let i=0;i<4;i++){
    const F=frontage(m,shellPlan[i],shellPlan[(i+1)%4])
    const {band,face,pt}=F
    face(.25,6.05,22.2,h-1.11,.11,screens)
    for(let j=0;j<=4;j++){
      const u=j*1.575
      band(u-.195,u+.195,(21.65+h-.76)/2,j%4?limestone:shell,h-22.41,.5,-.26)
    }
    for(const y of [22.21,h-1.23,h-.804]){
      band(-.49,6.79,y,gypsum,.324,.54,-.02)
    }
    if(m.high)m.detail(()=>{
      for(let j=0;j<7;j++){
        const u=.34+.938*j
        m.strut(pt(u,h-1.51,.09),pt(u,h-1.51,.964),.098,walnut)
        m.strut(pt(u,22.27,.19),pt(u,22.27,1.22),.137,walnut)
      }
    })
  }
  m.box(x,z,7.48,7.48,h-.7,h-.32,limestone,clay)
  m.box(x,z,6.86,6.86,h-.32,h,shell,gypsum)
}


const sail=finish(0xdccdad,37),grape=finish(0x794531),reed=finish(0x787455,37)
const grille=finish(0x39271d,1),cushion=finish(0xad7855,37),leaf=finish(0x40582d)
export function canopy(m:Model,x:number,y:number,z:number,r:number,color:Finish){
  m.strut([x,y,z],[x,y+2.57,z],.055,iron)
  m.drum(x,z,r,y+2.22,y+2.58,color,8,.126,color,clay)
  m.drum(x,z,r,y+2.124,y+2.225,color,8,r,null)
  if(m.high)m.detail(()=>{
    m.drum(x,z,.432,y+.776,y+.825,walnut,8)
    for(const k of [-1,1]){
      m.box(x+.64*k,z,.437,.55,y+.424,y+.5,cushion)
      m.box(x+.83*k,z,.061,.55,y+.29,y+.921,walnut)
    }
  })
}
const bedroom=finish(0x234352,10,1.11,3.64)
const plaster=finish(0xddc3a2,37,1.04,1.24),earthen=finish(0xc39776,37,1.65,1.12)
const screenWood=finish(0x593d2e,5,.238,.159)

// Project rooms in groups, breaking the silhouette at the party walls.
function apartments(m:Model,F:ReturnType<typeof frontage>,edge:number,count:number){
  const {pt,face,band,width}=F
  const w=width/count
  for(let i=0;i<count;i++){
    const phase=(i+edge*7)%11
    const forward=phase===0||phase===5||phase===6
    const balcony=forward||phase===8||phase===3||phase===4
    const f=forward?gypsum:phase<5?plaster:earthen
    const l=i*w,r=l+w,center=(l+r)*.5
    const h=forward?21.67:21.31,d=forward?1.272:balcony?.674:.267
    const post=forward?.582:.398
    band(l,l+post,(h+10.31)*.5,f,h-10.31,d,.029)
    band(r-post,r,(h+10.31)*.5,f,h-10.31,d,.029)
    for(let k=0;k<3;k++){
      const y=10.33+k*3.64,bottom=y+(balcony?.21:.725),head=y+3.04
      const border=balcony?post:post+.38
      const a=l+border,b=r-border
      face(l+post,r-post,y,y+3.62,.095,f)
      face(a,b,bottom,head,.156,bedroom)
      if(m.high)m.detail(()=>{
        for(const u of [a,b,center])face(u-.075,u+.075,bottom,head,.185,walnut)
        face(a,b,head-.55,head-.46,.188,lintel)
        face(a-.08,b+.08,bottom-.091,bottom+.029,.259,clay)
      })
      if(balcony){
        const deck=d+.23
        band(l,r,y+.11,f,.286,deck,-.028)
        face(a,b,y+.229,y+.936,deck-.04,screenWood)
        band(a,b,y+.995,walnut,.093,deck+.035,deck-.18)
        if(k===2||phase===3||forward&&k===1){
          const n=m.high?8:4
          const arc=(i:number)=>y+2.421+.71*Math.sqrt(Math.max(0,1-(2*i/n-1)**2))
          for(let j=0;j<n;j++){
            const left=a+(b-a)*j/n,right=a+(b-a)*(j+1)/n
            m.face([pt(left,arc(j),d),pt(left,y+3.64,d),pt(right,y+3.64,d),pt(right,arc(j+1),d)],f)
            m.face([pt(left,arc(j),.128),pt(left,arc(j),d),pt(right,arc(j+1),d),pt(right,arc(j+1),.128)],clay)
          }
        }
      }else if(k===2||phase%2===0)band(a-.13,b+.13,head+.081,walnut,.152,.82,.08)
    }
    band(l-.04,r+.04,h+.041,f,.356,d+.124,-.32)
    if(forward)band(l-.142,r+.142,h+.299,limestone,.159,d+.31,-.37)
  }
}

function roofCourt(m:Model,random:()=>number){
  // A shallow glazed lantern with bronze seams in the centre of the souk.
  const x=-1,z=4,r=9,n=m.high?18:12
  m.drum(x,z,r+.8,17.54,18.07,clay,n,r+.8,gypsum)
  m.drum(x,z,r,18.06,19.43,lobby,n,6.6)
  m.drum(x,z,6.77,19.4,19.63,gold,n,6.71)
  m.drum(x,z,6.6,19.57,20.31,glass,n,1.591,steel)
  for(let i=0;i<n;i++){
    const dx=Math.cos(i*2*Math.PI/n),dz=Math.sin(i*2*Math.PI/n)
    m.strut([x+dx*9.05,18.05,z+dz*9.05],[x+dx*6.63,19.45,z+dz*6.63],.132,lintel)
    m.strut([x+dx*6.66,19.6,z+dz*6.66],[x+dx*1.52,20.35,z+dz*1.52],.125,lintel)
  }
  for(const [x,z] of [[-23,22],[15,16],[.5,-24.1]]){
    m.drum(x,z,1.39,17.56,18.14,shell,8,1.54,leaf)
    palm(m,x,z,18.11,3.71+random()*1.1,random)
  }
  for(const [u,v] of [[5,26],[9,23],[13,20],[19,17],[23,14],[-30,11],[-28,15],[-25,18]]){
    canopy(m,u,17.66,v,1.85,random()>.68?reed:sail)
  }
}
function terraces(m:Model,F:ReturnType<typeof frontage>,j:number,n:number,w:number,random:()=>number){
  const {pt,band,face}=F
  if(j!==0&&j!==5&&j!==1&&j!==4)return
  const r=F.width
  // Dining decks project over the promenade. A dark recess between levels
  // separates shop windows, the scalloped arcade and the balustrade.
  band(.46,r-.46,.375,clay,.43,4.65,1.34)
  band(.41,r-.41,.625,limestone,.133,4.69,1.39)
  band(.44,r-.44,1.61,grille,.081,4.64,4.49)
  band(.44,r-.44,1.03,grille,.069,4.64,4.48)
  for(let i=0;i<n;i++){
    const s=w*(i+.5)
    const [x,,z]=pt(s,.69,3.04)
    if(i%5!==3&&i%5!==0){
      canopy(m,x,.69,z,1.51,i%9>6?grape:sail)
    }else if(i%5===0){
      m.drum(x,z,.83,.66,1.27,walnut,8,.96,leaf)
      palm(m,x,z,1.15,3.53+random()*.57,random)
    }
    if(i%4===1){
      band(i*w,(i+1)*w,6.01,walnut,1.08,2.29,1.36)
      face(i*w+.13,(i+1)*w-.13,5.69,6.36,2.31,screens)
      band(i*w-.14,(i+1)*w+.14,8.48,grape,.163,2.47,1.22)
      band(i*w-.14,(i+1)*w+.14,8.31,lintel,.061,2.47,2.21)
    }
    if(m.high)m.detail(()=>{
      for(let k=0;k<6;k++){
        const u=w*(i+(k+.5)/6)
        m.strut(pt(u,.61,4.54),pt(u,1.61,4.54),.047,grille)
      }
      for(const q of [-1,1]){
        const u=s+q*w*.178
        m.strut(pt(u,.66,.121),pt(u,4.49,.121),.082,iron)
        m.strut(pt(u,5.63,.163),pt(u,9.07,.163),.082,walnut)
        m.strut(pt(u,10.41,.184),pt(u,11.32,.184),.069,grille)
      }
    })
  }
}

export function market(m:Model){
  const p=souk.plan,rngLocal=rng(34361)
  m.loft(p,p,0,10.07,glass,membrane)
  m.loft(loggia,loggia,9.97,17.63,shell,membrane)
  for(const plan of rimPlans)m.loft(plan,plan,17.615,21.33,shell,membrane,null,false)
  for(let j=0;j<p.length;j++){
    const F=frontage(m,p[j],p[(j+1)%p.length])
    const n=Math.round(F.width/5.21),w=F.width/n
    terraces(m,F,j,n,w,rngLocal)
    F.band(-.25,F.width+.25,.43,flint,.56,1.59,-.15)
    F.band(-.11,F.width+.11,5.09,clay,.43,1.69,-.21)
    F.band(-.13,F.width+.13,5.36,gypsum,.21,1.94,-.17)
    F.band(-.21,F.width+.21,9.93,limestone,.405,1.83,-.22)
    F.band(-.21,F.width+.21,10.27,walnut,.245,2.21,-.23)
    for(let i=0;i<n;i++){
      const l=i*w,r=l+w
      bay(m,F,l,r,.54,0)
      bay(m,F,l,r,5.45,1)
      if(i%4===1||i===n-1){
        F.band(l-.42,l+.42,5.87,clay,10.44,1.76,-.22)
        F.band(l-.52,l+.52,11.17,gypsum,.225,1.88,-.32)
      }
      if(m.high&&i%3!==2)m.detail(()=>{
        const d=.145+rngLocal()*.12
        F.band(l+.32,r-.32,10.01,warm,d,1.945,1.81)
      })
    }
    const U=frontage(m,loggia[j],loggia[(j+1)%p.length])
    apartments(m,U,j,n)
    const C=frontage(m,court[(j+1)%p.length],court[j])
    const num=Math.round(C.width/4.2)
    for(let i=0;i<num;i++){
      const mid=C.width*(i+.5)/num
      C.face(mid-1.21,mid+1.21,18.05,20.86,.098,bedroom)
    }
    C.band(0,C.width,21.52,limestone,.46,.23,-.42)
  }
  roofCourt(m,rngLocal)
  parapet(m,p,10.13,.86,false)
  for(const [i,house] of roofHouses.entries()){
    m.loft(house,house,17.56,21.17,i%3?limestone:clay,membrane)
    parapet(m,house,21.07,.65,false)
    for(let j=0;j<4;j++){
      const F=frontage(m,house[j],house[(j+1)%4])
      const n=Math.floor(F.width/3.54)
      for(let k=0;k<n;k++){
        const mid=(k+.5)*F.width/n
        F.face(mid-.83,mid+.83,17.86,20.17,.095,screens)
        F.band(mid-.98,mid+.98,20.27,walnut,.165,.66,.03)
      }
    }
  }
  for(const [x,z] of towers)windTower(m,x,z,27.8)
  m.box(-29,-3,13,9,21.12,21.67,louver,flint)
  for(let i=0;i<4;i++)m.drum(-33+i*2.76,-3,1.19,21.61,21.82,iron,10,1.12,louver)
}
