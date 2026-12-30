import { Color, Vector3 } from 'three'
import { clamp, rng } from '../../core/math'
import { v } from '../streets/model'
import { CrownMesh as Model, buttresses, stem } from './timber'

type V=Vector3
export type Level=0|1|2|3|4
const yAxis=v(0,1,0),xAxis=v(1,0,0)
const radial=(a:number,r:number,y:number)=>v(r*Math.sin(a),y,r*Math.cos(a))
const between=(a:V,b:V,t:number)=>a.clone().lerp(b,t)
const tau=2*Math.PI
const paint=new Color()

// The four individual cutouts share a 2x2 tile. Each blade is cupped
// across its central vein and flexes from the petiole towards the tip.
// The measured base is at 9% of the sub-tile, the apex at 93%.
function blade(m:Model,base:V,axis:V,len:number,roll:number,lum:number,id:number){
  const y=axis.clone().normalize()
  const x=y.clone().cross(Math.abs(y.y)>.95?xAxis:yAxis).normalize().applyAxisAngle(y,roll)
  const z=x.clone().cross(y)
  if(z.y<0)z.negate()
  const outward=v(base.x,(base.y-6.61)*.79,base.z).normalize()
  const exposure=clamp((base.x*base.x+base.z*base.z)*.062+(base.y-7.1)*.14,0,1)
  const color=lum*(.61+.45*exposure)
  for(const t of [0,.48,1]){
    for(const side of [-1,0,1]){
      const cx=side*(t===0?.362:t===1?.373:.497)
      const bend=(.335*t*(1-t)-.104*t*t)+Math.abs(cx)*.127+cx*t*.139
      const at=base.clone().addScaledVector(y,(t-.09)*len)
        .addScaledVector(x,cx*len).addScaledVector(z,bend*len)
      const norm=z.clone().addScaledVector(x,-.29*side-.17*t)
        .addScaledVector(y,.83*t-.34).addScaledVector(outward,.61).normalize()
      const lit=color*(.79+.32*t)
      paint.setRGB(lit*(.86+.23*t),lit,lit*(1.08-.14*t))
      const i=m.vertex(at,norm,paint,((id&1)+.5+cx)*.1,(4+(id>>1)+.006+.988*t)/6,1)
      if(side!==-1&&t!==0)m.indices.push(i-4,i-3,i,i-4,i,i-1)
    }
  }
}

// Fork a live woody tip into alternating tiny leaf stems. Most leaves
// face the sky, but peripheral blades twist towards the open side.
function sprig(m:Model,start:V,axis:V,length:number,rand:()=>number,tone:number){
  const tip=start.clone().addScaledVector(axis,length)
  const side=axis.clone().cross(Math.abs(axis.y)>.96?xAxis:yAxis).normalize()
  const mid=between(start,tip,.52).addScaledVector(side,(rand()-.5)*.071)
  mid.y+=.041*rand()
  stem(m,[start,mid,tip],[.0071,.0043,.0014],3,rand())
  const n=5+Math.floor(rand()*3),spin=rand()*tau
  for(let i=0;i<n;i++){
    const t=(i+1)/n
    const base=t<=.52?between(start,mid,t/.52):between(mid,tip,(t-.52)/.48)
    const ray=side.clone().applyAxisAngle(axis,spin+i*2.51+.34*rand())
    ray.addScaledVector(axis,.3+.82*t).normalize()
    ray.y=ray.y*.59+.36*rand()-.19
    const roll=rand()*1.61-.79
    const len=(.089+.073*rand())*(1.11-.21*t)
    blade(m,base,ray,len,roll,tone*(.79+.47*rand()),Math.floor(rand()*4))
  }
}

