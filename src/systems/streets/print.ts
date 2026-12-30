import * as T from 'three'
import { rng } from '../../core/math'
import type { Site } from './layout'
import { art } from './fixtures'

// A four-panel casting. Working in the existing sign atlas keeps these
// sub-centimetre bevels and slots mipmapped, even at grazing angles.
function casting(c:CanvasRenderingContext2D,rand:()=>number) {
  c.save()
  c.beginPath();c.rect(0,0,100,100);c.clip()
  const fill=(x:number,y:number,w:number,h:number,color:string)=>{
    c.fillStyle=color;c.fillRect(x,y,w,h)
  }
  fill(0,0,100,100,'#211e1a')
  fill(.82,.82,98.36,98.36,'#88857d')
  fill(1.4,1.4,97.65,97.65,'#484745')
  fill(2.4,2.4,95.4,95.4,'#343434')
  fill(3.1,3.1,93.7,93.7,'#686765')
  for(let i=0;i<4;i++) {
    for(let j=0;j<29;j++) {
      const x=j<19?4.7+2.37*j:51.7+2.37*(j-19)
      for(const y of [4.9,14.8]) {
        fill(x,y,1.52,8.6,'#908a7d')
        fill(x,y,1.37,8.15,'#201e1b')
        fill(x+.09,y+.09,.86,7.69,'#0e0d0c')
      }
    }
    fill(49.45,1.5,1.25,24,'#24221e')
    fill(50.7,1.5,.27,24,'#9a9389')
    fill(25.2,24.6,24,1.1,'#393734')
    for(const x of [4.8,47.5,52.5,95.2]) {
      fill(x-1.31,3.6,2.62,3.51,'#605f5c')
      for(const [r,col] of [[1.07,'#272620'],[.74,'#8d887f'],[.43,'#48433e']] as const) {
        c.fillStyle=col;c.beginPath();c.arc(x,5.28,r,0,Math.PI*2);c.fill()
      }
    }
    c.translate(100,0);c.rotate(Math.PI/2)
  }
  fill(24.72,24.72,50.56,50.56,'#26241e')
  fill(25.45,25.45,49.1,49.1,'#14130f')
  fill(26.56,26.56,47.1,47.1,'#503a27')
  for(let j=0;j<10500;j++) {
    const x=rand()*100,y=rand()*100
    const soil=Math.max(Math.abs(x-50),Math.abs(y-50))<23.66
    c.fillStyle=soil?(rand()<.63?'#241a12':'#9e7a55'):(rand()<.47?'#d6cbb5':'#37221a')
    c.globalAlpha=.08+rand()*(soil?.52:.3)
    c.beginPath();c.ellipse(x,y,.1+rand()*(soil?1.68:.49),.07+rand()*.39,rand()*Math.PI,0,Math.PI*2);c.fill()
  }
  c.globalAlpha=1
  for(let j=0;j<21;j++) {
    const t=rand()*Math.PI*2,r=23+rand()*14
    c.save();c.translate(50+r*Math.cos(t),50+r*Math.sin(t));c.rotate(rand()*6)
    const s=.34+rand()*.67
    c.scale(s,s)
    c.fillStyle='#281b17';c.beginPath();c.ellipse(0,.51,2.32,1.02,0,0,Math.PI*2);c.fill()
    c.fillStyle=rand()<.63?'#ae7741':'#877044'
    c.beginPath();c.moveTo(-2.56,0);c.quadraticCurveTo(.4,-2.45,2.56,-.31)
    c.quadraticCurveTo(.64,2.15,-2.56,0);c.fill()
    fill(-2.7,0,4.72,.17,'#e3b673')
    c.restore()
  }
  c.restore()
}

function crossing(c:CanvasRenderingContext2D,walk:boolean) {
  c.save()
  c.fillStyle=c.strokeStyle=walk?'#dce9dc':'#ff631f'
  c.lineCap='round';c.lineJoin='round';c.lineWidth=8.4
  const line=(x:number,y:number,u:number,v:number,a:number,b:number)=>{
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.lineTo(a,b);c.stroke()
  }
  if(walk) {
    c.beginPath();c.arc(55,20,8.2,0,Math.PI*2);c.fill()
    line(29,54,35,41,52,34);line(52,34,63,46,74,49)
    c.lineWidth=11;line(52,34,49,45,47,55)
    c.lineWidth=9.5;line(47,55,57,68,66,84);line(47,55,40,71,27,82)
  } else {
    c.fillRect(30,43,44,23);c.fillRect(38,63,31,22)
    for(let i=0;i<4;i++)line(34+i*12,21+Math.abs(i-1)*5,34+i*12,47,36+i*10,67)
    c.lineWidth=11;line(17,47,32,65,43,73)
  }
  c.fillStyle='rgba(0,0,0,.48)'
  for(let i=0;i<100;i+=3.4){c.fillRect(0,i,100,.64);c.fillRect(i,0,.64,100)}
  c.restore()
}

