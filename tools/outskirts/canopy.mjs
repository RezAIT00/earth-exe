// Eight local deciduous crown volumes, packed in a 2 × 2 × 2 grid.
// The horizontal lobe distribution and value variation come from USDA
// NAIP woodland in Evanston. Heights and branch structure are synthetic.
import fs from 'node:fs'
import {gzipSync} from 'node:zlib'
import sharp from 'sharp'
import {aerial} from './naip.mjs'
import {bakeFrames,saveFrames} from './leaves.mjs'

fs.mkdirSync('artifacts/outskirts',{recursive:true})
const side=4096, N=40, stride=N*2
const src=await sharp(await aerial('evanston',1110,side)).removeAlpha().raw().toBuffer()
const out=Buffer.alloc(stride**3)
let seed=784434
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const clamp=(v,m=0,M=1)=>Math.max(m,Math.min(v,M))
const frac=i=>2*(i+.5)/N-1
const patches=[]
// Evaluate contrast within ~17m circles, preferring textured leaf cover
// with real gaps and a bright canopy over flat turf and dark pavement.
for(let y=22;y<side-22;y+=17)for(let x=22;x<side-22;x+=17){
  let count=0,total=0,sq=0
  for(let t=-16;t<=16;t+=2)for(let s=-16;s<=16;s+=2){
    if(t*t+s*s>256)continue
    const p=3*(x+s+side*(y+t)),g=src[p+1]
    if(g<src[p]+4||g<src[p+2]+7||g<36||g>170)continue
    count++
    total+=g
    sq+=g*g
  }
  if(count<153)continue
  const mean=total/count,sd=Math.sqrt(sq/count-mean*mean)
  if(sd<19||mean>118)continue
  patches.push({x,y,mean,sd,score:sd+.13*count})
}
patches.sort((a,b)=>b.score-a.score)
const selected=[]
for(const patch of patches){
  if(selected.some(p=>Math.hypot(p.x-patch.x,p.y-patch.y)<90))continue
  selected.push(patch)
  if(selected.length===8)break
}
if(selected.length!==8)throw Error('No suitable mixed deciduous cover')
console.log('Aerial samples (image pixels)',selected.map(({x,y})=>[x,y]))

for(const [key,{x:cx,y:cy,mean,sd}] of selected.entries()){
  const base=(key&1)*N+((key>>1)&1)*N*stride+(key>>2)*N*stride*stride
  const sample=(x,z)=>{
    const p=3*(Math.round(cx+x*16)+side*Math.round(cy+z*16))
    return clamp((src[p+1]-mean)/sd,-1.7,1.7)
  }
  const branches=[]
  const dist=new Float32Array(N**3).fill(.30)
  const tone=new Float32Array(N**3)
  // Rasterize a union of overlapping leaf masses with a narrow distance
  // band. Leave an empty guard band between crowns for filtered 3D lookups.
  const lobe=(x,y,z,r,v)=>{
    const d=r+.30
    const lo=a=>Math.max(0,Math.floor((a-d+1)*N/2))
    const hi=a=>Math.min(N,Math.ceil((a+d+1)*N/2))
    const x0=lo(x),x1=hi(x),y0=lo(y),y1=hi(y),z0=lo(z),z1=hi(z)
    for(let k=z0;k<z1;k++){
      const zz=(frac(k)-z)**2
      for(let j=y0;j<y1;j++){
        const yz=zz+(frac(j)-y)**2
        if(yz>d*d)continue
        for(let i=x0,p=x0+(j+k*N)*N;i<x1;i++,p++){
          const delta=Math.sqrt((frac(i)-x)**2+yz)-r
          if(delta<dist[p]){dist[p]=delta;tone[p]=v}
        }
      }
    }
  }
  const lean=rand()*.18-.09, spread=[.96,1,.88,.97,.89,.90,.99,.98][key]
  const arms=[14,19,13,16,19,15,17,16][key]
  const bare=rand()*Math.PI*2
  for(let n=0;n<arms;n++){
    const angle=n*2.39996+rand()*.59
    const h=(n+.5)/arms, y=h*1.24-.58+rand()*.22
    // A storm-lost limb or competition for light can leave one side
    // thin. Continue a few isolated leaders above the lower canopy.
    const exposure=.95-.40*Math.max(0,Math.cos(angle-bare))**3
    const width=Math.sqrt(1-y*y)*spread*(.47+rand()*.32)*exposure
    const x=width*Math.cos(angle)+lean*y,z=width*Math.sin(angle)
    const lum=sample(x,z),r=.173+rand()*.076+.025*lum
    // A connected core, then sparsely distributed outlying spray.
    const branch={base:[x*.69,y*.88,z*.69],tips:[]}
    branches.push(branch)
    lobe(x*.67,y*.89,z*.67,r*1.07,lum)
    for(let b=0;b<15;b++){
      const a=rand()*Math.PI*2,t=rand()*2-1
      const ring=Math.sqrt(1-t*t)
      const w=r*(.37+rand()*1.04)
      const X=x+Math.cos(a)*ring*w,Y=y+t*w,Z=z+Math.sin(a)*ring*w
      const R=.047+rand()*.081
      if(Math.hypot(X,Y,Z)+R>1.04)continue
      const value=sample(X,Z)*.59+lum*.23+rand()*.95-.47
      branch.tips.push({p:[X,Y,Z],r:R})
      lobe(X,Y,Z,R,value)
      for(let q=0;q<4;q++){
        const a=rand()*6.283,t=rand()*2-1,w=R*1.29*Math.sqrt(1-t*t)
        const xx=X+w*Math.cos(a),yy=Y+R*t,zz=Z+w*Math.sin(a)
        if(Math.hypot(xx,yy,zz)<.91)lobe(xx,yy,zz,.041+.053*rand(),value+rand()-.5)
      }
    }
  }
  for(let k=0;k<N;k++)for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const p=i+N*(j+k*N),q=base+i+stride*(j+k*stride)
    const d=dist[p]
    const rough=d<.093?(rand()-.5)*.070:0
    // Five bits of distance and three of surveyed luminance for the offline bake.
    const sdf=Math.round(clamp(.5+(d+rough)/.6)*31)
    const light=d>.093?4:Math.round(clamp(.5+.17*tone[p]+.11*sample(frac(i),frac(k))+.26*(rand()-.5))*7)
    out[q]=(sdf<<3)|light
  }
  bakeFrames(key,out,branches)
}
await saveFrames()
const packed=gzipSync(out,{level:9})
fs.writeFileSync('artifacts/outskirts/wood.bin',packed)
console.log(packed.length,'bytes')