// A twig follows the local limb, including out-of-plane torsion. The folded
// outer portions keep side views full without tracking the camera.
function shoot(m:Model,p:V,axis:V,len:number,tile:number,roll:number,lum:number,bend:boolean){
  const y=axis.clone().normalize()
  const x=y.clone().cross(Math.abs(y.y)>.93?xAxis:yAxis).normalize().applyAxisAngle(y,roll)
  const z=x.clone().cross(y)
  if(z.y<0)z.negate()
  const span=tile===1?.94:1.065
  const i=m.tags.length
  function strip(t:number){
    // Trim empty space around the twig and tip in both geometry and UV.
    // The cutout keeps its native proportions on the curved strip.
    const spanX=bend&&t===0?(tile===1?.22:.29):bend&&t===1?.39:.5
    for(const cx of [-spanX,spanX]){
      const b=bend?.15*len*(3.45*t*(1-t)+cx*1.37*t-.66*t):0
      const at=p.clone().addScaledVector(x,len*cx*span)
        .addScaledVector(y,len*(t-.018)).addScaledVector(z,b)
      const norm=v(at.x,(at.y-6.97)*.82+.44,at.z).normalize().addScaledVector(z,.4).addScaledVector(y,.26).normalize()
      const exposure=clamp(.064*(at.x*at.x+at.z*at.z)+.137*(at.y-8),0,1)
      const a=lum*(.39+.72*t)*(.53+.49*exposure)
      paint.setRGB(a*(.96+.15*t),a,a*(1.06-.04*t))
      m.vertex(at,norm,paint,(tile+.5+.989*cx)/5,(2.005+.99*t)/3,1)
    }
  }
  strip(0);if(bend)strip(.46);strip(1)
  for(let j=i;j<m.tags.length-2;j+=2)m.indices.push(j,j+1,j+3,j,j+3,j+2)
}

// New growth from the old leader. The last four metres divide into
// unequal limbs and then into finer, mostly horizontal subbranches.
function infill(m:Model,trunk:V[],broad:boolean,high:boolean){
  const rand=rng(broad?723462:431029),leaves=rng(783025)
  const offset=broad?.33:-.75
  for(const [i,k] of [18,20,21,22,22].entries()){
    const p=trunk[k],angle=offset+i*2.23+.46*rand()
    const reach=i<2?1.53+rand()*.63:.57+rand()*.42
    const dir=radial(angle,1,0),side=radial(angle-.5*Math.PI,1,0)
    const a=p.clone().addScaledVector(dir,reach*.38).addScaledVector(side,.19)
    a.y+=.19+rand()*.24
    const b=a.clone().addScaledVector(dir,reach*.41).addScaledVector(side,-.23)
    b.y+=.21*rand()-.13
    const c=b.clone().addScaledVector(dir,reach*.32).addScaledVector(side,.093)
    c.y+=.18+rand()*.43
    const radius=[.071,.057,.039,.029,.02][i]
    stem(m,[p,a,b,c],[radius,radius*.74,radius*.51,.007],high?6:3,rand())
    for(let j=0;j<3;j++){
      const start=j===0?a:j===1?b:c
      const branch=start.clone().addScaledVector(side,j===0?.31:-.21).addScaledVector(dir,.16+rand()*.29)
      branch.y+=rand()*.6-.11
      const axis=branch.clone().sub(start).normalize()
      stem(m,[start,branch],[.014,.003],3,rand())
      for(const d of [-1,1]){
        const shootAxis=axis.clone().addScaledVector(side,d*.91).normalize()
        shoot(m,branch,shootAxis,.61+.31*rand(),2,rand()*tau,.82,true)
        if(high)sprig(m,branch,shootAxis,.31+.26*leaves(),leaves,.91)
      }
    }
  }

  // Young epicormic branches just below the oldest fork, tucked close
  // to the trunk so they don't fan out over a path or a low roof.
  for(const [i,k] of (broad?[7,10,12]:[7,9]).entries()){
    const start=trunk[k],angle=offset+i*2.14+1.32
    const dir=radial(angle,1,0),side=radial(angle-.5*Math.PI,1,0)
    const heel=start.clone().addScaledVector(dir,.33)
    heel.y+=.13
    const node=heel.clone().addScaledVector(dir,.12).addScaledVector(side,.081)
    node.y+=.047
    const tip=node.clone().addScaledVector(dir,.062).addScaledVector(side,.16)
    tip.y+=.18+.14*rand()
    stem(m,[start,heel,node,tip],[.045,.025,.014,.004],high?6:3,rand())
    for(let j=0;j<3;j++){
      const ray=dir.clone().addScaledVector(side,j===0?-1.35:rand()-.34)
      ray.y=rand()*.71+.93
      ray.normalize()
      const base=j===0?node:tip
      if(j!==1)shoot(m,base,ray,.28+.19*rand(),1,rand()*tau,.76,true)
      if(high)sprig(m,base,ray,.17+.05*leaves(),leaves,.92)
    }
  }
}

