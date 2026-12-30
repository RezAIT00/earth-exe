import { createCanvas, type Canvas } from '@napi-rs/canvas'
import sharp from 'sharp'
import { clamp, rng } from '../../src/core/math'
import { prepare, cache, leafSets } from './sources'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

await prepare()
const proof='artifacts/foliageD/canopy/textures/'
await mkdir(proof,{recursive:true})
const out=process.argv.includes('--proof')?proof+'out/':'public/canopy/'
await mkdir(out,{recursive:true})
const mulch=await sharp(cache+'wood_chip_path_diff_1k.jpg').extract({left:0,top:256,width:1024,height:512})
  .resize(896).removeAlpha().raw().toBuffer()
const recess=await sharp(cache+'wood_chip_path_ao_1k.jpg').extract({left:0,top:256,width:1024,height:512})
  .resize(896).greyscale().raw().toBuffer()
for(let i=0;i<mulch.length;i++)mulch[i]*=.42+.57*recess[(i/3)|0]/255
await sharp(mulch,{raw:{width:896,height:448,channels:3}}).webp({quality:89}).toFile(out+'mulch.webp')

const sourceDir=proof+'raw/'
await mkdir(sourceDir,{recursive:true})
async function photo(name:string,map:string,res='2k'){
  const file=name+'_'+map+'_'+res+'.jpg'
  const target=sourceDir+file
  try {return await readFile(target)} catch(err) {if((err as NodeJS.ErrnoException).code!=='ENOENT')throw err}
  const url='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/'+res+'/'+name+'/'+file
  const response=await fetch(url,{headers:{'User-Agent':'Evanston-canopy/2.0 (offline art preparation)'}})
  if(!response.ok)throw new Error(url+' returned '+response.status)
  const src=Buffer.from(await response.arrayBuffer())
  await writeFile(target,src)
  return src
}

// Preserve the scan at trunk scale. R and B are signed OpenGL slopes
// and G is measured height. The 3% gutter on either side is a wrapped
// copy of the opposite edge so side-on views do not sample another tree.
const stemNames=['bark_willow_02','jolcham_oak_bark_01','sakura_bark']
const colourSize=[1152,1536],surfaceSize=[1024,1280]
const rgbTiles=[],reliefTiles=[]
for(const [species,id] of stemNames.entries()){
  const [w,h]=colourSize
  const map=async(name:string,kind:string)=>{
    const data=await photo(name,kind)
    return sharp(data).resize(w,h,{fit:'fill'}).toColourspace('srgb').removeAlpha().raw().toBuffer()
  }
  const diffuse=await map(id,'diff'),arm=await map(id,'arm')
  const normals=await map(id,'nor_gl'),height=await map(id,'disp')
  const maple=species===0?await map('trident_maple_bark','diff'):null
  const rgb=Buffer.alloc(w*h*3),relief=Buffer.alloc(w*h*3)
  const mean=[139,130,120][species],contrast=[1.65,2.47,2.89][species]
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=((x+.5)/w-.03)/.94
    const source=3*(y*w+Math.floor((u-Math.floor(u))*w))
    const i=3*(y*w+x)
    const cavity=arm[source]/255
    const pitch=clamp(.5+(height[source]-mean)*contrast/255+(cavity-.75)*.082,0,1)
    const strength=[.88,1.15,.91][species]*(.54+.55*cavity)*(.849+.244*pitch)
    for(let c=0;c<3;c++){
      const base=diffuse[source+c]
      const paint=maple ? .777*base+.223*maple[source+c]*1.4:base
      rgb[i+c]=clamp(Math.round(paint*strength+3),0,255)
    }
    relief[i]=normals[source]
    relief[i+1]=Math.round(pitch*255)
    relief[i+2]=normals[source+1]
  }
  const raw={width:w,height:h,channels:3 as const}
  rgbTiles.push({left:w*species,top:0,input:await sharp(rgb,{raw}).png().toBuffer()})
  reliefTiles.push({left:surfaceSize[0]*species,top:0,input:await sharp(relief,{raw})
    .resize(surfaceSize[0],surfaceSize[1],{fit:'fill'}).png().toBuffer()})
}
for(const kind of ['bark','relief']){
  const [width,height]=kind==='bark'?colourSize:surfaceSize
  await sharp({create:{width:3*width,height,channels:3,background:'black'}})
    .composite(kind==='bark'?rgbTiles:reliefTiles)
    .webp({quality:kind==='bark'?86:89,smartSubsample:true,effort:5}).toFile(out+kind+'.webp')
}

