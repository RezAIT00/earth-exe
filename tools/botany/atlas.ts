// Offline only. Run with tsx tools/botany/atlas.ts. No game-time asset requests outside the build.
import { existsSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import sharp from 'sharp'
import { rng, clamp } from '../../src/core/math'

const cache='artifacts/botany/', dir='public/botany/'
for (const path of [cache,dir]) mkdirSync(path,{recursive:true})
const n=384, N=n*4, rand=rng(505479), tau=Math.PI*2
const out=Buffer.alloc(4*N*N)
type Source = {w:number;h:number;data:Buffer}

async function load(id:string) {
  const base=cache+id
  for(const [ext,kind] of [['jpg','diff'],['png',id==='periwinkle_plant'?'opacity':'alpha']]) {
    const url='https://dl.polyhaven.org/file/ph-assets/Models/'+ext+'/1k/'+id+'/'+id+'_'+kind+'_1k.'+ext
    if (!existsSync(base+'.'+ext)) execFileSync('curl',['-fsSL','--retry','2',url,'-o',base+'.'+ext])
  }
  const alpha=await sharp(base+'.png').greyscale().raw().toBuffer()
  const rgba=await sharp(base+'.jpg').joinChannel(alpha,{raw:{width:1024,height:1024,channels:1}}).raw().toBuffer()
  return (x:number,y:number,w:number,h:number,rot=0):Source=>{
    const data=Buffer.alloc(4*w*h)
    for(let j=0;j<h;j++) for(let i=0;i<w;i++){
      const a=((y+j)*1024+x+i)*4,b=rot?((w-i-1)*h+j)*4:(j*w+i)*4
      rgba.copy(data,b,a,a+4)
    }
    return {w:rot?h:w,h:rot?w:h,data}
  }
}
const shrub=await load('shrub_01'), petal=await load('periwinkle_plant')
const fern=await load('fern_02'), grass=await load('grass_medium_01'), daisy=await load('flower_gazania')
const leaf=shrub(448,9,259,364),oval=petal(207,115,174,92,1)
const leaf2=shrub(725,406,228,334),frond=fern(313,25,162,774)
const plume=grass(847,7,81,149),clump=grass(209,766,266,137),flower=petal(293,245,251,255)
const sun=daisy(18,674,340,305), rush=grass(741,222,16,330)
for(let y=0;y<plume.h;y++)for(let x=0;x<plume.w;x++){
  if((y>94 && (x<22||x>44)) || y>118 && (x<25||x>35))plume.data[4*(y*plume.w+x)+3]=0
}
const tex=Buffer.alloc(n*n*4)
function ink(x:number,y:number,r:number,g:number,b:number,a:number) {
  if (x<3||x>=n-3||y<3||y>=n-3||a<=.01) return
  const k=4*(y*n+x),old=tex[k+3]/255*(1-a),sum=a+old
  tex[k]=clamp((r*a+tex[k]*old)/sum,0,255)
  tex[k+1]=clamp((g*a+tex[k+1]*old)/sum,0,255)
  tex[k+2]=clamp((b*a+tex[k+2]*old)/sum,0,255)
  tex[k+3]=Math.min(255,Math.round(sum*255))
}
function print(source:Source,x:number,y:number,w:number,h:number,angle:number,b=1,tint=[1,1,1]){
  const c=Math.cos(angle),s=Math.sin(angle)
  const x0=x+s*h*.5,y0=y-c*h*.5
  const a=(Math.abs(c*w)+Math.abs(s*h))*.5, z=(Math.abs(s*w)+Math.abs(c*h))*.5
  for(let j=Math.floor(y0-z);j<y0+z;j++)for(let i=Math.floor(x0-a);i<x0+a;i++){
    const u=((i-x0)*c+(j-y0)*s)/w+.5,v=((j-y0)*c-(i-x0)*s)/h+.5
    if(u<0||v<0||u>=1||v>=1)continue
    const k=(Math.floor(v*source.h)*source.w+Math.floor(u*source.w))*4,p=source.data
    const shade=b*(1.06-v*.14)
    ink(i,j,p[k]*shade*tint[0],p[k+1]*shade*tint[1],p[k+2]*shade*tint[2],p[k+3]/255)
  }
}
function finish(tile:number) {
  for(let j=0;j<n;j++){
    const target=4*((Math.floor(tile/4)*n+j)*N+(tile%4)*n)
    tex.copy(out,target,j*n*4,(j+1)*n*4)
  }
  tex.fill(0)
}
function full(tile:number,part:Source,tint=[1,1,1]){
  print(part,n*.5,n-6,n-12,n-12,0,1,tint)
  finish(tile)
}
function stem(x:number,y:number,x2:number,y2:number,w:number,t:number) {
  const steps=Math.ceil(Math.hypot(x-x2,y-y2)*1.5)
  for(let i=0;i<=steps;i++)for(let j=-w;j<=w;j+=.8){
    const a=i/steps,k=(1-j/w*.19)*t
    ink(Math.round(x+(x2-x)*a+j),Math.round(y+(y2-y)*a),112*k,108*k,53*k,.92)
  }
}
// Alternate shoots in an open fan. Deep shoots first, light-catching leaves last.
function twig(x:number,y:number,angle:number,len:number,small:boolean,light:number,order:number) {
  const steps=order?6:5
  for(let i=0;i<steps;i++){
    const a=angle+(rand()-.5)*.34, ox=x,oy=y
    x+=Math.sin(a)*len/steps
    y-=Math.cos(a)*len/steps
    const b=light*(.61+.54*i/steps)
    stem(ox,oy,x,y,order?1.7:.79,b)
    const side=i%2===0?1:-1
    if(order && i>0) {
      twig(x,y,angle+side*(.46+rand()*.58),len*(.47-i*.04+rand()*.17),small,light*(.77+rand()*.47),0)
    }
    if(!order || i>1){
      const size=len*(order?.16:.37)*(.84+rand()*.64)
      const p=small?oval:rand()<.72?leaf:leaf2
      const jitter=(rand()-.5)*.09
      print(p,x,y,size*(.46+rand()*.37),size,angle-side*(.54+rand()*1.17),
        b*(.72+rand()*.58)*(small?1.23:1),[.88+jitter,1,1.36])
      if(i===steps-1 || !order && rand()<.58)print(p,x,y,size*.66,size,angle+side*rand()*.98,b*1.06,[.89,1,1.24])
    }
  }
}
function fan(tile:number,count:number,small:boolean,spread:boolean) {
  for(let i=0;i<count;i++){
    const a=(i/(count-1)-.5)*(spread?2.5:1.22)+(rand()-.5)*.28
    const start=spread ? 304 : 366
    const h=(spread?209:247)*(1-Math.abs(a)*(spread?.53:.61))*(.8+rand()*.24)
    twig(192+Math.sin(a)*(spread?42:12),start-(spread?rand()*62:0),a,h,small,.84+rand()*.26,1)
  }
  finish(tile)
}
full(0,leaf,[.81,1,1.12])
full(1,oval,[.97,1.22,1.42])
fan(2,6,false,false)
fan(3,9,true,false)
fan(4,22,false,true)
full(5,frond,[1.24,1.39,1.42])
full(6,clump,[1.21,1.35,1.11])
// A many-bladed curved tuft, each blade using the colour profile of a scan.
for (let i=0;i<174;i++){
  const vx=rand()*2-1, x=192+vx*(20+rand()*49)
  const h=(.32+rand()*.67)*(355-124*Math.abs(vx)), sweep=vx*(40+rand()*82)
  const light=.89+rand()*.94, warm=rand()*.24
  for(let j=0;j<h;j++) {
    const t=j/h,w=(.51+rand()*.61)*(1-t**3)*1.6
    const p=4*(Math.floor((1-t)*(rush.h-1))*rush.w+7)
    const color=light*(.42+.7*Math.sqrt(t))
    for(let k=-w;k<=w;k+=.82){
      ink(Math.round(x+sweep*(.22*t+.78*t*t)+k),Math.round(373-j+Math.abs(sweep)*t**3*.43),
        color*(Math.max(57,rush.data[p])+9)*(.88+warm),color*(Math.max(73,rush.data[p+1])+11),color*(Math.max(22,rush.data[p+2])+8)*1.2,.96)
    }
  }
}
finish(7)
full(8,flower,[1.22,1.74,1.23])
full(9,sun,[1,1.21,1.55])
for(let i=0;i<15;i++) {
  const a=(rand()-.5)*.83, h=95+rand()*115
  const x=192+Math.sin(a)*212,y=170+rand()*110
  stem(192+Math.sin(a)*137,382,x,y,.72,.95)
  print(plume,x,y,55+rand()*48,h,a,1.55,[1,1,.94])
}
finish(10)
for(let i=0;i<22;i++){
  const a=(rand()-.5)*1.4,h=130+rand()*170
  const x=192+Math.sin(a)*157,y=357-h
  stem(192+Math.sin(a)*72,370,x,y,.88,.82)
  for(let j=0;j<4;j++){
    const w=28+rand()*24,t=rand()*.84
    print(oval,x-(x-192)*t*.48,y+h*t,w*.57,w,a+(j%2?1:-1)*.9,.97+rand()*.51)
  }
  if(rand()<.65)print(i%4?flower:sun,x,y+11,22+rand()*18,21+rand()*12,a,1.24,[1,1.38,1.2])
}
finish(11)
// A much shorter swath for lawns. Vary the blade silhouette, warmth and
// density across each row, with flattened pale tips among the upright blades.
{
  const random=rng(94938)
  for(let j=0;j<164;j++){
    const x=14+random()*356,side=(x-192)/179
    const h=(.33+.65*random())*(1-side**6*.74)*300
    const y=374-random()*48,fall=(random()-.5)*102+side*17
    const k=.65+random()*.47,warm=random()**4,w=.74+random()*.93
    for(let i=0;i<h;i++) {
      const t=i/h, px=x+fall*(t*.25+t*t*.75),width=w*(1-t**3)
      const b=4*(Math.floor((1-t)*(rush.h-1))*rush.w+7)
      const gloss=(.27+.84*t**.69)*k
      for(let bdx=-width;bdx<width;bdx+=.81) {
        const q=gloss*(bdx<0?.85:1.06)
        ink(Math.round(px+bdx),Math.round(y-i),
          q*(87+rush.data[b]*.25+warm*42),q*(123+rush.data[b+1]*.24+warm*10),q*(42+rush.data[b+2]*.26+warm*14),.99)
      }
    }
  }
  finish(12)
}
fan(13,30,true,true)
for(const tile of [14,15]){
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=4*(y*n+x)
    const v=tile===14 ? 204+rand()*33+Math.cos(y*.74)*5+Math.sin(x*.083)*4+(rand()<.035?-53:0)
        +Math.sin(x*.141+Math.cos(y*.12))*6+Math.cos(y*.047-x*.07)*7
      : 50+rand()*33+9*Math.sin(x*.18+y*.26)+13*Math.cos(y*.31-x*.13)
    tex[i]=v;tex[i+1]=v*(tile===14?.99:.76);tex[i+2]=v*(tile===14?.95:.48);tex[i+3]=255
  }
  if(tile===15)for(let i=0;i<320;i++) print(rand()<.6?leaf:oval,rand()*n,rand()*n,7+rand()*9,12+rand()*22,rand()*tau,.33+rand()*.4,[1.35,.8,.49])
  finish(tile)
}
// Propagate real edge colours into transparent texels. Alpha of one out of
// 255 preserves this gutter through WebP's transparent RGB optimization.
const visited=new Uint8Array(N*N),queue=new Uint32Array(N*N)
let written=0,prev=0
for(let i=0;i<N*N;i++)if(out[4*i+3]>65){visited[i]=1;queue[written++]=i}
for(let pass=0;pass<8;pass++){
  const end=written
  while(prev<end) {
    const i=queue[prev++]
    for(const j of [i-N,i+N,i-1,i+1]) {
      if(j<0||j>=visited.length||visited[j])continue
      visited[j]=1
      out[4*j]=out[4*i];out[4*j+1]=out[4*i+1];out[4*j+2]=out[4*i+2]
      out[4*j+3]=Math.max(1,out[4*j+3])
      queue[written++]=j
    }
  }
}
await sharp(out,{raw:{width:N,height:N,channels:4}}).webp({quality:86,alphaQuality:100,effort:5}).toFile(dir+'beds.webp')
await sharp(dir+'beds.webp').flatten({background:'#788080'}).resize(1200).png().toFile(cache+'atlas.png')