// Junctions share the same points at every distance. A lateral starts
// halfway up a fork, its sibling at the next bend. The two tall leaders
// fork again above the lower, wider limbs. Dimensions precede site scaling.
type Point=[number,number,number]
type Scaffold=[number,Point,Point,Point,Point]
const maple:Scaffold[]=[
  [8,[1.77,4.16,.38], [3.54,4.91,-1.28],[3.64,6.31,1.38],[2.97,8.32,-.15]],
  [9,[-1.37,4.58,1.17],[-.68,5.96,3.74],[-2.65,5.63,2.94],[-3.54,7.93,.97]],
  [11,[-.65,5.52,-1.54],[-3.55,6.06,-1.38],[-2.05,6.84,-3.53],[-.46,8.29,-3.34]],
  [13,[.43,6.31,1.75],[1.94,6.98,3.36],[.48,8.59,3.64],[-1.79,9.36,2.04]],
  [14,[1.21,7.49,-1.46],[1.9,7.31,-3.16],[2.47,9.42,-1.76],[1.61,10.43,1.02]],
  [16,[-.71,8.64,-.14],[-2.72,9.21,-1.22],[-.85,10.72,-2.28],[-.56,11.67,.46]],
]
const oak:Scaffold[]=[
  [8,[-.14,4.13,2.12],[-1.32,4.88,3.36],[1.69,5.61,3.34],[.56,7.79,3.61]],
  [10,[-1.85,4.98,-.29],[-3.29,5.31,1.16],[-3.88,6.49,-.77],[-2.88,8.08,2.08]],
  [11,[1.69,5.21,-.81],[3.59,5.71,.86],[3.39,6.98,-2.24],[3.21,8.77,.35]],
  [13,[-.66,5.85,-1.82],[-2.22,6.4,-3.57],[.3,6.31,-3.84],[1.59,8.42,-3.41]],
  [14,[-1.21,7.17,-.79],[-3.34,8.94,-.73],[-1.72,9.78,-2.59],[-1.68,10.21,1.36]],
  [16,[.94,8.6,.53],[1.71,9.57,2.37],[1.92,10.32,-1.45],[.14,11.14,-.16]],
]
type Fork={start:V; knee:V; crook:V; end:V; twigs:V[]; tone:number}
type Leader={start:V; elbow:V; knee:V; end:V; forks:Fork[]}

