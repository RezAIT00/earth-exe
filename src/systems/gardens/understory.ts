import {Form, polar, vec, turn, phyllotaxis, white, type LOD} from './form'
import {Color} from 'three'

// Shed leaves under the canopy. Their edges curl off the lawn, while
// the crease rests on the ground and the wind no longer drives the stem.
export function litter(m:Form,lift:number){
  const r=m.rand
  for(let i=0;i<14;i++){
    const a=i*phyllotaxis+r()*.68,angle=a+r()*turn
    const root=polar(a,.25+.43*r(),lift*(.61+.34*r()))
    const length=(.081+.13*r())*Math.min(1,lift*17+.23)
    const curl=length*(.087+.123*r()),l=.58+.55*r()
    const color=new Color(l*1.86,l*(.31+.16*r()),l*.64)
    const start=m.count
    for(let j=0;j<3;j++)for(let k=0;k<2;k++){
      const u=j*.5,side=u*2-1
      const p=root.clone().add(polar(angle,length*k,.22*curl*k))
        .add(polar(angle+Math.PI*.5,side*length*.34,Math.abs(side)*curl))
      m.vertex(p,polar(angle+Math.PI*.5,-side*.51,1).normalize(),39+i%2,u,k,color)
      const index=start+2*j
      if(j&&k)m.face(index-2,index,index+1,index-1)
    }
  }
}

// Measured positions of the midrib on each scanned frond, from stalk to
// tip. Follow that line with a raised fold, leaving the outer pinnae free
// to cup, roll and flutter. Keep each plant's habit across detail levels.
const ribs=[
  [.53,.48,.53,.61,.62],
  [.46,.53,.57,.56,.36],
  [.64,.43,.52,.58,.47]
]
function ribAt(tile:number,t:number){
  const knots=ribs[tile-36],segment=Math.min(3,Math.floor(t*4))
  return knots[segment]+(knots[segment+1]-knots[segment])*(t*4-segment)
}

export function fern(m:Form,level:LOD){
  const r=m.rand,phase=r()*turn,age=r()
  const steps=level===0?14:level===1?5:2
  const cols=level===0?5:level===1?3:2
  const count=level===0?23:level===1?17:8
  for(let i=0;i<count;i++){
    const a=i*phyllotaxis+phase+.31*r()
    const center=((i*8)%23)/22
    const reach=(.97-.51*center)*(.86+.24*r())
    const rise=(.68+.51*center)*(.86+.29*r())
    const droop=(.41+.69*(1-center))*(.85+.23*r())
    const half=(.108+.033*r())*(1-.25*center)
    const tile=36+Math.floor(r()*3)
    const side=polar(a+Math.PI*.5,1,0),curl=(r()-.5)*.4
    const roll=(r()-.5)*1.45,light=(.97+.39*center+.38*r())*(.97+.16*age)
    const start=m.count
    for(let j=0;j<=steps;j++){
      const t=j/steps
      const radius=.051+reach*t*(.48+.52*t)
      const y=.021+rise*(1.55*t-droop*t**3)
      const centerline=polar(a,radius,y).addScaledVector(side,curl*t*t)
      const dy=rise*(1.55-3*droop*t*t),dr=reach*(.48+1.04*t)
      const normal=polar(a,-dy,dr).normalize()
      const tilt=roll*t+.19*Math.sin(a+t*7)
      const across=side.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(normal,Math.sin(tilt))
      const up=normal.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(side,-Math.sin(tilt))
      const rib=ribAt(tile,t)
      for(let k=0;k<cols;k++){
        const f=2*k/(cols-1)-1,edge=Math.abs(f)
        const u=rib+f*(f>0?1-rib:rib)
        const fold=.27+.13*Math.sin(22*t+f+a)
        const p=centerline.clone().addScaledVector(across,(u-rib)*half*2)
          .addScaledVector(up,half*edge*(fold-.23*edge))
        const n=up.clone().addScaledVector(across,Math.sign(f)*(.46*edge-fold))
          .addScaledVector(vec(0,1,0),.37).normalize()
        const c=white(light*(.42+.74*Math.sqrt(t))*(.83+.18*edge))
        c.b*=.93+age*.21
        c.r*=.91+.13*age+.08*center
        m.vertex(p,n,tile,u,t,c,y*.86)
        const v=m.count-1
        if(j&&k)m.face(v-cols-1,v-cols,v,v-1)
      }
    }
  }
}

// A juvenile broadleaf bush. Woody shoots fork into short leaf-bearing
// stems, with fully separated paired and terminal leaves near the observer.
export function sapling(m:Form,level:LOD){
  const r=m.rand,phase=r()*turn
  for(let i=0;i<(level===2?6:11);i++){
    const a=i*phyllotaxis+phase+r()*.39
    const h=.45+.89*(i+1)/11
    const base=polar(a,.064,0),fork=polar(a-.38,.16+.096*r(),h*.47)
    const top=polar(a,.76-.43*(i/11)+.15*r(),h)
    if(level===2){
      m.leaf(base,a,.68,h*1.31,.98,33,.14,.92)
      continue
    }
    m.stem(base,fork,.018,.011,0x726144,level?3:5,.4,true)
    m.stem(fork,top,.011,.0029,0x726144,level?3:4,.48,true)
    for(let j=0;j<4;j++){
      const t=.12+.237*j,b=a+(j%2?1:-1)*(.6+.63*r())
      const node=fork.clone().lerp(top,t),length=.19+.106*r()
      const tip=node.clone().add(polar(b,length,length*(.29+r()*.34)))
      const light=(.69+.36*r()+.34*t)*(.81+.23*h)
      if(level){
        m.leaf(node,b,length*1.25,.24,.437,31+j%2,.04,light)
        m.leaf(tip,b,.167,.05,.111,39+j%2,.017,light)
        continue
      }
      m.stem(node,tip,.0076,.0019,0x796141,3,.56,true)
      for(let z=0;z<7;z++){
        const f=z/7
        const root=node.clone().lerp(tip,.16+.84*f)
        const angle=z===6?b:b+(z%2?-1:1)*(1.41-.73*f+.33*r())
        const reach=(.151+.086*r())*(1-.31*f)
        const rise=reach*(.54*f-.35+.34*r())
        m.leaf(root,angle,reach,rise,reach*(.62+.18*r()),39+z%2,
          reach*(.12+.15*r()),light*(.78+.31*f),3,true,.58)
      }
    }
  }
}
