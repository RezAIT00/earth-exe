// Rebuild after tools/canopy/atlas.ts. Project six small 3D branches into
// the existing two-column UV layout. A card stores the bent normal in RB,
// the blade's value under occlusion in G and physical coverage in A.
// Packing the normal keeps lighting responsive without another sampler.
import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'
import { clamp, rng } from '../../src/core/math'

const path='artifacts/foliageD/canopy/textures/'
await mkdir(path,{recursive:true})
const side=512, samples=3, size=side*samples
const byte=(x:number)=>Math.round(clamp(x,0,1)*255)
const out=Buffer.alloc(2*3*4*side*side)
const art=process.argv.includes('--proof')?path+'out/':'public/canopy/'
type Point={x:number;y:number;z:number}
type Blade=Point&{height:number;width:number;angle:number;nx:number;ny:number;light:number;id:number}
type Stem={a:Point;b:Point;width:number}

// Recover individual, scanned silhouettes from column zero. These include
// the original lobes, bite marks, veins and the hand-drawn cherry flowers.
async function scan(row:number,index:number) {
  const data=await sharp(art+'shoots.webp')
    .extract({left:index%2*256,top:row*512+256*Math.floor(index/2),width:256,height:256})
    .ensureAlpha().raw().toBuffer()
  let minX=256,maxX=0,minY=256,maxY=0
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    if(data[4*(256*y+x)+3]<128)continue
    minX=Math.min(minX,x);minY=Math.min(minY,y)
    maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)
  }
  if(minX>=maxX||minY>=maxY)throw Error('Missing shoot '+[row,index])
  return {data,minX,minY,w:maxX-minX,h:maxY-minY}
}

