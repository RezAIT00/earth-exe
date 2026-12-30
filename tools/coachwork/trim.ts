import type { BufferGeometry } from 'three'
import { Coachwork, Finish, black, alloy, rubber, type P } from '../../src/systems/traffic/coachwork'
import { lightbar } from '../../src/systems/traffic/passenger'
import { optics } from './optics'
import { project } from './project'

type Part={name:string, mat:string, geometry:BufferGeometry}
const satin=0x868c91, shadow=0x14181d
/** Build the body fittings, plates and service liveries in the local coordinates
 * of the original shells. Project markings onto each curved door before packing. */
export function trim(model:string,parts:Part[],special:boolean) {
  const sedan=model==='sedan', suv=model==='suv'
  const g=new Coachwork(0,0)
  const body=parts.filter(p=>p.name==='body'||p.name.startsWith('door_')&&p.mat==='paint_body').map(p=>p.geometry)
  const flank=project(body,0),front=project(body,2),back=project(body,2,-1)
  const nose=(x:number,y:number,s=1)=>s>0?front(x,y):back(x,y)
  const onDoor=(s:number,y:number,z:number,d=.005):P=>[s*(flank(y,z)+d),y,z]
  if(!special){
    optics(g,model)
    const axle=suv?.355:sedan?.334:.316
    const rim=sedan?.238:suv?.241:.209
    const offset=sedan?.909:suv?.925:.871
    for(const s of [-1,1]){
      // A folded wheel lip casts a fine shadow just inside the opening.
      const wheelCenters=sedan?[1.475,-1.355]:suv?[1.385,-1.365]:[1.22,-1.38]
      for(const z of wheelCenters) {
        const contour=(u:number,v:number):P=>{
          const a=u*Math.PI
          const r=(sedan?.356:suv?.393:.349)+(sedan?.007:.012)*Math.sin(a)
          const y=axle+Math.sin(a)*r,t=z+Math.cos(a)*r
          const w=flank(y+.004*Math.sin(a),t+.004*Math.cos(a))
          const offset=(v-.20)*(sedan?.025:.023)
          return [s*(w+.004+.008*Math.sin(v*Math.PI)-.015*(1-v)**7),y+offset*Math.sin(a),t+offset*Math.cos(a)]
        }
        g.patch(48,5,contour,suv?0x292b2d:0xffffff,suv?Finish.Enamel:Finish.Body,s<0)
      }
      // Close the injection-moulded return on both sides of a door seam.
      const joint=(point:(t:number)=>[number,number],width=.0058)=>{
        g.patch(36,1,(u,v)=>{
          const [y,z]=point(u),[ay,az]=point(u+.001)
          const len=Math.hypot(ay-y,az-z)
          const dy=(az-z)/len,dz=(y-ay)/len
          const x=Math.max(flank(y+dy*.012,z+dz*.012),flank(y-dy*.012,z-dz*.012))
          const d=width*(v-.5)
          return [s*(x+.003),y+dy*d,z+dz*d]
        },0x181b1e,Finish.Matte,s>0)
      }
      const sill=sedan?.333:suv?.45:.291
      const post=sedan?-.365:suv?-.536:-.509
      const pillar=sedan?.897:suv?.725:.722
      const tail=sedan?-.969:suv?-.875:-.95
      joint(u=>[sill+u*((sedan?.983:suv?1.035:.986)-sill),post])
      joint(u=>[sill,tail*(1-u)+pillar*u])
      joint(u=>[sill+u*((sedan?.948:suv?1.056:.981)-sill),pillar+(sedan?.019:suv?.019:.015)*Math.sin(u*Math.PI)])
      if(sedan) {
        joint(u=>[.861+.156*u,-1.104])
        joint(u=>[.861-.17*u,-1.104-.133*u])
      }
      if(s>0){
        const x=sedan?-1.855:suv?-1.747:-1.707,y=sedan?.845:suv?.949:.779
        g.patch(40,1,(u,v)=>{
          const r=.077+.006*v
          return onDoor(s,y+r*Math.cos(u*Math.PI*2),x+r*Math.sin(u*Math.PI*2),.0035)
        },0x23272b,Finish.Matte,true,true)
      }
      // Twin brightwork skids, flush pull handles and side mirror split line.
      const skirt=suv?.363:sedan?.291:.244
      const sideX=sedan?.909:suv?.940:.891
      const start=suv?-.92:sedan?-.955:-.966
      const end=sedan?1.07:suv?.932:.821
      g.patch(32,4,(u,v)=>[s*(sideX-.014+.012*Math.sin(v*Math.PI)),skirt+.023*v,start+(end-start)*u],
        alloy,Finish.Chrome,s>0)
      for(const z of wheelCenters){
        g.axleY=axle;g.axleZ=z
        const ring=(radius:number,width:number,depth:number,h:number,color:number,f:Finish)=>{
          g.patch(64,4,(u,v)=>{
            const theta=2*Math.PI*u, r=radius-v*width
            return [s*(offset+depth+Math.sin(v*Math.PI)*h),axle+r*Math.cos(theta),z+r*Math.sin(theta)]
          },color,f,s<0,true)
        }
        ring(rim+.004,.012,-.003,.006,0xbbc3ca,Finish.Chrome)
        ring(axle*.898,.005,.002,.002,0x343538,Finish.Matte)
        ring(axle*.812,.005,.005,.001,0x303134,Finish.Matte)
        // Moulded, brand-free marks on the shoulder follow the rotating tyre.
        for(const theta of [.54,3.69]) {
          g.drape=([x,y,t])=>{
            const r=axle*.854+y
            const a=theta+t/(axle*.854)
            return [x,axle+r*Math.cos(a),z+r*Math.sin(a)]
          }
          g.text('side',s*(offset+.006),0,0,theta<1?'RADIAL':suv?'235 55 R18':sedan?'235 45 R18':'205 55 R16',
            theta<1?.127:.177,.017,0x37383a)
          g.drape=undefined
        }
        ring(.042,.009,.008,.005,satin,Finish.Chrome)
        g.disc(s*(offset+.016),axle,z,.033,0x30343a,Finish.Metal,24)
        g.disc(s*(offset+.017),axle,z,.018,0x878883,Finish.Chrome,20)
        if(!sedan)for(let k=0;k<5;k++){
          const a=2*Math.PI*(k+.5)/5,y=axle+.059*Math.cos(a),t=z+.059*Math.sin(a)
          g.disc(s*(offset+.005),y,t,.014,rubber,Finish.Matte,12)
          g.disc(s*(offset+.007),y,t,.009,alloy,Finish.Chrome,6)
        }
        g.axleY=g.axleZ=0
      }
      if(!sedan){
        const y=suv?1.019:.89
        for(const z of suv?[-.277,-1.225]:[-.228,-1.106]){
          const x=flank(y,z)
          g.round(s*x,y,z,.049,.042,.188,0x4b5154,Finish.Metal,.52,12)
          g.round(s*(x+.016),y+.005,z,.036,.027,.17,alloy,Finish.Chrome,.42,14)
        }
        const yy=suv?1.117:1.009
        g.patch(24,3,(u,v)=>{
          const z=suv?.42-u*2.25:.39-u*1.75
          return [s*((suv?.805:.761)+.009*Math.sin(v*Math.PI)),yy+.014*v-.021*z,z]
        },alloy,Finish.Chrome,s<0)
        const wy=suv?1.17:1.07,wz=suv?.717:.709
        g.rod([s*.039,wy+.015,wz],[s*.52,wy+.047,wz-.084],.009,rubber,Finish.Matte)
        g.rod([s*.128,wy-.007,wz+.024],[s*.31,wy+.042,wz-.044],.011,shadow,Finish.Enamel)
      }
    }
    // North American 12 x 6 inch plates with a polymer surround and folded edge.
    for(const s of [-1,1]){
      const y=sedan?(s>0?.459:.623):suv?(s>0?.492:.84):(s>0?.412:.70)
      const z=nose(0,y,s)
      if(s<0&&sedan)g.round(0,y,z+.012,.56,.185,.048,shadow,Finish.Enamel,.34,24)
      g.box(0,y,z,.331,.178,.058,shadow)
      g.box(0,y,z+.030*s,.315,.160,.009,satin,Finish.Metal)
      g.label(0,(u,v)=>[s*(u-.5)*.309,y+(v-.5)*.156,z+.036*s])
    }
    if(!sedan){
      // Inset horizontal vanes, polished leading edges and upright webs.
      const width=suv?.393:.34
      const bottom=suv?.626:.567
      const height=suv?.25:.16
      const point=(x:number,y:number,d:number):P=>[x,y,nose(x,y)+d]
      for(let k=0;k<8;k++){
        const y=bottom+(k+.5)/8*height
        g.patch(16,2,(u,v)=>point((2*u-1)*width,y+(v-.5)*.012,.004+.008*Math.sin(v*Math.PI)),
          k===7||k===0?alloy:0x424954,k===7||k===0?Finish.Chrome:Finish.Metal)
      }
      for(let k=0;k<15;k++) {
        const x=(k-7)*width/7
        g.patch(1,4,(u,v)=>point(x+.006*(u-.5),bottom+height*v,.004),0x2a3138)
      }
    }
  } else if(sedan) {
    const top=1.444
    // Double-skinned backlit taxi roof pod, rubber rails, end caps and print.
    for(const s of [-1,1]){
      g.round(.13*s,top-.007,-.35,.060,.062,.845,rubber,Finish.Matte,.37,16)
      g.rod([.13*s,top,-.72],[.09*s,top+.066,-.66],.019,satin,Finish.Metal)
      g.rod([.13*s,top,-.04],[.09*s,top+.066,-.09],.019,satin,Finish.Metal)
    }
    g.round(0,top+.055,-.361,.252,.066,.86,black,Finish.Matte,.27,24)
    g.round(0,top+.146,-.361,.222,.188,.844,0xfff0c8,Finish.Sign,.24,32)
    g.round(0,top+.239,-.361,.22,.024,.829,shadow,Finish.Enamel,.23,24)
    for(const s of [-1,1]){
      g.label(1,(u,v)=>[s*.114,top+.151+(v-.5)*.121,-.361-s*(u-.5)*.626])
      const badge=.26-s*.14
      g.drape=([x,y,z])=>onDoor(s,y,z,.007+Math.abs(x)-.92)
      g.disc(s*.92,.635,badge,.144,black,Finish.Matte,40)
      g.text('side',s*.928,.635,badge,'T',.152,.174,0xffb820)
      g.drape=undefined
      g.label(2,(u,v)=>onDoor(s,.64+(v-.5)*.087,badge+.282*s-s*(u-.5)*.245,.009),6,2)
      g.label(3,(u,v)=>onDoor(s,.618+(v-.5)*.059,-.695-s*(u-.5)*.488,.009),8,2)
    }
  } else if (suv) {
    lightbar(g,1.67,-.237,1.247)
    for(const s of [-1,1]){
      for(const [base,span,color] of [[.581,.216,0x165693],[.538,.024,0x122c50],[.821,.015,0x165693]]){
        g.patch(28,5,(u,v)=>onDoor(s,base+v*span,2.045*u-.998),color,Finish.Enamel,s>0)
      }
      g.label(4,(u,v)=>onDoor(s,.69+(v-.5)*.158,.35-s*(u-.5)*.861,.015),12,4)
      g.drape=([,y,z])=>onDoor(s,y,z,.014)
      g.text('side',s*.95,.694,-.641,'911',.325,.122,0xf2f2f2)
      g.drape=undefined
      g.round(s*.431,.648,2.346,.079,.549,.105,rubber,Finish.Matte,.37,12)
    }
    for(const y of [.49,.80])g.rod([-.454,y,2.382],[.454,y,2.382],.028,shadow,Finish.Metal,10)
  }
  return g.build()
}