function skeleton(trunk:V[],broad:boolean):Leader[]{
  const layout=broad?oak:maple
  const rand=rng(broad?381721:58293)
  const jog=(p:V,scale:number)=>p.addScaledVector(radial(tau*rand(),.64,rand()-.39),scale)
  return layout.map(([k,tip,...ends],i)=>{
    const start=trunk[k],end=v(...tip)
    const elbow=jog(between(start,end,.32),.46)
    elbow.y+=i===0?.08:.29
    const knee=jog(between(start,end,.68),.39)
    const forks=ends.map((t,j)=>{
      const base=j===0?knee:end
      const point=v(...t)
      const mid=jog(between(base,point,.41),.43)
      mid.y+=.16
      const crook=jog(between(mid,point,.59),.29)
      const angle=rand()*tau
      const twigs=[] as V[]
      // The terminal whorl spreads to the sides of the wood and towards
      // light. Vary its vertical reach independently of the limb angle.
      for(let n=0;n<4;n++){
        const a=angle+n*2.4+.71*rand()
        const tip=radial(a,.52+.59*rand(),(n===0?-.34:n===1?.81:n===2?.34:.06)+.61*(rand()-.5))
        if(i===5&&j===2)tip.y*=.74
        twigs.push(tip.add(point))
      }
      return {start:base,knee:mid,crook,end:point,twigs,tone:.87+.23*rand()}
    })
    return {start,elbow,knee,end,forks}
  })
}

// A bough is a curved spray of foliage around one fork. Its rim curls
// in two directions, with deliberately different amounts at each tip.
// Lighting follows the leaf volume, independent of which side is visible.
function bough(m:Model,center:V,lobe:V,normal:V,size:number,roll:number,tone:number,tile:number,faces:2|4|8){
  const n=normal.clone().normalize()
  const x=n.clone().cross(Math.abs(n.y)>.9?xAxis:yAxis).normalize().applyAxisAngle(n,roll)
  const y=n.clone().cross(x)
  const base=m.tags.length
  function leaf(u:number,t:number,rise:number){
    const p=center.clone().addScaledVector(x,u*size).addScaledVector(y,t*size*.93).addScaledVector(n,rise*size)
    const edge=p.clone().sub(lobe).normalize()
    const outer=v(p.x,(p.y-7.4)*1.08+.28,p.z).normalize()
    const norm=outer.multiplyScalar(.66).addScaledVector(edge,.55).addScaledVector(n,.18).normalize()
    const light=clamp((p.y-6.24)*.143+.026*(p.x*p.x+p.z*p.z),0,1)
    const local=clamp(.65*edge.y+.55,0,1)
    const s=tone*(.57+.42*light)*(.84+.22*local)
    paint.setRGB(s*(.91+.1*light),s,s*(1.1-.12*light))
    m.vertex(p,norm,paint,(tile+.5+.975*u)*.5,(2.5+.975*t)/3,2)
  }
  // Trim the transparent corners of the atlas. A shallow irregular
  // ridge across the middle breaks up the outer contour in grazing views.
  const edge=faces===8?.35:.48
  leaf(-edge,-edge,-.097)
  if(faces===8)leaf(0,-.49,-.052)
  leaf(edge,-edge,faces===2?.053:-.132)
  if(faces===8)leaf(.49,0,-.039)
  leaf(edge,edge,-.138)
  if(faces===8)leaf(0,.49,-.094)
  leaf(-edge,edge,faces===2?.093:-.115)
  if(faces===8)leaf(-.49,0,-.063)
  if(faces===2)m.indices.push(base,base+1,base+2,base,base+2,base+3)
  else {
    leaf(0,0,.108)
    for(let j=0;j<faces;j++)m.indices.push(base+j,base+(j+1)%faces,base+faces)
  }
}

