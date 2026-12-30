import { Batch, Finish as F, type P } from './model'
import { grade, type Suspension } from './sites'

// Approximate Yerba Buena ridgeline around the tunnel. Rows are sampled
// cross-sections of the island from the local SF shoreline in bridge space.
// Its west face is visible from the waterfront, outside the playable area.
const shore=[
  [-615,1210,1350],[-570,1040,1420],[-490,1020,1400],[-410,990,1420],
  [-330,990,1450],[-250,990,1580],[-210,1020,1780],[-130,1030,1870],
  [-50,1050,1910],[-20,1055,1915],[0,1060,1910],[20,1070,1900],
  [70,1080,1840],[110,1150,1810],[150,1200,1770],[230,1240,1660],
  [310,1310,1580],[390,1300,1500],[421,1320,1370],
]
export function tunnel(m:Batch,b:Suspension,low:boolean) {
  const x=b.end,h=grade(b,x)
  const n=low?18:38
  function sample(k:number,t:number,i:number):P{
    const [a,l,r]=shore[k],[u,c,d]=shore[k+1]
    const z=a+(u-a)*t,left=l+(c-l)*t,right=r+(d-r)*t
    const s=left+(right-left)*i/n
    const border=Math.min((s-left)/143,(right-s)/164,(z+615)/144,(421-z)/132)
    const slope=Math.max(0,Math.min(1,border))
    const ridge=41+64*Math.exp(-(((s-1330)**2+(z+45)**2)/92000))
    const rough=6*Math.sin(s*.026+z*.012)+3*Math.sin(z*.049+s*.051)+2*Math.sin(z*.177-s*.12)
    let y=-4+(ridge+rough)*slope**.82
    if(s<x+33&&Math.abs(z)<45)y=Math.min(y,34+Math.max(0,Math.abs(z)-15)*1.7+Math.max(0,s-x)*1.56)
    return [s,y,z]
  }
  for(let k=0;k<shore.length-1;k++){
    const steps=low?2:4
    for(let j=0;j<steps;j++)for(let i=0;i<n;i++){
      const a=sample(k,j/steps,i),q=sample(k,j/steps,i+1)
      const r=sample(k,(j+1)/steps,i+1),s=sample(k,(j+1)/steps,i)
      m.quad(a,s,r,q,0x57653d,F.Hillside)
    }
  }
  // West portal with a segmental arch and recessed upper and lower openings.
  m.block(x+5,h-13,0,8,26,35,0xb5b2a2,F.Cement)
  m.block(x+.96,h-9,0,.58,12,23.1,0x111316)
  m.block(x-.19,h-1,0,3.1,1,23.1,0x88857d,F.Cement)
  for(const side of [-1,1]){
    m.block(x,30,side*13.9,4.8,h-17,4.35,0xd4cbb4,F.Cement)
    m.block(x,h+12,side*13.9,5.1,1.5,4.68,0xeee5d1,F.Cement)
    m.block(x,h-2,side*13.9,5.3,.8,4.83,0xb2ad99,F.Cement)
    m.block(x,h-10,side*13.9,5.3,.8,4.83,0xb2ad99,F.Cement)
  }
  const arch=(t:number):P=>[x+.16,h+2.5+6.39*Math.sqrt(1-t*t),11.57*t]
  for(let j=-14;j<14;j++){
    const a=arch(j/14),q=arch((j+1)/14)
    m.quad(a,q,[q[0],h+2,q[2]],[a[0],h+2,a[2]],0x121318)
    m.beam(a,q,2.2,1.16,0xd5ccba,F.Cement)
  }
  m.block(x,h+11,0,3.24,.9,35.6,0xe2d9c5,F.Cement)
}
