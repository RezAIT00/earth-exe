import { lerp } from '../../core/math'
import { type Form, chrome, move, paint, white } from './body'
import { Finish, alloy, black, glass, metal, rubber, type P } from './coachwork'

function interior(f:Form) {
  const {g,h,suv,belt,w}=f
  const chair=0x494847, cloth=Finish.Cabin
  const dash=belt+.035, column=belt+.135, driver=.367
  // Upholstery and head restraints rise through the smoked glazing.
  for(const s of [-1,1]) {
    for (const row of [0,1]) {
      const dz=row===0 ? -.045 : -.916, x=s*driver
      const y=h-(row?.313:.264)
      g.round(x,belt+.027,dz,.48,.453,.211,chair,cloth,.52,10)
      g.round(x,y,dz-.04,.441,.137,.158,0x383b3e,cloth,.72,8)
      for(const a of [-1,1]) g.rod([x+a*.068,y,dz],[x+a*.068,y+.127,dz],.011,metal,chrome)
      g.round(x,y+.116,dz-.031,.237,.173,.152,0x3c3e41,cloth,.55,10)
    }
    g.box(s*w*.783,belt+.002,-.119,.114,.072,1.82,0x22252a,cloth)
  }
  // Dash, gauge hood, navigation tablet and binnacle.
  g.round(0,dash,.803,1.49,.144,.521,0x24282c,cloth,.52)
  g.round(driver,dash+.069,.658,.42,.132,.297,0x13171a,cloth,.69)
  g.box(0,dash+.1,.592,.253,.151,.036,0x171a1b,cloth)
  g.end(0,dash+.103,.611,.224,.119,0x25323a,Finish.Window)
  g.patch(22,6,(u,v)=>{
    const a=u*Math.PI*2,b=v*Math.PI*2
    const r=.176+.016*Math.sin(b), y=r*Math.cos(a)
    return [driver+r*Math.sin(a),column+y,.468+y*.31+.018*Math.cos(b)]
  },0x18191b,cloth,false,true)
  g.rod([driver,column,.46],[driver,dash,.666],.06,0x171819,cloth)
  g.round(driver,column,.457,.144,.091,.079,rubber,cloth,.53,8)
  // Occupant is a shaded silhouette behind laminated glass.
  const headY=h-(suv?.261:.204), skin=0xa0785e
  g.round(driver,headY-.235,.151,.456,.345,.233,0x37424b,cloth,.76)
  g.round(driver,headY-.032,.16,.168,.228,.191,skin,cloth,.84)
  g.round(driver,headY+.021,.127,.18,.163,.197,0x282322,cloth,.75)
  g.round(driver,headY-.041,.241,.043,.05,.052,skin,cloth,.79,8)
  for(const s of [-1,1]) {
    g.rod([driver+s*.185,headY-.212,.179],[driver+s*.137,column+.07,.469],.045,0x424950,cloth,8)
    g.round(driver+s*.141,column+.073,.47,.066,.085,.096,skin,cloth,.72,8)
  }
}

/** The side window, glazing seals, wipers and roof share the same curved
 * aperture. The interior is rendered before the glass within each instance. */
