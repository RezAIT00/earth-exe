import { Color, Uint8BufferAttribute, Vector3 } from 'three'
import { clamp, rng } from '../../core/math'
import { Model, v } from '../streets/model'

const up=v(0,1,0),right=v(1,0,0),paint=new Color()
const tau=Math.PI*2
type V=Vector3

// One byte only on the GPU. Nonzero weights are restricted to wood with
// enough tessellation to sample the measured displacement at both passes.
export class CrownMesh extends Model {
  depth:number[]=[]
  build(){
    const g=super.build()
    const mask=new Uint8Array(this.tags.length)
    mask.set(this.depth)
    g.setAttribute('barkDepth',new Uint8BufferAttribute(mask,1,true))
    return g
  }
}

// Interpolate each internode separately, retaining every original fork.
// The tangent is limited by the shorter side of the bend so that even
// a tight turn at the root collar cannot create a loop.
function subdivide(path:V[],r:number[],step:number,main:boolean){
  const out=[path[0]],width=[r[0]]
  const tangent=path.map((p,i)=>{
    const a=path[i-1]??p,b=path[i+1]??p
    const l=p.distanceTo(a),h=p.distanceTo(b)
    return b.clone().sub(a).setLength(l&&h?Math.min(l,h)*1.07:l+h)
  })
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i]
    const spacing=main?step*(a.y<3.8?1:a.y<5.8?2.6:6):step
    const n=Math.max(1,Math.ceil(a.distanceTo(b)/spacing))
    for(let k=1;k<n;k++){
      const t=k/n,f=t*(1-t)
      out.push(a.clone().lerp(b,t*t*(3-2*t))
        .addScaledVector(tangent[i-1],(1-t)*f).addScaledVector(tangent[i],-t*f))
      width.push(r[i-1]*(1-t)+r[i]*t)
    }
    out.push(b);width.push(r[i])
  }
  return {path:out,r:width}
}

// Derive normals from the completed, displaced surface. The coincident
// vertices on the UV cut share their two neighbours across the seam.
function reliefNormals(m:Model,start:number,n:number){
  const u=v(),w=v(),p=v(),q=v()
  const stride=n+1
  for(let i=start;i<m.tags.length;i+=stride){
    const lo=i===start?i:i-stride,hi=i+stride===m.tags.length?i:i+stride
    for(let j=0;j<=n;j++){
      const a=j===0?n-1:j-1,b=j===n?1:j+1
      u.fromArray(m.p,3*(i+b)).sub(w.fromArray(m.p,3*(i+a)))
      p.fromArray(m.p,3*(hi+j)).sub(q.fromArray(m.p,3*(lo+j)))
      u.cross(p).normalize().toArray(m.n,3*(i+j))
    }
  }
}

// Branch scars are part of the skin. An elliptical fold curls in around
// the dark heartwood and redirects the scanned grain around the cavity.
const scars=[
  [.38,.78,.34,.14,.036],
  [3.71,1.37,.39,.2,.056],
  [1.94,1.93,.29,.13,.034],
  [5.36,2.38,.47,.19,.061],
  [2.98,3.21,.28,.14,.04],
  [.18,3.81,.42,.21,.055],
]

