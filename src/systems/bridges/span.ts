import { Batch, Finish as F, type P } from './model'
import { Member } from './motion'
import { grade, type Suspension } from './sites'
import { masonryTower, steelTower } from './towers'
import { tunnel } from './portal'

const sides=[-1,1], curb=0xb9b6ad, lane=0xe3dfcc, steel=0x545657
const hem=0x6c4c3a, ivory=0xb3aea5

function line(m:Batch,a:number,y:number,b:number,h:number,w:number,width:number,c:number,f=F.Stripe) {
  const l=w-width*.5,r=w+width*.5
  m.quad([a,y,l],[a,y,r],[b,h,r],[b,h,l],c,f)
}
// Deck sections meet in vertical planes. Cutting sections perpendicular to
// their slope instead would open a narrow crack at every change of grade.
function roadway(m:Batch,x:number,y:number,u:number,v:number,z:number,w:number,c:number,depth=1) {
  const l=z-w*.5,r=z+w*.5
  line(m,x,y,u,v,z,w,c,F.Road)
  m.quad([x,y-depth,l],[u,v-depth,l],[u,v-depth,r],[x,y-depth,r],c,F.Cement,.64)
  m.quad([x,y,l],[u,v,l],[u,v-depth,l],[x,y-depth,l],c,F.Cement)
  m.quad([x,y,r],[x,y-depth,r],[u,v-depth,r],[u,v,r],c,F.Cement)
  m.quad([x,y,l],[x,y-depth,l],[x,y-depth,r],[x,y,r],c,F.Cement)
  m.quad([u,v,l],[u,v,r],[u,v-depth,r],[u,v-depth,l],c,F.Cement)
}
function guard(m:Batch,a:number,y:number,b:number,h:number,w:number,c:number) {
  m.beam([a,y+1.18,w],[b,h+1.18,w],.105,.088,c)
  m.beam([a,y+.6,w],[b,h+.6,w],.067,.054,c)
  for(let i=0,n=Math.ceil((b-a)/2.8);i<n;i++){
    const s=a+(b-a)*i/n,v=y+(h-y)*i/n
    m.block(s,v,w,.086,1.2,.096,c)
  }
}
export function lamp(m:Batch,x:number,y:number,w:number,h:number,color:number,old=false) {
  const z=old?w:w-Math.sign(w)*1.63
  m.rod([x,y,w],[x,y+h,w],.106,color,5,F.Steel,.069)
  if(old){
    m.rod([x,y,w],[x,y+.59,w],.21,color,7,F.Steel,.14)
    for(const [offset,r,r2,height,tint,finish] of [[-.27,.16,.07,.27,color,F.Steel],
      [0,.13,.243,.41,0xffd69a,F.Lamp],[.41,.29,.055,.19,color,F.Steel],[.6,.055,.016,.18,color,F.Steel]]){
      m.rod([x,y+h+offset,z],[x,y+h+offset+height,z],r,tint,7,finish,r2)
    }
  }else{
    m.beam([x,y+h-.6,w],[x,y+h,z],.102,.091,color)
    m.block(x,y+h-.09,z,.36,.18,.94,color)
    m.block(x,y+h-.14,z,.33,.085,.84,0xffdda4,F.Lamp)
  }
}
function promenade(m:Batch,d:Batch,b:Suspension,x:number,y:number,u:number,v:number,low:boolean,lampPost:boolean) {
  const offset=(s:number)=>Math.max(0,Math.min(1,(26-Math.min(Math.abs(s),Math.abs(s-b.span)))/15))
  const a=offset(x),e=offset(u)
  const h=y+2.74,k=v+2.74
  for(const side of sides){
    const w=side*(1.12+2.46*a),q=side*(1.12+2.46*e)
    const p=side*(2.24+2.46*a),r=side*(2.24+2.46*e)
    m.beam([x,h-.19,w],[u,k-.19,q],2.38,.38,0xae8662,F.Timber,true)
    m.beam([x,h+1.18,p],[u,k+1.18,r],.105,.1,hem)
    m.beam([x,h+.06,p],[u,k+.06,r],.15,.15,b.color)
    m.beam([x,h,p],[x,h+1.2,p],.12,.12,b.color)
    if(!low){
      d.beam([x,h+.62,p],[u,k+.62,r],.058,.058,b.color)
      const n=Math.ceil((u-x)/.78)
      for(let i=0;i<n;i++){
        const node=(t:number,dh:number):P=>[x+(u-x)*t,h+(k-h)*t+dh,p+(r-p)*t]
        d.beam(node(i/n,.1),node((i+1)/n,1.12),.035,.046,b.color)
        d.beam(node(i/n,1.12),node((i+1)/n,.1),.035,.046,b.color)
      }
    }
    if(lampPost && a<.2 && side===1)lamp(m,x,h,p,3.57,hem,true)
  }
}

