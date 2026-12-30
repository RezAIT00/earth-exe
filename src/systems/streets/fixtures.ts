import { Model, type UV, type Point } from './model'
import type { Kind } from './layout'
import { Color, Vector3 } from 'three'

const steel=0x858e90, gunmetal=0x3d484b, iron=0x29302f, brass=0xd6972a
const porcelain=0xe0e3da, white=0xffffff
export const art:Record<string,UV>={
  limit:[.003,.76,.097,.997], poster:[.103,.756,.25,.997],
  badge:[.26,.83,.39,.917], seat:[.41,.967,.94,.997],
  bus:[.41,.87,.73,.929], way:[.41,.78,.615,.842],
  grate:[.747,.755,.946,.954],
  wait:[.26,.753,.33,.823], walk:[.334,.753,.404,.823],
  steel:[.626,.755,.735,.857], lens:[.272,.924,.363,.995],
  blade:[.001,.735,.124,.7495],
}

function pole(m:Model,h:number,far:boolean) {
  m.tube([0,0,0],[0,h,0],.117,.062,far?steel:0xaab4b6,far?4:10,false,0,far?undefined:art.steel)
  if(far) return
  m.tube([0,.006,0],[0,.085,0],.219,.207,iron,12)
  m.tube([0,.085,0],[0,.71,0],.194,.147,0x546169,12,false,0,art.steel)
  m.tube([0,.696,0],[0,.72,0],.158,.158,iron,12,false)
  m.tube([0,.72,0],[0,.80,0],.158,.114,gunmetal,12)
  m.tube([0,.801,0],[0,.82,0],.122,.12,steel,12,false)
  m.box(0,.414,.17,.14,.27,.039,iron)
  m.box(0,.414,.191,.128,.25,.01,gunmetal)
  for(const side of [-1,1])m.box(0,.414+side*.105,.199,.013,.013,.005,steel)
  m.tube([0,h-.025,0],[0,h+.065,0],.087,.049,gunmetal,8)
}
// Leave the black bezel in shadow. Only the prismatic glass lens lights up.
function lens(m:Model,y:number,z:number,tag:number) {
  const [left,bottom,right,top]=art.lens,paint=new Color(0x494945)
  const n=new Vector3(1,0,0),i=m.tags.length
  for(let j=0;j<14;j++) {
    const a=Math.PI*j/7,u=Math.cos(a),w=Math.sin(a)
    m.vertex(new Vector3(.201,y+.107*u,z+.107*w),n,paint,
      (left+right+(right-left)*w)*.5,(bottom+top+(top-bottom)*u)*.5,tag)
    if(j>1)m.indices.push(i,i+j-1,i+j)
  }
}
function lamp(m:Model,far:boolean) {
  pole(m,7.46,far)
  if(!far) {
    m.tube([0,6.27,0],[0,7.48,1.66],.042,.036,steel,6,false)
    m.tube([0,7.07,0],[0,7.48,.86],.069,.057,steel,7,false)
    m.tube([0,7.48,.83],[0,7.48,2.83],.056,.05,steel,7,false)
    m.box(0,7.48,2.99,.35,.164,.81,gunmetal)
    m.box(0,7.563,3.04,.31,.045,.615,steel)
  } else {
    m.tube([0,7.31,0],[0,7.48,2.95],.077,.068,steel,4,false)
    m.box(0,7.47,2.98,.38,.164,.87,gunmetal)
  }
  m.box(0,7.383,3.09,.317,.052,.567,porcelain,1)
}

