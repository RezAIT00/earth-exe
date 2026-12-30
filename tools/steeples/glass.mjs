// Geometric quarries, roses and medallions. Design on a 512-wide sheet
// at twice final resolution, with individual variations in each fired pane.
import sharp from 'sharp'
import {mkdir} from 'node:fs/promises'
await mkdir('public/steeples',{recursive:true})
let seed=14993
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const pick=a=>a[Math.floor(random()*a.length)]
const blue=['#32517f','#21467d','#426798','#40739d','#4090ac','#225879']
const wine=['#a0392a','#bf543c','#7d3036','#942b31']
const gold=['#dfba62','#e6cf82','#fddeb4','#d79034']
const light=['#90a6aa','#89a3b0','#709097','#92aaac','#627d86','#698595']
const cyan=['#367279','#429685','#2e575f','#629a91']
const tau=2*Math.PI
let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 1024" width="1024" height="2048"><rect width="512" height="1024" fill="#19212e"/><g stroke="#171e25" stroke-width="1.8" stroke-linejoin="round">'
function group(x,y,rot=0){svg+='<g transform="translate('+x+' '+y+') rotate('+rot+')">'}
function end(){svg+='</g>'}
function path(d,c){svg+='<path fill="'+c+'" d="'+d+'"/>'}
function disc(r,c,x=0,y=0){svg+='<circle r="'+r+'" cx="'+x+'" cy="'+y+'" fill="'+c+'"/>'}
function ring(r,w,n,colors){
  const a=tau/n,s=Math.sin(a),c=Math.cos(a)
  for(let i=0;i<n;i++){
    group(0,0,i*360/n)
    path('M 0 '+r+' L '+r*s+' '+r*c+' '+(r+w)*s+' '+(r+w)*c+' 0 '+(r+w)+'Z',pick(colors))
    end()
  }
}
function flower(r,n,colors){
  disc(r,pick(blue))
  ring(.84*r,.16*r,n*3,gold)
  for(let i=0;i<n;i++){
    group(0,0,i*360/n)
    const w=r*2.35/n
    path('M0 0 Q'+w+' '+r*.59+' 0 '+r*.84+' Q-'+w+' '+r*.59+' 0 0Z',pick(colors))
    end()
  }
  disc(.22*r,pick(gold))
  disc(.126*r,pick(wine))
}
group(256,256)
for(let n=0;n<23;n++)ring(n*11,11,24+Math.floor(n/3)*12,n%4?blue:cyan)
for(let i=0;i<12;i++){
  group(0,0,i*30)
  path('M 0 42 C 41 115 72 181 0 227 C -72 181 -41 115 0 42Z',pick(gold))
  path('M 0 57 C 32 111 65 182 0 217 C -65 182 -32 111 0 57Z',pick(wine))
  for(let j=0;j<5;j++)disc(7+j*1.65,pick(blue),0,80+j*16)
  for(const s of [-1,1]){
    path('M 0 126 Q '+s*39+' 102 '+s*18+' 156Z',pick(cyan))
    disc(6,pick(gold),s*30,166)
  }
  group(0,171)
  flower(29,8,light)
  end();end()
}
ring(218,9,96,wine);ring(228,12,144,gold);ring(241,12,192,blue)
flower(62,12,gold);end()
for(const x of [128,384]){
  group(x,768)
  for(let j=-14;j<=14;j++)for(let i=-5;i<=5;i++){
    const u=i*28+14*(j&1),v=j*21
    if(Math.abs(u)>125||Math.abs(v)>255)continue
    group(u,v)
    path('M 0 -21 L14 0 0 21 -14 0Z',pick(x===128?blue:light));end()
  }
  for(const s of [-1,1]){
    for(let j=0;j<32;j++){
      group(s*115,j*16-248)
      path('M-9 -8 L9 -8 9 8 -9 8 Z',pick(j%3===0?gold:x===128?wine:cyan));end()
    }
  }
  for(let i=-1;i<=1;i++){
    group(0,162*i)
    if(x===128){
      path('M 0 -86 L64 0 0 86 -64 0Z',pick(cyan))
      flower(54,8,i===0?gold:wine)
      for(const s of [-1,1]){disc(12,pick(gold),s*81,0);disc(7,pick(wine),s*81,0)}
    }else flower(26,6,cyan)
    end()
  }
  end()
}
end()
svg+='</svg>'
await sharp(Buffer.from(svg)).resize(512,1024).removeAlpha().webp({quality:87,effort:5,smartSubsample:true}).toFile('public/steeples/glass.webp')