// One printed atlas shared by every fitting in the district. Lower left is a
// plain white swatch for bare geometry, upper-left origin for canvas drawing.
function print(labels:Map<string,number>,low:boolean) {
  if(typeof document==='undefined') return new T.Texture()
  const canvas=document.createElement('canvas')
  const size=low?1024:2048
  canvas.width=canvas.height=size
  const c=canvas.getContext('2d')!
  c.fillStyle='white'
  c.fillRect(0,0,size,size)
  const rand=rng(7503)
  const text=(s:string,x:number,y:number,h:number,w:number,col:string)=>{
    c.fillStyle=col;c.font='bold '+h+'px Arial, sans-serif'; c.textAlign='center';c.textBaseline='middle'
    c.fillText(s,x,y,w)
  }
  const area=(id:string,bg:string)=>{
    const [a,b,d,e]=art[id]
    c.setTransform(size*(d-a)/100,0,0,size*(e-b)/100,size*a,size*(1-e))
    c.fillStyle=bg;c.fillRect(-.5,-.5,101,101)
  }
  area('limit','#edece4')
  c.lineWidth=1.7;c.strokeStyle='#24272b';c.strokeRect(3,2,94,96)
  text('SPEED',50,16,17,89,'#181b20')
  text('LIMIT',50,33,17,88,'#181b20')
  text('25',50,69,51,87,'#181b20')
  area('way','#f8f7ee')
  c.fillStyle='#1e2429';c.fillRect(1,3,98,94)
  c.fillStyle='#f7f5eb';c.fillRect(5,19,80,62)
  c.beginPath();c.moveTo(83,8);c.lineTo(97,50);c.lineTo(83,92);c.fill()
  text('ONE WAY',45,52,47,72,'#121a20')
  area('poster','#eee8dc')
  c.fillStyle='#1a526a';c.fillRect(0,0,100,17)
  text('DOWNTOWN',50,7,9,89,'white'); text('LOCAL  /  EXPRESS',50,13,3.5,88,'#abd3ce')
  c.fillStyle='#96bfcb';c.fillRect(70,17,30,63)
  c.save();c.beginPath();c.rect(0,17,100,63);c.clip()
  c.lineWidth=.8;c.strokeStyle='#fffefa'
  for(let j=-27;j<25;j++) {
    c.beginPath();c.moveTo(0,21+j*4);c.lineTo(86,13+j*4);c.stroke()
    c.beginPath();c.moveTo(j*7,17);c.lineTo(j*7+18,80);c.stroke()
  }
  for(let i=0;i<4;i++) {
    c.strokeStyle=['#c44730','#157c56','#266f91','#cd8b24'][i];c.lineWidth=1.27
    c.beginPath();c.moveTo(8+i*14,17);c.lineTo(22+i*11,55);c.lineTo(31+i*17,60);c.lineTo(37+i*17,80);c.stroke()
    c.fillStyle='white'
    for(let j=0;j<7;j++) {
      c.beginPath();c.ellipse(8+i*14+j*(14-3*i)/7,17+38*j/7,1,.65,0,0,Math.PI*2);c.fill();c.stroke()
    }
  }
  c.restore()
  c.fillStyle='#1a526a';c.fillRect(0,80,100,20)
  text('BUS SERVICE',50,87,6,87,'#ffffff')
  for(let j=0;j<4;j++) for(let i=0;i<17;i++) {
    c.fillStyle='#d1dee0';c.fillRect(i*5.23+6,92+j*1.5,rand()*4,.43)
  }
  area('bus','#233b51'); c.fillStyle='#ebc552';c.fillRect(0,86,100,14)
  text('BUS     /    Downtown     •     Local   +   Express',50,44,62,86,'#f7f5ee')
  area('badge','#f2f3e8')
  c.fillStyle='#bf4538';c.fillRect(0,83,100,17)
  text('MAIL',50,45,82,85,'#213c68')
  area('seat','#946142')
  for(let i=0;i<270;i++){
    c.fillStyle=rand()<.4?'rgba(255,203,134,.094)':'rgba(46,19,11,.15)'
    c.fillRect(rand()*127-27,rand()*100,rand()*39,.7+rand()*2.4)
  }
  area('grate','#2a2825');casting(c,rand)
  area('walk','#141616');crossing(c,true)
  area('wait','#151617');crossing(c,false)
  area('steel','#d6d7d5')
  c.save();c.beginPath();c.rect(0,0,100,100);c.clip()
  for(let i=0;i<4500;i++) {
    c.fillStyle=rand()<.49?'rgba(88,72,64,.15)':'rgba(255,255,246,.36)'
    c.fillRect(rand()*100,rand()*100,.15+rand()*.82,.5+rand()*6)
  }
  const grime=c.createLinearGradient(0,76,0,100)
  grime.addColorStop(0,'#30291f00');grime.addColorStop(1,'#30291f80')
  c.fillStyle=grime;c.fillRect(0,76,100,24);c.restore()
  area('lens','#24272b')
  const glass=c.createRadialGradient(43,42,5,50,50,50)
  glass.addColorStop(0,'#fffffb');glass.addColorStop(.81,'#efede4');glass.addColorStop(1,'#8e8b80')
  c.fillStyle=glass;c.fillRect(0,0,100,100)
  for(let i=0;i<100;i+=4)for(let j=0;j<100;j+=4) {
    c.fillStyle='#21191895';c.fillRect(i,j,2.1,1.8)
  }
  for(const [name,id] of labels) {
    if(id>=376) break
    const scale=size/2048
    c.setTransform(scale,0,0,scale,(id%8)*256*scale,(512+(id>>3)*32)*scale)
    c.fillStyle='#11513f';c.fillRect(0,0,256,32)
    c.lineWidth=1;c.strokeStyle='#dee5cf';c.strokeRect(4,2,248,28)
    text(name.replace(/ Street$/,' St').replace(/ Avenue$/,' Ave').replace(/ Boulevard$/,' Blvd'),128,17,23,222,'#f6f6ef')
  }
  const texture=new T.CanvasTexture(canvas)
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=4
  return texture
}