function signal(m:Model,far:boolean) {
  pole(m,6.78,far)
  m.tube([0,6.03,0],[0,6.16,4.76],.098,.067,steel,far?4:7,false)
  if(!far) {
    m.tube([0,6.74,0],[0,6.11,3.76],.031,.023,gunmetal,5,false)
    m.tube([0,5.34,0],[0,6.06,1.15],.056,.051,steel,6,false)
    // Reflective cross street blade, visible from both directions.
    m.box(0,3.64,.743,.058,.303,1.49,0x155a45)
    m.face([.032,3.5,1.48],[.032,3.5,.008],[.032,3.78,.008],[.032,3.78,1.48],white,art.blade,5)
    m.face([-.032,3.5,.008],[-.032,3.5,1.48],[-.032,3.78,1.48],[-.032,3.78,.008],white,art.blade,5)
    m.box(0,3.05,.12,1.21,.36,.08,iron)
    m.face([-.598,2.88,.164],[.598,2.88,.164],[.598,3.22,.164],[-.598,3.22,.164],white,art.way)
    m.box(0,2.4,.254,.414,.45,.379,brass)
    m.box(0,2.4,.063,.385,.414,.008,0x926222)
    m.box(0,2.4,.055,.369,.398,.008,brass)
    m.box(0,2.4,.45,.367,.405,.045,iron)
    m.face([-.175,2.22,.474],[.175,2.22,.474],[.175,2.58,.474],[-.175,2.58,.474],white,art.wait,7)
    m.box(0,2.599,.53,.384,.014,.158,iron)
    for(const side of [-1,1]) {
      m.box(side*.185,2.4,.513,.012,.395,.116,iron)
      m.box(side*.129,2.4,.05,.015,.327,.044,gunmetal)
    }
    m.tube([0,2.13,0],[0,2.17,0],.123,.123,gunmetal,9,false)
    m.box(.14,1.14,0,.13,.23,.142,brass)
    m.tube([.204,1.14,0],[.218,1.14,0],.054,.049,iron,9)
    m.tube([.218,1.14,0],[.23,1.14,0],.036,.033,steel,9)
  }
  for(const z of [4.29,.458]) {
    const y=z<1?4.72:5.49
    if(!far) m.tube([0,y+.51,z],[0,z<1?5.31:6.15,z],.049,.049,iron,5,false)
    if(far)m.box(0,y,z,.295,1.029,.409,brass)
    else {
      m.box(0,y,z,.271,1.012,.384,0x966117)
      m.box(.127,y,z,.044,1.032,.407,brass)
      m.box(.148,y,z,.023,.982,.359,0x242b2c)
      m.box(-.111,y,z,.092,.89,.288,0xb37b21)
    }
    for(let j=0;j<3;j++) {
      const h=y+.311-j*.311
      if(far) {
        m.face([.16,h-.13,z+.13],[.16,h-.13,z-.13],[.16,h+.13,z-.13],[.16,h+.13,z+.13],0x38302a,undefined,j+2)
      } else {
        m.box(-.012,h,z,.25,.303,.405,brass)
        m.box(-.132,h,z,.075,.26,.327,brass)
        m.box(.14,h,z-.212,.056,.158,.026,0xa77425)
        m.box(.14,h,z+.208,.047,.058,.034,gunmetal)
        m.tube([.159,h,z],[.2,h,z],.132,.116,0x222527,14,false)
        m.tube([.195,h,z],[.2,h,z],.116,.107,0x474840,14,false)
        lens(m,h,z,j+2)
        // Overhanging, open visors.
        for(let k=-2;k<2;k++) {
          const yz=(x:number,s:number):Point=>[x,h+.138*Math.cos(s*.737),z+.138*Math.sin(s*.737)]
          m.face(yz(.16,k),yz(.309,k),yz(.309,k+1),yz(.16,k+1),iron)
        }
      }
    }
  }
  if(!far) m.tube([0,4.23,.458],[0,4.23,0],.042,.042,gunmetal,6,false)
}
function bench(m:Model) {
  for(const x of [-.71,.71]) {
    m.box(x,.224,0,.083,.445,.407,iron)
    m.box(x,.036,0,.121,.072,.571,gunmetal)
    m.box(x,.411,0,.093,.068,.57,iron)
    m.tube([x,.38,-.212],[x,.917,-.329],.037,.035,iron,6)
    m.tube([x,.447,.19],[x,.676,.154],.027,.027,iron,6)
    m.tube([x,.661,.161],[x,.661,-.283],.029,.029,iron,6)
  }
  for(let j=0;j<5;j++) {
    const z=(j-2)*.103
    m.box(0,.454,z,1.906,.052,.091,0x83573c)
    m.face([-.953,.481,z+.045],[.953,.481,z+.045],[.953,.481,z-.045],[-.953,.481,z-.045],white,art.seat)
  }
  for(let j=0;j<3;j++) {
    const y=.614+j*.112,z=-.212-j*.024
    m.box(0,y,z,1.906,.1,.05,0x865c40)
    m.face([-.953,y-.05,z+.026],[.953,y-.05,z+.026],[.953,y+.05,z+.026],[-.953,y+.05,z+.026],white,art.seat)
  }
}
function shelter(m:Model) {
  const trim=0x59676d
  for(const x of [-2.01,2.01]) {
    for(const z of [-.687,.686]) {
      m.box(x,1.208,z,.096,2.416,.088,trim)
      m.box(x,.092,z,.145,.184,.134,steel)
    }
    m.box(x,1.089,0,.054,.058,1.413,trim)
    m.box(x,.204,0,.061,.063,1.413,trim)
  }
  m.box(0,1.212,-.687,.086,2.424,.088,trim)
  m.box(0,1.098,-.687,4.034,.048,.056,trim)
  m.box(0,.2,-.687,4.034,.068,.056,trim)
  m.box(0,2.426,0,4.327,.136,1.629,trim)
  m.box(0,2.53,0,4.208,.076,1.525,0x9caeae)
  m.box(0,2.334,.32,3.74,.055,.134,porcelain,1)
  m.box(0,2.243,.749,4.107,.232,.082,0x283e51)
  m.face([-2.028,2.133,.794],[2.028,2.133,.794],[2.028,2.352,.794],[-2.028,2.352,.794],white,art.bus)
  m.box(2.012,1.235,0,.126,2.054,1.304,trim)
  for(const s of [-1,1]) {
    const x=s*2.078
    m.face([x,.25,.608*s],[x,.25,-.608*s],[x,2.22,-.608*s],[x,2.22,.608*s],white,art.poster,6)
  }
  for(const x of [-1.08,1.08]) m.box(x,.235,-.23,.098,.466,.368,trim)
  for(let j=0;j<3;j++)m.box(0,.46,-.16*j,2.86,.065,.15,steel)
}
export function glazing() {
  const m=new Model()
  m.face([-2,.2,-.687],[2,.2,-.687],[2,2.387,-.687],[-2,2.387,-.687],white)
  m.face([-2.01,.2,-.69],[-2.01,.2,.69],[-2.01,2.387,.69],[-2.01,2.387,-.69],white)
  return m.build()
}