function masses(m:Model,frame:Leader[],level:Level){
  const rand=rng(183571)
  // Low oblique sprays, side growth and sky-facing tips all contribute to
  // the silhouette. Place each around the same buds as the detailed model.
  for(const [i,leader] of frame.entries())for(const [j,f] of leader.forks.entries()){
    const outward=v(f.end.x,(f.end.y-7)*1.17,f.end.z).normalize()
    const tile=(i+j)&1
    if(level===4){
      if(j===1||i%2===1&&j===0)continue
      const axis=radial(rand()*tau,1,rand()*1.9-.86).addScaledVector(outward,.39)
      const center=between(f.end,leader.forks[1].end,j===0?.35:i%2===1?.44:.11)
      bough(m,center,center,axis,5.61+rand()*.99,rand()*tau,f.tone,tile,2)
    }else if(level===3){
      for(let k=0;k<3;k++){
        const at=between(f.end,f.twigs[k],.74)
        const axis=radial(k*2.1+i+rand()*.86,1,k===1?1.76:rand()-.68)
        if(axis.dot(outward)<0)axis.negate()
        bough(m,at,f.end,axis,3.28+rand()*.93,rand()*tau,f.tone,(tile+k)&1,k===0?4:2)
      }
    }else {
      for(const [k,at] of f.twigs.entries()){
        const around=at.clone().sub(f.end).normalize()
        const axis=radial(k*2.39+i+j*1.45,.96,k===1?1.91:rand()-.45)
        if(axis.dot(around)<0)axis.negate()
        axis.addScaledVector(around,.55)
        // Keep the outward tips full. In the deep shade between leaders,
        // shorter sprays reduce both fill cost and dense, opaque centres.
        const exposed=clamp(at.lengthSq()*.003+Math.hypot(at.x,at.z)*.18,0,1)
        const span=(2.33+.79*rand())*.97*(.81+.19*exposed)
        bough(m,at,f.end,axis,span,rand()*tau,f.tone,(tile+k)&1,8)
        if(level===2){
          const offset=around.clone().cross(axis).normalize()
          const bud=at.clone().addScaledVector(offset,.51).addScaledVector(around,.18)
          bough(m,bud,at,offset,span*.66,rand()*tau,f.tone,(tile+k+1)&1,2)
          shoot(m,at,around.addScaledVector(yAxis,.46),1.41+rand()*.47,3,rand()*tau,f.tone,false)
        }
      }
    }
  }
}

function twigs(m:Model,f:Fork,high:boolean,seed:number){
  // Keep the envelope identical when the small secondary tips come in.
  const rand=rng(seed),detail=rng(seed^51323)
  for(const [k,tip] of f.twigs.entries()){
    const start=k===0?f.knee:k===2?f.crook:f.end
    const axis=tip.clone().sub(start).normalize()
    const side=axis.clone().cross(yAxis).normalize()
    const joint=between(start,tip,.54).addScaledVector(side,rand()*.29-.15)
    joint.y+=.07+rand()*.13
    if(high)stem(m,[start,between(start,joint,.57).addScaledVector(side,.043),joint,tip],[.049,.036,.026,.009],4,.72)
    else stem(m,[start,joint,tip],[.048,.025,.01],3,.72)
    for(let j=0;j<3;j++){
      const base=j===0?joint:tip
      const direction=axis.clone().addScaledVector(side,j===0?1.23:j===1?-.97:.1)
      direction.y+=.84*rand()-.05
      direction.normalize()
      const bud=base.clone().addScaledVector(direction,.41+.37*rand())
      const node=between(base,bud,.51).addScaledVector(side,.22*rand()-.11)
      node.y+=.073
      stem(m,[base,node,bud],[.018,.012,.004],3,.27)
      const handed=direction.clone().cross(yAxis).normalize()
      for(let l=0;l<4;l++){
        const ray=direction.clone().multiplyScalar(.82).addScaledVector(handed,(l-1.5)*.88)
        ray.y+=rand()*1.29-.56
        if(l===3)ray.y-=.91
        const len=.615+.435*rand()
        const source=l===0||l===3?node:bud
        const tone=f.tone*(.84+.25*rand())
        shoot(m,source,ray,len,l===2?1:2,rand()*tau,tone,true)
        if(high&&(l===1||l===3)){
          // Place a few bent tips beyond the atlas silhouettes, where a
          // moving camera can see the blade edges against the sky.
          const alt=ray.normalize().addScaledVector(yAxis,detail()*1.24-.67).normalize()
          const reach=l===1?.68+.29*detail():.42+.23*detail()
          sprig(m,source,alt,reach,detail,tone)
        }
      }
      // One smaller, densely branched spray fills only the deep side
      // of this joint, leaving air around the independent terminal leaves.
      if(j!==2)shoot(m,node,direction,1.09+.32*rand(),3,rand()*tau,f.tone*.96,true)
    }
    shoot(m,joint,axis.clone().addScaledVector(yAxis,.72),1.53,3,rand()*tau,f.tone,true)
  }
}

