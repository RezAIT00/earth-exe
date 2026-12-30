// Hand-set type on a transparent 4K canvas. The background is always the simulation.
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
const base='artifacts/film/earth-showcase',dir=join(base,'type')
for (const name of ['EarthDisplay','EarthSans','EarthMono']) {
  if(!GlobalFonts.registerFromPath(join(base,'fonts',name+'.ttf'),name)) throw Error('Run fonts.py first')
}
const white='#f5f7f8', ember='#ff6c36', cool='#b6ddfb'
const clamp=t=>Math.max(0,Math.min(t,1))
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)}
const arrive=t=>1-(1-clamp(t))**4
const pad=f=>String(f).padStart(4,'0')
export const panels={
  hook:{x:1176,y:268,w:704,h:570,in:0,count:87},
  pivot:{x:0,y:576,w:1920,h:504,in:480,count:111},
  title:{x:1036,y:240,w:884,h:840,in:1263,count:87},
  'f-hook':{x:0,y:562,w:864,h:500,in:0,count:87},
  'f-pivot':{x:0,y:576,w:864,h:504,in:480,count:111},
  'top-hook':{x:0,y:0,w:864,h:500,in:0,count:87},
  'top-title':{x:0,y:0,w:864,h:490,in:1263,count:87},
  'f-title':{x:0,y:430,w:864,h:650,in:1263,count:87},
}
function render(name,fr){
  const panel=panels[name]
  const canvas=createCanvas(panel.w*2,panel.h*2)
  const c=canvas.getContext('2d')
  c.scale(2,2);c.translate(-panel.x,-panel.y)
  function style(size,family='EarthSans',space=-.043){
    c.font=size+'px '+family
    c.letterSpacing=space*size+'px'
    c.textBaseline='alphabetic'
  }
  function line(words,x,y,opacity=1,centered=false,shadow=0) {
    const parts=typeof words==='string'?[words]:words
    const width=parts.map(p=>c.measureText(typeof p==='string'?p:p[0]).width)
    if(centered)x-=width.reduce((a,b)=>a+b,0)/2
    if(opacity<=0)return
    c.save()
    c.globalAlpha=clamp(opacity)
    if(shadow){c.shadowBlur=shadow*2;c.shadowColor='rgba(0,5,11,.7)';c.shadowOffsetY=4}
    parts.forEach((p,j)=>{
      c.fillStyle=typeof p==='string'?white:p[1]
      c.fillText(typeof p==='string'?p:p[0],x,y)
      x+=width[j]
    })
    c.restore()
  }
  const tall=name.startsWith('f-')
  if(name.startsWith('top-'))c.translate(0,-583)
  if(name==='f-hook'||name==='top-hook'){
    const exit=smooth((fr-64)/13)
    const base=766+fr*.235
    style(96)
    line('I made the world',432,base-exit*16,1-exit,true)
    line(['in 3D with ',['AI.',cool]],432,base+100-exit*8+6*(1-arrive(fr/19)),1-exit,true)
  }else if(name==='f-title'||name==='top-title'){
    const exit=smooth((fr-66)/15)
    const t=arrive(fr/14)
    if (name==='top-title')c.translate(0,26)
    style(165,'EarthDisplay',-.036+(fr-20)*.00014)
    line(['EARTH',['.EXE','#ff5a23']],430,768+17*(1-t)-14*exit,(1-exit)*(.57+.43*smooth(fr/4)),true)
    style(26,'EarthMono',.218)
    line([['DISASTER SIMULATOR','#d7e0ed']],434,831+10*(1-arrive((fr-5)/16)),smooth((fr-6)/9)*(1-exit),true)
    if(name==='top-title')c.translate(0,-55)
    style(21,'EarthSans',.002)
    const a=smooth((fr-2)/10)*(1-exit)
    line([['Map data © OpenStreetMap contributors  ·  OpenFreeMap  ·  © OpenMapTiles','#a9b4c1']],432,961,a,true)
    line([['Imagery © City of New York  ·  CC BY 4.0  ·  Earth imagery by NASA','#a9b4c1']],432,993,a,true)
  }else if(name==='hook'){
    const exit=smooth((fr-67)/13)
    // Preserve the hook on the first frame for tap-to-play feeds.
    const x=1274+fr*.434
    style(105)
    const y=469-(fr-32)*.055
    line('I made the',x,y-exit*18,1-exit)
    line('world in 3D',x,y+103-exit*12,1-exit)
    line(['with ',['AI.',cool]],x,y+206+9*(1-arrive(fr/19))-exit*5,1-exit)
  }else if(name==='pivot'||name==='f-pivot'){
    const off=smooth((fr-93)/14)
    const mask=smooth((fr-6)/22)*(1-off)
    c.save()
    const g=c.createLinearGradient(0,590,0,1080)
    g.addColorStop(0,'rgba(1,7,15,0)');g.addColorStop(.76,'rgba(1,7,15,.56)');g.addColorStop(1,'rgba(1,7,15,.7)')
    c.globalAlpha=mask;c.fillStyle=g;c.fillRect(0,580,1920,500);c.restore()
    const words=(w,y,start,center=true,x=960)=>{
      const t=(fr-start)/17
      line(w,x,y+29*(1-arrive(t))-off*13,smooth(t*1.45)*(1-off),center,9)
    }
    style(90)
    words('Then I let you',833,12,tall,tall?432:110)
    words([['destroy it.',ember]],922,46,tall,tall?432:110)
  }else{
    const exit=smooth((fr-66)/15)
    const t=arrive(fr/14)
    style(159,'EarthDisplay',-.036+(fr-20)*.00014)
    line(['EARTH',['.EXE','#ff5a23']],1512,570+18*(1-t)-14*exit,(1-exit)*(.46+.54*smooth(fr/5)),true)
    style(24,'EarthMono',.253)
    line([['DISASTER SIMULATOR','#d7e0ed']],1517,634+9*(1-arrive((fr-5)/16)),smooth((fr-6)/9)*(1-exit),true)
    style(21,'EarthSans',.002)
    const a=smooth((fr-2)/10)*(1-exit)
    line([['Map data © OpenStreetMap contributors  ·  OpenFreeMap  ·  © OpenMapTiles','#a9b4c1']],1446,962,a,true)
    line([['Imagery © City of New York  ·  CC BY 4.0  ·  Earth imagery by NASA','#a9b4c1']],1446,991,a,true)
  }
  return canvas.toBuffer('image/png')
}
function write(key,k){
  const target=join(dir,key)
  mkdirSync(target,{recursive:true})
  writeFileSync(join(target,pad(k)+'.png'),render(key,k))
}
if(process.argv[1].endsWith('titles.mjs')){
  const keys=process.argv.slice(2)
  for(const key of keys.length?keys:Object.keys(panels)){
    console.time(key)
    for(let k=0;k<panels[key].count;k++)write(key,k)
    console.timeEnd(key)
  }
}
