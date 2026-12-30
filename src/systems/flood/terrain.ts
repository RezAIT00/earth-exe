import type { City, Context, XZ } from '../../core/types'
import { clamp } from '../../core/math'

export const GRADE = .12
export const TILE = 16
export const SEA = 1, STREET = 2, RUBBLE = 4

// One ghost cell around the domain drains into the adjacent district. The
// origin is a cell corner, so sampling uses x + .5 throughout the solver.
export class Terrain {
  readonly n:number
  readonly origin:number
  readonly spacing:number
  readonly bed:Float32Array
  readonly land:Uint8Array
  readonly solid:Uint16Array
  readonly roof:Uint8Array
  private readonly standing:Uint8Array
  private readonly cuts:number[]=[]
  constructor(private city:City,low:boolean) {
    this.spacing=Math.max(low ? 9.5 : 5.5,city.map.radius/(low ? 184 : 312))
    this.n=Math.ceil(2*city.map.radius/(this.spacing*TILE))*TILE+2
    const {n,spacing}=this
    this.origin=-n*spacing*.5
    this.bed=new Float32Array(n*n).fill(GRADE)
    this.land=new Uint8Array(n*n)
    this.solid=new Uint16Array(n*n)
    this.roof=new Uint8Array(n*n)
    this.standing=new Uint8Array(city.buildings.length)
    for (const area of city.map.areas) if (area.kind==='water') {
      this.scan(area.outline,i=>this.land[i]=SEA)
      for (const hole of area.holes??[]) this.scan(hole,i=>this.land[i]=0)
    }
    for (let i=0;i<n;i++) {
      this.land[i]=this.land[n*(n-1)+i]=SEA
      this.land[i*n]=this.land[i*n+n-1]=SEA
    }
    for (const r of city.map.roads) if (!r.bridge) {
      const width=Math.max(.53*spacing,.5*r.width)
      for (let j=1;j<r.path.length;j++) {
        const [x,z]=r.path[j-1], [u,v]=r.path[j]
        const dx=u-x,dz=v-z,scale=1/Math.max(.001,dx*dx+dz*dz)
        const left=Math.max(1,this.cell(Math.min(x,u)-width))
        const right=Math.min(n-2,this.cell(Math.max(x,u)+width))
        const end=Math.min(n-2,this.cell(Math.max(z,v)+width))
        for (let b=Math.max(1,this.cell(Math.min(z,v)-width));b<=end;b++) {
          const rz=this.center(b)-z
          for (let a=left;a<=right;a++) {
            const rx=this.center(a)-x, t=clamp((rx*dx+rz*dz)*scale,0,1)
            if ((rx-dx*t)**2+(rz-dz*t)**2<=width*width) this.land[b*n+a]|=STREET
          }
        }
      }
    }
    this.refreshWalls()
  }

  cell(x:number) {return Math.floor((x-this.origin)/this.spacing)}
  center(i:number) {return this.origin+(i+.5)*this.spacing}

  // Scan the surveyed polygons, including concave bays. No bounding-box
  // proxies: rotated blocks expose their real alleys and upstream corners.
  private scan(loop:XZ[],visit:(i:number)=>void) {
    let start=this.n,end=0
    const {cuts,n,spacing,origin}=this
    for (const p of loop) {
      const row=Math.ceil((p[1]-origin)/spacing-.5)
      start=Math.min(start,row)
      end=Math.max(end,row)
    }
    for (let row=Math.max(1,start);row<Math.min(n-1,end);row++) {
      const z=this.center(row)
      cuts.length=0
      for (let a=0,b=loop.length-1;a<loop.length;b=a++) {
        const p=loop[a],q=loop[b]
        if ((p[1]>z)===(q[1]>z)) continue
        const x=p[0]+(q[0]-p[0])*((z-p[1])/(q[1]-p[1]))
        cuts.push(clamp(Math.ceil((x-origin)/spacing-.5),1,n-1))
      }
      if (cuts.length>2) cuts.sort((a,b)=>a-b)
      else if (cuts[0]>cuts[1]) cuts.reverse()
      for (let k=1;k<cuts.length;k+=2) {
        for (let i=cuts[k-1];i<cuts[k];i++) visit(row*n+i)
      }
    }
  }

  // Break events are budgeted by fracture. Poll the actual foundation state.
  // Reference counts keep overlapping building footprints watertight.
  refreshWalls() {
    const {land,solid,standing,roof}=this
    let changed=false
    for (const b of this.city.buildings) {
      if ((b.minHeight??0)>1.5) continue
      const up=+(!b.collapsed && b.sections[0].phase==='intact')
      if (standing[b.id]===up) continue
      standing[b.id]=up
      changed=true
      this.scan(b.outline,i=>{
        if (up) {
          solid[i]++
          roof[i]=Math.max(roof[i],Math.min(255,b.height))
          land[i]&=~RUBBLE
        } else {
          if (!--solid[i]) roof[i]=0
          land[i]|=RUBBLE
        }
      })
    }
    return changed
  }

  // A growing vent or moving cliff only changes its own cells. Sample the
  // composed surface to keep overlapping vents and older craters intact.
  refreshArea(damage:Context['groundDamage'],x:number,z:number,radius:number){
    const left=Math.max(1,this.cell(x-radius)),right=Math.min(this.n-2,this.cell(x+radius))
    const top=Math.max(1,this.cell(z-radius)),bottom=Math.min(this.n-2,this.cell(z+radius))
    for(let j=top;j<=bottom;j++){
      const wz=this.center(j)
      for(let i=left;i<=right;i++)this.bed[j*this.n+i]=damage?.(this.center(i),wz)??GRADE
    }
  }

  // The impact system can reuse an old crater slot. Re-read the full bed
  // after a meteor so both the retired and the newly excavated site update.
  refreshBed(damage:Context['groundDamage']) {
    const {n,bed}=this
    bed.fill(GRADE)
    if (!damage) return
    for (let z=1;z<n-1;z++) {
      const y=this.center(z)
      for (let x=1;x<n-1;x++) bed[z*n+x]=damage(this.center(x),y)??GRADE
    }
  }
}
