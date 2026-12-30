import { BufferGeometry, Color, Euler, Float32BufferAttribute, ShapeUtils, Vector2, Vector3 } from 'three'
import { clamp, rng } from '../../core/math'

export const enum Stock {
  Framing=-1, Pine, Split, Siding, Trim, Front, Slate, Paper, Gypsum, Glass, Screen, Brass, Iron, Pitch,
}
export type Point=[number,number,number]
export type Line=[number,number]
const tau=Math.PI*2

// The doors, fencing and sashes are built lying face up. +Y is the finished
// surface, -Z the head of the door. Generate UVs before posing the joinery so
// the grain runs along each cut, including the stiles and diagonal braces.
export class Kit {
  xyz:number[]=[]
  rgb:number[]=[]
  uv:number[]=[]
  tags:number[]=[]
  r:()=>number
  private row=0
  private column=0
  private color=new Color()
  private poseAngle=new Euler(0,0,0,'YXZ')
  private p=new Vector3()
  constructor(readonly low:boolean,seed:number){this.r=rng(seed)}
  get mark(){return this.xyz.length}
  // The same moulded stock can lose the outer skin on a crushed section.
  skin(from:number){
    for(let i=from/3;i<this.tags.length;i++)this.tags[i]+=16
  }

  private plank(){
    // Safe centres of individual courses in the 1024 px pine scan.
    const rows=[49,105,157,213,271,329,383,435,490,541,594,649,704,754,805,859,913,966]
    this.row=1-rows[Math.floor(this.r()*rows.length)]/1024
    this.column=this.r()
  }

  face(a:Point,b:Point,c:Point,mat:Stock,col:number,shade=1) {
    const u=b[0]-a[0],v=b[1]-a[1],w=b[2]-a[2]
    const x=c[0]-a[0],y=c[1]-a[1],z=c[2]-a[2]
    const nx=Math.abs(v*z-w*y),ny=Math.abs(w*x-u*z),nz=Math.abs(u*y-v*x)
    if(nx+ny+nz<1e-9)return
    const m=this.color.setHex(col).multiplyScalar(shade)
    for(const p of [a,b,c]){
      this.xyz.push(p[0],p[1],p[2])
      this.rgb.push(m.r,m.g,m.b)
      this.tags.push(mat)
      const along=nx>Math.max(ny,nz)?p[2]:p[0]
      const across=ny>=Math.max(nx,nz)?p[2]:p[1]
      if(mat===Stock.Screen)this.uv.push(p[0],p[2])
      else if(mat===Stock.Pine||mat===Stock.Siding||mat===Stock.Trim||mat===Stock.Front){
        this.uv.push(this.column+along*.5,this.row+across*.214)
      }else this.uv.push(this.column+along*.81,this.row+across*.81)
    }
  }
  quad(a:Point,b:Point,c:Point,d:Point,mat:Stock,col:number,shade=1){
    this.face(a,b,c,mat,col,shade)
    this.face(c,d,a,mat,col,shade)
  }
  pose(from:number,x:number,y:number,z:number,yaw=0,roll=0,pitch=0){
    const v=this.xyz
    this.poseAngle.set(pitch,yaw,roll,'YXZ')
    for(let i=from;i<v.length;i+=3){
      const p=this.p.set(v[i],v[i+1],v[i+2]).applyEuler(this.poseAngle)
      v[i]=p.x+x; v[i+1]=p.y+y; v[i+2]=p.z+z
    }
  }

  // Extrude a possibly concave outline. Cut edges reveal a different core.
  panel(path:Line[],height:number,thickness:number,mat:Stock,col:number,
    bevel=0,edge=mat,edgeCol=col,threshold=0) {
    this.plank()
    const outline=path.map(([x,z])=>new Vector2(x,z))
    if(ShapeUtils.isClockWise(outline)){path.reverse();outline.reverse()}
    const triangles=ShapeUtils.triangulateShape(outline,[])
    const lo:Point[]=[],lip:Point[]=[],hi:Point[]=[]
    let w=0,d=0
    for(const [x,z] of path){w=Math.max(w,Math.abs(x));d=Math.max(d,Math.abs(z))}
    for(const [x,z] of path){
      lo.push([x,height-thickness*.5,z])
      lip.push([x,height+thickness*.5-bevel,z])
      hi.push([x*(1-bevel/w),height+thickness*.5,z*(1-bevel/d)])
    }
    for(let i=0;i<lo.length;i++){
      const j=(i+1)%lo.length
      const split=Math.abs(lo[i][2]-lo[j][2])>=threshold
      this.quad(lo[i],lip[i],lip[j],lo[j],split?edge:mat,split?edgeCol:col,.76+.21*this.r())
      if(bevel)this.quad(lip[i],hi[i],hi[j],lip[j],mat,col,1.03)
    }
    for(const [i,j,k] of triangles) {
      this.face(hi[k],hi[j],hi[i],mat,col)
      this.face(lo[i],lo[j],lo[k],mat,col,.68)
    }
  }

