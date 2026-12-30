import type { Finish, Model, Point } from './model'
import { finish, gold, iron, lobby, steel, warm } from './model'
import { rect } from './sites'

export const brass=finish(0x876743,1), bronze=finish(0x43362d,1)
export const granite=finish(0x555554), nickel=finish(0x8f9fa4,1), black=finish(0x252a2e,1)
export const cutStone=finish(0xbcb39e,18)
const doorGlass=finish(0x26383c,16,2.4,3.3)

// A street elevation has its own right, up, and outward coordinates. Doors,
// signs and glass hardware can face any side without mirroring lettering.
export class Elevation {
  constructor(readonly m:Model, readonly nx:number,readonly nz:number,readonly plane:number){}
  xyz(u:number,y:number,v:number):Point {
    return [u*this.nz+(v+this.plane)*this.nx,y,-u*this.nx+(v+this.plane)*this.nz]
  }
  box(u:number,v:number,w:number,d:number,y:number,t:number,f:Finish,bottom:Finish|null=null){
    if(this.nx && this.nz) {
      const ring=rect(w,d,u,v).map(([s,a]):[number,number]=>{
        const [x,,z]=this.xyz(s,y,a)
        return [x,z]
      })
      this.m.loft(ring,ring,y,t,f,f,bottom)
      return
    }
    const [x,,z]=this.xyz(u,y,v)
    this.m.box(x,z,this.nx?d:w,this.nx?w:d,y,t,f,f,bottom)
  }
  beam(u:number,y:number,v:number,u2:number,y2:number,v2:number,w:number,f:Finish,d=w){
    this.m.beam(this.xyz(u,y,v),this.xyz(u2,y2,v2),w,f,d)
  }
  post(u:number,v:number,r:number,y:number,t:number,f:Finish,n=12,r2=r){
    const [x,,z]=this.xyz(u,y,v)
    this.m.drum(x,z,r,y,t,f,n,r2)
  }
  panel(u:number,v:number,w:number,a:number,b:number,f:Finish){
    const x=u-w*.5, z=u+w*.5
    this.m.face([this.xyz(x,a,v),this.xyz(z,a,v),this.xyz(z,b,v),this.xyz(x,b,v)],f,[0,w,w,0])
  }
  sign(u:number,v:number,y:number,w:number,h:number,row:number,f:Finish){
    this.box(u,v,w+.077,.097,y-.035,y+h+.035,f)
    this.panel(u,v+.064,w,y,y+h,{...f,kind:20+row,origin:y,pane:w,floor:h})
  }
  vestibule(u:number,v:number,row:number,frame:Finish){
    const width=row===11?8.15:10.6
    this.box(u,v,width,.51,.16,4.32,black)
    this.panel(u,v+.272,width-.35,.21,3.27,lobby)
    this.box(u,v+.34,width,.3,3.22,3.34,frame,black)
    this.sign(u,v+.29,3.44,width*.68,.53,row,black)
    this.m.detail(()=>{
      this.revolve(u,v+.43,1.39,frame)
      for(const s of [-1,1]){
        this.doors(u+s*width*.32,v+.291,2,2,frame)
        this.box(u+s*(width*.5-.12),v+.255,.24,.4,.16,4.46,frame)
        this.box(u+s*(width*.5-.13),v+.441,.253,.09,.15,.85,granite)
      }
    })
  }
  doors(u:number,v:number,w:number,n:number,frame:Finish){
    const a=u-w*.5, unit=w/n, m=this.m
    this.box(u,v,w+.13,.19,.17,3.19,black)
    this.box(u,v+.16,w+.22,.37,2.97,3.26,frame,bronze)
    this.box(u,v+.24,w+.13,.43,.16,.215,nickel)
    for(let i=0;i<n;i++){
      const mid=a+unit*(i+.5)
      this.panel(mid,v+.115,unit-.042,.22,2.93,{...doorGlass,pane:unit-.042,floor:2.71,origin:.22})
      this.box(mid,v+.136,unit-.04,.065,.216,.43,frame)
      this.box(mid,v+.148,unit-.037,.082,2.8,2.97,frame)
      if(i===0)this.box(a,v+.15,.117,.18,.19,2.99,frame)
      this.box(a+unit*(i+1),v+.151,.096,.16,.19,2.99,frame)
      m.detail(()=>{
        const edge=mid+(i%2===0?1:-1)*(unit*.5-.19)
        this.box(edge,v+.34,.045,.05,.83,1.49,frame===brass?gold:steel)
        for(const y of [.88,1.44])this.box(edge,v+.24,.052,.18,y,y+.035,frame)
        this.box(mid,v+.13,unit-.08,.021,1.041,1.079,nickel)
        this.box(mid,v+.135,.135,.019,1.46,1.59,steel)
        this.box(mid,v+.154,unit*.39,.062,2.75,2.8,iron)
      })
    }
  }
  revolve(u:number,v:number,r:number,f:Finish){
    const m=this.m,n=m.high?16:12
    const [x,,z]=this.xyz(u,.2,v)
    m.drum(x,z,r+.07,.16,.231,nickel,n)
    m.drum(x,z,r+.12,2.89,3.16,f,n,r+.12,null,black)
    m.drum(x,z,r+.144,3.16,3.223,steel,n)
    this.post(u,v,.086,.2,2.98,f,8)
    // Curved glass wings stop either side of an open throat.
    const pt=(a:number,y:number)=>this.xyz(u+r*Math.sin(a),y,v+r*Math.cos(a))
    for(const side of [-1,1]) {
      const a=.63*side
      m.strut(pt(a,.21),pt(a,2.94),.084,f)
      m.beam(this.xyz(u,.24,v),pt(a,.24),.089,f)
      const ix=u+side*.45*r
      this.box(ix,v+.25*r,.048,.045,.24,2.9,f)
      this.beam(u,1.1,v,ix,1.1,v+.25*r,.034,steel)
      const steps=n/4
      for(let j=0;j<steps;j++){
        const low=side*(.63+j*.98/steps), high=side*(.63+(j+1)*.98/steps)
        const q=[pt(low,.245),pt(high,.245),pt(high,2.91),pt(low,2.91)]
        m.face(side>0?q:q.reverse(),lobby)
        m.strut(pt(low,1.04),pt(high,1.04),.043,f)
      }
    }
  }
  lantern(u:number,v:number,y:number,r:number){
    this.box(u,v-.15,.22,.42,y+.45,y+.56,bronze)
    this.post(u,v,r*1.34,y-.09,y+.07,bronze,8)
    this.post(u,v,r,y+.07,y+.88,warm,8)
    this.post(u,v,r*1.26,y+.86,y+1.05,brass,8,r*.51)
    for(const side of [-1,1])this.box(u+side*r*.85,v+r*.41,r*.18,r*.19,y+.04,y+.89,bronze)
    this.post(u,v,r*.5,y+1.03,y+1.22,bronze,8,.024)
  }
}