async function bake(row:number,variant:number){
  const cherry=row===2,oak=row===1
  const leaves=await Promise.all([0,1,2,3].map(i=>scan(row,i)))
  const rand=rng(514918+78947*row+13*variant)
  const range=(lo:number,hi:number)=>lo+(hi-lo)*rand()
  const tips:Blade[]=[],stems:Stem[]=[]
  const split={x:.5+range(-.035,.035),y:.457,z:-.084}
  // Staggered terminal sprays around a woody fork. At each scale the
  // leaves have a shared orientation and an independent amount of curl.
  const count=(variant?24:21)+(oak?1:0)
  const twist=range(-2,2)
  for(let i=0;i<count;i++){
    const a=twist+2.4*i+range(-.24,.24)
    const radial=Math.sqrt((i+.23)/count)*range(.834,1.1)
    const x=.5+.379*radial*Math.cos(a)
    const y=.504+.362*radial*Math.sin(a)
    const z=range(-.165,.145)+.092*(1-radial)
    const center={x,y,z}
    const fork={x:.5+(x-.5)*range(.52,.87),y:.45+(y-.45)*range(.35,.66),z:z*.61}
    stems.push({a:split,b:fork,width:range(.002,.0041)},{a:fork,b:center,width:.0019})
    const r=range(.060,.097)*(variant?1.05:.98)
    const buds=6+Math.floor(3*rand())
    const groupLight=range(.84,1.17)
    for(let j=0;j<buds;j++){
      const phi=2.4*j+a+range(-.46,.46)
      const reach=r*range(.63,1.33)*Math.sqrt((j+.5)/buds)
      const dx=Math.cos(phi),dy=Math.sin(phi)
      const u=x+reach*dx,v=y+reach*dy,d=z+range(-.044,.046)
      const bud={x:u,y:v,z:d}
      stems.push({a:center,b:bud,width:.00146})
      const exposed=groupLight*range(.79,1.24)
      const blades=(cherry?30:17)+Math.floor(8*rand())
      const span=range(.025,.054)
      for(let b=0;b<blades;b++){
        const angle=2.4*b+range(-.64,.64)+phi
        const h=range(.66,1.24)*(cherry?.0165:oak?.0267:.0217)
        const w=h*range(.48,1.12)*(oak?.66:1)
        const bx=Math.cos(angle),by=Math.sin(angle)
        const len=span*Math.sqrt(rand())
        const pt={x:u+bx*len,y:v+by*len,z:d+range(-.028,.028)}
        const nx=.61*dx+.38*bx+range(-.31,.31)
        const ny=.61*dy+.38*by+range(-.31,.31)
        const tilt=Math.atan2(dx+.8*bx,.5+dy+.8*by)+range(-1.48,1.48)
        tips.push({...pt,angle:tilt,width:w,height:h,nx,ny,
          light:exposed*range(.77,1.26),id:Math.floor(4*rand())})
      }
    }
  }
  // Sky visibility in six directions through a voxel density field.
  // It darkens the recessed leaf layers while leaving bright outer tufts
  // even when the sun moves to the back of this particular branch.
  const grid=80,layer=grid*grid,volume=new Float32Array(layer*grid)
  const cell=(x:number,y:number,z:number)=>x+grid*y+layer*z
  for(const b of tips){
    const x=Math.floor(b.x*grid),y=Math.floor(b.y*grid),z=Math.floor((b.z+.5)*grid)
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
      if(x+i<0||y+j<0||x+i>=grid||y+j>=grid)continue
      volume[cell(x+i,y+j,z+k)]+=b.height*b.width*820/(1+i*i+j*j+k*k)
    }
  }
  const sky=[[0,1,0],[1,1,0],[-1,1,0],[0,1,1],[1,0,1],[-1,0,1]]
  function visibility(b:Point){
    let sum=0
    for(const [dx,dy,dz] of sky){
      let t=0
      for(let n=2;n<28;n++){
        const x=Math.floor(b.x*grid)+dx*n,y=Math.floor(b.y*grid)+dy*n,z=Math.floor((b.z+.5)*grid)+dz*n
        if(x>=grid||y>=grid||z>=grid||x<0||y<0)break
        t+=volume[cell(x,y,z)]
      }
      sum+=Math.exp(-.32*t)
    }
    return sum/sky.length
  }
  const depth=new Float32Array(size*size).fill(-1)
  const raster=Buffer.alloc(size*size*4)
  function set(x:number,y:number,z:number,nx:number,ny:number,l:number){
    if(x<0||y<0||x>=size||y>=size)return
    const p=(size-1-y)*size+x
    if(depth[p]>z)return
    depth[p]=z
    raster[p*4]=byte(.5+.421*nx)
    raster[p*4+1]=byte(l)
    raster[p*4+2]=byte(.5+.421*ny)
    raster[p*4+3]=255
  }
  for(const {a,b,width} of stems){
    const length=Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)*size)
    for(let t=0;t<=length;t++){
      const f=t/length,x=(a.x+(b.x-a.x)*f)*size,y=(a.y+(b.y-a.y)*f)*size
      const r=width*size*(.53-.24*f)
      for(let u=Math.floor(x-r);u<=x+r;u++)for(let v=Math.floor(y-r);v<=y+r;v++)
        set(u,v,a.z+(b.z-a.z)*f-.041,0,0,.218)
    }
  }
  for(const b of tips){
    const s=Math.sin(b.angle),c=Math.cos(b.angle)
    const {data,minX,minY,w,h}=leaves[b.id]
    const cx=b.x*size,cy=b.y*size
    const radius=.51*Math.hypot(b.width,b.height)*size
    const wScale=w/(b.width*size),hScale=h/(b.height*size)
    const light=b.light*(.334+.35*visibility(b))*(.88+b.y*.16)
    for(let y=Math.floor(cy-radius);y<=cy+radius;y++)for(let x=Math.floor(cx-radius);x<=cx+radius;x++){
      const u=Math.round((c*(x-cx)-s*(y-cy))*wScale+.5*w)
      const v=Math.round((-s*(x-cx)-c*(y-cy))*hScale+.5*h)
      if(u<0||u>w||v<0||v>h)continue
      const i=4*((minY+v)*256+minX+u)
      if(data[i+3]<124)continue
      const value=data[i+1]/(cherry?195:125)
      set(x,y,b.z,b.nx,b.ny,light*(.56+.44*value))
    }
  }
  // Resolve 3x3 coverage explicitly. Uncovered RGB is neutral so distant
  // mips converge to a stable bent normal rather than an artificial rim.
  const ss=samples*samples
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    let r=0,g=0,b=0,n=0
    for(let v=0;v<samples;v++)for(let u=0;u<samples;u++){
      const p=4*((y*samples+v)*size+x*samples+u)
      if(!raster[p+3])continue
      r+=raster[p];g+=raster[p+1];b+=raster[p+2];n++
    }
    const i=((y+row*side)*side*2+variant*side+x)*4
    const edge=clamp((Math.min(x,y,side-x,side-y)-5)/13,0,1)
    out[i]=n?r/n:128
    out[i+1]=n?g/n:121
    out[i+2]=n?b/n:128
    out[i+3]=Math.round(12+243*n/ss*edge)
  }
  console.log('row',row,'variation',variant,tips.length,'blades')
}
for(let row=0;row<3;row++)for(let j=0;j<2;j++)await bake(row,j)
const raw={width:side*2,height:side*3,channels:4 as const}
const info=await sharp(out,{raw}).webp({quality:86,alphaQuality:93,effort:5,smartSubsample:true}).toFile(art+'boughs.webp')
console.log('boughs',info.size,'bytes')

// Inspect the decoded data at projected sizes, including small crowns.
// The proof uses a fixed light. The game relights these planes per pixel.
const sheet=await sharp(art+'boughs.webp').ensureAlpha().raw().toBuffer()
for(let i=0;i<sheet.length;i+=4) {
  const sunlight=1+(sheet[i+2]-128)*.0025-(sheet[i]-128)*.0019
  const value=sheet[i+1]*sunlight
  const cherry=i>=4*raw.width*side*2
  sheet[i]=Math.min(255,value*(cherry?1.59:.72))
  sheet[i+1]=Math.min(255,value*(cherry?1.17:.97))
  sheet[i+2]=Math.min(255,value*(cherry?1.27:.44))
}
await sharp(sheet,{raw}).flatten({background:'#b0c3cf'}).png().toFile(path+'boughs.png')
