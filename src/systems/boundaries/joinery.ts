import { Finish as F, type Builder, type Point as P } from '../homes/contract'
import { span, type Kind } from './plan'

const sides=[-1,1]
const chalk=0xfdfdfd, shadow=0xb4b6b2, iron=0x383835

// A haunched cap with a small drip reveal. Use the same joinery on the
// garden posts and the larger timber supporting the mailbox.
export function cap(g:Builder,x:number,y:number,z:number,w:number,d:number,lift:number,f:F,c:number) {
  const point=(j:number,i:number,top:boolean):P=>{
    const a=(top?d:w)/2
    return [x+i*a,y+(top?lift:0),z+j*a]
  }
  for(const k of sides){
    g.quad(point(k,-k,false),point(k,k,false),point(k,k,true),point(k,-k,true),f,c)
    g.quad(point(k,k,false),point(-k,k,false),point(-k,k,true),point(k,k,true),f,c)
  }
  g.quad(point(1,-1,true),point(1,1,true),point(-1,1,true),point(-1,-1,true),f,c)
}

export function screw(g:Builder,x:number,y:number,z:number,r:number,c=0x98958a) {
  const point=(a:number):P=>[x+r*Math.cos(a),y+r*Math.sin(a),z]
  const center:P=[x,y,z+.0016]
  for(let j=0;j<6;j++)g.tri(point(j*Math.PI/3),point((j+1)*Math.PI/3),center,F.Shiny,c)
}
function pickets(g:Builder,kind:Kind,fine:boolean){
  const cedar=kind==='cedar',arched=kind==='scallop',round=kind==='round'
  const n=cedar?13:round?12:11
  const base=cedar?.017:.06,front=cedar?.029:.036
  const pitch=(span-.117)/n,half=pitch*(cedar?.478:round?.317:.295)
  const f=cedar?F.Wood:F.Board
  const bottom=cedar?.162:.196,top=arched?.638:cedar?.84:.714
  for(const h of [bottom,top]){
    g.box(0,h,-.013,span-.02,cedar?.066:.077,.049,f,0xe4e4df)
  }
  if(cedar)g.box(0,.99,0,span-.07,.024,.088,F.Wood,0xf1eae3)
  for(let i=0;i<n;i++){
    const t=(i+.5)/n,x=pitch*(i-(n-1)*.5)
    const h=(arched?.799+.203*(2*t-1)**2:cedar?.981:.981)+.004*Math.sin(11*i)
    const a=x-half,b=x+half,back=.011
    const tint=[0xf7f7f6,0xfefcf9,0xf5f4f0,0xffffff,0xf9f9f5,0xf4f3ef,0xfffefd][i%7]
    const haunch=h-(cedar?0:round?.052:arched?.054:.083)
    const bevel=fine?.0034:0
    const grain=(u:number)=>i%4*.25+.125+.101*(u-x)/half
    for(const s of sides){
      const z=s>0?front:back,off=s>0?bevel:0
      const l=x-s*(half-off),r=x+s*(half-off)
      g.quad([l,base,z],[r,base,z],[r,haunch,z],[l,haunch,z],f,tint,
        [[grain(l),base],[grain(r),base],[grain(r),haunch],[grain(l),haunch]])
      if(cedar)continue
      const center:P=[x,haunch,z]
      const steps=round?(fine?7:4):2
      const tip=(j:number):P=>{
        const r=j/steps
        return [x-s*(half-off)*(round?Math.cos(r*Math.PI):1-2*r),
          haunch+(h-haunch)*(round?Math.sin(r*Math.PI):1-Math.abs(1-2*r)),z]
      }
      for(let j=0;j<steps;j++){
        const v=tip(j),q=tip(j+1)
        g.tri(v,center,q,f,tint,[[grain(v[0]),v[1]],[grain(x),haunch],[grain(q[0]),q[1]]])
        if(s>0)g.quad([v[0],v[1],back],v,q,[q[0],q[1],back],f,tint)
      }
    }
    const sz=front-bevel
    g.quad([b,base,sz],[b,base,back],[b,haunch,back],[b,haunch,sz],f,tint)
    g.quad([a,base,back],[a,base,sz],[a,haunch,sz],[a,haunch,back],f,tint)
    if(fine){
      g.quad([a,base,sz],[a+bevel,base,front],[a+bevel,haunch,front],[a,haunch,sz],f,tint)
      g.quad([b-bevel,base,front],[b,base,sz],[b,haunch,sz],[b-bevel,haunch,front],f,tint)
      for(const y of [top,bottom])screw(g,x+.006*Math.sin(i*2),y,front+.001,.0058,0xa29a89)
    }
  }
}

