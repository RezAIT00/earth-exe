/**
 * Build the small windfall material sheet from the same CC0 botanic scans
 * as the street trees. Source and licence details in docs/credits-breeze.txt.
 * Offline only. Run with node --import tsx tools/breeze/sheet.ts.
 */
import { createCanvas } from '@napi-rs/canvas'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { clamp, rng } from '../../src/core/math.ts'

const n=192, width=n*4, height=n*2
const random=rng(515054)
const pixels=Buffer.alloc(width*height*4)
const tick=(x:number,y:number,tile:number)=>4*(x+(tile%4)*n+width*(y+(tile>>2)*n))
const byte=(x:number)=>Math.round(clamp(x,0,255))
await mkdir('artifacts/breeze/scans',{recursive:true})
await mkdir('public/breeze',{recursive:true})
async function source(name:string) {
  const path='artifacts/breeze/scans/'+name
  try {return await readFile(path)} catch { /* next cache */ }
  try {return await readFile('artifacts/streets/source/'+name)} catch { /* fresh checkout */ }
  const id=name.split('_').slice(0,2).join('_')
  const response=await fetch('https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/'+id+'/'+name,
    {headers:{'User-Agent':'EarthBreeze/1.0 (offline texture packing)'}})
  if (!response.ok) throw Error(name+' '+response.status)
  const data=Buffer.from(await response.arrayBuffer())
  await writeFile(path,data)
  return data
}

// Find the blade as one connected island in the separate opacity scan.
// Align the central vein down the flexible axis of the mesh. The paler
// pigment remains along raised veins when the flat areas turn brown.
async function blades(id:string, sites:number[][]) {
  const rgb=await sharp(await source(id+'_diff_1k.jpg')).removeAlpha().raw().toBuffer()
  const alpha=await sharp(await source(id+'_alpha_1k.jpg')).greyscale().raw().toBuffer()
  for(const [tile,bx,by,tx,ty,span,warmth] of sites) {
    const seen=new Uint8Array(alpha.length)
    const stack=[Math.round((by+ty)/2)*1024+Math.round((bx+tx)/2)]
    while(stack.length) {
      const i=stack.pop()!
      if(i<0 || i>=seen.length || seen[i] || alpha[i]<132) continue
      seen[i]=1
      stack.push(i-1,i+1,i-1024,i+1024)
    }
    const length=Math.hypot(tx-bx,ty-by), dx=(tx-bx)/length, dy=(ty-by)/length
    for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
      let r=0,g=0,b=0,cover=0
      for(let j=0;j<4;j++) for(let k=0;k<4;k++) {
        const along=(.946-(y+(j+.5)*.25)/n)*length/.89
        const across=((x+(k+.5)*.25)/n-.5)*span
        const ix=Math.round(bx+along*dx-across*dy), iy=Math.round(by+along*dy+across*dx)
        const i=iy*1024+ix
        if(!seen[i] || ix<0 || ix>=1024) continue
        r+=rgb[i*3];g+=rgb[i*3+1];b+=rgb[i*3+2];cover++
      }
      if(!cover) continue
      r/=cover;g/=cover;b/=cover
      const light=.45*r+.44*g+.11*b
      const mottled=Math.min(1,warmth+.21*Math.sin(x*.091+.1*y)*Math.cos(y*.078))
      const fade=.74+.0011*light+(random()-.5)*.047
      const i=tick(x,y,tile)
      pixels[i]=byte(fade*(r+mottled*(light*.36+23)))
      pixels[i+1]=byte(fade*(g-mottled*light*.27))
      pixels[i+2]=byte(fade*(b*.92-mottled*light*.07))
      pixels[i+3]=byte(255*cover/16)
    }
  }
}
await blades('shrub_01',[
  [0,160,951,118,563,294,.29],[1,143,310,91,72,180,.45],[2,372,819,345,422,338,.82],
])
await blades('shrub_04',[
  [3,521,640,485,416,141,.21],[4,59,963,139,738,115,.08],
])