function cable(b:Suspension,s:number,z:number,outer:boolean):P {
  const limit=b.height-.56
  const mid=b.deck+b.crown+(b.style==='brooklyn'?4.67:4.15)
  const d=Math.max(-s,s-b.span)
  const t=Math.min(1,d/b.side)
  const anchorage=grade(b,-b.side)+3.7
  const y=d<=0?mid+(limit-mid)*(s*2/b.span-1)**2:limit+(anchorage-limit)*t*(1.53-.53*t)
  const flare=b.style!=='brooklyn'?0:(outer?2.81:-1.69)*Math.max(0,(y-mid)/(limit-mid))
  return [s,y,z+Math.sign(z)*flare]
}
function wires(m:Batch,d:Batch,wireMesh:Batch,b:Suspension,x:number,u:number,low:boolean,index:number){
  const bk=b.style==='brooklyn',bay=b.style==='bay'
  const wire=bk?0xb3aea4:bay?0xbbbbb5:0x668ba0
  const hanger=bk?0x968b7e:bay?0x878787:0x658296
  const lengths=bay?[10.8]:bk?[12.94,2.53]:[15.96,6.74]
  const near=Math.min(Math.abs(x),Math.abs(x-b.span))
  for(const side of sides)for(const w of lengths) {
    const z=w*side,outer=w>9
    const a=cable(b,x,z,outer),e=cable(b,u,z,outer)
    m.rod(a,e,bk?.287:bay?.54:.39,wire,low?4:7)
    if(near<6)continue
    const base=grade(b,x)
    wireMesh.strand([x,base+(bk?1:0),z],a,low?.109:.078,hanger)
    if(!low){
      const t=bk?.34:bay?.63:.48
      d.rod([x-.16,a[1],a[2]],[x+.16,a[1],a[2]],t,b.color,7)
      d.rod([x,base+1,z],[x,base+1.8,z],.147,b.color)
    }
    if(outer&&index%3===0)m.rod([x,a[1]+.23,a[2]],[x,a[1]+.48,a[2]],.142,0xffdd9d,5,F.Lamp)
  }
}
function fan(m:Batch,d:Batch,b:Suspension,x:number,low:boolean){
  // The four sets on each side of each tower give the characteristic
  // 400 diagonal stays, additional to the vertical suspenders.
  const count=low?12:25
  for(const towards of sides)for(const side of sides)for(const outer of [false,true]){
    const z=side*(outer?12.96:2.54)
    for(let j=0;j<count;j++){
      const t=j/(count-1)
      const s=x+towards*(17+t*139)
      const top:P=[x+towards*6.79,b.height-7.7-2.62*t,side*(outer?15.46:.89)]
      const foot:P=[s,grade(b,s)+1.45,z]
      m.strand(top,foot,low?.105:.065,ivory)
      if(!low){
        const sleeve:P=[s+(top[0]-s)*.022,foot[1]+(top[1]-foot[1])*.022,z+(top[2]-z)*.022]
        d.rod(foot,sleeve,.126,hem,6)
        d.block(s,foot[1]-.3,z,.34,.72,.36,b.color)
      }
    }
  }
}
function panel(m:Batch,d:Batch,wireMesh:Batch,b:Suspension,x:number,u:number,index:number,low:boolean,suspended:boolean){
  const bk=b.style==='brooklyn',bay=b.style==='bay'
  const width=b.width,w=width/2,y=grade(b,x),v=grade(b,u)
  const color=b.color,depth=bk?1.91:bay?9.6:7.24,top=bk?3.13:.72
  const laneCount=bk?6:bay?5:4
  const upper=bk?0x555659:0x51565a
  const shoulder=bk?12.66:w-.78
  const nearAnchor=Math.min(Math.abs(x+b.side),Math.abs(x-b.span-b.side))<8
  const farFromTower=Math.min(Math.abs(x),Math.abs(x-b.span))>9
  const atGrade=Math.min(y,v)<depth+.3
  const hasWalk=bk&&Math.min(y,v)>2
  const half=bk?13:bay?10.6:17.9
  if(bk||bay||atGrade)roadway(m,x,y,u,v,0,width,upper)
  else for(const s of sides)roadway(m,x,y,u,v,s*12.5,11,upper)
  for(const s of sides){
    const outer=shoulder*s
    m.beam([x,y+.29,outer],[u,v+.29,outer],.49,.67,curb,F.Cement)
    line(m,x,y+.048,u,v+.048,outer-s*.59,.17,lane)
    if(!low && !bk)guard(d,x,y+.54,u,v+.54,outer,steel)
    if(bk){
      for(const z of [5.58,8.85])line(m,x,y+.053,x+(u-x)*.51,y+.053+(v-y)*.51,s*z,.149,lane)
      line(m,x,y+.052,u,v+.052,s*2.65,.152,0xeeb850)
    }else if(!bay){
      line(m,x,y+.047,x+.4*(u-x),y+.047+.4*(v-y),s*12.05,.21,lane)
      m.beam([x,y+.33,s*7.12],[u,v+.33,s*7.12],.47,.72,curb,F.Cement)
    }
    if(!atGrade){
      const side=s*half
      // Chords, diagonal bracing and transverse floor beams are separate
      // members so a view along the underside has real depth.
      m.beam([x,y-depth,side],[u,v-depth,side],.46,.47,color)
      m.beam([x,y+top,side],[u,v+top,side],.41,.38,color)
      m.beam([x,y-depth,side],[x,y+top,side],.32,.34,color)
      m.beam([x,y-depth,side],[u,v+top,side],.24,.28,color)
      if(!low||!bk)m.beam([x,y+top,side],[u,v-depth,side],.215,.24,color)
      if(!low){
        for(const t of [-depth,top]){
          d.beam([x,y+t+.19,side],[u,v+t+.19,side],.54,.066,bk?0xb18365:0xacb6b9)
          d.block(x,y+t-.31,side,.68,.69,.56,color)
          for(const a of sides)for(const k of sides)d.block(x+a*.214,y+t+.205*k,side+s*.29,.076,.077,.064,0xb69f89)
        }
        if(bk||bay)d.beam([x,y-1.01,side],[u,v-1.01,-side],.145,.16,steel)
        d.beam([x,y+.25,side],[u,v+.25,side],.33,.24,color)
      }
      if(bk){
        const inner=s*2.25
        m.beam([x,y-.92,inner],[u,v-.92,inner],.51,.85,hem)
        m.beam([x,y-.59,inner],[u,v+2.61,inner],.26,.26,color)
        if(!low)d.beam([x,y+2.65,inner],[u,v-.85,inner],.22,.23,color)
      }
    }
    if(index%(bk?6:3)===0 && farFromTower&&!nearAnchor)lamp(m,x,y+top,outer,bk?4.6:7.5,steel)
  }
  if(bay)for(let j=1;j<laneCount;j++)line(m,x,y+.05,x+.33*(u-x),y+.05+.33*(v-y),(j-2.5)*3.87,.165,lane)
  if(!atGrade){
    m.beam([x,y-depth,-w],[x,y-depth,w],.45,.78,color)
    if(!bk){
      roadway(m,x,y-depth+.605,u,v-depth+.605,0,width-.8,0x515356,.75)
      if(!bay){
        line(m,x,y-depth+.662,u,v-depth+.662,0,.2,0xeeb850)
        for(const side of sides){
          // Four subway tracks under the outboard upper roadways.
          for(const dw of [9.4,10.85,13.1,14.55]){
            const z=side*dw
            if(!low)d.beam([x,y-depth+.71,z],[u,v-depth+.71,z],.18,.17,0x827658)
          }
          m.beam([x,y-depth+.97,side*6.3],[u,v-depth+.97,side*6.3],.34,.83,curb,F.Cement)
          m.beam([x,y-depth,side*6.82],[x,y,side*6.82],.39,.34,color)
        }
      }else if(!low)for(let j=1;j<5;j++)line(d,x,y-depth+.66,x+.33*(u-x),y-depth+.66+.33*(v-y),(j-2.5)*3.87,.165,lane)
    }
  }
  if(hasWalk)promenade(m,d,b,x,y,u,v,low,index%5===0)
  if(suspended)wires(m,d,wireMesh,b,x,u,low,index)
}

