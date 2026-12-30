import type {BufferGeometry} from 'three'
import { Finish as F, type Builder, type Point as P } from '../homes/contract'
import type { Kind } from './plan'
import { cap, screw } from './joinery'

const dark=0x242925,bronze=0xb29c67,white=0xfcfbf8,trim=0xe5dfcc,red=0xc33928
const both=[-1,1]

// Raised enamel number plates. Each inscription uses a single UV rectangle.
function plate(g:Builder,y:number,z:number,w:number,h:number,fine:boolean){
  g.box(0,y,z,w+.016,h+.016,.011,F.Shiny,bronze)
  g.box(0,y,z+.006,w+.01,h+.009,.009,F.Flashing,dark)
  const a=w*.434,b=h*.5,t=z+.012
  g.quad([-a,y-b,t],[a,y-b,t],[a,y+b,t],[-a,y+b,t],F.Glass,0xf9e8bf)
  if(fine)for(const s of both)screw(g,w*.481*s,y,z+.011,.004,bronze)
}

// Rolled sheet metal. Narrow raised rings fold over the front door and the
// end panel. The curve runs from the right spring line over to the left.
function shell(g:Builder,base:number,spring:number,r:number,a:number,b:number,fine:boolean) {
  const count=fine?22:10
  const edge=(j:number,r:number,z:number):P=>[r*Math.cos(j*Math.PI/count),spring+r*Math.sin(j*Math.PI/count),z]
  const ring=(l:number,h:number,rad:number,c:number)=>{
    for(let j=0;j<count;j++){
      const t=j/count,u=(j+1)/count
      g.quad(edge(j,rad,l),edge(j+1,rad,l),edge(j+1,rad,h),edge(j,rad,h),F.Frosted,c,[[l,t],[l,u],[h,u],[h,t]])
    }
    for(const s of both)g.box(s*(rad-.0045),(spring+base)*.5,(h+l)/2,.009,spring-base,h-l,F.Metal,c)
  }
  ring(a,b,r,white)
  for(const side of both){
    const z=side<0?a:b
    const center:P=[0,spring,z]
    for(let k=0;k<count;k++){
      const l=side>0?k:k+1
      g.tri(center,edge(l,r,z),edge(l+side,r,z),F.Metal,white)
    }
    g.quad([-r*side,base,z],[r*side,base,z],[r*side,spring,z],[-r*side,spring,z],F.Metal,white)
    ring(z-.008,z+.008,r+.005,0xd5d5d2)
  }
  g.box(0,base, (b+a)/2,r*2+.006,.016,b-a+.013,F.Metal,0xd4d5d1)
  if(fine)for(const offset of [.049,.074])ring(b-offset-.004,b-offset+.004,r+.002,white)
}

// Smooth only the rolled surfaces. Retain crisp edges where folded end seams
// meet a flat stamped door. Frosted marks these faces in the shared builder.
export function smoothBarrel(g:BufferGeometry,kind:Kind){
  const spring=kind==='collect'?1.013:1.18
  const {position,normal,finish}=g.attributes
  for(let j=0;j<position.count;j++)if(finish.getX(j)===F.Frosted){
    const x=position.getX(j),y=position.getY(j)-spring
    const r=Math.hypot(x,y)
    normal.setXYZ(j,x/r,y/r,0)
  }
}

function timber(g:Builder,fine:boolean){
  const z=-.245
  g.box(0,.625,z,.136,1.295,.136,F.Paint,trim)
  g.box(0,.966,.019,.14,.104,.668,F.Paint,trim)
  g.box(0,1.285,z,.178,.033,.178,F.Paint,white)
  cap(g,0,1.302,z,.178,.045,.092,F.Paint,white)
  g.box(0,.14,z,.149,.284,.149,F.Paint,0xc2b69d)
  const diagonal=(x:number,t:number,y:number):P=>[x,y,t]
  for(const s of both){
    const x=.044*s
    g.quad(diagonal(x,-.201,.496),diagonal(x,.205,.915),diagonal(x,.091,.915),diagonal(x,-.201,.604),F.Paint,0xd4cbb8)
    if(fine)for(const y of [.638,.946]){
      g.tube([s*.069,y,z],[s*.078,y,z],.012,F.Shiny,0x8c8371,7,true)
    }
  }
  g.quad([-.044,.496,-.201],[.044,.496,-.201],[.044,.915,.205],[-.044,.915,.205],F.Paint,trim)
  g.quad([-.044,.604,-.201],[-.044,.915,.091],[.044,.915,.091],[.044,.604,-.201],F.Paint,trim)
  if(fine){
    g.box(0,1.253,z,.151,.016,.151,F.Paint,0xd1c8b4)
    g.box(0,.266,z,.161,.036,.161,F.Paint,trim)
    g.box(0,.9,z,.156,.02,.156,F.Paint,0xcac3ae)
    g.box(0,.984,.356,.108,.044,.009,F.Flashing,0xaca89b)
    for(const s of both)screw(g,s*.038,.984,.361,.005)
  }
}
function metal(g:Builder,fine:boolean) {
  const z=-.155,n=fine?14:7
  g.tube([0,-.01,z],[0,.962,z],.038,F.Flashing,dark,n,false,.031)
  for(const [a,b,r,s] of [[.002,.037,.114,.11],[.037,.108,.092,.071],[.108,.31,.068,.053],
    [.31,.348,.071,.041],[.88,.946,.042,.078]]){
    g.tube([0,a,z],[0,b,z],r,F.Flashing,0x313a36,n,true,s)
  }
  g.box(0,.981,.055,.152,.068,.525,F.Flashing,dark)
  g.tube([0,.584,z],[0,.958,.263],.023,F.Flashing,dark,7)
  if(!fine)return
  for(const y of [.102,.279,.353,.874,.947]){
    g.tube([0,y,z],[0,y+.011,z],y>.5?.042:.068,F.Shiny,bronze,n,true)
  }
  const curl=(i:number):P=>{
    const t=2*Math.PI*i/18,r=.092-.042*i/18
    return [0,.827+r*Math.sin(t-.82),-.016+r*Math.cos(t-.82)]
  }
  for(let j=0;j<18;j++)g.tube(curl(j),curl(j+1),.008,F.Flashing,0x404442,5)
}

