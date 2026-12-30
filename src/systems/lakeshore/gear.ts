import { rng } from '../../core/math'
import { Builder, cloth, metal, paint, plastic, plus, raw, type P } from './batch'
import type { Motion } from './motion'
import { beachFloor,sectionAt,tau } from './sites'

const ivory=0xe9e5d5,aluminum=0xbec1ba,zinc=0x8b9498,iron=0x494747,orange=0xeb5217
const red=0xbe3026,navy=0x20465d,wood=0xae8862
const canvas=[0x116980,0x157775,0xc78828,0xba4632,0x426c92,0x984639,0x517869]
export const stations=[
  [311,-823,2.12],[388,-712,2.07],[433,-152,1.87],[461,-77,1.95],[583,859,2.19]
] as const

// Segmented, bowed canvas panels. A turned-under valance covers the radial
// ribs, which meet at a sliding hub below the fabric.
function shade(g:Builder,x:number,y:number,z:number,r:number,color:number,alternate:number,base:number){
  const n=10,k=g.low?3:5
  const tip=(i:number,t:number):P=>{
    const a=i*tau/n,h=Math.sin(i*Math.PI)**2
    return [x+Math.cos(a)*r*t,y-r*(.201*t+.21*t*t+.044*h*t)+.057*t*Math.cos(a),
      z+Math.sin(a)*r*t]
  }
  g.tube([x,base,z],[x,y+.038,z],.024,aluminum,metal,8,.02)
  for(let i=0;i<n;i++){
    const tint=i%2?alternate:color
    for(let j=0;j<k;j++){
      const f=i+j/k,b=f+1/k
      const edge=tip(f,1),right=tip(b,1)
      const inset=(v:number):P=>plus(tip(v,.994),0,-r*(.069+.039*Math.sin(v*Math.PI)**2),0)
      const a=tip(f,.56),d=tip(b,.56),p=tip(f,0)
      g.panel(p,a,d,d,tint,cloth,.43,.55)
      g.panel(a,edge,right,d,tint,cloth,.43,.55)
      g.panel(edge,inset(f),inset(b),right,tint,cloth,.22,.14)
      if(!g.low)g.tube(inset(f),inset(b),.005,ivory,cloth,4,.005,false)
    }
    const hub:P=[x,y-.646*r,z]
    g.tube(hub,tip(i,.52),.009,zinc,metal,4,.008,false)
    g.tube(tip(i,.52),tip(i,1),.009,ivory,metal,4,.01,false)
    if(!g.low)g.tube(tip(i,0),tip(i,.52),.011,ivory,metal,4,.009,false)
  }
  g.tube([x,y-.68*r,z],[x,y-.628*r,z],.05,ivory,plastic)
  g.tube([x,y,z],[x,y+.099,z],.046,ivory,plastic,8,.02)
}

function ring(g:Builder,x:number,y:number,z:number,r:number) {
  const n=g.low?24:48
  function at(i:number,d=1,h=0):P{
    return [x+d*r*Math.cos(i*tau/n),y+d*r*Math.sin(i*tau/n),z+h]
  }
  for(let i=0;i<n;i++){
    const a=i/n*4
    g.tube(at(i),at(i+1),.062,a%1<.23?ivory:orange,plastic,g.low?6:9,.062,false)
    const line=(k:number)=>at(k,1.16+.15*Math.sin(k*4*Math.PI/n)**2,-.037)
    g.tube(line(i),line(i+1),.009,0xb5996b,raw,4,.009,false)
  }
  g.tube(at(n*.22,1,.007),at(n*.26,1,.007),.071,ivory,cloth,7)
}

function enamel(g:Builder,n:number){
  const font=5
  g.panel([-.656,1.676,.966],[.656,1.676,.966],[.656,1.963,.966],[-.656,1.963,.966],ivory,font,1,.199)
  const index=g.uv.length
  for(let k=index-7;k<index;k+=2)g.uv[k]+=(4-n)*.2
  for(const x of [-.639,.639])for(const y of [1.706,1.939]){
    g.tube([x,y,.961],[x,y,.977],.011,zinc,metal,6)
  }
}

