import * as T from 'three'

export type Point=[number,number,number]
export type UV=[number,number,number,number]
const white:UV=[.015,.015,.015,.015]
const up = new T.Vector3(0,1,0), right = new T.Vector3(1,0,0)
export const v = (x=0,y=0,z=0)=>new T.Vector3(x,y,z)
export const vec = (p:Point)=>v(...p)
export const point = (p:T.Vector3):Point=>[p.x,p.y,p.z]

// Indexed tubes, boxes and printed faces in a single buffer per archetype.
export class Model {
  p:number[]=[]; n:number[]=[]; uv:number[]=[]; rgb:number[]=[]; tags:number[]=[]; indices:number[]=[]
  vertex(p:T.Vector3,n:T.Vector3,c:T.Color,u:number,t:number,tag=0) {
    this.p.push(p.x,p.y,p.z); this.n.push(n.x,n.y,n.z)
    this.rgb.push(c.r,c.g,c.b); this.uv.push(u,t); this.tags.push(tag)
    return this.tags.length-1
  }
  face(a:Point,b:Point,c:Point,d:Point,color:number,rect:UV=white,tag=0) {
    const A=vec(a), B=vec(b), C=vec(c), D=vec(d)
    const n=B.clone().sub(A).cross(D.clone().sub(A)).normalize(), paint=new T.Color(color)
    const [s,t,e,f]=rect
    const i=this.vertex(A,n,paint,s,t,tag)
    this.vertex(B,n,paint,e,t,tag);this.vertex(C,n,paint,e,f,tag);this.vertex(D,n,paint,s,f,tag)
    this.indices.push(i,i+1,i+2,i,i+2,i+3)
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,color:number,tag=0) {
    const l=x-w*.5,r=x+w*.5,b=y-h*.5,t=y+h*.5,a=z-d*.5,f=z+d*.5
    this.face([l,b,f],[r,b,f],[r,t,f],[l,t,f],color,white,tag)
    this.face([r,b,a],[l,b,a],[l,t,a],[r,t,a],color,white,tag)
    this.face([l,b,a],[l,b,f],[l,t,f],[l,t,a],color,white,tag)
    this.face([r,b,f],[r,b,a],[r,t,a],[r,t,f],color,white,tag)
    this.face([l,t,f],[r,t,f],[r,t,a],[l,t,a],color,white,tag)
    this.face([l,b,a],[r,b,a],[r,b,f],[l,b,f],color,white,tag)
  }
  tube(from:Point,to:Point,r:number,end:number,color:number,sides=8,caps=true,tag=0,rect:UV=white) {
    const a=vec(from),b=vec(to),axis=b.clone().sub(a),length=axis.length()
    axis.normalize()
    const u=axis.clone().cross(Math.abs(axis.y)>.9?right:up).normalize(), w=axis.clone().cross(u)
    const paint=new T.Color(color)
    const start=this.tags.length
    for(let j=0;j<=sides;j++) {
      const theta=j*Math.PI*2/sides
      const radial=u.clone().multiplyScalar(Math.cos(theta)).addScaledVector(w,Math.sin(theta))
      const normal=radial.clone().addScaledVector(axis,(r-end)/length).normalize()
      const x=rect[0]+(rect[2]-rect[0])*j/sides
      const i=this.vertex(a.clone().addScaledVector(radial,r),normal,paint,x,rect[1],tag)
      this.vertex(b.clone().addScaledVector(radial,end),normal,paint,x,rect[3],tag)
      if(j>0) this.indices.push(i-2,i,i+1,i-2,i+1,i-1)
    }
    if(caps) for(const k of [0,1]) {
      const normal=axis.clone().multiplyScalar(k?1:-1), base=this.tags.length
      for(let j=0;j<sides;j++) {
        const pos=v().fromArray(this.p,3*(start+j*2+k))
        const i=this.vertex(pos,normal,paint,rect[0],rect[1],tag)
        if(j>1) this.indices.push(base,k?i-1:i,k?i:i-1)
      }
    }
  }
  build() {
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(this.n,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setAttribute('tag',new T.Float32BufferAttribute(this.tags,1))
    g.setIndex(this.indices)
    g.computeBoundingSphere()
    return g
  }
}