function arcade(m:Batch,x:number,u:number,y:number,v:number,w:number) {
  const h=Math.min(y,v)-2.31,opening=(u-x)*.405
  const rise=Math.min(opening,h*.76)
  const mid=(x+u)/2
  m.block(x,-3,0,(u-x)*.197,h+3,2*w,0xd2c2ab,F.Stone)
  for(let i=0;i<12;i++){
    const a=Math.PI*i/12,b=Math.PI*(i+1)/12
    const left=mid-opening*Math.cos(a),right=mid-opening*Math.cos(b)
    const l=h-rise+rise*Math.sin(a),r=h-rise+rise*Math.sin(b)
    m.quad([left,l,-w],[right,r,-w],[right,r,w],[left,l,w],0x958578,F.Stone)
    for(const s of sides){
      const z=s*w
      m.quad([left,l,z],[right,r,z],[right,v-.5,z],[left,y-.5,z],0xd8c4ac,F.Stone)
      m.beam([left,l,z],[right,r,z],.39,.64,0xf6ebdb,F.Stone)
    }
  }
}
function pier(m:Batch,b:Suspension,x:number){
  const y=grade(b,x),bk=b.style==='brooklyn',bay=b.style==='bay',w=b.width
  const h=y-(bk?2:bay?9.76:7.29)
  if(h<1)return
  for(const s of sides){
    m.block(x,-3,w*.334*s,3.76,h+3,w*.157,0xb5b0a6,F.Cement,2.9,w*.135)
    m.block(x,h-3.2,w*.334*s,3.4,2.3,w*.135,0xc7c0b4,F.Cement,4,w*.35)
  }
  m.block(x,h-1.03,0,4,1.13,w+1,0xc7bfae,F.Cement)
}
function anchor(m:Batch,b:Suspension,x:number) {
  const y=grade(b,x),bk=b.style==='brooklyn',bay=b.style==='bay'
  const w=b.width+(bk?13:bay?9:8),depth=bk?47:bay?33:41
  const h=y-(bk?2:bay?10:7),f=bay?F.Cement:F.Stone
  m.block(x,-7,0,depth+6,h+7,w+3,0xc1b7a3,f,depth,w)
  for(const s of sides){
    m.block(x,h-1,s*(w/2-1.31),depth,11,3.1,0xe5dfcc,f)
    m.block(x,h+10,s*(w/2-1.31),depth+.8,.63,3.91,0xe9e4d7,f)
    for(const k of [-.38,-.14,.14,.38]){
      m.block(x+depth*k,0,s*(w/2+.15),2,h+8,1.5,0xd9cfbf,f)
      m.block(x+depth*k,h+8,s*(w/2+.15),2.54,1.49,1.93,0xebe3cf,f)
    }
  }
  m.block(x,h-1.6,0,depth+1.2,1.2,w+1.41,0xeee8d7,f)
}