// Moss from the middle of a single board. Mirror just the crop, avoiding
// any seams or plank edges, and repeat it around sheltered root buttresses.
const moss=await photo('moss_wood','diff','1k')
const patches=[]
for(let y=0;y<2;y++)for(let x=0;x<2;x++){
  const crop=sharp(moss).extract({top:244,left:378,width:164,height:344})
  // Materialize before mirroring so the extraction rectangle is invariant.
  const patch=sharp(await crop.png().toBuffer()).flop(!!x).flip(!!y)
  patches.push({left:x*164,top:y*344,input:await patch.png().toBuffer()})
}
await sharp({create:{width:328,height:688,channels:3,background:'black'}}).composite(patches)
  .webp({quality:88}).toFile(out+'moss.webp')

const random=rng(867592)
const range=(low:number,high:number)=>low+(high-low)*random()
const pix=(n:number)=>clamp(Math.round(n),0,255)
const leaves:Canvas[][]=[[],[],[]]
// The top, base of the blade and scale of each photographed leaf.
const scans=[
  [[175,20,218,273],[514,21,229,285],[511,363,570,251],[862,352,568,276]],
  [[163,28,461,259],[477,40,438,275],[818,56,435,306],[184,568,972,306]]
]
for(let j=0;j<2;j++){
  const base=cache+leafSets[j]
  const diffuse=await sharp(base+'_Color.jpg').removeAlpha().raw().toBuffer()
  const alpha=await sharp(base+'_Opacity.jpg').greyscale().raw().toBuffer()
  const normal=await sharp(base+'_NormalGL.jpg').removeAlpha().raw().toBuffer()
  for(const [cx,y0,y1,w] of scans[j]){
    const width=w,height=y1-y0+8,canvas=createCanvas(width,height),c=canvas.getContext('2d')
    const im=c.createImageData(width,height)
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const p=1024*(y0+y)+cx+x-Math.floor(w*.5),q=4*(y*width+x)
      if(alpha[p]<132)continue
      // Retain the veins, natural weathering, tears and lobes, regrade
      // late-season maple scans to spring using their reflected luminance.
      const r=diffuse[p*3],g=diffuse[p*3+1],b=diffuse[p*3+2]
      const l=clamp((r*.27+g*.68+b*.05)/159,.24,1.39)
      const emboss=clamp((normal[p*3+1]-normal[p*3])*.0038+.025,-.24,.32)
      const fold=(x/width-.5)*2
      const t=(1+emboss)*(1.07-.19*y/height+.096*Math.sin(3.14*x/width)+.062*fold)*l
      const sun=clamp((r-g)/175,0,.43)
      im.data[q]=pix((j?91:98)*t+sun*21)
      im.data[q+1]=pix((j?118:130)*t)
      im.data[q+2]=pix((j?61:57)*t)
      im.data[q+3]=255
    }
    c.putImageData(im,0,0)
    leaves[j].push(canvas)
  }
}

// Individual five-petal flowers. Silky notched petals, dark calyx and
// filaments sit at different angles across the scans of the open crown.
for(let i=0;i<6;i++){
  const canvas=createCanvas(204,204),c=canvas.getContext('2d')
  c.translate(102,102);c.rotate(range(-1,1))
  for(let k=0;k<5;k++){
    c.rotate(Math.PI*.4)
    c.save();c.scale(range(.84,1.11),range(.77,1.05))
    const wash=c.createLinearGradient(0,0,16,-91)
    wash.addColorStop(0,'#943657')
    wash.addColorStop(.31,i%2?'#e9a4b1':'#e49bb1')
    wash.addColorStop(.74,i%3?'#ffdfe4':'#efc0d0')
    wash.addColorStop(1,'#fff4f6')
    c.fillStyle=wash;c.beginPath();c.moveTo(-2,4)
    c.bezierCurveTo(-43,-25,-59,-105,-5,-85)
    c.quadraticCurveTo(1,-72,5,-86)
    c.bezierCurveTo(58,-103,44,-16,-2,4);c.fill()
    c.strokeStyle='#b6567d2d';c.lineWidth=1.3
    for(let n=-4;n<=4;n++){
      c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(n*3,-27,n*7,range(-82,-50));c.stroke()
    }
    c.restore()
  }
  for(let k=0;k<24;k++){
    c.rotate(2.4)
    const h=range(9,37)
    c.strokeStyle='#ffdadb';c.lineWidth=1.8;c.beginPath();c.moveTo(0,0);c.lineTo(0,-h);c.stroke()
    c.fillStyle='#e4b364';c.beginPath();c.ellipse(0,-h,1.8,3,0,0,7);c.fill()
  }
  leaves[2].push(canvas)
}