export function cabin(f:Form) {
  const {g,w,h,l,near,suv,hatch}=f
  const frontBase=l*(suv?.437:.457), rearBase=-l*(hatch?.806:.682)
  const roofFront=l*(suv?.198:.117),roofRear=-l*(suv?.694:hatch?.567:.367)
  const front=(v:number)=>lerp(frontBase,roofFront,v)+.086*Math.sin(v*Math.PI)
  const rear=(v:number)=>lerp(rearBase,roofRear,v)-(hatch?.049:.088)*Math.sin(v*Math.PI)
  const width=(v:number)=>w*lerp(.932,suv?.813:.754,v)+.033*Math.sin(v*Math.PI)
  const level=(z:number,v:number)=>{
    const u=(z-rear(v))/(front(v)-rear(v))
    return lerp(f.top(z)+.002,h-.121+.046*Math.sin(Math.PI*u),v)
  }
  const side=(s:number,z:number,v:number,d=0):P=>{
    const t=(z-rear(v))/(front(v)-rear(v))
    return [s*(width(v)-.049*(2*t-1)**4+d),level(z,v),z]
  }
  const pane=(s:number,a:number,v:number,d=0):P=>{
    const z=s>0?front(v):rear(v),c=1-a*a
    return [a*(width(v)-.049),level(z,v)+c*(.029+.019*v)+d*.53,
      z+s*((.148-.059*v)*c+d)]
  }
  // Smoothly crowned roof with softly pinched shoulders.
  g.patch(near?22:8,near?11:4,(u,v)=>{
    const a=-Math.cos(u*Math.PI)
    const start=pane(-1,a,1), end=pane(1,a,1)
    const arch=Math.pow(Math.max(0,1-a*a),.44)
    return [a*(width(1)-.049*(2*v-1)**4),lerp(start[1],end[1],v)+.046*Math.sin(v*Math.PI)
      +arch*(.027+.032*Math.sin(v*Math.PI)),lerp(start[2],end[2],v)]
  },white,paint,true)
  for(const s of [-1,1]) {
    const glassFinish=near?Finish.Glaze:Finish.Window
    // Wide A and C pillars bridge the curved windows at the corners.
    const post=(t:number,v:number)=>{
      const back=(hatch?.164:.206)+v*.097
      return lerp(rear(v)+back,front(v)-.086,t)
    }
    const arc=(u:number,v:number,d=0)=>side(s,lerp(rear(v),front(v),u),v,d)
    const frame=(a:number,b:number,hex:number,finish:Finish,d:number)=>{
      g.patch(near?20:5,near && finish===Finish.Glaze?9:1,(u,v)=>arc(u,lerp(a,b,v),d),hex,finish,s>0)
    }
    frame(0,.081,white,paint,.002)
    frame(.079,.955,glass,glassFinish,0)
    frame(.95,1,white,paint,.004)
    for (const dir of [-1,1]) {
      g.patch(near?4:1,near?10:3,(u,v)=>{
        const z=dir<0 ? lerp(rear(v),post(0,v),u):lerp(post(1,v),front(v),u)
        return side(s,z,v,.007)
      },white,paint,s>0)
    }
    const pillar=(a:number,b:number,radius:number,hex:number,finish:Finish)=>{
      g.patch(1,near?9:3,(u,t)=>{
        const v=.086+t*.861
        return side(s,lerp(a,b,t)+(2*u-1)*radius,v,.012)
      },hex,finish,s>0)
    }
    pillar(.001,-.104,.059,0x16191c,Finish.Window)
    if(hatch) pillar(-.448*l,-.475*l,.039,black,Finish.Matte)
    if(near){
      frame(.077,.113,0x141719,Finish.Matte,.013)
      frame(.081,.098,alloy,chrome,.015)
      frame(.921,.956,0x202226,Finish.Matte,.012)
      frame(.94,.966,alloy,chrome,.015)
      pillar(.004,-.094,.004,metal,chrome)
      for(const t of [0,1]) {
        g.patch(1,10,(u,v)=>{
          const k=.097+v*.85
          return side(s,post(t,k)+(.027*u-.014),k,.012)
        },black,Finish.Matte,s>0)
      }
    }
    // Front windshield and rear screen. Rubber lining and black ceramic border.
    g.patch(near?16:6,near?9:3,(u,v)=>pane(s,2*u-1,v),glass,glassFinish,s<0)
    for(const edge of [0,1]) {
      g.patch(near?14:4,1,(u,v)=>pane(s,2*u-1,edge===0?v*.081:1-(1-v)*.046,.004),0x161b20,Finish.Matte,s<0)
      if (near) {
        g.patch(1,9,(u,v)=>pane(s,edge===0?-1+u*.042:.958+u*.042,v,.004),0x191c1e,Finish.Matte,s<0)
        g.patch(1,9,(u,v)=>pane(s,edge===0?-1+u*.014:.986+u*.014,v,.009),white,paint,s<0)
      }
    }
    if (!near) continue
    const base=frontBase-.324
    const y=f.top(base)+.117
    // Two-tone mirror with a specular insert, stem and turn repeater.
    g.rod([s*w*.867,y-.014,base],[s*(w+.077),y+.021,base+.027],.039,rubber,Finish.Matte,8)
    g.round(s*(w+.115),y+.036,base,.253,.139,.188,rubber,Finish.Matte,.63,16)
    g.round(s*(w+.115),y+.064,base+.016,.249,.104,.179,white,paint,.67,16)
    g.round(s*(w+.116),y+.035,base-.079,.206,.099,.041,0x9bafb9,chrome,.54,12)
    g.round(s*(w+.151),y+.039,base+.101,.147,.013,.017,0xdddcd3,Finish.Amber,.68,8)
    if (suv) {
      for(const z of [roofRear+.138,roofFront-.181]) g.box(s*w*.693,h-.007,z,.069,.066,.161,black)
      g.rod([s*w*.693,h+.013,roofRear+.058],[s*w*.693,h+.013,roofFront-.102],.024,metal,chrome,8)
    }
  }
  // Cover the deck under the cabin with the interior and dashboard tray.
  g.patch(12,14,(u,v)=>{
    const a=u*2-1,z=lerp(rearBase-.116*(1-a*a),frontBase+.135*(1-a*a),v)
    return [a*w*.922,f.top(z)+.046-.019*a*a,z]
  },0x25282a,Finish.Cabin,true)
  if (near) {
    interior(f)
    const rvm=pane(1,0,.872,-.075)
    g.rod(rvm,move(rvm,0,-.05,-.074),.015,black)
    g.round(0,rvm[1]-.058,rvm[2]-.094,.226,.069,.046,0x1a1e21,Finish.Cabin,.42,12)
    // Wiper blades rest just above the frit band.
    for (let i=0;i<2;i++) {
      const a=i*.91-.912
      for(let j=0;j<5;j++) {
        const tool=(t:number)=>pane(1,a+.784*t,.102+.059*t,.012)
        g.rod(tool(j/5),tool((j+1)/5),.008,0x181b20)
      }
      g.rod(pane(1,a+.679,.018,.017),pane(1,a+.329,.141,.016),.01,black)
    }
    if(hatch) {
      g.round(0,h-.079,roofRear-.113,w*1.58,.067,.32,white,paint,.5,16)
      g.round(0,h-.092,roofRear-.267,.538,.03,.022,0xc91817,Finish.Tail,.52,8)
    } else g.round(0,h-.011,roofRear+.212,.071,.126,.192,white,paint,.7,8)
  }
}
