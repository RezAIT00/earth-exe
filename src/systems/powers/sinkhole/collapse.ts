import { Color, DynamicDrawUsage, Euler, InstancedMesh, Matrix4, Sphere, Vector3,
  type BufferGeometry, type Material, type Texture } from 'three'
import type { Disaster, Frame } from '../../../core/types'
import { rng, saturate } from '../../../core/math'
import { bed, fractionAt, releaseAt } from './pulse'
import { dust } from './dust'

const tau=2*Math.PI
const gravity=9.81

function prepare(d:Disaster,large:number,count:number){
  const random=rng(d.seed^0x4547fd),R=d.radius
  const origin=random()*tau
  return Array.from({length:count},(_,i)=>{
    const chip=i>=large,block=chip&&i%7===0,noise=random()
    const a=origin+i*2.399963+.37*(random()-.5)
    const q=Math.sqrt(.003+.95*random())
    const width=R*(block?.014+random()*.021:chip?.0015+random()**2*.016:(.019+.04*random())*Math.sqrt(212/large))
    const length=width*(.55+random()*.84)
    const thick=chip?width*(.42+random()):.28+.21*width*random()
    // A plate hinges on its outer support while the cut travels under it.
    // Some stay hanging across a pause between successive slips. Denser
    // clasts break loose from the exposed beds farther down the wall.
    const born=releaseAt(Math.max(.016,chip?q:q-width*.71/R))
    const hang=chip?0:releaseAt(Math.min(.997,q+.18*width/R))-born
    const angle=chip?0:.13+.28*noise
    const speed=chip?random()*3.3:1.5+random()*3
    const start=R*q,velocity=Math.min(start*.19,1+random()*(chip?5:3.35))
    const height=chip?-R*q*(.03+.32*random()):.11-thick*.47
    const sag=width*.65*Math.sin(angle)
    // Solve once against the descending floor. This also keeps the impact
    // dust and contact patch at the same point when a replay skips frames.
    let lo=0,hi=4
    for(let k=0;k<13;k++){
      const t=(lo+hi)*.5,reach=start-velocity*t
      const floor=bed(R*fractionAt(born+hang+t),reach)
      if(height-sag-speed*t-gravity*t*t*.5>floor+thick*.27)lo=t
      else hi=t
    }
    const spin=(random()-.5)*(chip?6:1.3)
    const tumble=(.49+random()*.95)*(chip?3:1)
    const color=new Color(chip?[0x855231,0x997456,0xc6aa8b][i%3]:
      [0xb9b6b4,0x8c8988,0xd6cfc4,0xada396,0x787579][i%5]).multiplyScalar(.54+random()*.61)
    return {a,ux:Math.cos(a),uz:Math.sin(a),width,length,thick,born,noise,spin,tumble,chip,color,
      start,velocity,flight:hi,height,speed,hang,angle,sag}
  }).sort((a,b)=>a.born-b.born)
}

// All moving rock shares one instance buffer. Every transform is a
// function of simulated age, including the small rebound and final topple.
export function collapse(geometry:BufferGeometry,material:Material,clouds:Texture,low:boolean){
  const large=low?96:212,count=large+(low?139:468)
  const mesh=new InstancedMesh(geometry,material,count)
  mesh.name='Sinkhole | pavement in free fall'
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.boundingSphere=new Sphere(new Vector3(),180)
  mesh.raycast=()=>{}
  mesh.receiveShadow=true
  const haze=dust(clouds,large*3)
  const m=new Matrix4(),angles=new Euler(0,0,0,'YXZ'),scale=new Vector3()
  let pieces:ReturnType<typeof prepare>=[]
  return {
    mesh,haze,
    reset(d:Disaster){
      pieces=prepare(d,large,count)
      mesh.count=0
      for(let i=0;i<count;i++)mesh.setColorAt(i,pieces[i].color)
      mesh.instanceColor!.needsUpdate=true
    },
    move(d:Disaster,radius:number,frame:Frame){
      const {age,radius:R}=d
      const quiet=frame.reducedMotion
      const fade=saturate((d.duration-age)*1.7)*(quiet?.46:1)
      let n=0
      for(const b of pieces){
        const t=age-b.born
        if(t<0)break
        const hinged=b.hang ? saturate(t/b.hang)**2 : 1
        const falling=Math.max(0,t-b.hang)
        const dt=Math.min(falling,b.flight),after=falling-dt,land=saturate(after/.36)
        const ease=land*(2-land)
        const distance=b.start-b.velocity*(dt+.21*ease)
        const x=distance*b.ux,z=distance*b.uz
        const floor=bed(radius,Math.min(radius,distance))
        const y0=b.height-b.sag*hinged-b.speed*dt-gravity*dt*dt*.5
        const y=after>0 ? floor+b.thick*.27+(quiet?0:.19*Math.sin(Math.PI*land)) : y0
        // Rotate around the tangent. Finish on a broad side, following
        // the slope of the apron instead of balancing on a corner.
        const speed=quiet?.38:1
        const tilt=b.angle*hinged+dt*b.tumble*speed
        const slope=distance<radius*.25?0:distance<radius*.55?.08:distance<radius*.8?.28:.38
        const finalTilt=Math.round(tilt/Math.PI)*Math.PI+Math.atan(slope)+.44*(b.noise-.5)
        angles.set(b.spin*dt*speed*(1-ease),-b.a+.84*(b.noise-.5)+b.spin*dt*.23,
          tilt+(finalTilt-tilt)*ease)
        m.makeRotationFromEuler(angles)
        m.scale(scale.set(b.width,b.thick,b.length))
        m.setPosition(x,y,z)
        mesh.setMatrixAt(n++,m)
        if(b.chip)continue
        if(y-floor<b.width)
          haze.put(x,floor+.052,z,b.width*1.54,b.length*1.61,-b.a,.67*saturate(1-(y-floor)/b.width),-1-slope)
        if(!fade)continue
        // Torn soil rolls off the face. A second, heavier plume spreads
        // along the bed when the slab strikes it.
        const u=t/(1.07+1.86*b.noise)
        if(u<1){
          const stretch=Math.sin(2.9*t+b.a)*u*1.4,roll=3*b.noise+(quiet?0:.32*t)
          const drift=t*(quiet?.06:.34),r=b.start-t*(1.9+3.1*b.noise)
          const size=(.44+Math.sqrt(u)*2.64)*b.width
          haze.put(b.ux*r-b.uz*stretch+frame.wind.x*drift,
            .13+(b.noise-.41)*t*5.8-.86*t*t,b.uz*r+b.ux*stretch+frame.wind.y*drift,
            size,size*.77,roll,fade*.54*saturate(t*6)*(1-u*u),Math.floor(b.noise*6)*8+u*6.98)
        }
        if(after>0&&after<1.47){
          const v=after/1.47,w=b.width*(1.05+2.1*Math.sqrt(v))
          haze.put(x,floor+.46*w,z,w,.63*w,b.noise-.5,
            fade*.38*saturate(after*8)*(1-v*v),Math.floor(b.noise*6)*8+v*6.92)
        }
      }
      mesh.count=n
      mesh.visible=n>0
      if(n){
        mesh.instanceMatrix.clearUpdateRanges()
        mesh.instanceMatrix.addUpdateRange(0,n*16)
        mesh.instanceMatrix.needsUpdate=true
      }
      haze.finish()
    },
    dispose(){mesh.dispose();haze.dispose()},
  }
}
