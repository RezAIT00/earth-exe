import { lerp, saturate } from '../../../core/math'

// Everything below is in multiples of the strike radius. This single
// triangulation is immutable and shared by the foot probe and all renderers.
export const sectors=208, rings=96, step=.01125, floor=-.005
const delta=2*Math.PI/sectors, sinDelta=Math.sin(delta)
export const spread=(seed:number)=>.90+.155*((seed>>>9)&255)/255
export const strikeAngle=(seed:number)=>(Math.imul(seed,0x9e3779b1)>>>0)*(Math.PI/2147483648)
function ramp(a:number,b:number,x:number) {
  const t=saturate((x-a)/(b-a))
  return t*t*(3-2*t)
}

// Two overflows fork into the gaps between the five principal channels.
// Centreline and travel time are also used to schedule the ground strikes.
const bearings=[.13,1.56,2.46,3.94,5.32]
const widths=[.033,.021,.027,.038,.025]
export function course(index:number,r:number) {
  const fork=index>=5, i=fork ? (index===5?0:3) : index
  const bend=1.31*i
  const turn=.147*Math.sin(8*r+bend)+.063*Math.sin(19*r-1.7*bend)+.021*Math.sin(39*r+bend)
  const angle=bearings[i]+turn+(fork ? .51*ramp(.24,.72,r) : 0)
  const width=widths[i]*(.81+.17*Math.sin(r*34+bend)+.25*Math.sin(r*13-bend))
  const w=(fork ? .68 : 1)*Math.max(.014+.007*ramp(.3,.85,r),width)*(.59+.61*ramp(.1,.61,r))
  const first=(292+15*i+750*(r-.34))/60
  const second=(834+13*i+65*(r-.50)/.19)/60
  return { x:r*Math.cos(angle),z:r*Math.sin(angle),w,first,second,
    end:fork ? .67+.037*i : 1+.033*Math.sin(5*i), fork }
}

// A low lake inside a split lip. Angular buttresses run into overlapping
// terraces at the foot. Ridge heights collapse in the spillways, so the
// flowing surface is continuous all the way out into the street.
function vertex(x:number,z:number,r:number,a:number,paths:ReturnType<typeof course>[]) {
  let span=100, stream=paths[0]
  for(const path of paths) {
    if(path.fork && r<.25) continue
    const dx=x-path.x, dz=z-path.z
    const d=(dx*dx+dz*dz)/(path.w*path.w)
    if(d<span) { span=d; stream=path }
  }
  const lateral=Math.sqrt(span)
  const end=ramp(stream.end-.024,stream.end+.05,r)
  const bank=lateral+end*2.8
  const shoulder=ramp(.62,2.08,bank)
  const arch=Math.sin(x*24+z*13)*Math.cos(z*32-7*x)
  const slab=Math.sin(49*x-27*z+arch*1.8)*Math.sin(52*z+19*x)
  const chip=Math.cos(x*166-z*83)*Math.sin(z*131+x*45+slab*3)
  const ridge=Math.sin(8*a+3*r)+.63*Math.cos(15*a-7*r)+.42*Math.cos(28*a+arch*2)
  const toe=.58+.074*Math.sin(3*a-.6)+.041*Math.cos(5*a+1.4)+.042*ridge+.014*slab
  const rim=.113+.018*Math.sin(4*a+1.2)+.009*ridge
  const crater=ramp(rim-.05,rim+.014,r)
  const lake=.338+.002*arch
  const peak=.42+.046*Math.sin(3*a+.68)+.038*Math.sin(7*a+2.3)+.025*ridge
  const fall=saturate((toe-r)/(toe-rim))
  const ledge=r+.015*arch+.028*Math.sin(a*3)+.008*ridge
  const bedding=.013*Math.tanh(3*Math.sin(85*ledge))+.006*Math.sin(156*ledge)
  const rough=.023*arch+.018*slab+.011*chip+bedding
  const flank=peak*fall**1.33+rough*ramp(.0,.3,fall)-.009
  const rock=lerp(lake,Math.max(floor,flank),crater)
  const trough=.007+.331*(1-ramp(.088,.565,r))**1.55+.0018*slab
  // A thin skirt of cooled basalt builds up at the edges of the flow.
  const margin=lerp(.002+.0011*chip,rock,ramp(1.71,2.83,bank))
  const height=Math.max(margin,lerp(trough,rock,shoulder))
  const start=.13+2.25*r+.052*(arch+.54*slab)
  const apron=1-ramp(-.003,.016,rock)
  const delay=lerp(start,stream.first-.37,apron)
  const spanTime=lerp(Math.max(.51,2.51-2.26*r),.48,apron)
  return { height,delay,spanTime,bank:Math.min(4,bank),pool:1-crater,
    first:stream.first,second:stream.second }
}

type Field={ points:Float32Array; timing:Float32Array; flow:Float32Array; triangles:Uint16Array }
let field:Field|undefined
export function surface():Field {
  if(field) return field
  const count=sectors*(rings+1)
  const points=new Float32Array(3*count), timing=new Float32Array(2*count)
  const flow=new Float32Array(4*count), triangles:number[]=[]
  for(let j=0;j<=rings;j++) {
    const r=j*step
    const paths=Array.from({length:7},(_,i)=>course(i,r))
    for(let i=0;i<sectors;i++) {
      const n=j*sectors+i, a=delta*i
      const x=r*Math.cos(a),z=r*Math.sin(a)
      const v=vertex(x,z,r,a,paths)
      points[n*3]=x
      points[n*3+1]=v.height
      points[n*3+2]=z
      timing[n*2]=v.delay
      timing[n*2+1]=v.spanTime
      flow[n*4]=v.bank
      flow[n*4+1]=v.pool
      flow[n*4+2]=v.first
      flow[n*4+3]=v.second
    }
  }
  for(let j=0;j<rings;j++) for(let i=0;i<sectors;i++) {
    const a=j*sectors+i,b=j*sectors+(i+1)%sectors,c=a+sectors,d=b+sectors
    if(Math.max(points[3*a+1],points[3*b+1],points[3*c+1],points[3*d+1])<=0) continue
    if(j) triangles.push(a,b,c)
    triangles.push(b,d,c)
  }
  return field={points,timing,flow,triangles:new Uint16Array(triangles)}
}

function height(f:Field,n:number,age:number) {
  const start=f.timing[2*n]
  return lerp(floor,f.points[n*3+1],ramp(start,start+f.timing[2*n+1],age))
}
export function lakeHeight(age:number) {
  return height(surface(),0,age)
}

// Express the point in the basis of its two bounding spokes. Their weights
// sum to the fractional ring number, even along the polygonal ring edges.
export function face(x:number,z:number,age:number):number {
  const angle=Math.atan2(z,x)
  const i=Math.floor((angle<0 ? angle+Math.PI*2 : angle)/delta)%sectors
  const u=(x*Math.sin((i+1)*delta)-z*Math.cos((i+1)*delta))/(step*sinDelta)
  const v=(z*Math.cos(i*delta)-x*Math.sin(i*delta))/(step*sinDelta)
  const j=Math.floor(u+v)
  if(j>=rings) return floor
  const t=u+v-j, f=surface()
  const a=j*sectors+i, b=j*sectors+(i+1)%sectors, c=a+sectors
  const yb=height(f,b,age), yc=height(f,c,age)
  if(j && v<j*(1-t)) {
    const ya=height(f,a,age)
    return ya+(yb-ya)*v/j+(yc-ya)*t
  }
  const yd=height(f,b+sectors,age)
  return yb+(yd-yb)*t+(yc-yd)*u/(j+1)
}