// Two weathered spurs, each carrying a secondary fork. Sparse renewal
// shoots are concentrated near the first crook and in the lower canopy.
function spurs(m:Model,l:Leader,i:number,high:boolean){
  const rand=rng(51311+i*259)
  const dir=l.end.clone().sub(l.start).setY(0).normalize()
  const side=dir.clone().cross(yAxis).multiplyScalar(i%2?-.65:.9)
  const start=i%2?l.elbow:l.knee
  const bend=start.clone().addScaledVector(dir,.37).addScaledVector(side,.43)
  bend.y+=.14+rand()*.25
  const end=bend.clone().addScaledVector(dir,.49).addScaledVector(side,-.14+rand()*.62)
  end.y-=.15
  const terminal=end.clone().addScaledVector(dir,.22).addScaledVector(side,.21)
  terminal.y+=.18
  stem(m,[start,bend,end,terminal],[.054,.036,.018,.006],high?5:3,rand())
  for(let k=0;k<3;k++){
    const base=k===0?bend:k===1?end:terminal
    const tip=base.clone().addScaledVector(dir,k===0?.12:.23).addScaledVector(side,k===1?.34:-.28)
    tip.y+=rand()*.34+.1
    const axis=tip.clone().sub(base).normalize()
    stem(m,[base,tip],[.014,.004],3,rand())
    if(k!==1||i%2===1)shoot(m,tip,axis,.49+.27*rand(),1,rand()*tau,.82,true)
    if(high){
      for(let j=0;j<2;j++){
        const ray=axis.clone().addScaledVector(side,j===0?1.1:-1.4).normalize()
        sprig(m,tip,ray,.26+.21*rand(),rand,.88)
      }
    }
  }
}

// Short lateral branches hanging below the big forks. A cambium swelling
// at the junction divides into two uneven spurs with just a few sprays.
function lateral(m:Model,l:Leader,i:number,level:Level){
  const near=level<=1,high=level===0
  const dir=l.end.clone().sub(l.start).setY(0).normalize()
  const side=dir.clone().cross(yAxis).multiplyScalar(i===0?-1:1)
  const start=i===1?l.knee:l.elbow
  const knee=start.clone().addScaledVector(dir,.48).addScaledVector(side,.51)
  knee.y+=.29
  const crook=knee.clone().addScaledVector(side,.41).addScaledVector(dir,.37)
  crook.y-=.076
  const point=crook.clone().addScaledVector(side,.29).addScaledVector(dir,.35)
  point.y+=i===0?.18:.39
  if(near)stem(m,[start,knee,crook,point],[.081,.055,.039,.018],high?6:3,.57)
  else stem(m,[start,knee,point],[.072,.045,.014],3,.45)
  const rand=rng(93271+i*143)
  for(let k=0;k<3;k++){
    const base=k===0?knee:k===1?crook:point
    const tip=base.clone().addScaledVector(side,k===1?-.19:.4).addScaledVector(dir,k===1?.46:.07)
    tip.y+=k===1?.74:k===2?.35:.23
    const axis=tip.clone().sub(base).normalize()
    if(near)stem(m,[base,tip],[.031,.009],3,.71)
    const n=near?5:2
    for(let j=0;j<n;j++){
      const ray=axis.clone().addScaledVector(radial(2.4*j,1,rand()-.58),1.02)
      shoot(m,near?tip:base,ray,near?.58+.46*rand():1.53,near?(j%2===0?1:2):3,rand()*tau,.83,near)
    }
  }
}

