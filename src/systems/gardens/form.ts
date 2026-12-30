import { Color, Vector3 } from 'three'
import { rng } from '../../core/math'

export const vec=(x=0,y=0,z=0)=>new Vector3(x,y,z)
export const polar=(a:number,r:number,y:number)=>vec(Math.cos(a)*r,y,Math.sin(a)*r)
export const turn=Math.PI*2,phyllotaxis=2.399963
export const tone=(hex:number,l=1)=>new Color(hex).multiplyScalar(l)
export const white=(l:number)=>new Color(l,l,l)
export type LOD=0|1|2
export const STRIDE=13
export interface Model { verts:Float32Array; ids:Uint16Array }
const up=vec(0,1,0)

export class Form {
  private data:number[]=[]
  private ids:number[]=[]
  readonly rand:()=>number
  constructor(seed:number){this.rand=rng(seed)}
  get count(){return this.data.length/STRIDE}
  vertex(p:Vector3,n:Vector3,tile:number,x:number,y:number,c:Color,flex=0,tint=false){
    // The last row has double-height cells for fronds, foliage and bark.
    const u=((tile%6)+.012+x*.976)/6,v=1-(Math.floor(tile/6)+(tile<36?1:2)*(.988-y*.976))/8
    this.data.push(p.x,p.y,p.z,n.x,n.y,n.z,u,v,c.r,c.g,c.b,flex,tint?1:0)
  }
  face(a:number,b:number,c:number,d?:number){
    this.ids.push(a,b,c)
    if(d!==undefined)this.ids.push(a,c,d)
  }
  stem(a:Vector3,b:Vector3,r:number,s:number,paint:number,sides=4,flex=.47,bark=false){
    const direction=b.clone().sub(a).normalize()
    const u=direction.clone().cross(Math.abs(direction.y)>.96?vec(1):up).normalize()
    const v=direction.clone().cross(u),start=this.count
    for(let i=0;i<sides+(bark?1:0);i++){
      const angle=i*turn/sides
      const n=u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v,Math.sin(angle))
      this.vertex(a.clone().addScaledVector(n,r),n,bark?41:14,bark?i/sides:.34,bark?.055:.17,bark?white(.71):tone(paint,.91),flex*a.y)
      this.vertex(b.clone().addScaledVector(n,s),n,bark?41:14,bark?i/sides:.38,bark?.945:.86,bark?white(1.15):tone(paint,1.39),flex*b.y)
      const j=start+i*2
      if(i)this.face(j-2,j,j+1,j-1)
      if(!bark&&i===sides-1)this.face(j,start,start+1,j+1)
    }
  }
  // Follow a bent midrib, varying both twist and camber along the blade.
  // Single leaf cutouts are also used on the folded tips of compound shoots.
  leaf(root:Vector3,a:number,reach:number,rise:number,w:number,tile:number,bow:number,
    light:number,steps=1,fold=false,flex=.65,tint=false){
    const base=this.count,cols=fold?3:2,twist=(this.rand()-.5)*.66
    const slope=(this.rand()-.5)*.27,green=.91+.173*this.rand()
    for(let j=0;j<=steps;j++){
      const t=j/steps,theta=a+t*twist
      const center=root.clone().add(polar(a+twist*.31*t,reach*t,rise*t+bow*4*t*(1-t)))
      const side=polar(theta+Math.PI*.5,1,slope*t)
      for(let i=0;i<cols;i++){
        const u=i/(cols-1),f=u*2-1
        // The scanned petioles are slightly off center. Put the base of
        // each one directly on the branch, retaining the crooked outline.
        const stemX=tile===39?.103:tile===40?-.055:0
        const p=center.clone().addScaledVector(side,w*(f*.5-stemX*(1-t)))
        if(fold)p.y+=w*.106*(1-Math.abs(f))*Math.sin(Math.PI*(.08+.84*t))
        const normal=vec(p.x*.92,.31+Math.max(0,p.y*.54),p.z*.92).addScaledVector(side,f*(fold?.38:.11)).normalize()
        if(tile===39||tile===40){
          const tangent=polar(theta,reach,rise+4*bow*(1-2*t))
          const blade=side.clone().cross(tangent).normalize()
          normal.multiplyScalar(.53).addScaledVector(blade,.65).normalize()
        }
        const l=light*(.54+.52*t)*(f===0?1.09:1)
        const c=new Color(l,l*green,l)
        this.vertex(p,normal,tile,u,t,c,Math.max(0,center.y)*flex,tint)
        const k=base+cols*j+i
        if(i&&j)this.face(k-cols-1,k-cols,k,k-1)
      }
    }
  }
  // A shallow cupped flower surface perpendicular to its stem. The cutout
  // removes the corners of each petal or lacecap, even at grazing angles.
  cap(center:Vector3,axis:Vector3,r:number,tile:number,l:number,bend=0,spin=0,flex=.66){
    const p=axis.clone().cross(Math.abs(axis.y)>.96?vec(1):up).normalize()
    p.applyAxisAngle(axis,spin)
    const q=axis.clone().cross(p)
    const n=bend?2:1,base=this.count
    for(let i=0;i<=n;i++)for(let j=0;j<=n;j++){
      const u=j/n,v=i/n,du=2*u-1,dv=2*v-1
      const w=p.clone().multiplyScalar(du).addScaledVector(q,dv)
      const at=center.clone().addScaledVector(w,r).addScaledVector(axis,r*bend*(1-w.lengthSq()))
      const normal=axis.clone().addScaledVector(w,bend).addScaledVector(up,.27).normalize()
      this.vertex(at,normal,tile,u,v,white(l*(1-.21*w.lengthSq()*Math.abs(bend))),center.y*flex,true)
      const k=base+i*(n+1)+j
      if(i&&j)this.face(k-n-2,k-n-1,k,k-1)
    }
  }
  // A daylily opens around the axis of its own flower. Curl all six lobes
  // away from the throat, including the two pointing down towards the soil.
  petal(p:Vector3,axis:Vector3,dir:Vector3,r:number,width:number,steps:number){
    const across=axis.clone().cross(dir)
    const base=this.count,cols=steps>1?3:2
    const l=.98+.41*this.rand()
    for(let i=0;i<=steps;i++){
      const t=i/steps,arch=1.36*t-.79*t*t-.36*t**5
      const q=p.clone().addScaledVector(dir,r*(.43*t+.57*t*t)).addScaledVector(axis,r*arch)
      const normal=axis.clone().multiplyScalar(.43+1.14*t).addScaledVector(dir,1.58*t+1.8*t**4-1.36).normalize()
      for(let j=0;j<cols;j++){
        const u=j/(cols-1)
        const at=q.clone().addScaledVector(across,(u-.5)*width*r).addScaledVector(axis,Math.abs(u-.5)*r*.09)
        this.vertex(at,normal,6,u,t,white(l*(.66+.49*t)),p.y*.94,true)
        const k=base+i*cols+j
        if(i&&j)this.face(k-cols-1,k-cols,k,k-1)
      }
    }
  }
  // Fully modelled taper and twist on the near ribbons. A seed head may
  // be attached to the tip without slipping during wind deformation.
  blade(base:Vector3,a:number,reach:number,h:number,width:number,paint:number,steps:number){
    const start=this.count,turning=(this.rand()-.5)*1.42
    for(let j=0;j<=steps;j++){
      const t=j/steps,ang=a+turning*t
      const p=base.clone().add(polar(a,reach*t*t,h*(1.72*t-.72*t**3.5)))
      const dir=polar(ang+Math.PI*.5,width*.5*(1-.989*t*t),.002*Math.sin(ang))
      const normal=polar(ang,1-.83*t,.27+t).normalize()
      const c=tone(paint,.46+1.53*t)
      this.vertex(p.clone().sub(dir),normal,14,.31,t,c,p.y*1.18)
      this.vertex(p.clone().add(dir),normal,14,.35,t,c,p.y*1.18)
      const k=start+2*j
      if(j)this.face(k-2,k-1,k+1,k)
    }
  }
  raw():Model{return {verts:Float32Array.from(this.data),ids:Uint16Array.from(this.ids)}}
  build(flat=false):Model{
    let radius=0,top=0,depth=0
    for(let i=0;i<this.data.length;i+=STRIDE){
      radius=Math.max(radius,flat?Math.abs(this.data[i]):Math.hypot(this.data[i],this.data[i+2]))
      depth=Math.max(depth,Math.abs(this.data[i+2]))
      top=Math.max(top,this.data[i+1])
    }
    // The trellis has a rectangular envelope. Keep all four corners inside
    // the same conservative disk that was checked during lot planning.
    const sx=(flat?.87:.988)/radius,sy=1/top,sz=flat?.93/depth:sx
    for(let i=0;i<this.data.length;i+=STRIDE){
      this.data[i]*=sx
      this.data[i+1]*=sy
      this.data[i+2]*=sz
      // Inverse transpose for the normalized local shape. The per-plant
      // transform in Stream applies the second scale and renormalizes.
      this.data[i+3]/=sx
      this.data[i+4]/=sy
      this.data[i+5]/=sz
    }
    return this.raw()
  }
}

