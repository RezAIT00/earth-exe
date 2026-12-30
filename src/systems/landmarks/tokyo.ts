import type {XZ} from '../../core/types'
import {finish,steel,iron,lobby,slab,louver,roofDeck,at,lamp} from './model'
import type {Model,Finish} from './model'
import {chamfered,rectangle,turn} from './plan'
import {tochoCenters,petal,weave,cocoonRing} from './tokyo-site'

const stone=finish(0xb4b1ac,12,1.75,4.43),fleck=finish(0x928f8b,12,1.74,4.43)
const salt=finish(0xb8b7b1,0),pepper=finish(0x6c6d70,0),granite=finish(0x8c8b87,0)
const ink=finish(0x394750,10,1.05,4.44),turret=finish(0x53616e,2,1.35,4.43)
const joint=finish(0x4e555b,1),brass=finish(0xb7996c,1)
const cloud=finish(0xf2f4ef,1),spun=finish(0xd3d8d9,1)
const school=finish(0x476079,11,1.51,3.99),north=finish(0x7b9ebb,2,1.12,3.99)
const tau=2*Math.PI

function rotated(x:number,w:number,d:number,u=0,v=0){
  return rectangle(w,d,u,v).map(([a,b]):XZ=>{
    const [r,s]=turn(Math.PI/4,a,b)
    return [r+x,s]
  })
}

function raise(m:Model,p:XZ[],a:number,b:number,f:Finish,top:Finish=roofDeck){
  m.loft(p,p,a,b,f,top,slab)
}

function summit(m:Model,x:number){
  // The stepped cruciform plan gives way to an offset square set 45 degrees
  // to the office wings. Each corner is slit down the middle for glazing.
  const core=chamfered(28.25,28.25,3.54).map(([u,v]):XZ=>[u+x,v])
  raise(m,core,149,232,turret)
  for(const d of [-1,1]){
    for(const swap of [false,true]){
      const bay=(w:number,r:number,offset:number,lo:number,hi:number,f:Finish,q=0)=>{
        const u=offset*d
        if(swap)m.box(x+q,u,w,r,lo,hi,f,roofDeck)
        else m.box(x+u,q,r,w,lo,hi,f,roofDeck)
      }
      bay(21.5,5.8,17.03,152,175.5,stone)
      bay(13.86,3.78,21.01,154,175.5,fleck)
      bay(13.92,9.44,18.26,175.5,204.9,ink)
      for(const s of [-1,1]){
        bay(2.18,5.7,20.16,174.8,203.45,granite,s*6.09)
        bay(1.92,4.35,20.8,175.3,199.64,salt,s*4.32)
        bay(.8,2.85,22.1,175.3,202,pepper,s*2.78)
        if(m.high)m.detail(()=>{
          for(let k=0;k<6;k++)bay(1.94,.41,23.07,177+k*4.43,177.37+k*4.43,pepper,s*4.32)
        })
      }
      for(const y of [177.43,181.86,186.29,190.72,195.15,199.58])bay(7.24,.52,23,y,y+.42,steel)
      const p0=swap?[-7.15,d*23]:[d*23,-7.15],p1=swap?[7.15,d*23]:[d*23,7.15]
      for(const p of [p0,p1])m.beam([p[0]+x,203.45,p[1]],[x+(!swap?d*23:0),207,swap?d*23:0],.69,salt,.66)
    }
  }
  for(const u of [-1,1])for(const v of [-1,1]){
    // Wide corner stacks continue from the main walls into four granite
    // shoulders, with narrower strips facing the diagonal viewing galleries.
    m.box(x+u*11.44,v*11.36,10.27,10.45,152,206.89,u===v?stone:fleck,roofDeck)
    for(const s of [-1,1]){
      const q=rotated(x,5.26,5.26,u*(s<0?14.89:9.6),v*(s>0?14.89:9.6))
      raise(m,q,170,231.9,fleck)
    }
    const slot=rotated(x,3.66,3.66,u*12.04,v*12.04)
    raise(m,slot,203.65,234.4,ink)
  }
  for(const swap of [false,true])for(const sign of [-1,1]){
    const opening=(dist:number,size:number,w:number,l:number,h:number,f:Finish,offset=0)=>{
      const ring=swap?rotated(x,w,size,offset,dist*sign):rotated(x,size,w,dist*sign,offset)
      raise(m,ring,l,h,f)
    }
    opening(13.3,5.1,26.22,180,232.8,stone)
    opening(15.92,1.3,17.18,206.3,229.51,turret)
    for(let j=-4;j<=4;j++){
      opening(16.81,1.61,.87,206.23+Math.abs(j)*.76,229.82,j%2===0?salt:granite,2.04*j)
    }
    opening(16.52,2.52,19.77,229.61,232.38,louver)
    opening(16.89,1.74,20.84,232.35,234.52,granite)
    if(m.high)m.detail(()=>{
      for(const y of [209,213.43,217.86,222.29,226.72])
        opening(17.56,.32,18.67,y,y+.31,steel)
    })
  }
  const eaves=rotated(x,31.67,31.67)
  raise(m,eaves,232.42,235.4,stone)
  m.rim(eaves,235.76,.86,salt,.64)
  raise(m,rotated(x,21.9,21.9),235.4,237.97,louver)
  m.drum(x,0,8.78,237.96,239.12,steel,16,7.64,roofDeck)
  for(const dir of [-1,1]){
    m.drum(x+dir*6.5,.7,.34,239.08,242.52,iron,8,.17)
    m.drum(x+dir*6.5,.7,.24,242.46,243,lamp,8)
    if(m.high)for(let i=0;i<3;i++)m.drum(x+dir*4.8,-3.7+i*3,1.03,239.12,239.81,iron,10,1.01,louver)
  }
}

