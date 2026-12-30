import { Coachwork, Finish, alloy, black, type P } from '../../src/systems/traffic/coachwork'

const taillight=0xbd0912, bright=0xdaebff
const satin=0x737b83, twoPi=Math.PI*2
const ellipse=(t:number)=>Math.sign(t)*Math.pow(Math.abs(t),.44)

/** Concentric stepped headlamp optics, front grille, corner air ducts and
 * rear lamp signatures. All coordinates are in metres before stamping. */
export function optics(g:Coachwork,model:string){
  const sedan=model==='sedan',suv=model==='suv'
  const beamY=sedan?.713:suv?.882:.704
  const fx=(x:number)=>sedan?2.406-.113*x*x:suv?2.323-.114*x*x:2.047-.121*x*x
  const rear=(x:number)=>-(sedan?2.425-.076*x*x:suv?2.322-.061*x*x:2.05-.089*x*x)
  const projector=(x:number,y:number,r:number,z:number,front:boolean)=>{
    const profile=(rings:number[][],color:number,finish:Finish)=>{
      g.patch(24,rings.length-1,(u,v)=>{
        const [radius,depth]=rings[Math.round(v*(rings.length-1))]
        const a=twoPi*u,dx=radius*Math.cos(a)
        return [x+r*dx,y+radius*r*Math.sin(a),z+r*(depth-.19*dx*Math.sign(x))]
      },color,finish,false,true)
    }
    profile([[1.15,-.31],[1.12,.06],[.95,.11],[.67,.05]],0x151a21,Finish.Enamel)
    profile([[1.08,.059],[1.03,.12],[.93,.13],[.82,.12],[.75,-.01]],alloy,Finish.Chrome)
    profile([[.92,.15],[.83,.15]],bright,front?Finish.Head:Finish.Lens)
    profile([[.78,.04],[.69,.14],[.43,.23],[.27,.26],[0,.28]],0x23394e,19 as Finish)
    profile([[.34,.27],[.27,.29],[.01,.30]],0x7599ad,front?Finish.Head:Finish.Lens)
  }
  for(const s of [-1,1]){
    const positions=sedan?[.495,.641]:suv?[.534,.69]:[.484,.633]
    for(const x of positions)projector(s*x,beamY,sedan?.033:suv?.034:.031,fx(x)-(sedan?.024:.004),true)
    const marker=sedan?.787:suv?.797:.746
    for(let k=0;k<4;k++){
      const mx=marker-.004*k
      g.patch(4,1,(u,v)=>{
        const x=s*(mx+(u-.5)*.047)
        return [x,beamY-.022+k*.009+u*.008+v*.0065,fx(x)-(sedan?.021:.003)]
      },k===3?0xffc791:0xe7881f,Finish.Amber,s<0)
    }
    // Recess, polished bezel and running-light insert in each outer corner.
    const cx=sedan?.733:suv?.685:.632
    const cy=sedan?.432:suv?.586:.402
    const width=sedan?.077:suv?.099:.081, height=sedan?.099:suv?.136:.081
    const depth=(x:number,y:number)=>sedan
      ? 2.439-.152*x*x-6.7*Math.max(0,Math.abs(x)-.706)**2-1.63*Math.max(0,.451-y)**2+.32*Math.max(0,y-.492)
      : (suv?2.333:2.054)-x*x*(suv?.105:.124)
    const duct=(u:number,v:number,extra:number):P=>{
      const a=u*twoPi
      const x=s*(cx+v*width*ellipse(Math.cos(a))+.019*v*ellipse(Math.sin(a)))
      const y=cy+height*v*ellipse(Math.sin(a))
      return [x,y,depth(x,y)+extra]
    }
    g.patch(32,3,(u,v)=>duct(u,1.15-.07*v,-.08*(1-v)**2-.008),0x191d22,Finish.Matte,s<0,true)
    g.patch(32,2,(u,v)=>duct(u,1.08-.09*v,-.008+.016*v),satin,Finish.Metal,s<0,true)
    g.patch(32,2,(u,v)=>duct(u,1-.15*v,.009-.009*v),0x202327,Finish.Enamel,s<0,true)
    g.patch(32,1,(u,v)=>duct(u,.86*(1-v),.003),black,Finish.Matte,s<0,true)
    g.patch(16,1,(u,v)=>duct(.483+.365*u,.87-.107*v,.012),bright,Finish.Head,s<0)
    for(let i=0;i<4;i++){
      g.patch(6,2,(u,v)=>{
        const h=(i-1.5)*height*.34
        const x=s*(cx+h*.12+(u-.5)*width*1.24)
        return [x,cy+h+.01*v,depth(x,cy+h+.01*v)+.007+.004*Math.sin(v*Math.PI)]
      },i===3?alloy:0x424953,i===3?Finish.Chrome:Finish.Metal,s<0)
    }
    // Extended tail lamps with separate stop, turn and reversing chambers.
    const y=sedan?.944:suv?1.073:.942
    const start=sedan?.327:suv?.341:.317,end=sedan?.851:suv?.846:.783
    const line=(u:number,v:number,d:number):P=>{
      const x=s*(start+u*(end-start))
      const h=(sedan?.117:suv?.155:.116)*(.62+.38*Math.sin(u*1.74))
      const z=rear(x)+(sedan?.005:suv?.014:.022)+.018*v
      return [x,y+(v-.5)*h+.024*u+.011*Math.sin(u*3),z-d]
    }
    g.patch(22,4,(u,v)=>line(u,v,.022+.006*Math.sin(v*Math.PI)),0x640811,Finish.Lens,s>0)
    for(const edge of [0,1]) {
      g.patch(22,2,(u,v)=>line(u,edge,-.028+.05*v),0x430b0f,Finish.Lens,s>0!==Boolean(edge))
      g.patch(4,2,(u,v)=>line(edge,u,-.028+.05*v),0x430b0f,Finish.Lens,s<0!==Boolean(edge))
    }
    for(const [base,span] of [[.17,.098],[.72,.12]]) {
      g.patch(22,2,(u,v)=>line(.027+.948*u,base+span*v,.032),taillight,Finish.Tail,s>0)
    }
    for(let i=0;i<9;i++){
      g.patch(2,1,(u,v)=>line(.618+i*.039+u*.028,.318+v*.277,.031),0x971118,Finish.Tail,s>0)
    }
    g.patch(6,2,(u,v)=>line(.057+u*.29,.35+v*.197,.031),0xb2a8a2,Finish.Metal,s>0)
  }
  // Chrome and a black rubber edge on the rear valance above the plate recess.
  const y=sedan?.818:suv?.927:.813
  g.patch(32,4,(u,v)=>{
    const x=(u-.5)*(sedan?1.18:suv?1.22:1.09)
    return [x,y+.024*v-.021*x*x,rear(x)-.005-.009*Math.sin(v*Math.PI)]
  },alloy,Finish.Chrome,true)
  if(!sedan) {
    const w=suv?.427:.374, t=suv?.757:.649, h=suv?.158:.091
    // Chamfered frame wraps the grille aperture.
    for (let k=0;k<2;k++) g.patch(48,3,(u,v)=>{
      const a=u*twoPi, r=1.06-.08*v-k*.08
      const x=w*r*ellipse(Math.cos(a)),y=t+h*r*ellipse(Math.sin(a))
      return [x,y,fx(x)+.018+.008*Math.sin(Math.PI*v)]
    },k?0x21262b:alloy,k?Finish.Enamel:Finish.Chrome,false,true)
  } else {
    g.patch(24,4,(u,v)=>{
      const x=(u-.5)*.706
      return [x,.688+.017*v+.053*x*x,fx(x)+.001+.006*Math.sin(v*Math.PI)]
    },alloy,Finish.Chrome)
    for(const s of [-1,1])g.patch(14,3,(u,v)=>{
      const x=s*(.375+.215*u+.012*v)
      return [x,.631-.29*u+.016*v,2.433-.149*x*x-.02*u+.007*Math.sin(v*Math.PI)]
    },satin,Finish.Metal,s<0)
  }
}
