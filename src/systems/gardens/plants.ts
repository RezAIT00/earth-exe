import type { Vector3 } from 'three'
import { Form, vec, polar, phyllotaxis as phi, turn, type LOD, type Model } from './form'
import type { Kind } from './layout'
import { bed } from './stone'
import { shrub } from './shrub'
import { fern, litter, sapling } from './understory'

function hydrangea(m:Form,p:Vector3,a:number,r:number,level:LOD){
  const normal=polar(a,.69,.73).normalize()
  const q=polar(a+Math.PI/2,1,0),v=normal.clone().cross(q)
  m.cap(p,normal,r*(level?1:.83),8,1.36,level===0?.5:0,a)
  m.cap(p,polar(a+.94,.91,.34).normalize(),r*(level?.86:.72),8,1.07,0,a+.76)
  if(!level) {
    // Successive florets spiral around a convex head. Leave a little air
    // between them so the darker inner sepals read through the gaps.
    for(let j=0;j<29;j++){
      const t=(j+.32)/29,h=1-1.76*t,angle=j*phi
      const n=q.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v,Math.sin(angle))
        .multiplyScalar(Math.sqrt(1-h*h)).addScaledVector(normal,h)
      m.cap(p.clone().addScaledVector(n,r*.701),n,r*(.229+m.rand()*.098),9,.84+.68*m.rand()-.19*t,0,angle)
    }
  }
}
function woody(m:Form,kind:Kind,level:LOD) {
  shrub(m,kind,level)
  if(kind!=='mophead')return
  const r=m.rand,n=level===2?4:level?8:10+Math.floor(r()*5)
  const phase=r()*turn
  for(let j=0;j<n;j++){
    const a=j*phi+phase+r()*.34,spread=.792*Math.sqrt((j+1)/n)
    const p=polar(a,spread*(level?.79:1),(level?.97:1.16)-.52*spread+.176*r())
    if(level===1)m.stem(polar(a,.15,.16),p,.015,.006,0x8d9656,3,.66)
    if(!level){
      const root=polar(a,.103,.08),node=root.clone().lerp(p,.87)
      m.stem(root,p,.011,.006,0x8d9656,4,.66)
      for(const sign of [-1,1])m.leaf(node,a+sign*1.19,.17,.027,.121,0,.046,.92,2,true)
    }
    hydrangea(m,p,a,.082+.076*r(),level)
  }
}
function variegata(m:Form,level:LOD){
  const r=m.rand,n=level===2?7:level?13:26
  for(let i=0;i<n;i++){
    const f=(i+.27)/n,a=i*phi+.08*r()
    const root=polar(a,.034+f*.13,.024)
    const tall=1.01-.76*f+r()*.11,reach=.23+.62*f
    m.leaf(root,a,reach,tall,.42+.27*r(),5,.157+f*.24,.72+r()*.38,level===2?1:level?2:5,!level,.59)
    if(!level)m.stem(vec(),root,.015,.013,0x799055,3)
  }
  if(level===0)for(let i=0;i<2;i++){
    const a=i*phi,b=polar(a,.25,.91+i*.17)
    m.stem(vec(),b,.009,.004,0x8f9657,4)
    for(let k=0;k<7;k++){
      const p=b.clone().multiplyScalar(.8+.034*k)
      m.leaf(p,a+phi*k,.064,-.038,.034,9,.026,.89,2,false,.56)
    }
  }
}
function daylily(m:Form,p:Vector3,a:number,r:number,level:LOD){
  const n=polar(a,.72,.69).normalize()
  if(level===2){m.cap(p,n,r,9,1.12,0,a);return}
  // Three broad outer and three inner petals, rolled backwards at the ends.
  for(let k=0;k<6;k++){
    const dir=polar(a+turn*.25,1,0).applyAxisAngle(n,k*turn/6)
    m.petal(p,n,dir,r,k%2?.72:.94,level?1:4)
  }
  if(!level)for(let j=0;j<6;j++) {
    const stamen=n.clone().multiplyScalar(.81*r).add(p).add(polar(j*phi,.22*r,.06*r))
    m.stem(p,stamen,.0018,.0012,0xebd674,3,.94)
    m.stem(stamen,stamen.clone().add(polar(j*phi,.079*r,.039*r)),.003,.0038,0x603921,3,.94)
  }
}
// Low woodland cover follows the ground before turning its tips toward
// the opening in the canopy. Keep the leaves attached to each runner.
function groundcover(m:Form,level:LOD) {
  const r=m.rand,phase=r()*turn
  const count=level===2?3:level?7:11
  for(let i=0;i<count;i++){
    const a=i*phi+phase,t=(i+.5)/count
    const base=polar(a,.05,-.026)
    const height=(.19+t*.34)*(.86+.32*r())
    const reach=.77-.52*t
    if(level){
      m.leaf(base,a,reach,height,.76,i%3===0?16:31,.092,.87+.33*r())
      if(level===1){
        const end=polar(a,reach*.81,height*.8)
        m.leaf(base,a+.57,reach*.81,height,.61,32,.096,.88+.28*r())
        for(let k=0;k<3;k++)m.leaf(end,a+k*phi,.17,.043,.154,39+k%2,.038,.84+.22*r())
      }
      continue
    }
    const knee=polar(a-.29,reach*.54,height*.17)
    const tip=polar(a,reach,height)
    m.stem(base,knee,.012,.008,0x675633,3,.25)
    m.stem(knee,tip,.008,.003,0x7e783f,3,.41)
    const light=.79+.21*t+.29*r()
    for(let k=0;k<11;k++){
      const f=(k+1)/11
      const node=knee.clone().lerp(tip,f)
      const b=a+(k%2?-1:1)*(1.17+.82*r()-.89*f)
      const len=(.22+.087*r())*(1-.25*f)
      m.leaf(node,b,len,(.27*f-.08)*len,.78*len,39+k%2,.21*len,light*(.63+.43*f),2,k>=6,.41)
    }
  }
}
function border(m:Form,kind:Kind,level:LOD){
  const r=m.rand,bloom=kind==='lily',tall=kind==='salvia'
  for(let i=0;i<(level===2?4:7);i++){
    const a=i*phi
    m.leaf(polar(a,.09,.01),a,.46,tall?.55:.79,1.36,tall?31:7,.136,.76+.23*r(),level?1:2)
  }
  if(!level)for(let i=0;i<(tall?19:48);i++){
    const a=i*phi+.43*r(),t=(i+1)/48
    m.blade(polar(a,.27*t,0),a,.25+r()*.59,(tall?.34:.83)+.3*r()-.37*t,
      bloom?.045:.017+r()*.011,bloom?0x8fa843:tall?0x72905b:0x96aa64,4)
  }
  if(!bloom&&!tall){
    for(let i=0;i<(level===2?2:5);i++)m.leaf(polar(phi*i,.14,.01),phi*i,.41,1.24+r()*.38,.74,10,.08,1.11,2,false,1.12)
    return
  }
  const count=bloom?5:level===2?6:14
  for(let i=0;i<count;i++){
    const a=phi*i,f=(i+.5)/count
    const p=polar(a,(tall?.73:.54)*Math.sqrt(f),1.17+.25*r()-.56*f)
    if(level<2){
      m.stem(polar(a,.16,0),p,.013,.009,0x8a9657,level?3:4,.95)
      if(!level)for(let k=1;k<=4;k++){
        const root=p.clone().multiplyScalar(.15*k)
        m.leaf(root,a+k*phi,.096,.086,.091,1,.039,1.04,2,true)
      }
    }
    if(bloom)daylily(m,p,a,.097+.065*r(),level)
    else {
      const base=p.clone().add(vec(0,-.077,0))
      m.leaf(base,a,.079,.22+.21*r(),.122,11,.013,.96+r()*.33,2,false,.9,true)
      m.leaf(base,a+1.57,.045,.27,.122,11,0,.97,1,false,.9,true)
      if(!level)for(let j=0;j<7;j++){
        const dir=a+j*phi
        const q=base.clone().add(polar(dir,.036,.069+.029*j))
        m.cap(q,polar(dir,.86,.51),.024+r()*.011,9,.97+.32*r(),0,dir,.89)
      }
    }
  }
}

