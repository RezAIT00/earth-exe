import * as T from 'three'
import { clamp, rng, saturate } from '../../core/math'
import type { Context } from '../../core/types'
import { Drop, smooth, type Main } from './flow'

// A single seamless texture holds two flow fields, a grain channel and
// separated glints at different scales. Filtering preserves distant spray.
export function turbulence() {
  const size = 128, nn = size*size, random = rng(193114)
  const data = new Uint8Array(4*nn), noise = new Float32Array(nn)
  const sample = (x:number,y:number) => (x&(size-1))+size*(y&(size-1))
  for (let i=0; i<nn; i++) noise[i]=random()
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    let a=0, b=0
    for (let s=1; s<=16; s*=2) {
      const u=x/s, v=y/s, ix=u|0, iy=v|0
      const tx=u-ix, ty=v-iy, wrap=size/s-1
      const nextX=(ix+1)&wrap, nextY=(iy+1)&wrap
      const p=noise[sample(ix,iy)]*(1-tx)+noise[sample(nextX,iy)]*tx
      const q=noise[sample(ix,nextY)]*(1-tx)+noise[sample(nextX,nextY)]*tx
      const value=p+(q-p)*ty-.5
      a+=value*Math.sqrt(s)*.16
      b+=value*(s===4 ? .58 : s<4 ? .41 : -.24)
    }
    const i=sample(x,y)*4
    data[i]=255*saturate(.5+a)
    data[i+1]=255*saturate(.5+b)
    data[i+2]=random()*255
  }
  for(let i=0; i<520; i++) {
    const u=random()*size, v=random()*size, r=.53+random()**3*1.83
    for(let y=Math.floor(v-r); y<=v+r; y++) for(let x=Math.floor(u-r); x<=u+r; x++) {
      const k=sample(x,y)*4+3
      data[k]=Math.max(data[k],255*(1-((x-u)**2+(y-v)**2)/(r*r)))
    }
  }
  const tex=new T.DataTexture(data,size,size)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.generateMipmaps=true
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

