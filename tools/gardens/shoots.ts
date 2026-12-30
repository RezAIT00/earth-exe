// Run with tsx. The first run caches the original woodland texture sheets.
// Generate overlapping twigs, a denser whorl, elevation and overhead views of
// each habit. These share leaf masks and colours across all viewing distances.
import { mkdirSync } from 'node:fs'
import sharp from 'sharp'
import { clamp, rng } from '../../src/core/math'
import { woodland } from './woodland'

const n=320,scale=3,N=scale*n,out=n*6
const save='artifacts/foliageD/gardens'
mkdirSync(save,{recursive:true})
const source=await sharp('public/gardens/cultivars.webp').ensureAlpha().raw().toBuffer()
const atlas=Buffer.alloc(out*n*8*4)
function pack(id:number,tex:Buffer){
  for(let y=0;y<n;y++)tex.copy(atlas,4*((Math.floor(id/6)*n+y)*out+id%6*n),y*n*4,(y+1)*n*4)
}
for(let id=0;id<16;id++){
  const tex=Buffer.alloc(n*n*4)
  for(let y=0;y<n;y++){
    const k=((Math.floor(id/4)*n+y)*n*4+id%4*n)*4
    source.copy(tex,y*n*4,k,k+n*4)
  }
  // Reduce the bleached cast on the photographed grasses. Keep the tiny
  // warmer seed heads and darker pleats at the base of each tuft.
  if(id===7||id===10)for(let j=0;j<tex.length;j+=4){
    const t=Math.floor(j/(4*n))/n
    tex[j]*=(id===7?.62:.77)-t*.135
    tex[j+1]*=.82-t*.106
    tex[j+2]*=.69-t*.127
  }
  // Cream variegation reads as a continuous bright line in the mip chain.
  // Preserve the midrib but temper the contrasting margin in direct sun.
  if(id===5)for(let j=0;j<tex.length;j+=4){
    const edge=clamp((tex[j]-86)/74,0,1)
    tex[j]=Math.min(255,tex[j]*(1.16-.46*edge))
    tex[j+1]*=.96-.2*edge
    tex[j+2]*=.9
  }
  pack(id,tex)
}