function trellis(m:Form,level:LOD) {
  const r=m.rand
  for(const side of [-1,1])m.stem(vec(side*.461,-.03,0),vec(side*.461,2.13,0),.024,.022,0x786752,6,0)
  for(let i=0;i<6;i++)m.stem(vec(-.47,.27+i*.34,0),vec(.47,.27+i*.34,0),.012,.012,0x696349,4,0)
  for(let k=0;k<5;k++){
    const x=(k-2)*.183,height=(2.28-.21*Math.abs(k-2))*(.79+.28*r())
    let last=vec(x,0,.02)
    const n=level===2?5:level?9:18
    for(let j=1;j<=n;j++){
      const f=j/n,a=f*9+k*1.91,end=vec(x+Math.sin(a)*.087,height*f,.027+Math.cos(a)*.042)
      if(level<2)m.stem(last,end,.008,.006,0x827443,3,.08)
      const dir=j%2?.33:Math.PI-.42
      if(j%2||level)m.leaf(end,dir,.125,.18,.34,2,0,.91+r()*.26,1,false,.086)
      if(!level)for(let p=0;p<3;p++){
        const root=last.clone().lerp(end,p/3)
        m.leaf(root,dir+r()*.84,.086+r()*.05,-.05+r()*.068,.132,12,.024,.9+r()*.44,2,true,.082)
      }
      if(j>n*.57 && j%4===2){
        const tip=end.clone().add(vec(0,.07,.116))
        m.cap(tip,vec(0,.41,.91).normalize(),.044,9,1.22,-.23,a,.093)
      }
      last=end
    }
  }
}
export function model(kind:Kind,level:LOD,variant=0):Model{
  const m=new Form(79171+variant*470379+kind.charCodeAt(2)*133)
  switch(kind){
    case 'ring':bed(m,true,level);break
    case 'bark':bed(m,false,level);return m.raw()
    case 'box':case 'yew':case 'mophead':case 'thicket':woody(m,kind,level);break
    case 'hosta':variegata(m,level);break
    case 'mat':groundcover(m,level);break
    case 'fern':fern(m,level);break
    case 'sapling':sapling(m,level);break
    case 'vine':trellis(m,level);break
    default:border(m,kind,level)
  }
  if(!level&&(kind==='fern'||kind==='sapling'||kind==='thicket'))litter(m,kind==='fern'?.096:.045)
  return m.build(kind==='vine')
}

