/**
 * Offline cutout atlas. The four Poly Haven sources are listed in
 * docs/credits-streets.txt. No runtime requests to third-party servers.
 */
import sharp from 'sharp'
import { mkdir,readFile,writeFile } from 'node:fs/promises'
import { rng,clamp } from '../../src/core/math.ts'

const src='artifacts/streets/source/', out='public/streets/'
await mkdir(src,{recursive:true})
await mkdir(out,{recursive:true})
async function asset(id:string,type:string) {
  const filename=id+'_'+type+'_1k.jpg'
  const folder=id.startsWith('shrub')?'Models':'Textures'
  const url='https://dl.polyhaven.org/file/ph-assets/'+folder+'/jpg/1k/'+id+'/'+filename
  try { return await readFile(src+filename) } catch { /* cache miss */ }
  const r=await fetch(url,{headers:{'User-Agent':'EarthStreetStudy/1.0 (offline tree material curation)'}})
  if(!r.ok) throw new Error(url+' '+r.status)
  const bytes=Buffer.from(await r.arrayBuffer())
  await writeFile(src+filename,bytes)
  return bytes
}

if(!process.argv.includes('--leaves')) {
  const bark=[],normals=[]
  for(const [id,left] of [['bark_platanus',0],['jolcham_oak_bark_01',1024]] as const) {
    const width=1024,height=1024
    const layer=async(type:string)=>sharp(await asset(id,type)).resize(width,height,{fit:'fill'})
    const rgb=await (await layer('diff')).removeAlpha().raw().toBuffer()
    const ao=await (await layer('ao')).greyscale().raw().toBuffer()
    const normal=await (await layer('nor_gl')).removeAlpha().raw().toBuffer()
    const relief=await (await layer('disp')).greyscale().raw().toBuffer()
    // Retain the two tangent components. Normalize the narrow displacement
    // range of each photogrammetric scan into the remaining channel.
    for(let i=0;i<ao.length;i++) {
      const height=left?(relief[i]-130)*2.6:(relief[i]-165)*16
      normal[i*3+2]=clamp(128+height,0,255)
      const shadow=(left?.51:.22)+.82*ao[i]/255+.00055*height
      for(let c=0;c<3;c++) {
        const k=i*3+c
        rgb[k]=clamp(rgb[k]*shadow+[5,4,2][c],0,255)
      }
    }
    const encode=(b:Buffer)=>sharp(b,{raw:{width,height,channels:3}}).png().toBuffer()
    bark.push({input:await encode(rgb),left,top:0})
    normals.push({input:await encode(normal),left,top:0})
  }
  for(const [name,layers] of [['bark',bark],['relief',normals]] as const) {
    await sharp({create:{width:2048,height:1024,channels:3,background:'#888'}})
      .composite(layers).webp({quality:name==='bark'?89:92,effort:5}).toFile(out+name+'.webp')
  }
}

