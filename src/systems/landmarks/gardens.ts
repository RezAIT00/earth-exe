import type {XZ} from '../../core/types'
import {rng} from '../../core/math'
import type {Site} from './sites'
import type {Finish,Model,Point} from './model'
import {finish,iron,steel,lobby,white,warm} from './model'
import {circle} from './plan'
import {grove,halls,section,treeId,type Hall} from './garden-site'

const tau=Math.PI*2
const plum=finish(0x793554,1),rose=finish(0x9d4660,1),russet=finish(0x6a3733,1)
const grape=finish(0x632858,1),ochre=finish(0xdaa636,1),solar=finish(0x32495d,5,.8,1.26)
const leaves=[0x355625,0x516928,0x325124,0x788537,0x712a42,0x546729].map(c=>finish(c,37))
const vine=finish(0x52602d,45,1.14,1.1),paint=finish(0xe6e3d8,37)
const panel=finish(0x4e7e82,44),tile=finish(0xc6b59f,37)
const point=(a:number,r:number,y:number):Point=>[r*Math.cos(a),y,r*Math.sin(a)]
const pair=(m:Model,a:Point,b:Point,c:Point,d:Point,f:Finish)=>{
  m.face([a,b,c],f)
  m.face([c,d,a],f)
}

// Bromeliad rosettes sit proud of the climbing plants, casting jagged
// shadows across the cylindrical planter rather than facing the camera.
function rosettes(m:Model,i:number,stem:number,top:number){
  const rand=rng(81537+i*17)
  const rows=m.high?247:65
  m.detail(()=>{
    for(let j=0;j<rows;j++){
      const a=j*2.39996+.32*rand()
      const y=1.6+(top-2.88)*(j+rand())/rows
      const r=stem*(1.05-.11*Math.sin(Math.PI*y/top))-.046
      const tint=leaves[Math.floor(rand()*leaves.length)]
      const foot=point(a,r,y)
      const s=.76+.83*rand()
      for(let k=0;k<(m.high?5:3);k++){
        const turn=(k-2)*.114*s
        const mid=y+s*(.31+.21*rand()),sweep=s*(.39+.48*rand())
        const l=point(a+turn*.51-.051*s,r+sweep*.6,mid)
        const q=point(a+turn*.51+.051*s,r+sweep*.6,mid-.092*s)
        const tip=point(a+turn,r+sweep,y+s*(rand()-.28))
        m.face([foot,l,q],tint)
        m.face([q,l,tip],tint)
      }
    }
  })
}