  // Create a length of moulding or lumber with short, ragged grain splits.
  slat(x:number,y:number,z:number,length:number,depth:number,t:number,
    mat:Stock,col:number,yaw=0,roll=0,pitch=0,broken=0,bevel=.003) {
    const from=this.mark,a=length*.5,b=depth*.5
    const path:Line[]=[]
    const cut=Math.min(a*.67,.125+depth*.92)
    for(const sign of [1,-1]){
      const n=broken===2||broken===sign?(this.low?4:8):1
      for(let i=0;i<=n;i++){
        const bite=n===1?0:(i%2?.31+.69*this.r():.38*this.r())*cut
        const across=i===0||i===n?i:i+.87*(this.r()-.5)
        path.push([sign*(a-bite),sign*b*(across*2/n-1)])
      }
    }
    this.panel(path,0,t,mat,col,this.low?0:Math.min(bevel,t*.39),Stock.Split,0xffe3b2,.001)
    this.pose(from,x,y,z,yaw,roll,pitch)
  }

  // Lathed knob profiles and fasteners. The bottom is embedded in the wood.
  turned(x:number,y:number,z:number,profile:Line[],mat:Stock,col:number,n=this.low?5:9) {
    let prev:Point[]=[]
    for(const [radius,offset] of profile){
      const rim:Point[]=[]
      for(let j=0;j<n;j++){
        const a=j*tau/n
        rim.push([x+Math.cos(a)*radius,y+offset,z-Math.sin(a)*radius])
      }
      if(prev.length)for(let j=0;j<n;j++){
        const k=(j+1)%n
        this.quad(prev[j],prev[k],rim[k],rim[j],mat,col)
      }
      prev=rim
    }
    for(let j=1;j<n-1;j++)this.face(prev[0],prev[j],prev[j+1],mat,col,1.06)
  }
  nail(x:number,y:number,z:number){
    if(!this.low)this.turned(x,y,z,[[.004,0],[.006,.004]],Stock.Iron,0x93938f,5)
  }

  // Eight local horizon samples from a vertical depth raster bake ambient
  // contact at overlapping members. A shallow slope term darkens dust traps.
  private crevices() {
    const n=88,grid=new Float32Array(n*n).fill(-3),v=this.xyz
    let radius=.1
    for(let i=0;i<v.length;i+=3)radius=Math.max(radius,Math.abs(v[i]),Math.abs(v[i+2]))
    const k=(n*.5-6)/radius
    for(let i=0;i<v.length;i+=9){
      const x=n*.5+k*v[i], z=n*.5+k*v[i+2]
      const ax=k*(v[i+3]-v[i]),az=k*(v[i+5]-v[i+2]),bx=k*(v[i+6]-v[i]),bz=k*(v[i+8]-v[i+2])
      const det=ax*bz-az*bx
      if(Math.abs(det)<1e-6)continue
      const right=x+Math.max(0,ax,bx),bottom=z+Math.max(0,az,bz)
      for(let a=Math.ceil(x+Math.min(0,ax,bx));a<=right;a++){
        for(let b=Math.ceil(z+Math.min(0,az,bz));b<=bottom;b++){
          const u=((a-x)*bz-(b-z)*bx)/det,h=((b-z)*ax-(a-x)*az)/det
          if(u>=0&&h>=0&&u+h<=1)grid[b*n+a]=Math.max(grid[b*n+a],
            v[i+1]*(1-u-h)+v[i+4]*u+v[i+7]*h)
        }
      }
    }
    const rays=[1,n+1,n,n-1,-1,-n-1,-n,1-n]
    for(let i=0;i<v.length;i+=3){
      const cell=Math.round(n*.5+v[i]*k)+Math.round(n*.5+v[i+2]*k)*n
      const y=v[i+1]+.006
      let light=1
      for(const d of rays)
        light-=.089*clamp(Math.max((grid[cell+d]-y)*k,(grid[cell+4*d]-y)*k*.24),0,1)
      for(let j=0;j<3;j++)this.rgb[i+j]*=light
    }
  }

  finish(name:string,bake=true):BufferGeometry {
    if(bake)this.crevices()
    const g=new BufferGeometry()
    g.name='lumber/'+name
    g.setAttribute('position',new Float32BufferAttribute(this.xyz,3))
    g.setAttribute('uv',new Float32BufferAttribute(this.uv,2))
    g.setAttribute('stock',new Float32BufferAttribute(this.tags,1))
    g.setAttribute('color',new Float32BufferAttribute(this.rgb,3))
    g.computeVertexNormals()
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
  }
}
