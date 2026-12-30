/** Software orthographic contact sheet for inspecting the real buffers without WebGL. */
import sharp from 'sharp'
import * as T from 'three'
import { tree } from '../../src/systems/streets/trees'
import { fixture } from '../../src/systems/streets/fixtures'
import { mkdir } from 'node:fs/promises'

await mkdir('artifacts/streets',{recursive:true})
const {data,info}=await sharp('public/streets/plane.webp').ensureAlpha().raw().toBuffer({resolveWithObject:true})
const bark=await sharp('public/streets/bark.webp').ensureAlpha().raw().toBuffer({resolveWithObject:true})
const w=1720,h=1470,pixels=Buffer.alloc(3*w*h),zbuf=new Float32Array(w*h).fill(-1e9)
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(x+w*y)*3
  pixels[i]=164+54*y/h;pixels[i+1]=181+42*y/h;pixels[i+2]=201+27*y/h
}
const light=new T.Vector3(-.56,.52,.65).normalize()
function draw(g:T.BufferGeometry,x:number,y:number,scale:number,az:number,el:number,foliage:boolean) {
  const m=new T.Matrix4().makeRotationX(el).multiply(new T.Matrix4().makeRotationY(az))
  const {position,normal,color,uv,tag}=g.attributes
  const points=Array.from({length:position.count},(_,i)=>{
    const p=new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(m)
    const n=new T.Vector3().fromBufferAttribute(normal,i)
    return {x:p.x*scale+x,y:y-p.y*scale,z:p.z*scale,u:uv.getX(i),v:1-uv.getY(i),
      r:color.getX(i),g:color.getY(i),b:color.getZ(i),l:.32+.92*Math.max(0,n.dot(light))}
  })
  const idx=g.index!.array
  for(let j=0;j<idx.length;j+=3) {
    const a=points[idx[j]],b=points[idx[j+1]],c=points[idx[j+2]]
    const d=(b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y)
    if(Math.abs(d)<1e-5||!foliage&&d>0) continue
    const x0=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x))),x1=Math.min(w,Math.ceil(Math.max(a.x,b.x,c.x)))
    const y0=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y))),y1=Math.min(h,Math.ceil(Math.max(a.y,b.y,c.y)))
    for(let yy=y0;yy<y1;yy++)for(let xx=x0;xx<x1;xx++) {
      const dx=xx+.5-a.x,dy=yy+.5-a.y
      const t=(dx*(c.y-a.y)-dy*(c.x-a.x))/d
      const v=(dy*(b.x-a.x)-dx*(b.y-a.y))/d
      const s=1-t-v
      if(s<0||t<0||v<0)continue
      const z=a.z*s+b.z*t+c.z*v,p=yy*w+xx
      if(z<zbuf[p]) continue
      const wood=foliage&&tag.getX(idx[j])===0
      const bitmap=wood?bark.data:data,width=wood?bark.info.width:info.width
      const u0=a.u*s+b.u*t+c.u*v,v0=a.v*s+b.v*t+c.v*v
      const index=4*(Math.floor((wood?.001+.498*u0:u0)*width)+Math.floor((v0-Math.floor(v0))*info.height)*width)
      if(foliage&&bitmap[index+3]<92) continue
      const l=a.l*s+b.l*t+c.l*v
      const paint=(q:number,i:number)=>Math.min(255,(foliage?bitmap[index+i]:255)*Math.pow(q*l,1/2.2))
      pixels[3*p]=paint(a.r,0);pixels[3*p+1]=paint(a.g,1);pixels[3*p+2]=paint(a.b,2)
      zbuf[p]=z
    }
  }
}
draw(tree(-1),427,1040,102,-.32,.09,true)
draw(tree(0),1040,790,75,-.32,.09,true)
draw(tree(2),1510,444,40,-.32,.09,true)
draw(tree(2),1533,644,33,-.32,1.37,true)
draw(tree(1),1410,1142,53,1.2,1.26,true)
draw(fixture('signal'),318,1420,82,-.82,.18,false)
draw(fixture('lamp'),597,1420,80,-.71,.18,false)
draw(fixture('bench'),812,1420,140,-.36,.3,false)
draw(fixture('shelter'),1024,1080,101,-.54,.19,false)
draw(fixture('rack'),1123,1410,110,-.36,.34,false)
draw(fixture('hydrant'),1322,1416,159,-.53,.2,false)
draw(fixture('bin'),1460,1413,165,-.36,.29,false)
draw(fixture('mail'),1610,1410,138,-.53,.2,false)
await sharp(pixels,{raw:{width:w,height:h,channels:3}}).png().toFile('artifacts/streets/contact.png')