export function tocho(m:Model){
  m.box(0,0,96.6,32.87,0,154,stone,roofDeck)
  for(const x of tochoCenters){
    m.box(x,0,46.19,20.7,0,154,fleck,roofDeck)
    m.box(x,0,20.78,45.41,0,154,stone,roofDeck)
    for(const d of [-1,1])for(const swap of [false,true]){
      // Narrow granite piers, dark recesses and paired bookends follow
      // the repeated 3.2m module of the tower faces.
      const bay=(w:number,r:number,offset:number,lo:number,hi:number,f:Finish,q=0)=>{
        const cx=x+(swap?offset*d:q),cz=swap?q:offset*d
        m.box(cx,cz,swap?r:w,swap?w:r,lo,hi,f,roofDeck)
      }
      if(!swap||d*x>0){
        for(const s of [-1,1]){
          bay(2.02,1.28,22.72,0,175.64,pepper,s*8.98)
          bay(.75,1.64,22.74,5.2,175.9,salt,s*7.67)
          bay(1.91,1.12,22.7,9.7,174.85,granite,s*3.41)
          bay(.89,1.17,22.73,6.77,175.67,ink,s*2.2)
        }
        bay(2.88,1.26,22.72,0,175.67,turret)
        for(const y of [9.42,44.3,66.45,88.6,110.75,132.9,154.96]){
          bay(20.72,1.32,22.67,y,y+1.58,pepper)
          bay(20.88,1.52,22.86,y+1.47,y+2.19,salt)
        }
        if(m.high)m.detail(()=>{
          for(let j=0;j<36;j++){
            const y=12.96+j*4.43
            bay(15.61,.22,23.15,y,y+.49,j%3?granite:pepper)
            for(const s of [-1,1])bay(2.21,.16,23.37,y-1.45,y-.87,salt,s*8.96)
          }
        })
      }
    }
    summit(m,x)
  }
  for(const d of [-1,1]){
    m.box(0,d*16.34,40.74,.99,0,152.14,turret,roofDeck)
    m.box(0,d*16.98,41.63,.58,0,8.84,lobby,slab)
    for(let j=-6;j<=6;j++){
      const x=3.075*j
      m.box(x,d*17.16,j%3?1.05:1.59,1.19,8.75,153.76,j%3?salt:granite,roofDeck)
      if(j%2===0)m.box(x,d*18.48,1.52,3.62,0,9.31,pepper,slab)
    }
    for(let j=0;j<33;j++){
      const y=8.87+4.43*j
      m.box(0,d*16.85,41.21,1.19,y,y+(j%5===0?2.24:1.2),j%5===0?pepper:granite,salt)
    }
    m.box(0,d*20.47,41.27,8.8,8.64,9.16,joint,roofDeck)
    m.box(0,d*24.88,41.63,.18,8.79,9.63,brass)
    m.box(0,d*15.95,41.34,2.33,151.97,154,louver,slab)
    m.box(0,d*17.36,42.93,.62,153.28,154.37,salt)
    m.box(0,d*8.12,20.36,7.91,154,155.64,iron,louver)
  }
}