function tower(g:Builder,n:number) {
  for(const sx of [-1,1]){
    for(const sz of [-1,1]){
      // Tapered, splayed trestles on broad skids with metal foot sleeves.
      const a:P=[sx*.864,.035,sz*.956],b:P=[sx*.57,2.76,sz*.646]
      g.beam(a,b,.111,.115,ivory,paint,true)
      g.beam(a,plus(a,-sx*.028,.257,-sz*.03),.121,.123,0x929a96,metal)
      g.tube([sx*.642,2.66,sz*.66],[sx*.694,2.66,sz*.66],.025,iron)
    }
    g.beam([sx*.866,.044,-1.18],[sx*.866,.044,1.18],.24,.125,0xaca492,raw,true)
    for(const sz of [-1,1]){
      g.beam([sx*.815,.44,-.88*sz],[sx*.659,1.79,.70*sz],.054,.101,ivory,paint,true)
    }
    g.beam([sx*.69,1.765,-.93],[sx*.69,1.765,.91],.093,.18,ivory,paint,true)
    g.beam([sx*.612,2.74,-.729],[sx*.612,2.74,.839],.153,.073,ivory,paint,true)
    g.beam([sx*.524,1.93,-.504],[sx*.524,2.92,-.644],.082,.084,ivory,paint,true)
    g.beam([sx*.56,1.96,-.08],[sx*.56,2.32,-.08],.082,.08,ivory,paint,true)
    g.beam([sx*.432,.03,-1.59],[sx*.432,2.105,-.786],.077,.098,ivory,paint,true)
    g.tube([sx*.437,.66,-1.625],[sx*.437,2.64,-.77],.023,aluminum)
    g.tube([sx*.437,.27,-1.483],[sx*.437,.66,-1.625],.023,aluminum)
    g.tube([sx*.437,2.64,-.77],[sx*.437,2.64,-.55],.023,aluminum)
    for(const h of [.465,1.55,1.77,2.74]){
      g.tube([sx*(.847-.095*h),h,.993-.119*h],[sx*(.892-.095*h),h,.993-.119*h],.017,zinc,metal,6)
    }
  }
  for(let j=0;j<9;j++)g.box(0,1.905,-.818+.199*j,1.53,.081,.187,j%3===1?0xded7c2:ivory)
  for(let j=0;j<7;j++){
    const y=.225+j*.247
    g.box(0,y,-1.6+y*.389,.872,.071,.207,ivory)
    g.box(0,y+.038,-1.696+y*.389,.833,.006,.024,iron,plastic)
  }
  for(let j=0;j<4;j++){
    g.box(0,2.3,-.487+j*.146,1.023,.073,.132,ivory)
    const y=2.414+j*.154
    g.box(0,y,-.49-(y-2.3)*.14,1.04,.133,.068,ivory)
  }
  for(const z of [-.89,.89])g.box(0,.438,z,1.7,.105,.081,ivory)
  g.box(0,1.52,.772,1.56,.14,.084,ivory)
  g.beam([-.793,.53,.846],[.694,1.535,.74],.074,.074,ivory)
  g.beam([.817,.53,.926],[-.694,1.535,.82],.074,.074,ivory)
  ring(g,.085,1.276,.979,.32)
  g.box(0,1.82,.928,1.361,.322,.066,red)
  enamel(g,n)
  g.box(-.39,2.389,-.194,.197,.099,.346,red,plastic)
  g.box(-.39,2.452,-.194,.205,.035,.35,ivory,plastic)
  shade(g,-.251,4.011,-.596,1.45,red,0xd6442f,1.81)
  g.tube([.58,2.62,-.627],[.58,4.232,-.627],.016,aluminum)
  const flag:P=[.58,4.172,-.62],foot:P=[.58,3.89,-.62],tip:P=[1.192,4.072,-.43]
  g.panel(flag,foot,tip,tip,0xe8bd31,cloth,.53,.25,.192)
}

function beachChair(g:Builder,x:number,z:number,tint:number){
  for(const s of [-1,1]){
    const a=x+s*.302
    g.tube([a,.013,z-.308],[a,.523,z+.254],.017,aluminum)
    g.tube([a,.018,z+.343],[a,.511,z-.248],.017,aluminum)
    g.tube([a,.211,z-.164],[a,.908,z-.433],.015,aluminum)
    g.box(a,.518,z,.062,.031,.546,ivory,plastic)
    g.box(a,.258,z-.005,.061,.05,.042,iron,metal)
  }
  g.tube([x-.3,.892,z-.423],[x+.3,.892,z-.423],.015,zinc)
  for(let i=0;i<7;i++){
    const a=x-.294+.084*i,b=a+.084
    const c=i%2?tint:ivory
    g.panel([a,.283,z+.306],[b,.283,z+.306],[b,.246,z-.166],[a,.246,z-.166],c,cloth,.11,.48)
    g.panel([a,.246,z-.166],[b,.246,z-.166],[b,.911,z-.429],[a,.911,z-.429],c,cloth,.11,.65)
  }
}

function picnic(g:Builder,color:number,other:number,umbrella:boolean){
  if(umbrella)shade(g,.328,2.294,-.598,1.209,color,ivory,-.195)
  beachChair(g,-.225,.045,color)
  if(umbrella)beachChair(g,.645,.169,other)
  // Hemmed terry towel with contrasting stripes, folds and short tassels.
  for(let j=0;j<30;j++){
    const point=(i:number,s:number):P=>[-1.074+.39*s+.014*Math.sin(i*.96),.081+.015*Math.sin(i*1.65+s),-.58+.061*i]
    g.panel(point(j,-1),point(j+1,-1),point(j+1,1),point(j,1),[1,3,26,28].includes(j)?ivory:other,cloth,.064,.7)
  }
  if(!g.low)for(let j=0;j<17;j++){
    const x=-1.461+j*.044
    g.tube([x,.084,1.245],[x+.017*Math.cos(j),.047,1.307],.006,ivory,cloth,4,.004,false)
  }
  g.box(1.24,.138,.159,.358,.289,.517,0x23738e,plastic)
  g.box(1.24,.302,.159,.382,.073,.538,ivory,plastic)
  g.box(1.24,.287,.432,.085,.111,.018,zinc,metal)
  g.tube([.344,.006,1.071],[.344,.266,1.071],.072,0xe69824,plastic,11,.127,false)
  g.tube([.344,.25,1.071],[.344,.273,1.071],.136,0xefaa2d,plastic,11,.138,false)
  g.tube([.303,.048,.963],[.562,.533,1.215],.014,0x238eab,plastic)
}

