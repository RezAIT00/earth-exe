// One higher-resolution NAIP sample around the playable district.
// The inner survey is left to the core ground system.
import fs from 'node:fs'
import {gunzipSync} from 'node:zlib'
import sharp from 'sharp'
import {createCanvas} from '@napi-rs/canvas'

import {aerial} from './naip.mjs'

const side=2560,edge=2140,cache='artifacts/outskirts/'
const file=await aerial('evanston',edge,side)
const {radius}=JSON.parse(fs.readFileSync('public/geo/evanston.json'))
const img=await sharp(file).linear([1.06,1.08,1.01],[-2,0,-3]).raw().toBuffer()
const q=side/(2*edge)
const streets=createCanvas(side,side),s=streets.getContext('2d')
s.translate(side/2,side/2);s.scale(q,q)
s.lineJoin='round';s.lineCap='round'
const roads=JSON.parse(fs.readFileSync(cache+'evanston-roads.json')).filter(r=>
  r.path.some(([x,z])=>Math.max(Math.abs(x),Math.abs(z))<edge+240))
for(const offset of [6.8,3.5,1.25,0]){
  for(const {width,path} of roads){
    if(width<5 && offset>1.25)continue
    s.strokeStyle=offset>6?'#bdb9aa':offset>3?'#788d53':offset>1?'#a4a292':width<5?'#8a887f':'#4a4b50'
    s.lineWidth=width+offset
    s.beginPath()
    for(const [x,z] of path)s.lineTo(x,z)
    s.stroke()
  }
}
const pavement=s.getImageData(0,0,side,side).data
const shade=createCanvas(side,side), c=shade.getContext('2d')
c.translate(side/2,side/2)
c.scale(q,q)
const solid=fs.readFileSync('public/outskirts/evanston.bin')
const trees=fs.readFileSync('public/outskirts/evanston.coast')
c.fillStyle='rgba(0,0,0,.47)'
for(let j=0,p=8;j<solid.readUInt32LE(4);j++){
  const n=solid[p],flags=solid[p+1],base=solid.readInt16LE(p+6)*.25
  const height=Math.min(16,solid.readInt16LE(p+8)*.25)
  p+=10+((flags&64)?4:0)
  c.beginPath()
  for(let i=0;i<n;i++,p+=4){
    const x=solid.readInt16LE(p)*.25,z=solid.readInt16LE(p+2)*.25
    c.lineTo(x+1.21*height,z-.68*height)
  }
  if(base<=.25)c.fill()
  if(flags&128)p+=3*(n-2)
}
// Offline projection of crown voxels along the afternoon sun direction.
// Quantized, dappled crown shadows are intentionally softer than the AO
// directly beneath a trunk. No transparent quads or runtime shadow pass.
const field=gunzipSync(fs.readFileSync('artifacts/outskirts/wood.bin'))
const size=40,N=size*2
const samples=Array.from({length:8},(_,k)=>{
  const base=(k&1)*size+((k>>1)&1)*size*N+(k>>2)*size*N*N
  const points=[]
  for(let z=1;z<size;z+=3)for(let y=1;y<size;y+=3)for(let x=1;x<size;x+=3){
    const f=field[base+x+N*(y+N*z)]
    if((f>>3)>14)continue
    points.push([(x+.5)/20-1,(y+.5)/20-1,(z+.5)/20-1])
  }
  return points
})
const cover=new Uint8Array(side*side)
c.fillStyle='rgba(0,0,0,.39)'
for(let i=12+27*trees.readUInt32LE(4);i<trees.length;i+=8){
  const x=trees.readInt16LE(i)*.25,z=trees.readInt16LE(i+2)*.25,r=trees[i+4]*.1
  if(Math.max(Math.abs(x),Math.abs(z))>edge+45)continue
  const h=trees[i+5]*.1,seed=trees[i+6],a=seed*2.39996
  const cos=Math.cos(a),sin=Math.sin(a)
  const rx=r*1.11,ry=h*(.402+.078*(seed*.436%1)),rz=r*(.93+.19*(seed*.376%1))
  for(const [u,v,w] of samples[seed%8]){
    const y=h*.646+v*ry
    const xx=x+cos*(rx*u+r*.077)+sin*rz*w+1.76*y
    const zz=z+sin*(r*.077-rx*u)+cos*rz*w-.96*y
    const ix=Math.floor((xx+edge)*q),iz=Math.floor((zz+edge)*q)
    if(ix<0||iz<0||ix>=side||iz>=side)continue
    const k=ix+iz*side
    cover[k]=Math.min(219,cover[k]+79)
  }
  c.beginPath();c.ellipse(x,z,r*.84,r*.67,a,0,2*Math.PI);c.fill()
}
const canopy=await sharp(cover,{raw:{channels:1,width:side,height:side}})
  .blur(.77).greyscale().raw().toBuffer()
const ao=await sharp(shade.toBuffer('image/png')).extractChannel(3).blur(1.27).raw().toBuffer()
const land=fs.readFileSync(cache+'evanston-mask.raw')
const raw=Buffer.alloc(side*side*4)
const lawn=[119,143,74]
const wide=await sharp(await aerial('evanston',8200,4096)).raw().toBuffer()
for(let j=0,p=0;j<side;j++)for(let i=0;i<side;i++,p++){
  const x=(i+.5)/q-edge,z=(j+.5)/q-edge
  const d=Math.max(Math.abs(x),Math.abs(z))
  if(d<radius-7)continue
  const u=Math.floor(2048+x*2048/8200),v=Math.floor(2048+z*2048/8200)
  const b=u+v*4096
  if(land[b]<128)continue
  const blend=Math.min(1,(edge-d)/275)
  const dark=(1.-.58*ao[p]/255.)*(1.-.43*canopy[p]/255.)
  // Ease the darker inner street shade into the full afternoon exposure.
  const ambient=Math.min(1,(d-radius)/330)
  const g=img[p*3+1]
  const chlorophyll=Math.min(g-img[p*3],g-img[p*3+2])
  const soft=Math.max(0,Math.min(.86,.47+chlorophyll*.043))*(1-Math.min(1,Math.max(0,(g-127)/61)))
  const fx=.9+.00185*(g-74)+.036*Math.sin(x*.64+z*.23)
  const paint=.94*pavement[p*4+3]/255
  for(let ch=0;ch<3;ch++){
    const verge=img[p*3+ch]*(1-soft)+lawn[ch]*soft*fx
    const base=pavement[p*4+ch]*paint+verge*(1-paint)
    const horizon=1.04*wide[b*3+ch]*(1-blend)
    const turf=1.-(1.-ambient)*(ch===0?.132:ch===1?.073:.028)
    raw[p*4+ch]=Math.min(255,Math.round(horizon+base*dark*blend*turf))
  }
  raw[p*4+3]=255
}
const info=await sharp(raw,{raw:{width:side,height:side,channels:4}})
  .webp({quality:88,alphaQuality:100,effort:5}).toFile('public/outskirts/evanston-edge.webp')
console.log(info.width,info.height,info.size,'bytes')

// A smaller ground strip preserves the tree contacts and street edges on
// low detail. Use the uncompressed buffer to avoid double WebP encoding.
const mobile=await sharp(raw,{raw:{width:side,height:side,channels:4}})
  .resize(1664,1664).sharpen(.71).webp({quality:87,alphaQuality:100,effort:5})
  .toFile('public/outskirts/evanston-edge-low.webp')
console.log(mobile.width,mobile.height,mobile.size,'bytes')