// Fractured standpipe left flush with the curb. Rolled iron flange, gasket,
// dark bore, chipped enamel and sheared hex bolts share one instanced mesh.
export function stump(low: boolean) {
  const p:number[]=[], n:number[]=[], colors:number[]=[], index:number[]=[]
  const color=new T.Color()
  const random=rng(16308)
  function ring(x:number,z:number,steps:number,profile:number[][]) {
    for (let j=1; j<profile.length; j++) {
      const [r0,y0]=profile[j-1], [r1,y1,tint]=profile[j]
      const length=Math.hypot(r0-r1,y1-y0)
      for (let i=0; i<steps; i++) {
        const k=p.length/3
        const wear=steps>10 && y0>.064 && y1>.09 && random()>.77
        color.setHex(wear ? 0x8e4f2c : tint).multiplyScalar(.82+random()*.31)
        for (let side=0; side<2; side++) {
          const a=(i+side)*Math.PI*2/steps, dx=Math.cos(a), dz=Math.sin(a)
          const b=(steps===6 ? i+.5 : i+side)*Math.PI*2/steps
          p.push(x+r0*dx,y0,z+r0*dz, x+r1*dx,y1,z+r1*dz)
          for(let l=0;l<2;l++) {
            n.push(Math.cos(b)*(y1-y0)/length,(r0-r1)/length,Math.sin(b)*(y1-y0)/length)
            colors.push(color.r,color.g,color.b)
          }
        }
        index.push(k,k+1,k+2,k+1,k+3,k+2)
      }
    }
  }
  ring(0,0,low?16:32,[
    [.191,-.049],[.191,.031,0x242321],[.185,.043,0x5c574f],[.18,.063,0x383531],
    [.176,.069,0x857e70],[.127,.069,0x403f3c],[.118,.08,0x322d29],[.115,.105,0x893a27],
    [.109,.11,0x908579],[.09,.108,0x716b5c],[.087,.096,0x3f3e3a],[.086,.019,0x141716],[0,.015,0x080a09],
  ])
  for (let i=0; i<8; i++) {
    const a=i*Math.PI*.25
    const top=.082+random()*.007
    ring(.15*Math.cos(a),.15*Math.sin(a),6,[[.013,.068],[.013,top,0x504b43],[.011,top+.003,0x9e9078],[0,top+.003,0x807769]])
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(n,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(index)
  return g
}

// Rows two and three meet at the vertical face of the curb. The wet patch
// follows both surfaces without a sloping polygon hovering above the road.
export class Film {
  readonly geometry = new T.BufferGeometry()
  readonly buffer: T.InterleavedBuffer
  readonly cols: number
  readonly rows: number
  readonly indices: number
  private readonly drop = new Drop()
  count = 0
  constructor(limit:number, low:boolean) {
    const w=this.cols=low?9:15, h=this.rows=low?8:12
    const g=this.geometry, data=new Float32Array(limit*w*h*11)
    this.buffer=new T.InterleavedBuffer(data,11).setUsage(T.DynamicDrawUsage)
    g.setAttribute('position',new T.InterleavedBufferAttribute(this.buffer,3,0))
    g.setAttribute('runoff',new T.InterleavedBufferAttribute(this.buffer,4,3))
    g.setAttribute('contact',new T.InterleavedBufferAttribute(this.buffer,4,7))
    const idx:number[]=[]
    for (let k=0; k<limit; k++) for(let y=0; y<h-1; y++) for(let x=0; x<w-1; x++) {
      const j=k*w*h+y*w+x
      idx.push(j,j+w,j+1,j+1,j+w,j+w+1)
    }
    g.setIndex(idx)
    this.indices=idx.length/limit
    this.upload()
  }
  add(ctx:Context, main:Main, age:number, strength:number) {
    const {cos,sin,site,curb,width}=main
    const {cols,rows,drop}=this
    const data=this.buffer.array
    let i=this.count++*cols*rows*11
    // The wet zone stays near the peak reach of the rain, even after the
    // incoming stream has weakened and its landing point draws back.
    const head=main.speed(clamp(age-2,0,.15*main.lifetime))
    const t=.175*head
    drop.fly(t,head*(main.pitch*sin+main.skew*cos),head,
      head*(main.pitch*cos-main.skew*sin),.19,ctx.frame.wind)
    const hitX=clamp(drop.x*cos-drop.z*sin,-4.2,4.2)
    const hitZ=clamp(drop.x*sin+drop.z*cos,0,Math.min(width,7.2))
    const margin=clamp(.8+width*.18,1.8,3.6)
    for (let j=0; j<rows; j++) {
      const road=j>=3
      const v=j<2 ? j===0 ? curb-margin : 0 : j===2 ? curb :
        curb+Math.min(10,width)*((j-3)/(rows-4))**1.4
      const edge=j===0 || j===rows-1
      for (let k=0; k<cols; k++) {
        const u=14*(k/(cols-1)-.5), x=site.x+u*cos+v*sin, z=site.z-u*sin+v*cos
        const y=ctx.groundDamage?.(x,z) ?? (road ? .025 : .16)
        // Allow the actual flood surface to take over any submerged bank.
        const cover=edge || !k || k===cols-1 ? 0 :
          strength*(1-smooth((ctx.waterHeight(x,z)-y)/.06))
        data[i++]=x; data[i++]=y+.006; data[i++]=z
        data[i++]=u; data[i++]=v; data[i++]=v-curb; data[i++]=cover
        data[i++]=hitX; data[i++]=hitZ; data[i++]=main.seed; data[i++]=age
      }
    }
  }
  upload() {
    this.geometry.setDrawRange(0,this.count*this.indices)
    if (!this.count) return
    this.buffer.clearUpdateRanges()
    this.buffer.addUpdateRange(0,11*this.count*this.cols*this.rows)
    this.buffer.needsUpdate=true
  }
}
