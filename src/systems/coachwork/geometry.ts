import { BufferAttribute, BufferGeometry, Color } from 'three'
import { fleet } from '../traffic/simulation'

export const models={sedan:'sedan',taxi:'sedan',compact:'compact',suv:'suv',patrol:'suv'} as const
export type CoachModel=keyof typeof models
export type Shell=typeof models[CoachModel]
const dimensions={
  sedan:{w:1.84,h:1.445,l:4.85},
  suv:{w:1.88,h:1.70,l:4.65},
  compact:{w:1.80,h:1.465,l:4.10},
}
const srgb=Float32Array.from({length:256},(_,i)=>new Color(i*0x010101).r)

/** Convert one inflated CAR2 shell to the traffic renderer's centered +Z frame.
 * The index planes hold stock surfaces, service fittings and finally glass.
 * Each axle keeps a circular tyre profile even when the body is stretched. */
export function decodeCoachwork(data:ArrayBuffer,model:CoachModel) {
  const header=new Uint32Array(data,0,6)
  const [magic,stride,common,service,glass,baseCount]=header
  if(magic!==0x32524143||!baseCount||stride>200000||baseCount>stride||
      data.byteLength!==24+stride*20+(common+service+glass)*4||
      common%3||service%3||glass%3)throw Error('Invalid coachwork mesh')
  const base=models[model]
  const count=model===base?baseCount:stride, scale=10000
  const size=fleet[model], source=dimensions[base]
  const sx=size.w/source.w, sy=size.h/source.h, sz=size.l/source.l
  const words=new Int16Array(data,24,8*stride), bytes=new Uint8Array(data,24+16*stride,4*stride)
  const positions=new Float32Array(3*count), normals=new Int16Array(3*count)
  const livery=new Float32Array(4*count), axle=new Float32Array(2*count)
  for(let i=0;i<count;i++){
    const f=bytes[3*stride+i], y=words[6*stride+i]/scale, z=words[7*stride+i]/scale
    const wheel=z!==0&&f!==16
    const px=words[i]/scale,py=words[stride+i]/scale,pz=words[2*stride+i]/scale
    const radial=wheel?size.tire/y:1
    const ay=wheel?size.tire-size.h*.5:y,az=wheel?sz*z:z
    positions[3*i]=px*sx
    positions[3*i+1]=wheel?ay+(py-y)*radial:py*sy-size.h*.5
    positions[3*i+2]=wheel?az+(pz-z)*radial:pz*sz
    for(let k=0;k<3;k++) {
      normals[3*i+k]=words[(3+k)*stride+i]
      livery[4*i+k]=srgb[bytes[k*stride+i]]
    }
    livery[4*i+3]=f
    axle[2*i]=ay
    axle[2*i+1]=az
  }
  const deltas=new Int32Array(data,24+stride*20)
  const extra=model===base?0:service
  const index=count>65535?new Uint32Array(common+extra+glass):new Uint16Array(common+extra+glass)
  let previous=0,slot=0
  for(let i=0;i<deltas.length;i++){
    previous+=deltas[i]
    if(i>=common+extra&&i<common+service)continue
    if(previous<0||previous>=count)throw Error('Invalid coachwork index')
    index[slot++]=previous
  }
  const geometry=new BufferGeometry()
  geometry.name='Coachwork '+model
  geometry.setAttribute('position',new BufferAttribute(positions,3))
  geometry.setAttribute('normal',new BufferAttribute(normals,3,true))
  geometry.setAttribute('livery',new BufferAttribute(livery,4))
  geometry.setAttribute('axle',new BufferAttribute(axle,2))
  geometry.setIndex(new BufferAttribute(index,1))
  geometry.computeBoundingSphere()
  return geometry
}
