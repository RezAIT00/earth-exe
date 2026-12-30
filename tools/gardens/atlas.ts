// Offline-only atlas. Sources, license and rebuild notes are in docs/credits-gardens.txt.
import { existsSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import sharp from 'sharp'
import { clamp, rng } from '../../src/core/math'

const cache='artifacts/gardens/',out='public/gardens/'
for(const dir of [cache,out])mkdirSync(dir,{recursive:true})
const n=320,N=n*4,R=rng(565771),pi=Math.PI
const source=await sharp('public/botany/beds.webp').resize(N,N).ensureAlpha().raw().toBuffer()
const pixels=Buffer.from(source)
function index(id:number,x:number,y:number){
  return (((id>>2)*n+y)*N+(id%4)*n+x)*4
}
function ink(id:number,x:number,y:number,r:number,g:number,b:number,a=1) {
  if(x<0||x>=n||y<0||y>=n)return
  const i=index(id,x,y),old=pixels[i+3]/255*(1-a)
  pixels[i]=clamp((r*a+pixels[i]*old)/(a+old||1),0,255)
  pixels[i+1]=clamp((g*a+pixels[i+1]*old)/(a+old||1),0,255)
  pixels[i+2]=clamp((b*a+pixels[i+2]*old)/(a+old||1),0,255)
  pixels[i+3]=Math.round(255*(a+old))
}
for(const id of [5,6,8,9,11,12])for(let y=0;y<n;y++)pixels.fill(0,index(id,0,y),index(id,n,y))

// Pinched basal lobes, pleated midrib and a broken cream margin on each hosta.
// The surface grain comes from a scanned leaf in the original plant atlas.
for(let y=4;y<n-4;y++)for(let x=4;x<n-4;x++){
  const u=x/n*2-1,t=1-y/n,a=Math.abs(u),k=index(0,98+Math.floor(x*.38),78+Math.floor(y*.52))
  const texture=.76+source[k+1]/505+(R()-.5)*.07
  const w=Math.pow(Math.sin(t*pi),.59)*(1.34-.88*t)+Math.sin(t*85+u)*.008
  const r=a/w,fold=(u/w)*17+Math.sin(15*t)*.15
  const vein=Math.pow(Math.abs(Math.cos(fold)),29)*.27+.15*Math.sin(fold*2)
  const edge=clamp((r-.828+.052*Math.sin(t*38+u*4)+.034*Math.sin(t*111))*26,0,1)
  const v=texture*(.89+vein+.25*Math.exp(-a*109))
  if(r<1&&t>.036+.073*Math.exp(-((r-.4)**2)*29))ink(5,x,y,(74+136*edge)*v,(129+89*edge)*v,(76+47*edge)*v)
  // A single freckled, striated tepal. The six lobes and stamens are geometry.
  const f=u/(Math.sin(t*pi)**.73*(.52+t*.84))
  if(Math.abs(f)<.93+Math.sin(t*57)*.032) {
    const s=.89+.08*Math.cos(f*7.6)+.035*Math.cos(f*72)+.1*R()
    ink(6,x,y,263*s,(94+122*Math.exp(-t*4)+39*Math.exp(-9*a)+42*Math.abs(f))*s,(19+29*t+17*a)*s)
  }
  // Lobed creeper, with a pale venation pattern radiating from the petiole.
  const h=u*.69,j=t-.38,angle=Math.atan2(h,j),rad=Math.hypot(h,j)
  const shape=(.62+.18*Math.cos(5*angle)+.028*Math.sin(angle*26))*(.697+.31*Math.cos(angle))
  if(rad<shape*.72){
    const veins=.23*Math.pow(Math.abs(Math.cos(angle*2.5)),166)+.21*Math.exp(-Math.abs(h)*101)
    const g=texture*(.78+.23*rad+veins+.075*Math.cos(10*angle+rad*44))
    ink(12,x,y,78*g,131*g,58*g)
  }
}
for(let i=0;i<48;i++){
  const x=120+R()*80|0,y=145+R()*92|0
  for(let j=-2;j<=2;j++)ink(6,x,y+j,106,47,15,.73)
}
// Tonal corollas, built from the scanned periwinkle. Pack a whole shaded
// lacecap and a separate floret for the curved outer rim of each bloom.
function flower(tile:number,x:number,y:number,r:number,angle:number,light:number) {
  const c=Math.cos(angle),s=Math.sin(angle)
  for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
    const u=.5+(c*i+s*j)/(2*r),v=.5+(c*j-s*i)/(2*r)
    if(u<0||u>=1||v<0||v>=1)continue
    const k=index(8,u*n|0,v*n|0)
    if(source[k+3]<8)continue
    const shade=light*(source[k]*.38+source[k+1]*.61)*(1-.09*j/r)
    ink(tile,x+i|0,y+j|0,shade*1.02,shade,shade*.987,source[k+3]/255)
  }
}
for(let j=132;j>=0;j--){
  const a=j*2.39996,t=Math.sqrt(j/132),r=t*(132+R()*7)
  flower(8,160+r*Math.cos(a),160+r*Math.sin(a),15+R()*11|0,a,.74+R()*.43-.19*t)
}
flower(9,160,160,155,.07,1.16)
// Tall tapered racemes, individually placed on flexible stalks.
for(let j=0;j<79;j++){
  const a=j*2.39996,t=j/79,x=160+Math.sin(a)*(71-55*t)
  flower(11,x,269-229*t,Math.floor((39-18*t)*(.8+R()*.47)),a,.72+.34*R()+.24*t)
}
for(const [id,name] of [[14,'sandstone_blocks_05'],[15,'wood_chip_path']] as const){
  const file=cache+name+'.jpg'
  if(!existsSync(file))execFileSync('curl',['-fsSL','--retry','2',
    'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'+name+'/'+name+'_diff_1k.jpg','-o',file])
  const scan=sharp(file)
  if(id===14)scan.extract({left:311,top:178,width:465,height:137})
  else scan.extract({left:82,top:100,width:677,height:677})
  const p=await scan.resize(n,n,{fit:'fill'}).sharpen().raw().toBuffer()
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const k=(x+y*n)*3
    ink(id,x,y,p[k],p[k+1],p[k+2])
  }
}
// Expand cutout colours into the first mip gutters to avoid black matte seams.
for(const id of [5,6,8,9,11,12]){
  const queue:number[]=[],seen=new Uint8Array(n*n)
  for(let i=0;i<n*n;i++)if(pixels[index(id,i%n,i/n|0)+3]>78){queue.push(i);seen[i]=1}
  let p=0
  for(let pass=0;pass<7;pass++){
    const end=queue.length
    while(p<end){
      const t=queue[p++],a=index(id,t%n,t/n|0)
      for(const j of [t-n,t+n,t+1,t-1]){
        if(j<0||j>=n*n||seen[j])continue
        queue.push(j);seen[j]=1
        const b=index(id,j%n,j/n|0)
        pixels[b]=pixels[a];pixels[b+1]=pixels[a+1];pixels[b+2]=pixels[a+2]
        pixels[b+3]=Math.max(1,pixels[b+3])
      }
    }
  }
}
await sharp(pixels,{raw:{width:N,height:N,channels:4}}).webp({quality:87,alphaQuality:98,effort:5}).toFile(out+'cultivars.webp')
await sharp(out+'cultivars.webp').flatten({background:'#76797a'}).resize(840).png().toFile(cache+'atlas.png')