function mailbox(g:Builder,fine:boolean,wood:boolean){
  if(wood)timber(g,fine)
  else metal(g,fine)
  shell(g,1.026,1.18,.127,-.165,.35,fine)
  plate(g,1.133,.353,.195,.087,fine)
  // Piano hinge, curled pull and stamped red flag on a pivoting bracket.
  g.tube([-.09,1.036,.359],[.09,1.036,.359],.008,F.Shiny,0x6e7774,8,true)
  g.box(0,1.267,.361,.039,.052,.01,F.Flashing,0x423d35)
  g.box(0,1.288,.38,.038,.008,.042,F.Shiny,0xabaa98)
  g.box(0,1.299,.398,.039,.022,.008,F.Shiny,0xaea794)
  g.tube([.126,1.153,.048],[.148,1.153,.048],.027,F.Flashing,dark,10,true)
  if(wood){
    g.box(.153,1.263,.048,.009,.231,.019,F.Flashing,red)
    g.box(.153,1.359,.092,.011,.058,.089,F.Flashing,red)
  }else{
    g.box(.153,1.151,.162,.01,.021,.244,F.Flashing,red)
    g.box(.153,1.124,.266,.012,.075,.057,F.Flashing,red)
  }
  if(fine){
    g.tube([.157,1.153,.048],[.166,1.153,.048],.011,F.Shiny,0xb6babb,7,true)
    g.box(0,1.037,.36,.027,.012,.018,F.Flashing,dark)
    for(const s of both){
      for(const z of [-.119,.204])g.tube([s*.127,1.05,z],[s*.131,1.05,z],.006,F.Shiny,0xb6babb,6,true)
      screw(g,s*.108,1.051,.352,.006)
    }
    screw(g,0,1.26,.368,.005)
    // Side plate faces the sidewalk approach opposite the flag.
    g.box(-.13,1.115,.064,.007,.093,.246,F.Flashing,dark)
    g.quad([-.135,1.075,-.043],[-.135,1.075,.171],[-.135,1.155,.171],[-.135,1.155,-.043],F.Glass,0xefeada)
    for(const z of [-.048,.176])g.tube([-.133,1.115,z],[-.138,1.115,z],.004,F.Shiny,bronze,6,true)
  }
}

function collection(g:Builder,fine:boolean) {
  // Street collection box with an arched rain hood, pull-down chute, inset
  // retrieval hatch and four separate feet. No borrowed branding or labels.
  shell(g,.244,1.013,.299,-.319,.319,fine)
  for(const s of both)for(const k of both){
    g.box(s*.251,.119,k*.267,.064,.282,.068,F.Metal,0xe0e0de)
    g.box(s*.251,.029,k*.267,.094,.058,.094,F.Flashing,dark)
  }
  g.box(0,.614,.328,.474,.57,.022,F.Metal,0xc0c4c0)
  g.box(0,.623,.339,.459,.534,.017,F.Metal,white)
  g.box(0,1.043,.333,.464,.191,.034,F.Flashing,0x142032)
  g.box(0,1.129,.351,.493,.052,.089,F.Metal,white)
  g.box(0,.998,.352,.448,.107,.047,F.Metal,0xcacacd)
  g.tube([-.179,1.027,.414],[.179,1.027,.414],.014,F.Shiny,0xb5bfc4,10,true)
  for(const s of both){
    g.box(s*.162,1.027,.394,.028,.027,.055,F.Shiny,0x9c9f9e)
    g.box(s*.237,.6,.343,.024,.117,.028,F.Metal,0xd7d9dd)
  }
  g.box(0,.755,.355,.188,.115,.009,F.Concrete,0xe5e2d2)
  g.tube([.182,.636,.345],[.182,.636,.367],.023,F.Shiny,0xaf986a,9,true)
  if(fine){
    for(let j=0;j<5;j++)g.box(0,.718+j*.017,.362,j===4?.112:.147,.005,.002,F.Flashing,dark)
    for(const side of both){
      for(const y of [.373,.868])screw(g,.207*side,y,.349,.008)
      g.box(.302*side,.767,.01,.005,.159,.253,F.Concrete,0xe6e3d7)
      for(const z of [-.096,.116])g.tube([.307*side,.829,z],[.307*side,.69,.01],.006,F.Metal,0xededed)
    }
    g.box(0,.512,.35,.212,.121,.013,F.Metal,0x8f9298)
    for(const s of both)g.tube([s*.101,.564,.358],[0,.499,.359],.006,F.Shiny,0xc7cbca,6)
    g.box(0,.971,.376,.206,.019,.005,F.Shiny,0x96958c)
  }
}
export function post(g:Builder,kind:Kind,fine:boolean) {
  if(kind==='mail'||kind==='standard')mailbox(g,fine,kind==='mail')
  else if(kind==='collect')collection(g,fine)
  else {
    g.box(0,.311,0,.112,.67,.105,F.Paint,trim)
    g.box(0,.636,0,.285,.164,.117,F.Metal,white)
    cap(g,0,.718,0,.174,.048,.058,F.Paint,0xd6cdbb)
    g.box(0,.504,0,.135,.026,.127,F.Paint,0xe6e0d2)
    plate(g,.636,.06,.246,.112,fine)
  }
}
