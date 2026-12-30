import * as T from 'three'
import type { Point } from '../homes/contract'

// The lower-cost layer supplies the silhouette and the shadow map. The
// second mesh only adds small hardware within walking distance.
const enum Part { Shared, Can, Light, Starling, Top, Receiver }
const enum Finish { Zinc, Timber, Fired, Lens, Enamel, Paint, Label }
const zinc=0x848883, steel=0x4f524d, rust=0x654733, iron=0x3f3d38
const rubber=0x282829, wood=0xd1bda3, paint=0xa6aaa3, china=0x8ca39c
type Ring=[y:number,radius:number]
type V=T.Vector3

export function hardware(detail:boolean,low:boolean) {
  const position:number[]=[],normal:number[]=[],color:number[]=[],uv:number[]=[],piece:number[]=[],index:number[]=[]
  let part=Part.Shared
  const tint=new T.Color()
  function vertex(p:V,n:V,u:number,v:number,finish:Finish) {
    position.push(p.x,p.y,p.z)
    normal.push(n.x,n.y,n.z)
    color.push(tint.r,tint.g,tint.b)
    uv.push(u,v)
    piece.push(part,finish)
  }
  // Profile rings allow machined lips, waisted bushings and shades without
  // stacking intersecting cylinders. Axis is Y unless a tube supplies a basis.
  function turn(x:number,z:number,rings:Ring[],hex:number,steps:number,finish=Finish.Zinc,
                axis=new T.Vector3(0,1,0),originY=0,stretch=1) {
    tint.setHex(hex)
    const u=new T.Vector3(1,0,0)
    if(Math.abs(axis.x)>.91)u.set(0,0,1)
    const v=new T.Vector3().crossVectors(axis,u).normalize()
    u.crossVectors(v,axis)
    const p=new T.Vector3(),n=new T.Vector3()
    const radial=new T.Vector3()
    for(let j=1;j<rings.length;j++) {
      const [a,r]=rings[j-1],[b,s]=rings[j],start=position.length/3
      for(let i=0;i<=steps;i++) {
        const phi=2*Math.PI*i/steps,c=Math.cos(phi),w=Math.sin(phi)
        radial.copy(u).multiplyScalar(c).addScaledVector(v,w*stretch)
        n.copy(u).multiplyScalar(c).addScaledVector(v,w/stretch).multiplyScalar(b-a).addScaledVector(axis,r-s).normalize()
        p.set(x,originY,z).addScaledVector(axis,a).addScaledVector(radial,r)
        vertex(p,n,i/steps,a*.517,finish)
        p.set(x,originY,z).addScaledVector(axis,b).addScaledVector(radial,s)
        vertex(p,n,i/steps,b*.517,finish)
        if(i===steps)continue
        const k=start+i*2
        if(r>0)index.push(k,k+2,k+1)
        if(s>0)index.push(k+1,k+2,k+3)
      }
    }
  }
  function tube(a:Point,b:Point,r:number,hex:number,steps=5,end=r,finish=Finish.Zinc) {
    const d=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]),l=d.length()
    turn(a[0],a[2],[[0,r],[l,end]],hex,steps,finish,d.normalize(),a[1])
  }
  function panel(x:number,y:number,z:number,w:number,h:number,d:number,hex:number,finish=Finish.Zinc) {
    tint.setHex(hex)
    const block=new T.BoxGeometry(w,h,d)
    const p=new T.Vector3(),n=new T.Vector3()
    const a=block.attributes,start=position.length/3
    for(let i=0;i<a.position.count;i++) {
      p.fromBufferAttribute(a.position,i)
      p.x+=x;p.y+=y;p.z+=z
      const u=a.uv.getX(i),v=a.uv.getY(i)
      if(finish===Finish.Timber)vertex(p,n.fromBufferAttribute(a.normal,i),v*.16,u*1.28,finish)
      else vertex(p,n.fromBufferAttribute(a.normal,i),u,v,finish)
    }
    for(const i of block.index!.array)index.push(start+i)
    block.dispose()
  }
  const round=low?8:14
  if(!detail) {
    turn(0,0,[[-.16,.191],[.19,.177],[2.47,.156],[9.9,.103]],wood,low?10:18,Finish.Timber)
    turn(0,0,[[9.9,.105],[9.923,0]],0x60523f,round,Finish.Paint)
    panel(.146,9.31,0,.117,.15,2.17,0xd9c9ad,Finish.Timber)
    for(const side of [-1,1]) {
      tube([.126,8.68,0],[.143,9.26,side*.73],.026,steel)
      tube([.146,9.38,.88*side],[.146,9.61,.88*side],.04,china,6,.055,Finish.Fired)
    }
    part=Part.Top
    tube([0,9.91,0],[0,10.1,0],.04,china,6,.053,Finish.Fired)
    part=Part.Can
    turn(0,.421,[[7.42,0],[7.42,.262],[8.23,.28],[8.23,0]],paint,round,Finish.Enamel)
    part=Part.Light
    tube([0,6.9,.06],[0,7.63,1.78],.044,zinc,6,.032)
    tube([0,7.63,1.78],[0,7.63,2.32],.034,zinc)
    tube([0,7.63,2.32],[0,7.45,2.32],.036,zinc)
    turn(0,2.32,[[7.29,.26],[7.39,.128],[7.47,.082],[7.47,0]],steel,round,Finish.Enamel)
    turn(0,2.32,[[7.115,0],[7.153,.102],[7.31,.15]],0xe5e7dc,round,Finish.Lens)
  } else {
    // Galvanised bands, cut washers and the arrester support.
    for(const [h,r] of [[6.43,.134],[7.08,.129],[8.69,.12],[9.31,.115]]) {
      turn(0,0,[[h-.027,r],[h+.027,r]],zinc,round)
      tube([-.18,h,0],[.23,h,0],.016,rust)
      tube([.2,h,0],[.24,h,0],.035,iron,6)
      if(h<8) {
        tube([0,h,0],[0,h,-.194],.018,iron)
        turn(0,-.18,[[h-.057,.059],[h-.018,.036],[h+.018,.036],[h+.057,.059]],rubber,7,Finish.Fired)
      }
    }
    function insulator(x:number,y:number,z:number) {
      turn(x,z,[[y-.142,.027],[y-.098,.092],[y-.06,.047],[y-.056,.077],[y-.032,.043],
        [y-.021,.07],[y,.038],[y+.025,.058],[y+.047,0]],china,low?6:9,Finish.Fired)
    }
    for(const side of [-1,1]) {
      insulator(.146,9.59,.88*side)
      tube([.146,9.15,side*.88],[.146,9.39,side*.88],.018,iron)
      tube([.22,9.31,side*.723],[.242,9.31,side*.723],.028,steel,6)
    }
    // Double-headed pole staples run down the timber. Two little embossed
    // aluminium tags and black grounding wire are legible at eye height.
    tube([-.144,.025,-.085],[-.092,8.81,-.06],.007,0x5e4434,4)
    for(const y of [.41,1.35,2.41,3.71,5.21,6.51]) {
      const r=.171-.0068*y
      tube([-.94*r,y,-.27*r],[-.71*r,y,-.76*r],.008,steel,4)
    }
    for(const side of [-1,1]) {
      panel(0,1.637,side*.164,.121,.17,.012,0xb8a77b,Finish.Label)
      for(const y of [1.568,1.706])tube([0,y,.168*side],[0,y,.181*side],.007,iron)
    }
    part=Part.Top
    insulator(0,10.08,0)
    part=Part.Can
    for(const y of [7.51,8.078]) {
      panel(0,y,.154,.146,.107,.191,iron)
      turn(0,0,[[y-.035,.129],[y+.035,.129]],steel,round)
    }
    for(const [y,r] of [[7.42,.273],[8.19,.293],[8.218,.298]]) {
      turn(0,.421,[[y-.018,r-.015],[y-.013,r],[y+.012,r],[y+.017,r-.012]],steel,round)
    }
    turn(0,.421,[[8.23,.303],[8.25,.284],[8.263,.11],[8.263,0]],0xbcc1bc,round,Finish.Enamel)
    panel(0,7.821,.696,.136,.19,.012,0xdfd4aa,Finish.Label)
    for(const side of [-1,1]) {
      tube([.128*side,8.235,.43],[.128*side,8.471,.43],.029,iron)
      insulator(.128*side,8.434,.43)
      const route=new T.CatmullRomCurve3([
        new T.Vector3(.128*side,8.48,.43),new T.Vector3(.185*side,8.63,.43+.14*side),
        new T.Vector3(.26*side,8.76,.799*side),new T.Vector3(.31*side,9.345,.919*side),
        new T.Vector3(.146,9.565,.88*side)
      ]).getPoints(low?7:13)
      for(let i=1;i<route.length;i++)tube(route[i-1].toArray(),route[i].toArray(),.011,rubber,4)
    }
    // Secondary service conduit and fuse cutout.
    tube([-.156,7.49,.31],[-.25,7.34,.23],.021,rubber)
    tube([-.25,7.34,.23],[-.22,7.09,-.17],.021,rubber)
    tube([-.22,7.09,-.17],[0,7.08,-.18],.021,rubber)
    part=Part.Light
    tube([0,6.53,.099],[0,7.54,1.59],.019,steel)
    turn(0,2.32,[[7.267,.268],[7.292,.268],[7.31,.244]],zinc,round)
    for(let i=0;i<6;i++) {
      const a=i*Math.PI/3,x=.141*Math.cos(a),z=.141*Math.sin(a)
      tube([x,7.31,2.32+z],[x*.7,7.15,2.32+z*.7],.005,steel,3)
    }
    part=Part.Starling
    // A small dark bird perched between the pin and the brace.
    for(const s of [-1,1])tube([.129,9.375,.55+s*.022],[.142,9.44,.55+s*.02],.0045,rust,4)
    turn(.155,.55,[[9.429,0],[9.445,.056],[9.484,.084],[9.519,.073],[9.542,0]],0x23272a,8,Finish.Paint,undefined,0,.62)
    turn(.202,.55,[[9.51,0],[9.527,.041],[9.566,.044],[9.59,.026],[9.596,0]],0x151a1b,7,Finish.Paint)
    for(const side of [-1,1]) {
      tube([.167,9.511,.55+side*.034],[.047,9.477,.55+side*.027],.024,0x374147,6,.009,Finish.Paint)
      turn(.217,.55+.039*side,[[9.558,0],[9.564,.006],[9.57,0]],0x080809,5,Finish.Fired)
      tube([.129,9.391,.55+side*.022],[.159,9.385,.55+side*.028],.0035,rust,4)
    }
    tube([.234,9.56,.55],[.278,9.546,.55],.012,0xd39752,5,.002)
    tube([.114,9.48,.55],[.003,9.442,.55],.033,0x28272d,5,.014)
    // A wall mount carries the last few centimetres to the weatherhead.
    // The flexible lead doubles back so the low point sheds rain.
    part=Part.Receiver
    panel(0,0,-.043,.136,.167,.067,zinc)
    tube([0,0,-.03],[0,0,.109],.022,iron)
    turn(0,.074,[[-.05,.052],[0,.032],[.049,.052]],rubber,8,Finish.Fired)
    const loop:Point[]=[[0,0,.082],[.036,-.18,.182],[.105,-.236,.192],
      [.181,-.202,.147],[.238,.07,.12],[.279,.11,.094]]
    for(let i=1;i<loop.length;i++)tube(loop[i-1],loop[i],.012,rubber)
    tube([.275,.113,.105],[.275,.16,.033],.041,steel,7)
    tube([.275,.15,.028],[.275,-.73,.028],.026,zinc,7)
    for(const y of [-.076,-.556])panel(.275,y,-.005,.119,.045,.114,steel)
    panel(.275,-.84,-.01,.179,.237,.126,paint,Finish.Enamel)
  }
  const geometry=new T.BufferGeometry()
  geometry.setIndex(index)
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3))
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normal,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(color,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setAttribute('component',new T.Float32BufferAttribute(piece,2))
  return geometry
}
