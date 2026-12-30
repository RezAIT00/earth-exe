import type { XZ } from '../../core/types'
import type { Finish, Model, Point } from '../landmarks/model'
import { rect, tau } from '../landmarks/sites'
import { base, brass, bronze, clear, dark, lime, lit, mosaic, paint, rose, shade, timber, walnut } from './material'

// Positive u runs to the viewer's right. v is the projection from a wall.
// Even the diagonal tower elevations use the same metric coordinates.
export class Wall {
  constructor(readonly m:Model,readonly x:number,readonly z:number,readonly nx=0,readonly nz=1){}
  p(u:number,y:number,v=0):Point{
    return [this.x+u*this.nz+v*this.nx,y,this.z-u*this.nx+v*this.nz]
  }
  box(u:number,v:number,w:number,d:number,y:number,top:number,f:Finish){
    const plan=rect(w,d,u,v).map(([a,b]):XZ=>{
      const [x,,z]=this.p(a,y,b)
      return [x,z]
    })
    this.m.loft(plan,plan,y,top,f,f,null,false)
  }
  bar(u:number,y:number,u2:number,y2:number,v:number,r:number,f:Finish,depth=r) {
    this.m.strut(this.p(u,y,v),this.p(u2,y2,v),r,f,depth)
  }
  pane(u:number,v:number,w:number,y:number,t:number,f:Finish) {
    const a=u-w*.5,b=u+w*.5
    this.m.face([this.p(a,y,v),this.p(b,y,v),this.p(b,t,v),this.p(a,t,v)],{...f,pane:w,floor:t-y,origin:y},[0,w,w,0])
  }
  // The two circular arcs meet exactly at the apex. A rise equal to the
  // radius gives a Romanesque arch. Larger rises form Gothic lancets.
  arc(u:number,y:number,r:number,h:number,n:number):XZ[]{
    const c=(r*r-h*h)/(2*r), a=Math.atan2(h,-c)
    const path:XZ[]=[]
    for(let i=0;i<=2*n;i++){
      const t=(i<=n?i:2*n-i)*a/n
      path.push([i===n?u:u+(i<n?1:-1)*(c+(r-c)*Math.cos(t)),y+(r-c)*Math.sin(t)])
    }
    return path
  }
  // For every section of a moulding this is a true reveal and outward
  // facing stone fascia. Reversing the width also makes inner shadow lips.
  mould(path:XZ[],outer:XZ[],a:number,b:number,f:Finish){
    for(let j=1;j<path.length;j++){
      const q=(i:number)=>this.p(path[i][0],path[i][1],a)
      const r=(i:number)=>this.p(outer[i][0],outer[i][1],b)
      this.m.face([q(j-1),r(j-1),r(j),q(j)],f)
    }
  }
  circle(u:number,y:number,r:number,n:number){
    const path:XZ[]=[]
    for(let i=0;i<=n;i++){
      const a=tau*i/n
      path.push([u+r*Math.cos(a),y+r*Math.sin(a)])
    }
    return path
  }
  ring(u:number,y:number,v:number,r:number,w:number,f:Finish,n=16){
    this.mould(this.circle(u,y,r,n),this.circle(u,y,r+w,n),v,v+w*.27,f)
  }
  arch(u:number,bottom:number,spring:number,r:number,rise:number,v:number,w:number,frame:Finish,glass:Finish,lights=1){
    const m=this.m, n=m.high?(r>1.4?10:6):(r>1.4?5:3)
    const curve=(d:number):XZ[]=>[[u+r+d,bottom],...this.arc(u,spring,r+d,rise+d,n),[u-r-d,bottom]]
    const opening=curve(0)
    const pane=glass.kind>=50&&glass.kind<=52
    const repeats=glass===mosaic&&lights>=3?lights:1
    const material=pane?{...glass,kind:repeats>1?57:glass.kind,pane:r*2/repeats,floor:spring+rise-bottom,origin:bottom}:glass
    m.face(opening.map(([x,y])=>this.p(x,y,v)),material,pane?opening.map(([x])=>x-u+r):undefined)
    const rim=curve(w)
    this.mould(opening,rim,v+w*.59,v+w*.76,frame)
    m.detail(()=>{
      this.mould(opening,opening,v,v+w*.59,base)
      this.mould(rim,rim,v+w*.76,v-.031,base)
      if(m.high&&r>.93)this.mould(curve(w*.68),curve(w*.84),v+w*.84,v+w*.93,frame)
    })
    this.box(u,v+w*.3,2*r+w*2.65,w*1.58,bottom-w*.82,bottom,frame)
  }
  window(u:number,lower:number,top:number,w:number,round=false,frame=lime,glass=mosaic,lights=2){
    const r=w*.5,rise=r*(round?1:1.51),start=top-rise
    const border=Math.min(.261,w*.102)
    this.arch(u,lower,start,r,rise,.037,border,frame,glass,lights)
    for(let i=1;i<lights;i++){
      const x=u-r+w*i/lights
      const c=(r*r-rise*rise)/(2*r), y=start+Math.sqrt(Math.max(0,(r-c)**2-(Math.abs(x-u)-c)**2))
      this.box(x,.104,.092,.149,lower,y,frame)
    }
    this.box(u,.098,w,.105,start-.063,start+.035,frame)
    this.m.detail(()=>{
      const levels=Math.max(1,Math.round((start-lower)/1.19))
      for(let i=1;i<levels;i++){
        const y=lower+(start-lower)*i/levels
        this.bar(u-r,y,u+r,y,.076,.031,bronze,.038)
      }
      if(this.m.high&&w>1.1){
        const radius=r/lights
        for(let i=0;i<lights;i++){
          const x=u-r+radius*(1+i*2)
          const a=this.arc(x,start,radius-.035,radius*(round?.96:1.31),4)
          for(let j=1;j<a.length;j++)this.bar(a[j-1][0],a[j-1][1],a[j][0],a[j][1],.117,.067,frame)
        }
        if(!round&&lights===2)this.ring(u,start+rise*.661,.136,r*.234,.073,frame,12)
      }
    })
  }
  wheel(u:number,y:number,r:number,f=lime,spokes=12){
    const m=this.m,n=m.high?48:24
    const disc=this.circle(u,y,r,n).slice(0,n)
    m.face(disc.map(([x,z])=>this.p(x,z,.049)),{...rose,pane:2*r,floor:2*r,origin:y-r},disc.map(([x])=>x-u+r))
    this.ring(u,y,.205,r,r*.122,f,n)
    this.ring(u,y,.152,r*.226,r*.057,f,24)
    for(let i=0;i<spokes;i++){
      const a=(i+.5)*tau/spokes,x=Math.cos(a)*r,z=Math.sin(a)*r
      this.bar(u+x*.264,y+z*.264,u+x,y+z,.147,.091,f,.102)
    }
    m.detail(()=>{
      const rim=this.circle(u,y,r,n),outer=this.circle(u,y,r*1.122,n)
      this.mould(rim,rim,.037,.205,base)
      this.mould(outer,outer,.205+r*.033,.015,base)
      this.ring(u,y,.208,r*.938,r*.062,bronze,n)
      this.ring(u,y,.283,r*1.066,.078,f,n)
      for(let i=0;i<spokes;i++){
        const a=tau*i/spokes
        this.ring(u+r*.678*Math.cos(a),y+r*.678*Math.sin(a),.184,r*.135,.084,f,m.high?12:8)
        if(m.high)this.ring(u+r*.39*Math.cos(a),y+r*.39*Math.sin(a),.177,r*.062,.048,f,8)
      }
    })
  }
  plaque(u:number,y:number,v:number,w:number,h:number,id:number){
    this.box(u,v,w+.047,.097,y-.024,y+h+.024,bronze)
    this.pane(u,v+.062,w,y,y+h,{...bronze,kind:60+id})
  }
  lantern(u:number,y:number,v:number){
    this.box(u,v-.11,.105,.36,y+.4,y+.49,bronze)
    this.box(u,v,.245,.253,y,y+.49,lit)
    this.box(u,v,.325,.32,y-.078,y+.03,bronze)
    this.box(u,v,.335,.338,y+.48,y+.56,bronze)
    const [x,,z]=this.p(u,y,v)
    this.m.drum(x,z,.21,y+.56,y+.74,bronze,6,.039)
    for(const s of [-1,1])this.box(u+.112*s,v+.102,.027,.044,y,y+.52,bronze)
  }
  portal(u:number,bottom:number,w:number,round:boolean,frame=lime,row=-1){
    const r=w*.5,spring=bottom+2.57,rise=r*(round?1:1.14)
    this.arch(u,bottom,spring,r,rise,.046,.354,frame,round?clear:mosaic)
    this.box(u,.097,w,.168,bottom,spring+.015,walnut)
    this.box(u,.199,w+.164,.221,spring-.096,spring+.067,frame)
    for(const s of [-1,1]){
      const x=u+s*r*.5
      this.box(x,.191,r-.066,.076,bottom+.013,spring-.117,timber)
      this.box(u+s*(r+.165),.167,.32,.325,bottom-.03,bottom+.49,base)
      this.box(u+s*(r+.17),.179,.452,.387,spring-.19,spring+.039,frame)
      this.m.detail(()=>{
        this.lantern(u+s*(r+.707),bottom+1.944,.39)
        const edge=u+s*.152
        for(const dy of [.38,1.57]){
          this.box(x,.238,r-.294,.055,bottom+dy,bottom+dy+.706,walnut)
          this.box(x,.262,r-.378,.052,bottom+dy+.049,bottom+dy+.655,timber)
          if(this.m.high){
            // Angled panel moulding catches light along the door rails.
            const frame=(h:number,inset:number):XZ[]=>[
              [x+h,bottom+dy+inset],[x+h,bottom+dy+.706-inset],
              [x-h,bottom+dy+.706-inset],[x-h,bottom+dy+inset],[x+h,bottom+dy+inset]]
            this.mould(frame(r*.5-.235,.092),frame(r*.5-.19,.05),.309,.291,timber)
            this.mould(frame(r*.5-.26,.119),frame(r*.5-.235,.092),.287,.309,walnut)
          }
        }
        for(const dy of [.149,1.326,2.276]){
          this.box(u+s*r*.709,.248,r*.52,.075,bottom+dy,bottom+dy+.067,bronze)
          if(this.m.high)for(let j=0;j<3;j++)this.box(u+s*r*(.509+j*.18),.296,.035,.031,bottom+dy+.017,bottom+dy+.05,brass)
        }
        this.box(edge,.302,.151,.083,bottom+.867,bottom+1.31,bronze)
        this.box(edge,.382,.047,.048,bottom+.896,bottom+1.25,brass)
        for(const dy of [.906,1.22])this.box(edge,.35,.07,.12,bottom+dy,bottom+dy+.034,brass)
        this.box(x,.22,r-.045,.053,bottom+.035,bottom+.23,bronze)
      })
    }
    const steps=Math.max(1,Math.round((bottom-.16)/.155))
    for(let i=0;i<steps;i++){
      const h=bottom-(bottom-.15)*i/steps
      this.box(u,.534+i*.323,w+1.2,.374,.102,h,base)
      this.box(u,.534+i*.323,w+1.24,.414,h-.056,h,lime)
    }
    if(steps>2)for(const s of [-1,1]){
      const x=u+s*(r+.492),a=.639,b=.56+(steps-1)*.323
      this.m.beam(this.p(x,bottom+.824,a),this.p(x,1.134,b),.055,bronze)
      this.box(x,a,.053,.053,bottom,bottom+.842,bronze)
      this.box(x,b,.053,.053,.199,1.145,bronze)
    }
    if(row>=0)this.plaque(u,spring+rise+.53,.103,Math.max(3.3,w+1.38),.49,row)
  }
  vent(u:number,y:number,top:number,w:number,f=paint,round=false){
    const r=w*.5,rise=r*(round?1:1.45)
    this.arch(u,y,top-rise,r,rise,.037,.146,f,shade)
    this.m.detail(()=>{
      if(this.m.high)for(let h=y+.15;h<top-rise;h+=.258)this.box(u,.115,w,.132,h,h+.065,dark)
      this.box(u,.121,.054,.143,y,top,f)
    })
  }
}