// Parallel transport keeps U around the entire stem and V along its arc.
// Reserve the densest rings for wood that fills a street-level frame.
export function stem(m:CrownMesh,path:V[],r:number[],n:number,phase:number,main=false){
  const fine=n>=12
  if(fine){
    const step=main?(n>=48?.032:.165):n>=16?.093:.064
    ;({path,r}=subdivide(path,r,step,main))
  }else if(!main&&n>=5&&path.length>3){
    const rounded=[path[0]],radii=[r[0]]
    for(let i=1;i+1<path.length;i++){
      const a=path[i-1],b=path[i],c=path[i+1]
      const corner=b.clone().sub(a).normalize().dot(c.clone().sub(b).normalize())
      if(corner>.935){
        rounded.push(b);radii.push(r[i])
      }else{
        for(const k of [-1,1]){
          rounded.push(b.clone().lerp(path[i+k],.181))
          radii.push(r[i]*.819+r[i+k]*.181)
        }
      }
    }
    path=[...rounded,path[path.length-1]]
    r=[...radii,r[r.length-1]]
  }
  const start=m.tags.length
  let u=right.clone(),arc=0
  for(let i=0;i<path.length;i++){
    const p=path[i],lo=Math.max(0,i-1),hi=Math.min(path.length-1,i+1)
    const axial=path[hi].clone().sub(path[lo]),length=axial.length()
    axial.normalize()
    if(i)arc+=p.distanceTo(path[i-1])
    if(Math.abs(axial.dot(u))>.963)u=Math.abs(axial.y)>.92?right.clone():up.clone()
    u.addScaledVector(axial,-axial.dot(u)).normalize()
    const w=axial.clone().cross(u),slope=(r[lo]-r[hi])/Math.max(.005,length)
    const flare=main?clamp(1-p.y/1.11,0,1)**2:0
    const depth=fine?clamp((r[i]-.034)*7.2,0,1)*(main?(n<48?.23:1)*clamp((6.9-p.y)/3,0,1):.71):0
    for(let k=0;k<=n;k++){
      const a=k===n?0:tau*k/n
      const dir=u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w,Math.sin(a))
      const fold=Math.sin(3*a+phase+.91*arc)+.54*Math.cos(5*a-.71*arc)
      const groove=a+.055*Math.sin(arc*2.23+a*3)+.031*Math.cos(arc*5.9-a*2)
      const flute=Math.cos(8*groove+.32*arc),rib=fine?Math.sin(13*groove+phase+arc*1.57):0
      let radius=r[i]*(1+.067*fold+(.031+.18*flare)*flute+.025*rib)
      let ao=(1+.098*fold+.103*flute+.074*rib)*(1-.62*flare)*(main?1.07:.87)
      let uvY=arc/(main?1.72:1.09)+phase
      let moss=0
      if(main&&fine&&p.y<4.5){
        const pleat=Math.cos(21*groove+.31*Math.sin(arc*12+3*a)+4*arc)
        radius+=.0043*pleat+.0061*Math.cos(6*a-arc*2.87)
        ao*=1+.074*pleat
        const patch=.38+.24*Math.sin(3*groove+arc)+.21*flute+.19*pleat+.18*rib-.51*arc
        moss=clamp(patch*1.69,0,1)
        for(const [angle,h,width,height,amt] of scars){
          const y=(p.y-h)/height
          if(Math.abs(y)>2)continue
          let da=groove-angle+phase*.83+.067*y
          da-=tau*Math.round(da/tau)
          const d=Math.hypot(da/width,y)
          if(d>2)continue
          const rim=Math.exp(-((d-.84)**2)*9),pit=Math.exp(-d*d*3.5)
          radius+=amt*(rim-.72*pit)
          ao*=1+.22*rim-.69*pit
          uvY+=y*.04*(2-d)
        }
      }
      const xyz=p.clone().addScaledVector(dir,radius)
      const normal=dir.addScaledVector(axial,slope).normalize()
      paint.setRGB(ao*(1-.19*moss),ao*(1+.52*moss),ao*(1-.36*moss))
      const j=m.vertex(xyz,normal,paint,k/n,uvY)
      if(depth)m.depth[j]=Math.round(255*depth)
      if(k&&i)m.indices.push(j-n-2,j-n-1,j,j-n-2,j,j-1)
    }
  }
  if(fine)reliefNormals(m,start,n)
}

export function buttresses(m:CrownMesh,trunk:V[],cherry:boolean,broad:boolean){
  const rand=rng(broad?1240:170)
  for(let i=0;i<8;i++){
    const a=tau*i/8+.32*rand(),b=a+rand()*.76-.36
    const size=(cherry?.68:.93)*(.82+.44*rand())
    const scale=cherry?.81:1
    const reach=(.62+.45*rand())*scale
    const at=(angle:number,r:number,y:number)=>v(Math.sin(angle)*r,y,Math.cos(angle)*r)
    const inner=trunk[4].clone().lerp(trunk[6],rand()*.51)
    const foot=at(a,.361*scale,.117+rand()*.08)
    const ankle=at(.75*a+.25*b,.478*scale,.061)
    const toes=at(b,reach*.89,.003)
    stem(m,[inner,at(a,.195*scale,.332+.13*rand()),foot,ankle,toes,at(b-.12,reach,-.069)],
      [.081,.132,.134,.084,.046,.009].map(t=>t*size),12,rand())
    const side=b+.32*(i%2?1:-1)
    const heel=at(side,.59*scale,.019)
    stem(m,[ankle,heel,at(side+.11,.734*scale,-.012),at(side,.87*scale,-.048)],
      [.057,.041,.022,.006].map(t=>t*size),7,rand())
  }
}