const colors=[[92,112,59],[74,94,59],[74,105,60],[103,118,64]]
const pi=Math.PI
function shoots(species:number,mode:number){
  const rnd=rng(218617+917*mode+312*species)
  const needle=species===1,broad=species===2,open=species===3
  const [red,green,blue]=colors[species]
  const image=Buffer.alloc(N*N*4)
  const paint=(x:number,y:number,r:number,g:number,b:number)=>{
    const k=(x+y*N)*4
    image[k]=clamp(r,1,255);image[k+1]=clamp(g,1,255);image[k+2]=clamp(b,1,255);image[k+3]=255
  }
  function wood(x:number,y:number,u:number,v:number,r:number,l:number){
    const k=Math.max(2,Math.ceil(Math.hypot(x-u,y-v)*N*1.26))
    for(let i=0;i<=k;i++){
      const t=i/k,a=Math.floor((x+(u-x)*t)*N),b=Math.floor((y+(v-y)*t)*N)
      const radius=r*(1-.76*t)*N
      for(let j=Math.ceil(-radius);j<=radius;j++)for(let p=Math.ceil(-radius);p<=radius;p++){
        if(j*j+p*p>radius*radius||a+j<=0||b+p<=0||a+j>=N||b+p>=N)continue
        paint(a+j,b+p,l*87,l*79,l*45)
      }
    }
  }
  function leaf(x:number,y:number,a:number,length:number,v:number){
    x*=N;y*=N;length*=N
    const w=length*(needle?.056:broad?.414:open?.209:.279)*(.58+.56*rnd())
    const c=Math.cos(a),s=Math.sin(a),height=.5*length
    const X=x+height*s,Y=y-height*c
    const dx=Math.ceil(Math.abs(w*c)+Math.abs(height*s)),dy=Math.ceil(Math.abs(w*s)+Math.abs(height*c))
    const tint=rnd()-.5,l=v*(.64+.81*rnd()),tilt=(rnd()-.5)*.42
    const r=(red+20*tint)*l,g=(green+9*tint)*l,b=(blue-17*tint)*l
    const x0=Math.max(1,Math.floor(X-dx)),x1=Math.min(N-2,Math.ceil(X+dx))
    const y0=Math.max(1,Math.floor(Y-dy)),y1=Math.min(N-2,Math.ceil(Y+dy))
    const unit=1/Math.max(1,w)
    for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
      const t=((i-X)*s-(j-Y)*c)/height
      const f=((i-X)*c+(j-Y)*s)*unit
      if(Math.abs(t)>.995||f*f+(needle?t**4+.27*t:t*t)>1.02)continue
      let texture=1
      if(!needle){
        const col=Math.floor((f+1)*.49*n)+(broad||open?0:n)
        const row=Math.floor((1-t)*.49*n)
        const k=(row*4*n+col)*4
        if(source[k+3]<112)continue
        texture=clamp(.18+source[k+1]/(broad||open?182:117),.52,1.48)
      }
      const light=(1+.17*t+tilt*f-.12*Math.abs(f))*texture
      paint(i,j,r*light,g*light,b*light)
    }
  }
  function tip(x:number,y:number,a:number,s:number,l:number){
    const u=x+Math.sin(a)*s,v=y-Math.cos(a)*s
    wood(x,y,u,v,s*.012,l)
    const count=needle?28:broad?4:open?6:8
    const bow=rnd()-.5
    for(let j=0;j<count;j++){
      const k=.09+.87*j/count
      const curl=a+bow*k
      for(const side of [-1,1]){
        const b=curl+side*(1.22-.7*k+.52*(rnd()-.48))
        const len=(needle?.293:broad?.571:open?.434:.397)*s*(.71+.48*rnd())*(1-.29*k*k)
        const t=k+rnd()*.038
        leaf(x+(u-x)*t,y+(v-y)*t,b,len,l*(.63+(needle?.69:.54)*k))
      }
    }
    leaf(u,v,a,s*.23,l*1.19)
  }
  function spray(x:number,y:number,a:number,s:number,l:number){
    const u=x+Math.sin(a)*s*.58,v=y-Math.cos(a)*s*.58
    wood(x,y,u,v,s*.012,l)
    for(let j=0;j<6;j++){
      const t=.17+j*.146
      const dir=a+(j%2?1:-1)*(1.2-.74*t)+(rnd()-.5)*.31
      tip(x+(u-x)*t,y+(v-y)*t,dir,s*(.48+.18*rnd()-.172*t),l*(.77+.33*rnd()))
    }
    tip(u,v,a+.35*(rnd()-.5),s*.32,l*1.16)
  }
  if(mode<2){
    if(mode===0)spray(.50,.949,-.065,.759,1)
    else{
      spray(.49,.936,-.421,.54,.87)
      spray(.5,.94,.44,.54,1.01)
      spray(.51,.94,.046,.694,1.03)
    }
  }else if(mode===2){
    for(let i=0;i<9;i++){
      const a=i*2.39996
      spray(.50+Math.sin(a)*.066,.706+Math.cos(a)*.077,Math.sin(a)*.84,.281+rnd()*.178,.66+.44*i/8)
    }
  }else{
    // A 3D profile projected in elevation or plan. Draw the back hemisphere
    // first, then the small outermost clusters with nuanced light and age.
    const above=mode===4
    const count=open?62:needle?83:94
    for(let i=0;i<count;i++){
      const depth=i/(count-1)*2-1,t=i*2.39996+rnd()*.19
      const width=Math.sqrt(1-depth*depth)
      const dx=width*Math.sin(t),dy=width*Math.cos(t)
      const ox=.5+dx*(needle&&!above?.193:.253)*(needle&&!above?1+dy*.35:1)
      const oy=(above?.5:.535)+dy*(above?.261:.279)
      const a=above?Math.atan2(dx,-dy):dx*1.43+dy*.28
      const l=.64+(.4*depth-.27*dy)*.86+.14*rnd()
      const len=.134+rnd()*.073
      if(!above&&i<10)wood(.499+.059*Math.sin(t),.97,ox,oy,.006,.77)
      spray(ox,oy,a,len,l)
    }
    if(above)for(let i=0;i<15;i++){
      const a=i*2.39996
      spray(.5+.09*Math.sin(a),.5+.09*Math.cos(a),a,.121+rnd()*.064,.94+.29*rnd())
    }
  }
  return sharp(image,{raw:{width:N,height:N,channels:4}}).resize(n,n).raw().toBuffer()
}
for(let species=0;species<4;species++)for(let mode=0;mode<5;mode++){
  const tile=await shoots(species,mode)
  // Dilate leaf hues under transparent texels. Otherwise bilinear filtering
  // pulls black into the rims and the distant mip levels lose their foliage.
  const queue:number[]=[],seen=new Uint8Array(n*n)
  for(let i=0;i<n*n;i++){
    const a=tile[i*4+3]
    if(a>82){queue.push(i);seen[i]=1}
    tile[i*4+3]=Math.min(255,Math.round(a*(mode<2?1.24:1.09)))
  }
  let p=0
  for(let pass=0;pass<14;pass++){
    const end=queue.length
    while(p<end){
      const k=queue[p++]
      for(const j of [k-1,k+1,k-n,k+n]){
        if(j<0||j>=n*n||seen[j]||Math.abs(j%n-k%n)>1)continue
        queue.push(j);seen[j]=1
        for(let c=0;c<3;c++)tile[j*4+c]=tile[k*4+c]
        tile[j*4+3]=Math.max(1,tile[j*4+3])
      }
    }
  }
  pack(16+species*5+mode,tile)
}
const file='src/systems/gardens/shoots.webp'
const scans=await woodland(n)
scans.copy(atlas,out*out*4)
await sharp(atlas,{raw:{width:out,height:n*8,channels:4}}).webp({quality:90,alphaQuality:97,effort:5}).toFile(file)
await sharp(file).resize(1200).flatten({background:'#bab8ae'}).png().toFile(save+'/shoots.png')