// Grade the complete scanned blade before compositing. A shadow ellipse
// drawn onto the composite also darkens the leaves behind the cutout.
const lit=leaves.map((set,species)=>set.map(source=>Array.from({length:9},(_,index)=>{
  const {width,height}=source
  const sample=createCanvas(width,height),c=sample.getContext('2d')
  const img=source.getContext('2d').getImageData(0,0,width,height)
  const tint=(index-4)/4
  const gain=species===2?1+.19*tint:.958+.335*tint
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=4*(x+y*width)
    if(img.data[i+3]===0)continue
    const vein=.024*Math.sin(13*x/width+2*tint+3*y/height)
    const curl=.1*tint*(x/width-.5)+vein
    const k=gain+curl
    img.data[i]*=k*(1+tint*(species===2?.013:.084))
    img.data[i+1]*=k
    img.data[i+2]*=k*(1-tint*(species===2?.049:.147))
  }
  c.putImageData(img,0,0)
  return sample
})))

// A normal map and an optical thickness sample for every blade. Rotate
// the vectors with the cutout around its petiole. Reusing angle bins
// keeps the offline memory bounded even on the densest spray.
const normals:Canvas[][]=[[],[],[]]
const angles=16
for(let row=0;row<3;row++){
  const raw=row===2?null:await sharp(cache+leafSets[row]+'_NormalGL.jpg').removeAlpha().raw().toBuffer()
  for(const [id,leaf] of leaves[row].entries()){
    const {width,height}=leaf
    const pixels=leaf.getContext('2d').getImageData(0,0,width,height).data
    const [cx,y0]=row===2?[0,0]:scans[row][id]
    const slopes=new Float32Array(width*height*3)
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const j=y*width+x
      if(!pixels[j*4+3])continue
      const i=3*(1024*(y+y0)+cx+x-Math.floor(width*.5))
      const u=(x/width-.5)*2,v=(.5-y/height)*2
      const nx=raw?(raw[i]-128)/93:u*.41
      const ny=raw?(raw[i+1]-128)/93:v*.42
      const rib=clamp(1-Math.abs(u-.029*Math.sin(y/height*5.71))/.046,0,1)
      const fold=row===2?.225*Math.cos(5*Math.atan2(v,u)):.362*Math.tanh(u*7)
      slopes[3*j]=nx+fold+.09*Math.sin(v*3.4+id)
      slopes[3*j+1]=ny+.28*v-.066*id+.14*fold
      const transmission=.245+.51*pixels[j*4+1]/150-.22*rib-.124*Math.hypot(nx,ny)
      slopes[3*j+2]=clamp(transmission,.12,.96)
    }
    for(let step=0;step<angles;step++){
      const angle=step*Math.PI*2/angles,c=Math.cos(angle),s=Math.sin(angle)
      const frame=createCanvas(width,height),ctx=frame.getContext('2d')
      const img=ctx.createImageData(width,height)
      for(let j=0;j<width*height;j++){
        const q=j*4
        if(!pixels[q+3])continue
        const nx=slopes[3*j]+.145*Math.sin(id*8.73+step),ny=slopes[3*j+1]+.21
        img.data[q]=128+108*(c*nx+s*ny)
        img.data[q+1]=255*slopes[3*j+2]
        img.data[q+2]=128+108*(c*ny-s*nx)
        img.data[q+3]=pixels[q+3]
      }
      ctx.putImageData(img,0,0)
      normals[row].push(frame)
    }
  }
}