// Bow and stern rise out of a rounded, hard-chined kayak hull. Coamings
// surround a recessed cockpit. Crossed deck lines secure the bow cover.
function kayak(g:Builder,x:number,y:number,tint:number){
  const count=g.low?10:16
  const chine=(i:number,side:number,layer:number):P=>{
    const f=2*i/count-1
    const r=.339*Math.pow(Math.max(0,1-f*f),.72)+.009
    return [x+r*side*[.24,.84,1,.75][layer],y+.164*f**4+[0,.091,.177,.249][layer],f*2.214]
  }
  for(let j=0;j<count;j++){
    for(const s of [-1,1])for(let l=0;l<3;l++){
      g.panel(chine(j,s,l),chine(j+1,s,l),chine(j+1,s,l+1),chine(j,s,l+1),
        l===0?ivory:tint,plastic)
    }
    for(const k of [0,3])g.panel(chine(j,-1,k),chine(j,1,k),chine(j+1,1,k),chine(j+1,-1,k),k?tint:ivory,plastic)
  }
  const point=(i:number):P=>[x+.212*Math.cos(tau*i/14),y+.287,.47*Math.sin(tau*i/14)-.135]
  for(let j=0;j<14;j++){
    const a=point(j),b=point(j+1),c:P=[x,y+.265,-.135]
    g.panel(a,b,c,c,0x242526,plastic)
    g.tube(a,b,.018,iron,plastic,4,.018,false)
  }
  g.box(x,y+.325,-.418,.27,.085,.089,0x292e30,plastic)
  for(let j=0;j<3;j++){
    const z=.844+.181*j
    for(const sign of [-1,1])g.tube([x+sign*.171,y+.271,z],[x-sign*.168,y+.288,z+.177],.007,iron,plastic,4,.007,false)
  }
}

function boatRacks(g:Builder,motion:Motion){
  const tones=[0xd99126,0xbf4620,0x239792,0xd2b839,0x5c8797,0x986534,0xeee0c3]
  for(const [i,[x,z]] of [[343,-719],[345,-712],[347,-705],[351,-697],[362,-690],[370,-689],
    [381,-680],[389,-679],[397,-678],[405,-677],[412,-676]].entries()){
    const h=beachFloor(motion.strips,x,z)
    if(h===undefined)continue
    const body=motion.body(x,h,z,i<4?.33:1.44,.39,[1.87,4.4,1.26])
    g.begin(body,g.low?125:278)
    for(const t of [-1.28,1.28]){
      g.box(0,.684,t,.127,1.76,.129,wood,raw)
      g.box(0,.044,t,2.061,.17,.156,wood,raw)
      for(const d of [.39,1.01]){
        g.box(0,d,t,1.948,.139,.152,wood,raw)
        g.box(0,d+.091,t,1.879,.062,.164,iron,plastic)
        g.tube([0,d,t-.14],[0,d,t+.14],.028,zinc,metal,6)
      }
    }
    for(let k=0;k<(i%4===1?3:4);k++)kayak(g,k%2?.484:-.484,k>=2?1.144:.524,tones[(i*3+k)%tones.length])
  }
}

export function equipment(g:Builder,motion:Motion){
  boatRacks(g,motion)
  const random=rng(7314)
  const y=(x:number,z:number)=>beachFloor(motion.strips,x,z)??.16
  for(const [i,[x,z,yaw]] of stations.entries()){
    if(!beachFloor(motion.strips,x,z)||motion.ctx.city.at(x,z))continue
    g.begin(motion.body(x,y(x,z),z,yaw,.285,[1.72,2.16,2.78]),g.low?276:540)
    tower(g,i)
  }
  for(const strip of motion.strips){
    if(strip.dry||strip.band===2)continue
    const first=strip.rows[0].z,last=strip.rows.at(-1)!.z
    for(let z=first+11;z<last-3;z+=10+random()*13.3){
      const section=sectionAt(strip,z)
      if(section.east-section.west<18)continue
      const x=section.east-3-random()*Math.min(42,section.east-section.west-10)
      const angle=1.7+.71*random()
      const type=Math.floor(random()*canvas.length)
      if(stations.some(([a,b])=>Math.hypot(a-x,b-z)<7)||motion.ctx.city.at(x,z))continue
      if(Math.abs(z+134)<3.8||Math.abs(z-846)<6||strip.band===0&&z> -737)continue
      const sunshade=random()>.23
      g.begin(motion.body(x,y(x,z),z,angle,.085,[1.273,.97,.85]),g.low?176:299)
      picnic(g,canvas[type],canvas[(type+2)%canvas.length],sunshade)
    }
  }
}