// Coordinates on the original scans. A leaf is parameterised by the petiole
// and apex rather than the centre of its bounding box.
const scans=[
  [[610,405,584,17,270],[372,817,345,422,300],[831,780,876,407,249],[844,353,804,134,154]],
  [[521,639,485,416,127],[310,930,294,659,105],[625,894,585,703,112],[462,942,428,720,129]]
]
const n=512, cols=5, pixels=Buffer.alloc(n*n*cols*2*4)
const veins=Buffer.alloc(n*n*cols*2*3,128),tiltRand=rng(1529736)
type Blade={x:number;y:number;ang:number;length:number;width:number;type:number;shade:number}
type Stem={x:number;y:number;u:number;v:number;r:number}
const rand=rng(876346)
const cloth=(n:number)=>rand()*n*2-n
for(let species=0;species<2;species++) {
  const id=species===0?'shrub_01':'shrub_04'
  const diffuse=await sharp(await asset(id,'diff')).removeAlpha().raw().toBuffer()
  const detail=await sharp(await asset(id,'nor_gl')).removeAlpha().raw().toBuffer()
  const alpha=await sharp(await asset(id,'alpha')).greyscale().raw().toBuffer()
  // Follow just the blade that contains this vein. Adjacent UV islands on
  // the source sheet can otherwise leave floating triangles near a petiole.
  const masks=scans[species].map(([bx,by,tx,ty])=>{
    const mask=new Uint8Array(alpha.length)
    const queue=[Math.round((by+ty)*.5)*1024+Math.round((bx+tx)*.5)]
    while(queue.length) {
      const n=queue.pop()!
      if(n<0||n>=alpha.length||mask[n]||alpha[n]<158) continue
      mask[n]=1
      queue.push(n-1,n+1,n-1024,n+1024)
    }
    return mask
  })
  for(let col=0;col<cols;col++) {
    const blades:Blade[]=[], stems:Stem[]=[]
    // Project a whorl of branchlets. Each fan has a shadowed interior,
    // a lit fringe and its own local tilt. Keep gaps between the fingers
    // of the whorl so the silhouette also breaks up at coarse mip levels.
    const span=[0,.168,.077,.043,.029][col]*(species?1.09:1)
    function blade(x:number,y:number,ang:number,length:number,type:number,shade:number) {
      const width=length*(species ? .62 : 1.12)*(col===0 ? .88 : .32+.67*Math.sqrt(rand()))
      blades.push({x,y,ang,length,width,type,shade})
    }
    if(col===0) {
      for(let i=0;i<4;i++)blade(.25+.5*(i%2),.473+.5*(i>>1),0,.439,i,1.06)
    } else {
      const fans=[0,1,4,11,19][col]
      for(let i=0;i<fans;i++) {
        const phi=2.4*i+species+cloth(.26),rho=Math.sqrt((i+.2)/fans)
        const cx=col===1?.5:.5+Math.cos(phi)*rho*.341,cy=col===1?.53:.493+Math.sin(phi)*rho*.326
        const bx=.5+cloth(.008)+(cx-.5)*.32,by=.787+cloth(.043)+(cy-.5)*.19
        const side=rand()>.5?1:-1
        const shade=.79+.155*rho+cloth(.181)
        if(col<4)stems.push({x:.5,y:.98,u:bx,v:by,r:col>=3?.0022:.0045},{x:bx,y:by,u:cx,v:cy,r:col>=3?.0016:.0034})
        const shoots=[0,6,7,8,17][col]
        for(let j=0;j<shoots;j++) {
          let a=side*(j*2.39996+phi)+cloth(.34)
          const radial=Math.sqrt((j+.4)/shoots)
          const reach=[0,.247,.179,.139,.128][col]*radial
          const endX=cx+reach*Math.sin(a),endY=cy-reach*Math.cos(a)
          let x=cx,y=cy
          const ambient=shade*(.84+.29*radial+cloth(.154))
          const count=col===1?4:col===2?5:col===3?6:7
          for(let k=0;k<count;k++) {
            const t=(k+1)/count
            const dx=(endX-cx)/count+cloth(.007),dy=(endY-cy)/count+cloth(.007)
            stems.push({x,y,u:x+dx,v:y+dy,r:Math.max(.00084,span*(.031-.022*t))})
            x+=dx;y+=dy
            a+=cloth(.23)
            const size=span*(1+.11*t+cloth(.24))
            const lum=ambient*(.86+t*.226)
            const s=k%2?-1:1
            blade(x,y,a+s*(.98+cloth(.65)),size,rand()*4|0,lum*(1+cloth(.215)))
            if(!species||rand()>.21)blade(x,y,a-s*(.93+cloth(.55)),size*(.96+cloth(.19)),rand()*4|0,lum*(1+cloth(.22)))
            if(k===count-1)blade(x,y,a,size*.9,rand()*4|0,lum*1.09)
          }
        }
      }
    }

    // Fit the whole spray before rasterizing. A tiny border at both ends
    // keeps a grazing angle from sampling the adjacent tile.
    let width=.001,top=.001,bottom=col===4?.6:.98
    for(const b of blades) {
      const sn=Math.sin(b.ang),cs=Math.cos(b.ang)
      for(const t of [0,1]) {
        width=Math.max(width,Math.abs(b.x-.5+sn*b.length*t)+Math.abs(cs*b.width*.64))
        top=Math.max(top,.98-b.y+cs*b.length*t+Math.abs(sn*b.width*.64))
        bottom=Math.max(bottom,b.y-cs*b.length*t+Math.abs(sn*b.width*.64))
      }
    }
    const sx=col===0?n:n*.485/width,sy=col===0?n:n*.964/(top+bottom-.98)
    const X=(u:number)=>.5*n+sx*(u-.5),Y=(v:number)=>col===0?v*n:.982*n+sy*(v-bottom)
    // WebP encoders may replace *fully* transparent RGB with white. Preserve
    // a dark green gutter under the cutout so minification cannot pull that
    // white into twig silhouettes. The mask cutoff is much higher than 5/255.
    const tile=Buffer.alloc(4*n*n,Buffer.from([34,54,27,5]))
    const normals=Buffer.alloc(n*n*3,128)
    for(const b of stems) {
      const dx=X(b.u)-X(b.x),dy=Y(b.v)-Y(b.y),s=dx*dx+dy*dy
      const radius=Math.max(.67,b.r*sx)
      for(let y=Math.floor(Y(Math.min(b.y,b.v))-radius);y<Y(Math.max(b.y,b.v))+radius;y++)
        for(let x=Math.floor(X(Math.min(b.x,b.u))-radius);x<X(Math.max(b.x,b.u))+radius;x++) {
          const tx=x-X(b.x),ty=y-Y(b.y),t=clamp((tx*dx+ty*dy)/s,0,1)
          if((tx-dx*t)**2+(ty-dy*t)**2>radius*radius)continue
          const p=(y*n+x)*4
          tile[p]=73;tile[p+1]=62;tile[p+2]=44;tile[p+3]=255
        }
    }
    // Build palmate blades from the scanned serrated lamina. Reproject
    // the whole vein network into each lobe and join the five midribs at
    // one petiole. The second row keeps a narrow, simple, pointed blade.
    for(const b of blades) {
      const [bx,by,tx,ty,w]=scans[species][b.type]
      const sn=Math.sin(b.ang),cs=Math.cos(b.ang)
      const len=Math.hypot(tx-bx,ty-by)
      const tilt=col?(tiltRand()-.5)*154:0,curl=col?(tiltRand()-.5)*116:0
      const warm=cloth(9), skew=cloth(.063)
      const lobes=species ? [[0,1,1]] : [
        [-1.32+skew,.38,.252],[1.30+skew,.43,.25],[-.85+skew,.636,.342],[.84+skew,.67,.367],[0,1,.52]
      ]
      const radius=b.length*1.23
      for(const [theta,h,d] of lobes) {
        const s=Math.sin(theta),c=Math.cos(theta)
        const cx=Math.cos(b.ang+theta),cy=Math.sin(b.ang+theta)
        for(let y=Math.max(0,Math.floor(Y(b.y-radius)));y<Math.min(n,Y(b.y+radius));y++)
          for(let x=Math.max(0,Math.floor(X(b.x-radius)));x<Math.min(n,X(b.x+radius));x++) {
            const dx=(x-X(b.x))/sx,dy=(y-Y(b.y))/sy
            const a=(dx*cs+dy*sn)/b.width, r=(dx*sn-dy*cs)/b.length
            const t=theta===0?0:.235
            const u=(a*c-(r-t)*s)/d,v=(a*s+(r-t)*c)/h
            if(v<0||v>1.007||Math.abs(u)>.62)continue
            const width=species?u*(1+.042*Math.sin(v*102)+1.7*Math.max(0,v-.72)):u
            const ix=Math.round(bx+(tx-bx)*v-(ty-by)/len*width*w)
            const iy=Math.round(by+(ty-by)*v+(tx-bx)/len*width*w)
            const j=iy*1024+ix
            if(!masks[b.type][j])continue
            const p=4*(y*n+x),i=j*3
            const value=diffuse[i+1]*.72+diffuse[i]*.28
            const grade=b.shade*(.89+v*.19+u*.17)*(theta===0?1:.96)
            // The scans were captured in sun. Recover a summer albedo
            // and retain vein contrast before applying in-scene lighting.
            const green=clamp(108+(value-(species?126:139))*.75,62,156)
            tile[p]=clamp(grade*(green*.76+warm+.11*(diffuse[i]-value)),0,201)
            tile[p+1]=clamp(grade*green,0,208)
            tile[p+2]=clamp(grade*(green*.429+.10*diffuse[i+2]-warm*.5),0,157)
            tile[p+3]=255
            // Rotate the measured vein and midrib normals into the shoot
            // frame. Larger sprays retain the tilt of each leaf, so that
            // reflected sunlight varies across a single folded frond.
            const nx=(detail[i]-128)*.69+u*62+tilt
            const ny=(detail[i+1]-128)*.69+v*19-9+curl
            const q=(y*n+x)*3
            normals[q]=clamp(128+nx*cx+ny*cy,0,255)
            normals[q+1]=clamp(128+ny*cx-nx*cy,0,255)
            normals[q+2]=clamp(128+(grade-.92)*118,0,255)
          }
      }
    }
    for(let j=0;j<n;j++)normals.copy(veins,3*((species*n+j)*cols*n+col*n),j*n*3,(j+1)*n*3)
    let alphaCount=0
    for(let p=3;p<tile.length;p+=4)if(tile[p]>100)alphaCount++
    console.log(id,col,blades.length,Math.round(alphaCount/(n*n)*100)+'%')
    for(let j=0;j<n;j++) tile.copy(pixels,4*((species*n+j)*cols*n+col*n),j*n*4,(j+1)*n*4)
  }
}
await sharp(pixels,{raw:{width:n*cols,height:n*2,channels:4}}).webp({quality:91,alphaQuality:100,effort:5}).toFile(out+'plane.webp')
await sharp(veins,{raw:{width:n*cols,height:n*2,channels:3}}).resize(1600,640)
  .webp({quality:91,effort:5}).toFile(out+'veins.webp')
const qa='artifacts/foliageD/streets/'
await mkdir(qa,{recursive:true})
await sharp(out+'plane.webp').flatten({background:'#a6b4be'}).resize(1500).png().toFile(qa+'atlas.png')