function limbs(m:Model,frame:Leader[],level:Level,cherry:boolean){
  const high=level===0,near=level<=1
  for(const [i,l] of frame.entries()){
    const r=[.194,.144,.157,.118,.12,.097][i]*(cherry?.78:1)
    if(high){
      const mid=between(l.elbow,l.knee,.41).addScaledVector(radial(i*1.84,1,0),-.087)
      stem(m,[l.start,between(l.start,l.elbow,.24),l.elbow,mid,l.knee,between(l.knee,l.end,.56),l.end],
        [r*1.49,r*1.2,r*.99,r*.91,r*.8,r*.66,r*.52],16,.21*i)
    }else if(near)stem(m,[l.start,l.elbow,l.knee,l.end],[r*1.31,r,r*.79,r*.49],6,.21*i)
    else if(level===2)stem(m,[l.start,l.elbow,l.knee,l.end],[r*1.32,r,r*.81,r*.49],4,.21*i)
    else if(i<4)stem(m,[l.start,l.knee,l.end],[r*1.22,r*.88,r*.45],3,.21*i)
    if(level===3)continue
    if(near)spurs(m,l,i,high)
    if(i===0||i===1||i===3)lateral(m,l,i,level)
    for(const [j,f] of l.forks.entries()){
      const width=r*(j===0?.61:.51)
      if(high)stem(m,[f.start,between(f.start,f.knee,.41).addScaledVector(yAxis,.073),f.knee,f.crook,f.end],
        [width*1.29,width,width*.86,width*.68,width*.48],7,.37)
      else if(near)stem(m,[f.start,f.knee,f.crook,f.end],[width*1.31,width*.9,width*.68,width*.42],4,.37)
      else stem(m,[f.start,f.knee,f.end],[width*1.26,width*.9,width*.39],3,.37)
      if(near)twigs(m,f,high,723544+i*53+j*3823)
    }
  }
}

/** Normalized to a 12.9 m tree with a 5.83 m crown radius. Each level
 * samples a subset of the same branch junctions and terminal clusters. */
export function crown(level:Level,cherry=false,broad=cherry){
  const high=level===0
  const m=new Model()
  const trunk:V[]=[],thick:number[]=[]
  const heights=[-.026,.071,.18,.31,.5,.81,1.34,1.78,2.25,2.71,3.01,3.48,3.97,4.51,4.94,5.53,6.1,6.68,7.14,7.85,8.59,9.4,10.24]
  for(const y of heights){
    const f=y*.098
    const u=Math.sin(y*.86)*(.096+f*.28)+Math.sin(y*1.68)*f*.12+.09*Math.sin(y*1.69)*Math.min(y*.65,1)
    const w=Math.sin(y*1.17)*(.038+f*.19)+.12*Math.sin(y*1.46)*Math.min(y*.54,1)
    trunk.push(v(u+(cherry?.42:broad?-.51:-.19)*f,y,w+(broad?.24:0)*f))
    thick.push((.278-.081*f-.167*f*f+.204*Math.max(0,1-y/.82)**3+.022*Math.cos(y*3.98)*f)*(cherry?.83:1))
  }
  const take=high?trunk.map((_,i)=>i):level===1?[0,2,4,6,8,9,10,11,12,13,14,16,18,20,21,22]:
    level===2?[0,5,8,9,10,11,13,14,16,19]:level===3?[0,5,8,11,16]:[0,17]
  const radii=take.map(i=>Math.max(thick[i],.032*(cherry?.83:1)))
  if(level>=2)radii[0]=level===2?.338:.265
  stem(m,take.map(i=>trunk[i]),radii,[56,16,5,3,3][level],cherry?1.25:broad?.61:.34,true)
  const frame=skeleton(trunk,broad)
  if(level>=2)masses(m,frame,level)
  if(level===4)return m.build()
  if(high)buttresses(m,trunk,cherry,broad)
  if(level<2)infill(m,trunk,broad,high)
  limbs(m,frame,level,cherry)
  return m.build()
}