const side=512
const atlas=Buffer.alloc(side*side*5*3*4)
const detail=Buffer.alloc(side*side*5*3*4)
for(let j=0;j<3;j++)for(let col=0;col<5;col++){
  const canvas=createCanvas(side,side),c=canvas.getContext('2d')
  const micro=createCanvas(side,side).getContext('2d')
  micro.fillStyle='#809580';micro.fillRect(0,0,side,side)
  micro.lineCap='round';micro.strokeStyle='#801080'
  const stems:number[][]=[],tips:number[][]=[]
  function blade(x:number,y:number,angle:number,h:number,depth:number){
    const id=random()*leaves[j].length|0
    const w=h*(j===0?1.1:j===1?.657:1)*range(.51,1.13)
    const light=2.72+1.58*y+.93*Math.cos(angle)+1.26*depth+range(-2.71,2.71)
    tips.push([x,y,angle,w,h,id,clamp(Math.round(light),0,8),depth])
  }
  function shoot(x:number,y:number,a:number,length:number,order:number){
    const steps=order===0?5:4,sign=random()<.5?-1:1
    const size=[0,.196,.135,.084,.044][col]
    const depth=range(-1,1)
    for(let i=0;i<steps;i++){
      const dir=sign*(i%2?1:-1)
      if(y<length*.34+.026)a=clamp(a,-1.28,1.28)
      const dx=length*Math.sin(a)/steps,dy=length*Math.cos(a)/steps
      const r=length*(1-i/steps*.67)*.014
      stems.push([x,y,x+dx,y+dy,r])
      x+=dx;y+=dy
      a+=range(-.31,.31)
      if(order>0){
        shoot(x,y,a+dir*range(.51,1.15),length*range(.37,.74),order-1)
        if(i===steps-1)shoot(x,y,a-dir*.56,length*.49,order-1)
      }else{
        for(let n=0;n<(j===2?4:2);n++){
          let ang=a+dir*(n%2?1:-1)*range(.15,1.52)
          const h=size*range(.77,1.26)*(j===2?.63:1)
          if(y<h*1.59)ang=clamp(ang,-1.23,1.23)
          const u=x+h*Math.sin(ang)*.31,v=y+h*Math.cos(ang)*.31
          stems.push([x,y,u,v,.0016])
          blade(u,v,ang,h,depth+range(-.55,.55))
        }
      }
    }
  }
  if(col===0)for(let n=0;n<4;n++){
    const u=(n%2)*.5+.25
    const v=(n>>1)*.5+.045
    tips.push([u,v,0,j===1?.289:.446,.418,n,4,0])
  }
  else{
    const count=[0,1,2,2,3][col]
    for(let i=0;i<count;i++)shoot(0,0,range(-.1,.1)+(i-.5*(count-1))*.57,.68,[0,1,1,2,3][col])
  }
  let xmax=.42,ymax=.72
  for(const [x,y,a,w,h] of tips){
    xmax=Math.max(xmax,Math.abs(x)+w*.51,Math.abs(x+h*Math.sin(a))+w*.51)
    ymax=Math.max(ymax,y+h*Math.cos(a)+w*.49*Math.abs(Math.sin(a)))
  }
  const sx=col?.483*side/xmax:side,sy=col?.942*side/ymax:side
  const X=(x:number)=>col?side*.5+x*sx:x*side,Y=(y:number)=>col?side*.979-y*sy:side-y*side
  c.lineCap='round'
  for(const [x,y,u,v,r] of stems){
    c.strokeStyle=j===2?'#654434':'#634524'
    c.lineWidth=Math.max(.74,sy*r)
    c.beginPath();c.moveTo(X(x),Y(y));c.lineTo(X(u),Y(v));c.stroke()
    micro.lineWidth=c.lineWidth;micro.beginPath();micro.moveTo(X(x),Y(y));micro.lineTo(X(u),Y(v));micro.stroke()
  }
  tips.sort((a,b)=>a[7]-b[7])
  for(const [x,y,a,w,h,k,light] of tips){
    const px=X(x),py=Y(y)
    c.save();c.translate(px,py);c.scale(sx/side,sy/side);c.rotate(a)
    c.drawImage(lit[j][k][light],-side*w*.5,-side*h,side*w,side*h)
    c.restore()
    const bin=Math.round(angles*a/(2*Math.PI))
    const facing=(bin%angles+angles)%angles
    micro.save();micro.translate(px,py);micro.scale(sx/side,sy/side);micro.rotate(a)
    micro.drawImage(normals[j][k*angles+facing],-side*w*.5,-side*h,side*w,side*h)
    micro.restore()
  }
  const microBytes=Buffer.from(micro.getImageData(0,0,side,side).data.buffer)
  for(let y=0;y<side;y++)microBytes.copy(detail,side*4*((j*side+y)*5+col),y*side*4,(y+1)*side*4)
  const data=c.getImageData(0,0,side,side).data
  const bg=j===2?[174,126,142]:[74,94,49]
  let solid=0
  for(let k=0;k<data.length;k+=4){
    if(data[k+3]>65)solid++
    if(data[k+3]<22){
      data[k]=bg[0];data[k+1]=bg[1];data[k+2]=bg[2];data[k+3]=12
    }
  }
  console.log(j,col,tips.length,Math.round(100*solid/side/side)+'%')
  const bytes=Buffer.from(data.buffer)
  for(let y=0;y<side;y++)bytes.copy(atlas,side*4*((j*side+y)*5+col),y*side*4,(y+1)*side*4)
}
await sharp(detail,{raw:{width:side*5,height:side*3,channels:4}}).removeAlpha().resize(1920,1152)
  .webp({quality:91,smartSubsample:true,effort:5}).toFile(out+'blades.webp')
await sharp(atlas,{raw:{width:side*5,height:side*3,channels:4}}).webp({quality:83,alphaQuality:88,effort:5}).toFile(out+'shoots.webp')
await sharp(out+'shoots.webp').flatten({background:'#9caebb'}).resize(1450).png().toFile(proof+'shoots.png')