export function cocoon(m:Model){
  const n=m.high?48:24
  const h=203.65
  m.drum(0,0,10.69,0,196,iron,12,10.07,slab)
  const levelCount=m.high?34:21
  for(let i=0;i<levelCount;i++){
    const y=h*i/levelCount,t=h*(i+1)/levelCount
    const p=cocoonRing(y,n),q=cocoonRing(t,n)
    m.loft(p,q,y,t,i<1?lobby:school,i===levelCount-1?roofDeck:null)
  }
  for(let k=0;k<3;k++){
    const theta=(k+.25)*tau/3
    const pt=(u:number,y:number,r=.39)=>at(petal(theta+weave(y)*u,y,r),y)
    const interval=205/51,cols=m.high?8:7
    for(const d of [-1,1]){
      // Lattice members stop cleanly around the tall glazed lens in each
      // corner. The rows alternate their offset, weaving over each other.
      for(let i=-1;i<51;i++){
        const y0=Math.max(0,i*interval),y1=Math.min(h-.24,(i+1)*interval)
        if(y1<=y0)continue
        for(let j=0;j<cols*2+1;j++){
          if((j+i)%2!==0)continue
          const x=(j/cols-1),end=x+d/cols
          if(Math.abs(end)>1.0001)continue
          const y=(y0+y1)/2,l=d>0?.62:.41
          const mid=pt((x+end)*.5,y,l)
          const p=pt(x,y0,l),q=pt(end,y1,l)
          const w=(j%4===0?.45:.365)*(1-.21*(y/h)**6)
          if(m.high){
            m.strut(p,mid,w,d>0?cloud:spun,.27)
            m.strut(mid,q,w,d>0?cloud:spun,.27)
          }else m.strut(p,q,w+.055,d>0?cloud:spun,.28)
          if(m.high&&(j+2*i)%5===0)m.detail(()=>m.drum(p[0],p[2],.27,y0,y0+.41,steel,6,.24))
        }
        m.strut(pt(d,y0),pt(d,y1),.55,cloud,.42)
      }
      if(m.high)m.detail(()=>{
        for(let row=1;row<24;row++){
          const y=row*8.05
          for(let j=0;j<4;j++){
            const u0=d*(j*.5-1),u1=d*((j+1)*.5-1)
            m.strut(pt(u0,y,.43),pt(u1,y+4,.43),.19,spun,.17)
          }
        }
      })
    }
    const glass=(u:number,y:number)=>petal(theta+Math.PI/3+(Math.PI/3-weave(y))*u,y,.21)
    for(let i=0;i<42;i++){
      const y=13.65+i*4.06,y1=y+4.06
      const a=Array.from({length:7},(_,j)=>glass(j/3-1,y))
      const b=Array.from({length:7},(_,j)=>glass(j/3-1,y1))
      for(let j=0;j<6;j++){
        // Separate triangles preserve the true normal as the curved edge
        // of the lens widens and then closes behind the rooftop truss.
        const p=at(a[j],y),q=at(b[j],y1),r=at(b[j+1],y1),s=at(a[j+1],y)
        const u=j*2.54
        m.face([p,q,r],north,[u,u,u+2.54])
        m.face([p,r,s],north,[u,u+2.54,u+2.54])
        if(i%3===0)m.strut(p,s,.33,spun,.53)
      }
    }
  }
  m.rim(cocoonRing(h-.32,n),h-.32,.64,spun,.58)
  m.rim(cocoonRing(6.95,n),6.95,1.13,steel,.96)
  m.drum(0,0,9.64,h-.86,h,louver,18,9.41,louver)
}
