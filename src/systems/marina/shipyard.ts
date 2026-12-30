import {BufferGeometry,Float32BufferAttribute,Color,Vector3} from 'three'

type V=[number,number,number]
const color=new Color()
const axis=new Vector3(),tangent=new Vector3(),normal=new Vector3(),ul=new Vector3(),p=new Vector3()
const deckWhite=0xe9e7df,canvas=0xd5d4ce,ivory=0xc9ccc6,keel=0x333b42,bronze=0x8d785a,rubber=0x212626,
  marine=0x182635,win=0x193041,teak=0x997251,steel=0xb1b5b4,black=0x131c22
const tau=2*Math.PI
export class Yard {
  vertices:number[]=[]
  pigment:number[]=[]
  style:number[]=[]
  faces:number[]=[]
  add(v:V,c:number,finish=0){
    this.vertices.push(...v)
    color.set(c);this.pigment.push(color.r,color.g,color.b)
    this.style.push(finish)
    return this.style.length-1
  }
  quad(a:V,b:V,c:V,d:V,color:number,finish=0){
    const i=this.add(a,color,finish)
    this.add(b,color,finish);this.add(c,color,finish);this.add(d,color,finish)
    this.faces.push(i,i+1,i+2,i,i+2,i+3)
  }
  tube(a:V,b:V,r:number,c=steel,finish=1,n=6,cap=false,tip=r) {
    axis.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize()
    tangent.set(0,1,0)
    if(Math.abs(axis.y)>.96)tangent.set(1,0,0)
    tangent.cross(axis).normalize();normal.crossVectors(axis,tangent)
    const base=this.style.length
    for(let i=0;i<n;i++){
      ul.copy(tangent).multiplyScalar(Math.cos(i*tau/n)).addScaledVector(normal,Math.sin(i*tau/n))
      this.add(p.set(...a).addScaledVector(ul,r).toArray(),c,finish)
      this.add(p.set(...b).addScaledVector(ul,tip).toArray(),c,finish)
      const k=base+i*2,m=base+(i+1)%n*2
      this.faces.push(k,m,k+1,k+1,m,m+1)
      if(cap&&i>0&&i<n-1)this.faces.push(base,m,k,base+1,k+1,m+1)
    }
  }
  loop(centre:V,radius:number,thickness:number,plane:'xz'|'xy',paint:number,striped=false) {
    const count=striped?28:16
    const at=(i:number):V=>{
      const a=(i/count)*tau
      return [centre[0]+Math.sin(a)*radius,centre[1]+(plane==='xy'?Math.cos(a)*radius:0),centre[2]+(plane==='xz'?Math.cos(a)*radius:0)]
    }
    for(let i=0;i<count;i++) this.tube(at(i),at(i+1),thickness,striped&&i%7<2?ivory:paint,0,7)
  }
  // Join stations along the keel using smooth, continuous longitudinal strakes.
  panel(a:V[],b:V[],color:number,finish=0){
    const at=this.style.length
    for(let i=0;i<a.length;i++) {
      this.add(a[i],color,finish);this.add(b[i],color,finish)
      if(i){
        const j=at+2*i
        this.faces.push(j-2,j,j-1,j-1,j,j+1)
      }
    }
  }
  shape(){
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(this.vertices,3))
    g.setAttribute('color',new Float32BufferAttribute(this.pigment,3))
    g.setAttribute('finish',new Float32BufferAttribute(this.style,1))
    g.setIndex(this.faces);g.computeVertexNormals();g.computeBoundingSphere()
    return g
  }
}
export function buildHull(sail:boolean,fine:boolean,paint:number){
  const g=new Yard(),segments=fine?24:9
  const breadth=(t:number)=>sail?2.51*(.826+.298*Math.sin(3.55*t+.048)-.718*t**4):2.94*(.92+.114*Math.sin(Math.PI*t)-.906*t**4.78)
  const sheer=(t:number)=>(sail?.91:1.42)+.17*Math.cos(Math.PI*t*1.55)+t**3*(sail?.58:.82)
  function line(side:number,radial:number,y:number,curve=0,inset=0):V[]{
    const row:V[]=[]
    for(let i=0;i<=segments;i++){
      const t=i/segments
      row.push([side*radial*breadth(t),y+curve*sheer(t),-9+18*t+inset*(.02-t**2)])
    }
    return row
  }
  const both=[-1,1]
  const port=line(-1,.97,.05,1),starboard=line(1,.97,.05,1)
  g.panel(port,starboard,teak,3)
  for(const k of both){
    const top=k<0?port:starboard
    const rub=line(k,1,-.074,1)
    const belt=line(k,1.003,-.149,1)
    const stripe=line(k,.91,.20,0,.6)
    const foot=line(k,.896,.122,0,.88)
    const mid=line(k,.71,-.43,0,1.63)
    const base=line(k,.07,-1.06,0,2.38)
    g.panel(top,rub,deckWhite)
    g.panel(rub,belt,steel,1)
    g.panel(belt,stripe,paint)
    g.panel(stripe,foot,ivory)
    g.panel(foot,mid,keel)
    if(fine)g.panel(mid,base,rubber)
    for(const i of [0,segments]){
      const other=(v:V):V=>[0,v[1],v[2]]
      g.quad(top[i],other(top[i]),other(stripe[i]),stripe[i],paint)
      g.quad(stripe[i],other(stripe[i]),other(mid[i]),mid[i],keel)
    }
    if(fine){
      let previous:V|undefined
      for(let i=0;i<segments;i+=2){
        const q=top[i],r:V=[q[0],q[1]+.777,q[2]]
        g.tube(q,r,.023,steel,1,5)
        if(previous) {
          g.tube(previous,r,.021,steel,1,5)
          g.tube([previous[0],previous[1]-.31,previous[2]],[r[0],r[1]-.31,r[2]],.012,ivory,0,3)
        }
        previous=r
      }
      for(const t of [.21,.37,.58,.722]){
        const z=-9+18*t,x=k*breadth(t),h=sheer(t),l=.78
        if(!sail)g.quad([x*.986,h*.56,z-l],[k*breadth(t+.04)*.987,h*.56,z],[k*breadth(t+.04)*1.003,h*.86,z],[x,h*.86,z-l],win,2)
        const top:V=[x*1.01,h+.056,z],end:V=[x*1.076,.28,z+.12]
        g.tube(top,[x*.964,h+.827,z],.012,bronze,0,4)
        g.tube(top,end,.142,ivory,0,10,true,.116)
        g.tube([end[0],end[1]-.014,end[2]],[end[0],end[1]+.145,end[2]],.124,marine,0,8,true)
      }
    }
  }
  // Sloping cabin faces with three distinct window lines and rounded shoulders.
  function cabin(lower:number,upper:number,lo:number,hi:number,r:number,shade:number) {
    type Plan=[number,number]
    const rim:Plan[]=[[-.78,.015],[-.94,.07],[-1,.19],[-1,.67],[-.81,.87],[-.59,.97],[0,1],[.59,.97],[.81,.87],[1,.67],[1,.19],[.94,.07],[.78,.015]]
    const pt=(i:number,u:number):V=>{
      const [x,z]=rim[i%rim.length]
      return [r*x*(1-u*.147),lo+u*(hi-lo),lower+(upper-lower)*z+u*(.2-.93*z)]
    }
    for(let i=0;i<rim.length;i++) {
      const j=i+1,a=pt(i,0),b=pt(j,0),c=pt(j,.37),d=pt(i,.37)
      g.quad(a,b,c,d,shade)
      g.quad(d,c,pt(j,.91),pt(i,.91),win,2)
      g.quad(pt(i,.91),pt(j,.91),pt(j,1),pt(i,1),deckWhite)
      g.quad(pt(i,1),pt(j,1),[0,hi+.048,(upper+lower)/2],[0,hi+.048,(upper+lower)/2],deckWhite)
      if(fine){
        g.tube(pt(i,.36),pt(i,.92),.041,black,0,7)
        g.tube(pt(i,.37),pt(j,.37),.029,rubber,0,5)
        g.tube(pt(i,.91),pt(j,.91),.026,rubber,0,5)
        g.tube(pt(i,1),pt(j,1),.052,deckWhite,0,7)
        g.tube(pt(i,.943),pt(j,.943),.018,steel,1,5)
        if(i===5||i===6){
          const tip=pt(i,.81),base=pt(j,.363)
          const at=(t:number):V=>[base[0]+(tip[0]-base[0])*t,base[1]+(tip[1]-base[1])*t,base[2]+(tip[2]-base[2])*t+.064]
          if(hi-lo>1.4) {
            g.tube(at(.08),at(.82),.013,black,0,5)
            g.tube(at(.5),at(.97),.023,rubber,0,6)
          }
        }
        if(i===2||i===9)for(const ratio of [.2,.4,.6,.8]){
          const mix=(v:V,w:V):V=>v.map((e,k)=>e+(w[k]-e)*ratio) as V
          g.tube(mix(d,c),mix(pt(i,.91),pt(j,.91)),.032,steel,1,5)
        }
      }
    }
  }
  if(fine){
    // Chain locker, forward winches, aft swim ladder, removable life ring.
    const y=sail?1.34:1.91
    g.tube([0,y-.5,6.48],[0,y-.13,6.48],.423,marine,0,14,true)
    g.tube([0,y-.127,6.48],[0,y-.071,6.48],.35,win,2,14,true)
    g.loop([0,y-.064,6.48],.362,.023,'xz',steel)
    for(const i of [-1,1]){
      const x=i*(sail?1.47:1.867)
      const low=sail?1.123:1.67
      g.tube([x,low-.09,-7.21],[x,low+.231,-7.21],.119,steel,1,10,true)
      g.tube([x,low+.19,-7.21],[x,low+.262,-7.21],.16,black,0,10,true)
      for(let f=0;f<3;f++)g.loop([x,low+.076+f*.044,-7.21],.136,.023,'xz',0xbda983)
      g.tube([i*.24,low,-8.84],[i*.24,low+.296,-9.2],.043,steel,1,8)
      g.tube([i*.24,low+.296,-9.2],[i*.24,-.4,-9.2],.041,steel,1,8)
    }
    for(let i=0;i<(sail?5:7);i++)g.tube([-.24,-.2+i*.28,-9.2],[.24,-.2+i*.28,-9.2],.046,teak,3,8)
    const h=sail?1.72:2.17
    for(const x of [-1.93,-1.01,1.01,1.93]) {
      g.tube([x,h-.725,-8.775],[x,h+.299,-8.775],.024,steel,1,6)
    }
    for(const sign of [-1,1]){
      g.tube([sign*1.96,h+.264,-8.775],[sign*.875,h+.264,-8.775],.034,steel,1,7)
      g.tube([sign*1.96,h-.218,-8.775],[sign*.875,h-.218,-8.775],.023,steel,1,6)
    }
    g.loop([-1.406,h,-8.845],.295,.083,'xy',0xe85319,true)
    // Canvas vents and radio equipment on the cabin roof.
    const top=sail?1.742:4.985
    const anchor=sail?-1.814:-1.63
    for(let i=0;i<12;i++){
      const z=anchor+i*.084
      g.tube([-.433,top+.017,z],[.433,top+.017,z],.038,i%2?ivory:steel,1,5)
    }
    for(const x of [-1.017,1.017]){
      g.tube([x,top-.092,anchor-.49],[x,top+.16,anchor-.49],.123,deckWhite,0,10,true,.077)
      g.tube([x,top+.16,anchor-.49],[x,top+.175,anchor-.49],.082,rubber,0,10,true)
    }
  }
  if(sail){
    cabin(-3.95,4.46,.79,1.69,1.68,canvas)
    const main:V=[0,20.12,1.15]
    g.tube([0,1,1.15],main,.135,steel,1,9,true,.062)
    g.tube([0,3.35,1.12],[0,3.61,-5.48],.124,steel,1,7,true)
    g.tube([0,3.57,.99],[0,3.86,-5.32],.179,marine,0,8,true,.133)
    for(const z of [-8.51,8.57])g.tube([0,1.65,z],main,.026,keel,1,3)
    for(const sign of both){
      g.tube([sign*2.26,1,.48],main,.025,keel,0,3)
      if(fine){
        for(const [y,w] of [[7.67,1.9],[13.25,1.36],[16.8,.84]]){
          g.tube([0,y,1.15],[sign*w,y,1.024],.035,steel,1,5,true)
          g.tube([0,y+3.23,1.15],[sign*w,y,1.024],.014,keel,1,3)
        }
        g.tube([sign*1.9,1.23,-4.4],[sign*1.43,3.01,-4.4],.04,steel,1)
      }
    }
    cabin(-7.15,-4.21,2.77,3.115,1.59,marine)
  }else{
    cabin(-6.62,5.83,1.27,3.46,2.49,canvas)
    cabin(-5.13,2.27,3.41,4.94,2.14,deckWhite)
    for(const i of both){
      g.tube([i*1.56,4.84,-2.71],[i*.928,6.52,-3.84],.15,deckWhite,0,8,true)
      g.tube([i*.95,5.1,.35],[i*.95,5.72,.35],.302,canvas,0,10,true,.17)
    }
    g.tube([-1,6.42,-3.82],[1,6.42,-3.82],.226,ivory,0,8,true)
    g.tube([0,6.42,-3.81],[0,8.37,-3.94],.052,steel,1,6,true)
    g.tube([0,6.58,-3.81],[0,6.72,-3.81],.5,deckWhite,0,9,true)
  }
  return g.shape()
}
