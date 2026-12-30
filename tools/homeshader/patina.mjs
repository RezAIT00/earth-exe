import sharp from 'sharp'

// Large-scale masks. These use the last row of the relief array, so the
// distant shader can pick up three filtered signals with one texture read.
// Each house samples part of a 26 m roll with its own starting position.
const n=512
const clamp=x=>Math.max(0,Math.min(1,x))
const fade=x=>x*x*(3-2*x)
const lerp=(a,b,t)=>a+(b-a)*t
const byte=x=>Math.round(clamp(x)*255)
let state=0x282de875
const random=()=>((state=Math.imul(state,1664525)+1013904223)>>>0)/4294967296
function field(w,h) {
  const a=Float32Array.from({length:w*h},()=>random()*2-1)
  return (x,y)=>{
    const u=(x/n+2)*w,v=(y/n+2)*h
    const i=Math.floor(u),j=Math.floor(v)
    const l=i%w,r=(i+1)%w,b=j%h*w,t=(j+1)%h*w
    const s=fade(u-i)
    return lerp(lerp(a[l+b],a[r+b],s),lerp(a[l+t],a[r+t],s),fade(v-j))
  }
}
function fractal(w,h,steps,fall) {
  const octaves=Array.from({length:steps},(_,i)=>field(w<<i,h<<i))
  return (x,y)=>{
    let sum=0
    for(let i=steps-1;i>=0;i--)sum=octaves[i](x,y)+fall*sum
    return sum
  }
}

function climate(roof) {
  const tile=new Uint8Array(n*n*3)
  const billows=fractal(6,5,6,.78), sand=fractal(43,28,4,.68)
  const drift=fractal(5,8,5,.47), laps=fractal(18,37,3,.68)
  const bleached=fractal(9,7,5,.75)
  const stains=fractal(39,4,4,.65), wash=fractal(15,5,4,.62)
  const streaks=new Float32Array(n*n)
  // Feathery runoff trails. A narrow, irregular core carries the dirt.
  // Scatter a succession of darker deposits down either side of each drip.
  for(let i=0;i<(roof?530:311);i++) {
    const x0=random()*n,y0=random()*n
    const width=.49+random()**2*5.7,length=4+random()**1.25*(roof?93:58)
    const pigment=.08+.46*random(),lean=(random()-.5)*.042
    let warp=0
    for(let j=0;j<length;j++) {
      warp+=(random()-.5)*.37
      const k=j/length
      const r=Math.max(.44,width*(.89+.21*random()-.68*k))
      const x=x0+warp+j*lean,y=(Math.floor(y0-j)+n)%n
      const density=pigment*(1-k)*Math.min(1,j/3)*(.79+.31*random())
      for(let a=Math.floor(x-2*r);a<=x+2*r;a++){
        const d=Math.abs(a-x)/r
        streaks[y*n+(a+n)%n]+=density*Math.exp(-d*d)*(.5+random())
      }
    }
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const t=y*n+x,i=t*3
    const g=sand(x,y),w=drift(x,y)
    const film=billows(x+11*w,y+6*g)
    const fadeOut=bleached(x,y)
    const run=stains(x+1.32*w,y)+.52*wash(x,y)
    const spatter=streaks[t]
    const lichen=clamp((film-.59+g*.28+fadeOut*.31)*1.62)
    // R is low frequency sun/lichen bleaching. G is accumulated runoff.
    // B is granule loss or variation between batches of laid brick.
    const row=roof?Math.floor(y/5):Math.floor(y/3)
    const tab=Math.floor((x+row%2*3)/4)
    const course=laps(tab*4,row*(roof?5:3))
    tile[i]=byte(.5+.221*film+.106*g-.136*lichen+.031*(random()-.5))
    tile[i+1]=byte(.313+.185*run+.118*film+.96*spatter+.076*g)
    tile[i+2]=byte(.5+.178*fadeOut+.132*course+.082*g+.099*lichen)
  }
  return tile
}

// This CC0 scan already ships with the shared debris pass. Isolate dust,
// oxidised clay and crevices to bring out the aggregate in compacted plates.
async function chips() {
  const pixels=await sharp('public/materials/concrete_debris-diff.webp')
    .resize(n,n).flip().removeAlpha().raw().toBuffer()
  const tile=new Uint8Array(n*n*3)
  const tone=fractal(7,8,6,.67)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++) {
    const i=3*(y*n+x)
    const r=pixels[i],g=pixels[i+1],b=pixels[i+2]
    const oxide=clamp((r-g-14)/24)
    const t=(.2*r+.69*g+.11*b-137)/69
    const grit=tone(x,y)
    const k=.48+.397*t+.091*grit
    tile[i]=byte(k+.37*oxide+.053)
    tile[i+1]=byte(k-.088*oxide-.01)
    tile[i+2]=byte(k-.126*oxide-.073)
  }
  return tile
}

export async function patina() {
  return [climate(true),climate(false),await chips()].map(pixels=>
    sharp(pixels,{raw:{width:n,height:n,channels:3}}))
}