export function enamel(sites:Site[],low:boolean) {
  const labels=new Map<string,number>([['ONE WAY',0]])
  for(const s of sites) if(s.kind==='signal'&&s.street&&!labels.has(s.street)&&labels.size<376)
    labels.set(s.street,labels.size)
  const texture=print(labels,low)
  const material=new T.MeshStandardMaterial({vertexColors:true,map:texture,roughness:.67,metalness:.13})
  const clock={value:new T.Vector2()}
  material.onBeforeCompile=shader=>{
    shader.uniforms.streetClock=clock
    shader.vertexShader='uniform vec2 streetClock; attribute float tag; attribute vec2 junction; varying vec3 bulb;\n'+
      shader.vertexShader.replace('#include <uv_vertex>',`
        #include <uv_vertex>
        bulb=vec3(0.);
        if (tag==5.) {
          vMapUv+=vec2(mod(junction.x,8.)*.125,-floor(junction.x*.125)*.015625);
        } else if (tag==7.) {
          if (junction.y>=0.) {
            if(mod(streetClock.x+junction.y,24.)>12. && mod(streetClock.x+junction.y,24.)<19.8)
              vMapUv.x+=${art.walk[0]-art.wait[0]};
            bulb=vec3(3.1,2.8,2.45);
          } else {
            vMapUv=vec2(${art.wait[0]+.001},${art.wait[1]+.001});
          }
        } else if (tag==1. || tag==6.) {
          if(junction.y>=0.) bulb=vec3(1.0,.81,.53)*streetClock.y*(tag==1. ? 4.1 : .19);
        } else if (tag>1. && tag<5. && junction.y>=0.) {
          float t=mod(streetClock.x+junction.y,24.);
          if (tag==2. && t>10.25) bulb=vec3(4.6,.062,.008);
          if (tag==3. && t>8.65 && t<=10.25) bulb=vec3(4.7,1.34,.021);
          if (tag==4. && t<=8.65) bulb=vec3(.025,2.31,.86);
        }
      `)
    shader.fragmentShader='varying vec3 bulb;\n'+shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        totalEmissiveRadiance+=bulb*sampledDiffuseColor.rgb;`)
  }
  return {material,labels,clock,texture}
}