// A torn fare stub and a fragment of waxed kraft paper. The vertical centre
// fold coincides with the ridge of the mesh. All printed marks are fictional.
for(let tile=5;tile<8;tile++){
  const canvas=createCanvas(n,n), c=canvas.getContext('2d')
  if(tile<7){
    const stub=tile===5
    // Follow a wandering tear with a few exposed fibres. Most of a stub's
    // edges are still straight from the printer.
    const tear=(a:number)=>stub ? random()*2 :
      4*Math.sin(.083*a)+6*Math.sin(.045*a)+random()*3.6+(random()<.055?random()*7:0)
    c.beginPath()
    for(let x=19;x<=173;x++) c.lineTo(x,12+tear(x)+x*(stub?.035:.24))
    for(let y=53;y<169;y+=3)c.lineTo(175+random()*1.6-(!stub&&y>123?(y-123)*.8:0),y)
    for(let x=stub?173:139;x>=18;x--)c.lineTo(x,177-tear(x+47)-(stub?0:Math.abs(x-95)*.36))
    for(let y=142;y>=14;y-=2)c.lineTo(16+(stub?0:tear(y+74)),y)
    c.closePath(); c.clip()
    c.fillStyle=stub?'#d3cbb4':'#aa8252';c.fillRect(0,0,n,n)
    if(stub) {
      c.fillStyle='#5a7277';c.fillRect(3,24,185,26);c.fillRect(4,136,188,2)
      c.fillStyle='#9c5942';c.fillRect(12,53,185,3)
      for(let j=0;j<9;j++){
        c.fillStyle='rgba(42,36,25,.54)'
        for(let i=0;i<18;i++) if(random()>.3) c.fillRect(25+4*i,68+7*j,1+random()*3,3)
        c.fillRect(134,68+7*j,12+random()*16,3)
      }
      for(let j=0;j<29;j++)c.fillRect(42+j*3.3,147,1+1.8*random(),34)
    } else {
      c.fillStyle='rgba(98,36,10,.41)'
      for(let j=0;j<3;j++)c.fillRect(10,65+j*8,180,5)
    }
    for(let x=0;x<n;x++) {
      c.fillStyle='rgba(35,19,6,'+(.2*Math.exp(-Math.abs(x-n*.51)*.066)+.03*random())+')'
      c.fillRect(x,0,1,n)
    }
    for(let j=0;j<3500;j++){
      c.fillStyle='rgba(86,58,33,'+(.1+.37*random())+')'
      c.fillRect(random()*n,random()*n,random()*2,random()*1.6)
    }
  } else {
    // Fine silk radiates from a single seed. This is not an emissive sprite.
    for(let i=0;i<134;i++){
      const a=i*2.39996, r=Math.sqrt(random())
      const x=91+Math.cos(a)*84*r,y=54+Math.sin(a)*42*r
      c.beginPath();c.moveTo(96,107)
      c.quadraticCurveTo(x*.67+31,58+random()*35,x,y)
      c.lineWidth=.73+random()*1.51;c.strokeStyle='rgba(244,234,216,.75)';c.stroke()
    }
    c.beginPath();c.moveTo(96,101);c.quadraticCurveTo(111,126,109,166)
    c.strokeStyle='#c1ab81';c.lineWidth=2.4;c.stroke()
    c.beginPath();c.ellipse(109,162,4.8,15,.05,0,2*Math.PI)
    c.fillStyle='#756036';c.fill()
  }
  const data=c.getImageData(0,0,n,n).data
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(y*n+x)*4
    pixels.set(data.subarray(i,i+4),tick(x,y,tile))
  }
}
// Dilate RGB beyond the cutout. Very low nonzero coverage stops WebP from
// discarding the padded colour needed by mip filtering at grazing angles.
for(let pass=0;pass<9;pass++){
  const src=Buffer.from(pixels)
  for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
    const i=(x+y*width)*4
    if(src[i+3])continue
    for(const k of [i-4,i+4,i-width*4,i+width*4]){
      if(!src[k+3])continue
      pixels[i]=src[k];pixels[i+1]=src[k+1];pixels[i+2]=src[k+2];pixels[i+3]=1
      break
    }
  }
}
await sharp(pixels,{raw:{width,height,channels:4}}).webp({quality:91,effort:6,alphaQuality:95}).toFile('public/breeze/windfall.webp')
