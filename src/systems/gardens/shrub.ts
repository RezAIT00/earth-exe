import type {Vector3} from 'three'
import {Form, vec, polar, white, turn, phyllotaxis as phi, type LOD} from './form'
import type {Kind} from './layout'

/** A shoot can twist around its own stem. Lighting is bent towards the
 * fraction of sky visible from its position in the larger crown. */
function shoot(m:Form,base:Vector3,tip:Vector3,width:number,a:number,angle:number,tile:number,
  light:number,bend=false){
  const delta=tip.clone().sub(base),up=delta.clone().normalize()
  const across=polar(a+Math.PI/2,1,0).applyAxisAngle(up,angle)
  const n=bend?2:1,start=m.count
  const bow=bend?delta.length()*.113:0
  for(let i=0;i<=n;i++){
    const t=i/n
    const p=base.clone().addScaledVector(delta,t)
    p.y+=4*bow*t*(1-t)
    for(let j=0;j<2;j++){
      const side=j-.5
      const v=p.clone().addScaledVector(across,width*side)
      const normal=vec(v.x,.09+v.y*.72,v.z)
        .addScaledVector(up,.136).addScaledVector(across,side*.18).normalize()
      // Self-occlusion under the branch forks. Leave the terminal flush
      // brighter than leaves buried in the interior.
      const shade=(.37+.68*t)*(.68+.45*Math.min(1,v.y))*(j?.97:1.04)
      m.vertex(v,normal,tile,j,t,white(shade*light),Math.max(0,p.y)*.59)
    }
    const k=start+2*i
    if(i)m.face(k-2,k-1,k+1,k)
  }
}

// A faceted, off-centre dome covers the tops of the crossed profiles.
// Grazing angles show an irregular crown instead of a horizontal seam.
function profile(m:Form,first:number,height:number,level:LOD){
  const scale=level===2?1:.78
  for(const a of [0,Math.PI/2]){
    const start=m.count
    for(const t of [0,1])for(const j of [-1,1]){
      const p=polar(a,j*scale,height*(t-.045))
      const normal=polar(a,j,.36+1.26*t).normalize()
      m.vertex(p,normal,first+3,.5+.5*j,t,white(.49+.69*t),.52*t)
    }
    m.face(start,start+1,start+3,start+2)
  }
  if(level===1){
    // At middle distance individual crown sprays keep the sunlit side from
    // appearing as one solid bright band between the branch layers.
    for(let i=0;i<7;i++){
      const a=i*phi
      shoot(m,polar(a,.08,.46*height),polar(a,.44,.791*height),.74,a,.43*Math.sin(a),first+2,1.03)
    }
    return
  }
  const start=m.count,n=8
  m.vertex(vec(.06,.851*height,-.11),vec(.05,1,-.09).normalize(),first+4,.5,.5,white(.95),.46)
  for(let i=0;i<n;i++){
    const a=i*turn/n
    const p=polar(a,.91+.07*Math.sin(a*3),height*(.421+.102*Math.cos(3*a)))
    m.vertex(p,polar(a,.71,.83).normalize(),first+4,.5+.481*Math.cos(a),.5+.481*Math.sin(a),white(.69),.26)
    m.face(start,start+1+(i+1)%n,start+1+i)
  }
}

// A loose deciduous hedge. All the canes have different lean, branching
// heights and leaf angles. A separate RNG inside the blades would change
// the silhouette when switching LOD, so build the scaffold first.
function deciduous(m:Form,level:LOD){
  const r=m.rand,phase=r()*turn
  const wood=0x746047
  const shoots:{base:Vector3,tip:Vector3,a:number,light:number}[]=[]
  for(let i=0;i<15;i++){
    const a=i*phi+phase+.44*r(),t=(i+.35)/15
    const reach=(.68-.44*t**3)*(.84+.27*r())
    const h=(.53+1.53*t)*(.88+.24*r())
    const root=polar(a,.03+.13*r(),-.025)
    const knee=polar(a-.5+.58*r(),.156+.2*reach,.28*h)
    const elbow=polar(a+.36*r(),reach*.77,.63*h)
    const top=polar(a,reach,h)
    if(!level){
      m.stem(root,knee,.025,.018,wood,5,.42,true)
      m.stem(knee,elbow,.018,.011,wood,4,.5,true)
      m.stem(elbow,top,.011,.0027,wood,4,.52,true)
    }else{
      m.stem(root,elbow,.027,.009,wood,3,.46,true)
      m.stem(elbow,top,.009,.0027,wood,3,.52,true)
    }
    for(let j=0;j<6;j++){
      const f=(j+.56)/6
      const node=f<.5?knee.clone().lerp(elbow,f*2):elbow.clone().lerp(top,2*f-1)
      const angle=a+(j%2?-1:1)*(.67+1.37*r())
      const l=(.168+.153*r())*(1-.29*t)
      const tip=node.clone().add(polar(angle,l,l*(.19+.97*r())))
      const light=(.61+.47*r()+.42*f)*(.79+.26*t)
      shoots.push({base:node,tip,a:angle,light})
      if(!level)m.stem(node,tip,.0078,.0029,wood,3,.54,true)
    }
  }
  for(const {a,base,tip,light} of shoots){
    // Fine, overlapping shadowed foliage inside the crown.
    shoot(m,base,tip,.38,a,.58*Math.cos(4*a),32,light*.82)
    if(level){
      const end=tip.clone().add(polar(a,.16,.133))
      shoot(m,base,end,.413,a,1.33*Math.sin(a),31,light*1.17)
      continue
    }
    for(const dir of [-1,1]){
      const theta=a+dir*(.47+.72*r())
      const branch=base.clone().lerp(tip,dir>0?.61:.36)
      const end=tip.clone().add(polar(theta,.084+.084*r(),r()*.121))
      m.stem(branch,end,.0035,.0011,wood,3,.56)
      for(let k=0;k<7;k++){
        const t=(k+1)/7
        const v=branch.clone().lerp(end,t)
        const b=theta+(k===6?0:(k%2?-1:1)*(1.51-.75*t+.39*r()))
        const len=(.089+.051*r())*(1-.19*t)
        m.leaf(v,b,len,len*(.52*t-.33+.42*r()),len*(.63+.16*r()),39+k%2,
          len*(.12+r()*.16),light*(.72+.36*t),k<4?1:2,k>4,.56)
      }
    }
  }
}