function supertree(m:Model,i:number){
  const [,,h,crown,stem]=grove[i]
  const n=m.high?23:16,phase=i*.447,nodes=m.high?25:15
  const head=h*.657,view=i===0,access=i===1||i===2
  const tier=(r:number)=>circle(r,nodes)
  const bands=[[-.06,1.062],[1.3,1.051],[head*.52,.937],[head,1.051]] as const
  for(let k=1;k<bands.length;k++){
    const [y,r]=bands[k-1],[end,w]=bands[k]
    m.loft(tier(r*stem),tier(w*stem),y,end,k===1?iron:vine,null,null,false)
  }
  for(const s of m.b.sections)if(s.y1<head)m.joint(s,tier(stem*.93),12)
  rosettes(m,i,stem,head)
  const neck=stem*1.18
  for(let j=0;j<=8;j++){
    const y=1.31+(head-1.39)*j/8,r=stem*(1.083-.104*Math.sin(y/head*Math.PI))
    if(m.high||j%2===0)m.rim(circle(r,n),y,.176,j===0?iron:russet,.143)
  }
  // A bundle of painted tubular ribs bends away from the planted core.
  // The ribs fork into offset diamonds and leave the sky visible above.
  for(let j=0;j<n;j++){
    const a=phase+tau*j/n,gap=tau/n,f=j%4===1?grape:plum
    const bottom=point(a,stem*1.095,.04)
    const waist=point(a-.035,stem*1.019,head*.628)
    const shoulder=point(a,neck,h*.603)
    const knee=point(a+.05*gap,crown*(view?.558:.437),h*.749)
    const palm=point(a,crown*(view?.665:.558),h*.833)
    m.strut(bottom,waist,.266,russet,.265,.218)
    m.strut(waist,shoulder,.222,f,.234,.252)
    m.strut(shoulder,knee,.248,f,.25,.221)
    m.strut(knee,palm,.221,rose,.221,.194)
    // Lateral braces join the two forks. Only emit the outer split once
    // per joint since the next root reaches the same node.
    const joint=point(a+gap*.5,crown*.754,h*.907)
    const prev=point(a-gap*.5,crown*.754,h*.907)
    m.strut(palm,joint,.179,f,.177,.151)
    m.strut(palm,prev,.179,f,.177,.151)
    for(const side of [-1,1]){
      const tipAngle=a+gap*(.5+.271*side)
      const knuckle=point(tipAngle,crown*.873,h*.962)
      const tip=point(tipAngle+.032*side,crown,h-.034)
      m.strut(joint,knuckle,.141,rose,.145,.111)
      m.strut(knuckle,tip,.109,f,.102,.092)
      if(m.high){
        const kink=point(tipAngle-.077*side,crown*.943,h*.978)
        m.strut(knuckle,kink,.094,f,.091,.072)
        const end=point(a+gap*(.5+side*.493),crown*.994,h*.985)
        m.strut(kink,end,.071,plum,.08,.064)
      }
    }
    const truss=point(a+gap*.5,crown*(view?.57:.502),h*.803)
    m.strut(knee,truss,.106,plum)
    m.strut(truss,point(a+gap,crown*(view?.665:.558),h*.833),.105,plum)
    m.strut(truss,joint,.097,rose)
    if(m.high){
      m.strut(point(a,neck*.86,head*.89),truss,.064,steel)
      m.strut(palm,point(a+gap*.24,crown*.683,h*.91),.076,plum)
    }
  }
  // Vented machinery, shade bowl and rooftop solar cells at the hub.
  const bowl=view?10.6:crown*.423
  const rim=h*(view?.884:.865)
  if(view){
    m.drum(0,0,neck*.87,head-.36,38.12,iron,28,9.58)
    m.drum(0,0,10.14,38.12,38.49,white,32)
    m.drum(0,0,8.76,38.49,42.95,lobby,32,9.77)
    m.ring(0,0,10.53,.68,42.91,.5,32,paint)
    m.ring(0,0,10.46,.49,43.4,.22,32,warm)
    m.drum(0,0,10.37,43.62,rim,tile,32)
    m.ring(0,0,10.13,.114,rim,1.22,32,lobby)
    for(let j=0;j<32;j++){
      const a=tau*j/32
      m.strut(point(a,10.1,38.49),point(a,10.46,43.12),.157,steel)
      m.strut(point(a,10.09,rim),point(a,10.09,rim+1.25),.071,white)
    }
    m.drum(0,0,3.88,rim,rim+1.59,lobby,20)
    m.drum(0,0,4.14,rim+1.59,rim+1.89,white,20)
  }else{
    m.drum(0,0,stem*.94,head-.36,rim,solar,n,bowl,solar)
    m.ring(0,0,bowl+.12,.38,rim-.28,.43,n,paint)
    for(let j=0;j<n;j++)m.strut(point(j*tau/n,stem,head),point(j*tau/n,bowl,rim),.119,steel)
    m.drum(0,0,bowl*.39,rim,rim+.83,solar,12,bowl*.33)
  }
  if(access){
    m.ring(0,0,7.48,3.01,21.46,.54,30,iron)
    for(const r of [7.36,4.75]){
      m.rim(circle(r,30),22.06,.25,ochre,.21)
      m.rim(circle(r,30),23.31,.096,ochre,.112)
      for(let j=0;j<30;j++){
        const a=tau*j/30
        m.strut(point(a,r,22.11),point(a,r,23.34),.092,ochre)
        if(j%3===0)m.strut(point(a,r,21.51),point(a,r*.58,18.14),.22,iron)
      }
    }
  }
  const skirt=stem*1.31
  m.ring(0,0,skirt,.63,.025,.485,24,tile)
  m.ring(0,0,skirt+.027,.79,.51,.046,24,russet)
  m.detail(()=>{
    for(let j=0;j<8;j++){
      const a=tau*j/8
      m.strut(point(a-.066,skirt+.237,.179),point(a+.066,skirt+.237,.179),.204,warm,.033)
      if(j%2===1)continue
      for(let k=1;k<=3;k++){
        const r=skirt+.094*k
        m.strut(point(a-.22,r,.572),point(a+.22,r,.572),.092,russet,.08)
      }
    }
  })
}