function gate(g:Builder,fine:boolean) {
  // This leaf is folded back inside the garden, parallel to the footpath.
  const a=-span/2+.09,b=-a
  for(const s of sides)g.box(s*b,.455,-.027,.078,.788,.059,F.Board,0xdadbd1)
  g.quad([a,.659,-.064],[b,.163,-.064],[b,.248,-.064],[a,.744,-.064],F.Board,0xd9d8ce)
  for(const y of [.196,.714]){
    g.box(b-.108,y,.044,.413,.042,.014,F.Flashing,iron)
    g.tube([b+.094,y-.059,.026],[b+.094,y+.059,.026],.021,F.Flashing,iron,8,true)
    if(fine)for(let k=0;k<3;k++)screw(g,b-.264+k*.117,y,.052,.008)
  }
  g.box(a,.644,.046,.096,.114,.017,F.Flashing,iron)
  g.box(a-.042,.634,.064,.265,.024,.024,F.Flashing,0x665c49)
  if(fine){
    g.tube([a,.648,.065],[a,.648,.106],.018,F.Shiny,0xb3a078,9,true,.024)
    for(const y of [.604,.684])for(const s of sides)screw(g,a+s*.027,y,.055,.007)
  }
}

function rail(g:Builder,fine:boolean) {
  for(const y of [.145,.745,.837])g.box(0,y,0,span-.02,.03,.046,F.Metal,chalk)
  for(let i=-7;i<=7;i++){
    const x=i*.121
    g.box(x,.496,0,.019,.864,.019,F.Metal,chalk)
    if(fine){
      g.box(x,.914,0,.028,.019,.028,F.Metal,0xe9eae5)
      cap(g,x,.923,0,.046,.004,.069,F.Metal,chalk)
    }
  }
}
function pier(g:Builder,fine:boolean){
  if(!fine)g.box(0,.451,0,.348,.912,.348,F.Brick,0xab7e67)
  // Two alternating bonds with a slightly recessed mortar bed.
  if(fine){
    g.box(0,.454,0,.352,.903,.352,F.Concrete,0xaba293)
    const clays=[0xb4785f,0x965339,0xb5775b,0x9e624b,0xbb7d60,0x874e39]
    for(let i=0;i<14;i++)for(let j=0;j<4;j++){
      const c=clays[(i*13+j*7+i*j)%clays.length]
      // Exposed brick headers turn the corners. The course above swaps hands.
      const u=i%2?-.041:.041
      const a=j*Math.PI/2
      const cx=u*Math.cos(a)-.141*Math.sin(a),cz=u*Math.sin(a)+.141*Math.cos(a)
      g.box(cx,(i+.5)*.0646,cz,.273,.057,.08,F.Stone,c,-a)
    }
  }
  g.box(0,.905,0,.392,.035,.392,F.Concrete,0xbeaf98)
  g.box(0,.943,0,.427,.042,.427,F.Concrete,0xe8decd)
  cap(g,0,.964,0,.427,.3,.036,F.Concrete,0xe8decd)
}
export function fence(g:Builder,kind:Kind,fine:boolean){
  if(kind==='pier')return pier(g,fine)
  if(kind==='iron'){
    g.box(0,.447,0,.068,.93,.068,F.Metal,chalk)
    g.box(0,.065,0,.109,.135,.109,F.Metal,shadow)
    g.box(0,.91,0,.096,.046,.096,F.Metal,chalk)
    cap(g,0,.933,0,.096,.013,.067,F.Metal,chalk)
  }else if(kind==='newel'){
    g.box(0,.432,0,.123,.91,.123,F.Board,chalk)
    g.box(0,.879,0,.145,.032,.145,F.Board,0xe8e8e5)
    g.box(0,.915,0,.169,.029,.169,F.Board,chalk)
    cap(g,0,.929,0,.169,.039,.058,F.Board,chalk)
    if(fine){
      g.box(0,.854,0,.13,.011,.13,F.Board,shadow)
      g.box(0,.898,0,.157,.009,.157,F.Board,shadow)
      g.box(0,.991,0,.041,.012,.041,F.Board,chalk)
    }
  }else if(kind==='wrought')rail(g,fine)
  else{
    pickets(g,kind,fine)
    if(kind==='gate')gate(g,fine)
  }
}