/** Independent branch families, each carrying a few finer terminal shoots.
 * Upright yew, rounded boxwood and hydrangea use different growth habits
 * and leaf masks, but the same occlusion model. */
export function shrub(m:Form,kind:Kind,level:LOD){
  if(kind==='thicket'){
    if(level===2)profile(m,31,1.48,level)
    else deciduous(m,level)
    return
  }
  const yew=kind==='yew',bloom=kind==='mophead'
  const first=yew?21:bloom?26:16
  const height=yew?1.92:bloom?.99:1.13
  const r=m.rand,wood=yew?0x68553c:0x766443
  if(level){
    profile(m,first,height,level)
    if(level===2)return
  }
  const n=level?19:yew?31:23
  const direction=r()*turn,bulge=.087+.112*r()
  if(yew&&!level)m.stem(vec(),vec(.048,height*.84,-.06),.041,.009,wood,5,.46,true)
  if(yew){
    for(let i=0;i<7;i++){
      const a=direction+i*phi,reach=.55+.13*Math.cos(a*4)
      const end=polar(a,reach,height*(.217+.071*Math.cos(a*3)))
      shoot(m,polar(a,.047,.017),end,.55,a,.38*Math.cos(a),first+1,.83,!level)
    }
  }
  for(let i=0;i<n;i++){
    const a=i*phi+direction+.29*r()
    const t=(i+.36)/n
    const f=Math.min(1,t*(.93+.12*r()))
    const lift=(yew?.195+.822*f:.26+.742*f)
    const side=1+bulge*Math.cos(3*a+1.73*f)+.08*Math.sin(a*5)
    const envelope=yew?.77-.29*f-.24*f**5:.91*Math.sqrt(1-(f*.988)**3)
    const radius=Math.max(.035,side*envelope*(.77+.2*r()))
    const root=polar(a,.042+.065*r(),.012)
    const tip=polar(a,radius,height*lift)
    const base=polar(a-.21,radius*.4,tip.y*.5)
    if(yew)base.y=Math.max(.031,tip.y-.46-.36*r())
    const light=.82+.37*r()+(yew?.092:kind==='box'?-.099:0)
    if(!level){
      const knee=polar(a+.22,radius*.23,base.y*.52)
      m.stem(root,knee,.018,.012,wood,4,.45,true)
      m.stem(knee,base,.012,.008,wood,3,.58,true)
      m.stem(base,base.clone().lerp(tip,.80),.007,.0016,wood,3,.59)
    }
    // A denser core beneath the terminal shoots, with staggered growth
    // heights and off-axis branches so the central silhouette breaks up.
    const width=(yew?.592:.68)*(.81+.39*r())
    shoot(m,base,tip,width,a,(r()-.5)*1.29,first+2,light*1.12,!level)
    if(level){
      if(i%2===1)shoot(m,base,tip,width*.84,a,1.23,first+1,light)
      continue
    }
    const count=4
    for(let j=0;j<count;j++){
      const t=.29+.62*j/count
      const from=base.clone().lerp(tip,t)
      const b=a+(j%2?1:-1)*(.58+r()*1.02)
      const step=(.167+.186*r())*(yew?.75:1)
      const end=from.clone().add(polar(b,step,(yew?.146:.096)+.168*r()))
      m.stem(from,from.clone().lerp(end,.641),.0039,.0012,wood,3,.58)
      const w=step*(yew?1.4:1.23)
      shoot(m,from,end,w,b,(r()-.5)*1.38,first+(j%2),light*1.21,true)
      shoot(m,from,end,w*.87,b,1.15+r()*.86,first,light*1.05)
      if(yew){
        if(j%2===0)shoot(m,from.clone().lerp(end,.39),end,w*.6,b,.2+r(),first,light*1.39,true)
        continue
      }
      if(j===0)continue
      // Individual curled leaves break up the edge at arm's length.
      for(let k=0;k<3;k++){
        const v=from.clone().lerp(end,.65+.139*k)
        const l=(bloom?.119:.079)*(.82+.4*r())
        const tile=39+k%2
        m.leaf(v,b+k*phi,l,(.39-.22*k)*l,l*(bloom?.79:.64),tile,.192*l,light,2,bloom,.57)
      }
    }
  }
}