// A pair of asymmetric barrel vaults. Rib spacing opens towards the water.
// The free ends bear on the outer curb, leaving an air gap to the skin.
function conservatory(m:Model,a:Hall){
  const cloud=a.id==='cloud-forest'
  const n=a.arches,nu=m.high?n*3:n*2,nv=m.high?32:20
  const end=2.46
  const shape=Array.from({length:n+1},(_,i)=>section(a,i*2/n-1))
  const highest=Math.max(...shape.map(s=>s.rise))
  const bow=(u:number,v:number,outer=false):Point=>{
    const {x,coast,garden,rise}=section(a,u)
    const s=Math.sin(Math.PI*v),w=.5-.5*Math.cos(Math.PI*v)
    const offset=((cloud?10.6:6.7)+u*(cloud?6.3:12.3))*s*Math.max(0,1-u*u)
    const lean=cloud?.186:.148
    const cross=w-lean*s*s
    const width=garden-coast
    const shoulder=coast+width*cross
    const h=(a.height-end)*rise/highest
    const lift=(outer?h:Math.max(0,h-1.64))*s
    const reach=outer?(w-.5)*10.2:0
    return [x+offset,end+(outer?lift-(1-s)*1.94:lift),shoulder+reach]
  }
  // Glazing spans are independent from geometry density so the diamond
  // bracing, gaskets and shade panels keep their pitch on phones.
  const bays=n*4, rows=cloud?42:36
  const uv=(u:number,v:number):XZ=>[(u*.5+.5)*bays,v*rows]
  const glass=(u:number,v:number,du:number,dv:number)=>{
    const q=[bow(u,v),bow(u,v+dv),bow(u+du,v+dv),bow(u+du,v)]
    const st=[uv(u,v),uv(u,v+dv),uv(u+du,v+dv),uv(u+du,v)]
    for(const order of [[0,1,2],[0,2,3]])m.face(order.map(i=>q[i]),panel,order.map(i=>st[i][0]),order.map(i=>st[i][1]))
  }
  for(let i=0;i<nu;i++){
    const u=i*2/nu-1,du=2/nu
    for(let j=0;j<nv;j++)glass(u,j/nv,du,1/nv)
    for(const v of [0,1]){
      const l=bow(u,v),r=bow(u+du,v)
      const q:XZ[]=[[l[0],l[2]],[r[0],r[2]]]
      const f=v===1&&i>nu*.3&&i<nu*.72?lobby:iron
      const bottom=(p:Point):Point=>[p[0],-.08,p[2]]
      const strip=[bottom(l),l,r,bottom(r)]
      m.face(v?strip.reverse():strip,f)
      m.strut(l,r,.45,white,.24)
      m.strut([q[0][0],.27,q[0][1]],[q[1][0],.27,q[1][1]],.58,tile,.667)
    }
  }
  for(const side of [-1,1]){
    const e=bow(side,0),w=bow(side,1)
    m.face([[e[0],0,e[2]],e,w,[w[0],0,w[2]]],steel)
  }
  // The arch cross-sections taper at the abutments. Connect consecutive
  // rectangular sections rather than placing a row of square blocks.
  const rib=(u:number,v:number)=>{
    const pos=bow(u,v,true),s=Math.sin(Math.PI*v)
    const half=.334+.331*s,deep=1.14+.593*s
    const k=Math.cos(Math.PI*v)
    const vert=(d:number,out:number):Point=>[pos[0]+d*half,pos[1]-out*s*deep,pos[2]+out*k*deep]
    return [vert(-1,0),vert(1,0),vert(1,1),vert(-1,1)]
  }
  for(let k=1;k<n;k++){
    const u=k*2/n-1
    for(let j=0;j<nv;j++){
      const l=rib(u,j/nv),r=rib(u,(j+1)/nv)
      for(let c=0;c<4;c++){
        const d=(c+1)%4
        pair(m,l[c],r[c],r[d],l[d],paint)
      }
      if(j===0||j===nv-1){
        const p=j===0?l[0]:r[0]
        m.box(p[0]+.25,p[2],1.95,3.44,-.22,.72,tile)
      }
    }
    if(m.high)m.detail(()=>{
      for(let j=2;j<nv-2;j+=2){
        const x=bow(u,j/nv),y=bow(u,j/nv,true)
        m.strut(x,y,.112,steel)
        m.strut(x,bow(u+1/n,(j+1)/nv),.105,steel)
      }
    })
  }
  // Register section cuts where the steel cage meets the open atrium.
  // There are no fictitious solid floors in this greenhouse.
  for(const s of m.b.sections){
    const t=(s.y1-end)/(a.height-end)
    const front:XZ[]=[],rear:XZ[]=[]
    for(let k=1;k<nu;k++){
      const u=k*2/nu-1
      const ratio=t*highest/section(a,u).rise
      if(ratio>=1||ratio<0)continue
      const v=Math.asin(ratio)/Math.PI
      const l=bow(u,v,true),r=bow(u,1-v,true)
      front.push([l[0],l[2]])
      rear.push([r[0],r[2]])
    }
    if(front.length>2)m.joint(s,[...front,...rear.reverse()])
  }
  // Shaded vestibules and a short fan of entry glazing at garden level.
  for(let i=-3;i<=3;i++){
    const u=i*.074
    const [x,,z]=bow(u,1)
    m.box(x,z+1.7,a.length*.077,4.23,.07,3.85,lobby)
    m.box(x,z+2.25,a.length*.084,6.25,3.85,4.09,paint)
    m.box(x,z+4.41,.211,.211,0,3.86,steel)
  }
}

export function buildGarden(m:Model,site:Site){
  const i=grove.findIndex((_,i)=>site.id===treeId(i))
  if(i>=0){supertree(m,i);return true}
  const a=halls.find(a=>a.id===site.id)
  if(!a)return false
  conservatory(m,a)
  return true
}