export function fixture(kind:Exclude<Kind,'tree'>,far=false) {
  const m=new Model()
  switch(kind) {
    case 'lamp':lamp(m,far);break
    case 'signal':signal(m,far);break
    case 'bench':bench(m);break
    case 'shelter':shelter(m);break
    case 'sign':
      m.box(0,1.436,0,.053,2.872,.063,steel)
      m.box(.049,2.484,0,.037,.81,.548,0xa8aca9)
      m.face([.07,2.08,.274],[.07,2.08,-.274],[.07,2.888,-.274],[.07,2.888,.274],white,art.limit)
      m.box(0,.023,0,.188,.046,.193,iron)
      break
    case 'hydrant': {
      const red=0xa63923
      m.tube([0,0,0],[0,.106,0],.192,.188,iron,10)
      m.tube([0,.088,0],[0,.657,0],.132,.129,red,12)
      m.tube([0,.64,0],[0,.694,0],.169,.169,iron,12)
      m.tube([0,.688,0],[0,.806,0],.152,.075,red,12)
      m.tube([0,.794,0],[0,.866,0],.05,.045,steel,6)
      for(const s of [-1,1]) {
        m.tube([0,.461,0],[s*.213,.461,0],.08,.084,red,9)
        m.tube([s*.196,.461,0],[s*.228,.461,0],.095,.082,gunmetal,9)
        m.box(.234*s,.461,0,.031,.052,.052,steel)
      }
      m.tube([0,.39,.07],[0,.39,.19],.115,.116,iron,10)
      m.tube([0,.39,.19],[0,.39,.219],.125,.094,red,10)
      m.box(0,.39,.229,.066,.065,.035,steel)
      break
    }
    case 'bin':
      m.tube([0,.03,0],[0,.853,0],.256,.303,0x1e302b,12)
      for(let i=0;i<13;i++) {
        const a=i*Math.PI*2/13
        m.tube([.26*Math.cos(a),.08,.26*Math.sin(a)],[.302*Math.cos(a),.824,.302*Math.sin(a)],.017,.017,0x486055,4,false)
      }
      m.tube([0,.052,0],[0,.122,0],.285,.285,iron,12)
      m.tube([0,.811,0],[0,.943,0],.33,.284,0x3c554b,12)
      m.tube([0,.944,0],[0,.948,0],.201,.197,0x121819,12)
      m.box(0,.629,.299,.147,.085,.023,porcelain)
      break
    case 'rack':
      for(const x of [-.85,0,.85]) {
        let last:Point=[x,.014,-.356]
        for(let i=0;i<=8;i++) {
          const a=i*Math.PI/8
          const p:Point=[x,.543+.356*Math.sin(a),-.356*Math.cos(a)]
          m.tube(last,p,.026,.026,gunmetal,5,false)
          last=p
        }
        m.tube(last,[x,.014,.356],.026,.026,gunmetal,5,false)
        for(const z of [-.356,.356]) m.box(x,.024,z,.134,.048,.134,steel)
      }
      break
    case 'mail': {
      const navy=0x264674
      for(const x of [-.256,.256]) for(const z of [-.221,.221]) m.box(x,.19,z,.07,.38,.073,navy)
      m.box(0,.659,0,.606,.738,.569,navy)
      m.tube([-.303,1.01,0],[.303,1.01,0],.284,.284,navy,14)
      m.box(0,1.016,.294,.541,.148,.075,0x17253a)
      m.box(0,.932,.332,.489,.04,.098,steel)
      m.face([-.178,.596,.287],[.178,.596,.287],[.178,.755,.287],[-.178,.755,.287],white,art.badge)
      m.box(0,.492,.286,.187,.092,.015,porcelain)
    }
  }
  return m.build()
}