export interface SuspensionModel { site:Suspension; members:Member[]; towers:Member[] }
export function suspension(m:Batch,d:Batch,b:Suspension,low:boolean,flush:()=>void,wire:Batch):SuspensionModel {
  const bk=b.style==='brooklyn',bay=b.style==='bay'
  m.axis=d.axis=wire.axis=b
  const towers:Member[]=[],members:Member[]=[]
  for(const x of [0,b.span]){
    const t=new Member(b,x,b.height*.53,17,b.width+12,'tower')
    towers.push(t)
    m.member=d.member=wire.member=t
    if(bk){masonryTower(m,d,x,low);fan(wire,d,b,x,low)}
    else steelTower(m,d,b,x,low)
    flush()
  }
  const right=b.span+b.side
  m.member=d.member=wire.member=undefined
  anchor(m,b,-b.side)
  if(!bay||b.end>right+.1)anchor(m,b,right)
  if(bay&&b.end>right+.1)tunnel(m,b,low)
  let index=0
  for(const [left,end,count,approach] of [
    [b.start,-b.side,Math.ceil(( -b.side-b.start)/27),1],
    [-b.side,0,bk?50:bay?24:21,0],
    [0,b.span,bk?86:bay?51:44,0],
    [b.span,right,bk?50:bay?24:21,0],
    [right,b.end,Math.ceil((b.end-right)/27),1],
  ]){
    if(end-left<.1)continue
    const n=low&&!approach?Math.ceil(count*.55):count
    const step=(end-left)/n,bays=Math.ceil((end-left)/51)
    for(let j=0;j<bays;j++){
      const a=Math.floor(j*n/bays),e=Math.floor((j+1)*n/bays)
      const center=left+(a+e)*.5*step
      const section=new Member(b,center,grade(b,center),(e-a)*step,b.width,'span')
      members.push(section)
      m.member=d.member=wire.member=section
      for(let k=a;k<e;k++,index++){
        const x=left+k*step,u=x+step,y=grade(b,x),v=grade(b,u)
        panel(m,d,wire,b,x,u,index,low,!approach)
        if(approach && Math.min(y,v)>4){
          if(bk && Math.min(y,v)>9)arcade(m,x,u,y,v,b.width*.482)
          else if(k%2===0 || bk)pier(m,b,x)
        }
      }
      if(j%4===3 || j===bays-1)flush()
    }
  }
  return {site:b,members,towers}
}
