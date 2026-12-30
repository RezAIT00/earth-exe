import { DataTexture, LinearFilter, Vector2 } from 'three'
import type { Building, City, SimEvent } from '../../core/types'

// A 144 m or 720 m window centred on the camera. R is footprint height, G is material
// family, B varies between buildings and A is distance to the nearest structure.
// The same texture provides contact shadows and parallax in pools of rainwater.
const n = 240
const direct = 3, diagonal = 4
function height(b: Building) {
  if (b.collapsed) return 0
  if (b.integrity === 1 || !b.sections.length) return b.height
  for (let i=b.sections.length-1;i>=0;i--) if (b.sections[i].phase === 'intact') return b.sections[i].y1
  return 0
}

export class Frontage {
  readonly center = new Vector2(1e5,1e5)
  readonly pixels = new Uint8Array(n*n*4)
  readonly texture = new DataTexture(this.pixels,n,n)
  private cuts: number[] = []
  private dirty = false
  private lastChange = 0

  constructor(readonly scale=1) {
    this.texture.name=scale===1?'Ground / nearby façades':'Ground / tower and shop light'
    this.texture.minFilter=this.texture.magFilter=LinearFilter
    this.texture.needsUpdate=true
  }

  event(e:SimEvent) {
    if (e.kind==='ui' && e.action==='reset') {
      this.center.set(1e5,1e5)
      this.lastChange=0
    } else if (e.kind==='break' || e.kind==='settle') {
      if (Math.abs(e.x-this.center.x)<100*this.scale && Math.abs(e.z-this.center.y)<100*this.scale) this.dirty=true
    }
  }

  update(city:City, x:number, z:number, time:number) {
    const pitch=.6*this.scale, span=n*pitch, step=12*this.scale
    const moved = Math.abs(x-this.center.x)>step*1.5 || Math.abs(z-this.center.y)>step*1.5
    if (!moved && (!this.dirty || time-this.lastChange<.32)) return
    this.center.set(Math.round(x/step)*step, Math.round(z/step)*step)
    this.lastChange=time
    this.dirty=false
    const pixels = this.pixels
    const x0=this.center.x-span/2, z0=this.center.y-span/2
    pixels.fill(0)
    for(let i=3;i<pixels.length;i+=4) pixels[i]=255
    for (const b of city.nearby(this.center.x,this.center.y,span*.5)) {
      const top=Math.min(255,Math.round(height(b)))
      if (!top || (b.minHeight??0)>6) continue
      // A wide elevated canopy need not occlude or light its entire footprint.
      const shafts=b.sections[0]?.members
      const ring=shafts?.length===1?shafts[0]:b.outline
      let low=n, high=-1
      for (const p of ring) {
        const v=Math.ceil((p[1]-z0)/pitch-.5)
        if(v<low)low=v
        if(v>high)high=v
      }
      const cuts=this.cuts
      high=Math.min(n,high)
      for(let j=Math.max(0,low);j<high;j++){
        cuts.length=0
        const row=z0+(j+.5)*pitch
        for(let k=0,l=ring.length-1;k<ring.length;l=k++){
          const a=ring[k], c=ring[l]
          if ((a[1]>row)===(c[1]>row)) continue
          const v=a[0]+(row-a[1])*(c[0]-a[0])/(c[1]-a[1])
          cuts.push(Math.max(0,Math.min(n,Math.ceil((v-x0)/pitch-.5))))
        }
        cuts.sort((a,b)=>a-b)
        for(let k=1;k<cuts.length;k+=2) for(let i=cuts[k-1];i<cuts[k];i++){
          const a=4*(j*n+i)
          if (pixels[a]>=top) continue
          pixels[a]=top
          pixels[a+1]=b.style*40
          const tint=(b.seed>>>12)&255
          // The large field also represents commercial spill onto the apron.
          // Retain the unmodified seed for local wet-street reflections.
          pixels[a+2]=this.scale===1?tint:b.kind==='commercial'||b.landmark?199+(tint>>3):tint>>1
          pixels[a+3]=0
        }
      }
    }
    // Two chamfer sweeps propagate the facade identity as well as a conservative
    // step length. A unit is a third of a cell. Do not wrap between rows.
    function take(a:number,b:number,cost:number) {
      const d=pixels[b+3]+cost
      if(d>=pixels[a+3])return
      pixels[a]=pixels[b]
      pixels[a+1]=pixels[b+1]
      pixels[a+2]=pixels[b+2]
      pixels[a+3]=d
    }
    const stride=4*n
    for(let j=0,a=0;j<n;j++) for(let i=0;i<n;i++,a+=4){
      if(i)take(a,a-4,direct)
      if(j){
        take(a,a-stride,direct)
        if(i)take(a,a-stride-4,diagonal)
        if(i<n-1)take(a,a-stride+4,diagonal)
      }
    }
    for(let j=n-1,a=pixels.length-4;j>=0;j--) for(let i=n-1;i>=0;i--,a-=4){
      if(i<n-1)take(a,a+4,direct)
      if(j<n-1){
        take(a,a+stride,direct)
        if(i)take(a,a+stride-4,diagonal)
        if(i<n-1)take(a,a+stride+4,diagonal)
      }
    }
    this.texture.needsUpdate=true
  }
}
