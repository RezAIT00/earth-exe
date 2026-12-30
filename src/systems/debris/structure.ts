import { Vector3 } from 'three'
import { Aggregate, Fines, Steel, Window } from './finish'
import { Facets, type Point } from './models'

const carbon = [0x897869,0x8a7a72,0x635e54,0x756a62,0x857464]
const cement = [0xc0b8a8,0x948e83,0xb1aaa0,0xa5a09a,0x7c7770]
const enamel = [0x344249,0x464d51,0x564e47,0x393e41,0x424549]
const panes = [0x46616b,0x678089,0x395660,0x273e49,0x789299]
const pick=(list:number[],r:()=>number)=>list[Math.floor(list.length*r())]
const axis=new Vector3(), across=new Vector3(), down=new Vector3()

// The coarse and street meshes share the same cuts and proportions. All
// dimensions are metres, including the thicknesses of exposed floor edges.
export class Structure extends Facets {
  constructor(readonly r:()=>number){super()}

  quad(a:Point,b:Point,c:Point,d:Point,tint:number,shade=1) {
    this.face(a,b,c,tint,shade)
    this.face(a,c,d,tint,shade)
  }

  // Broken rectangular column or channel. The four corners at the fracture
  // terminate at different depths instead of sharing a clean saw cut.
  member(p:Point,q:Point,width:number,depth:number,mat=Steel,tint=0x88827b,breakage=0) {
    axis.set(q[0]-p[0],q[1]-p[1],q[2]-p[2]).normalize()
    if(Math.abs(axis.y)>.92)across.set(0,0,1)
    else across.set(0,1,0)
    across.cross(axis).normalize()
    down.crossVectors(axis,across)
    const corner=(a:Point,x:number,y:number,cut:number):Point=>[
      a[0]+across.x*x*width*.5+down.x*y*depth*.5-axis.x*cut,
      a[1]+across.y*x*width*.5+down.y*y*depth*.5-axis.y*cut,
      a[2]+across.z*x*width*.5+down.z*y*depth*.5-axis.z*cut]
    const base:Point[]=[],end:Point[]=[]
    for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      base.push(corner(p,x,y,0))
      end.push(corner(q,x,y,breakage*(this.r()-.5)))
    }
    this.finishId=mat
    this.join(base,end,tint,.91,false,.24)
    this.quad(base[0],base[3],base[2],base[1],tint,.55)
    this.quad(end[0],end[1],end[2],end[3],mat===Aggregate?0xe1d2bf:tint,1.25)
  }

  // Leave one cast edge and fracture the adjoining bays down to a wedge.
  // Offset the shear plane between the two faces of the slab.
  deck(length:number,depth:number,height:number,covering=false) {
    const r=this.r
    const outline=[[-.76,-.48],[-1,.65],[-.37,1],[-.24,.6],[.27,.94],[.93,.43],
      [.56,.19],[1,-.31],[.35,-1],[-.85,-1]]
    const top:Point[]=[],bottom:Point[]=[]
    for(const [u,v] of outline){
      const x=length*.5*u*(u===-1?1:.77+.31*r()),z=depth*.5*v*(v===-1?1:.71+.4*r())
      top.push([x,height*(.37+.18*r()),z])
      bottom.push([x+(r()-.5)*height,-height*(.27+.48*r()),z+(r()-.5)*height])
    }
    this.finishId=covering?Steel:Aggregate
    this.join(bottom,top,covering?0x8f8b80:0xe1d6c4,1,false,.47)
    this.cap(bottom,[0,-height*.5,0],0x817466,.71,true)
    this.cap(top,[0,height*.5,0],pick(covering?enamel:cement,r),.97,false,true)
  }

  // Folded roofing with a broken seam. Front and back have different
  // finishes. Widely spaced flutes trap light along the curled lower edge.
  sheet(width:number,depth:number,tint:number) {
    const r=this.r
    this.finishId=Steel
    let a:Point|undefined,b:Point|undefined,c:Point|undefined
    for(let j=0;j<=7;j++){
      const k=j/7, x=(k-.5)*width
      const lift=depth*((k-.52)**2*.47+.065*(j%2))
      const end=j===2?.04:j===5?.22:.34+.23*r()
      const u:Point=[x,lift-.27*depth,-depth*(.4+.12*r())]
      const v:Point=[x*.95,lift,.05*depth]
      const w:Point=[x*(.86+.23*r()),lift+depth*(.36*k-.09*r()),end*depth]
      if(a&&b&&c){
        this.quad(a,b,v,u,tint,1.2)
        this.quad(a,u,v,b,0x84786c,.73)
        this.quad(b,c,w,v,tint,.92)
        this.quad(b,v,w,c,0x645a50,.77)
      }
      a=u;b=v;c=w
    }
  }

  // A torn strip of curtain wall on local Z=0. The spandrel is solid and
  // the panes are fractured at their outer edge. Openings remain clear
  // through the glass line, including in the directional shadow pass.
  curtain(low:boolean,width:number,height:number) {
    const half=width*.5,r=this.r
    const sill=height*.27,count=low?3:4,bay=width/count
    const trim=pick([0xbcb2a4,0x706962,0xa29f97],r)
    this.member([-half,.13,0],[half,.12,.02],.29,sill,Steel,pick(enamel,r),.36)
    const bottom=.13+sill*.41
    if(!low)this.member([-half-.23,bottom,.117],[half+.19,bottom+.07,.131],.08,.106,Steel,trim)
    for(let j=0;j<=count;j++){
      const x=-half+j*bay,d=height*(j%3===0?.94:.54+.33*r())
      const slip=(r()-.57)*.59
      this.member([x,bottom-.13,.064],[x+slip,d,.18],.104,.091,Steel,trim,.19)
      if(!j||j===2)continue
      const l=x-bay+.04,v=x-.052
      // The serrated edge isn't star-convex. Break it into trapezoids to
      // leave each bite open from both sides and in the shadow map.
      const pane:Point[]=[[l-.051,d*.94,.036],[l+.23*bay,bottom+.142,.013],
        [v-.38*bay,bottom+.36,.014],[v-.18*bay,bottom+.19,.029],[v+slip*.37,d*.78,.027]]
      this.finishId=Window
      const color=pick(panes,r)
      let a:Point=[l,bottom,0]
      for(let i=1;i<pane.length;i++){
        const b:Point=[i===pane.length-1?v:pane[i][0],bottom,0]
        this.quad(a,b,pane[i],pane[i-1],color)
        this.quad(a,pane[i-1],pane[i],b,color,.76)
        a=b
      }
    }
    if(!low){
      this.member([-half-.025,height*.94,.1],[.39,height*.65,.11],.162,.145,Steel,trim,.15)
      this.member([.23,height*.65,.11],[half+.32,height*.74,.27],.128,.108,Steel,trim,.21)
    }
  }

  // Taper the fines into the street. The negative rim embeds into pavement
  // even when the local grade changes across the base of the wreck.
  crushed(length:number,depth:number,amplitude:number) {
    const r=this.r
    this.finishId=Fines
    const rim:Point[]=[],crest:Point[]=[]
    for(let i=0;i<8;i++){
      const angle=(i+.32*r())*Math.PI*.25
      const x=Math.cos(angle)*length*(.35+.19*r()),z=-Math.sin(angle)*depth*(.36+.2*r())
      rim.push([x,-.34,z])
      crest.push([x*.61,amplitude*(.28+.72*r()),z*.49-depth*.094])
    }
    this.join(rim,crest,pick(carbon,r),.66,false,.4)
    this.cap(crest,[0,amplitude,-depth*.091],0xa4927d,1.12)
  }
}
