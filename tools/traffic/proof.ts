/** Headless winding, depth and silhouette proof. No DOM, GPU or game renderer. */
import { Color, Vector3 } from 'three'
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
import { passenger } from '../../src/systems/traffic/passenger'
import { commercial } from '../../src/systems/traffic/commercial'
import { fleet, type Model } from '../../src/systems/traffic/simulation'

const s=2,width=1376*s,height=1304*s
const rgb=new Uint8Array(width*height*3).fill(113)
const depth=new Float32Array(width*height).fill(-Infinity)
const sun=new Vector3(-0.47,0.79,0.42).normalize()
const paint=[0x804539,0x385464,0xafb3b9,0xffb313,0xedeee9,0x274c6c,0xebebe9,0xeaece4]
const detail=Number(process.argv[2]||0) as 0|1|2
for (const [i,key] of (Object.keys(fleet) as Model[]).entries()) {
  const {w,h,l}=fleet[key]
  const mesh=(l>6?commercial:passenger)(key,detail)
  const a=mesh.getAttribute('position'), col=mesh.getAttribute('livery'), n=mesh.getAttribute('normal')
  const idx=mesh.getIndex()!
  const cc=new Color(paint[i])
  const view=new Vector3(i===7?-1:1,0.24,(i===2 || i===6 ? -1:1)*0.51).normalize()
  const right=new Vector3().crossVectors(new Vector3(0,1,0),view).normalize()
  const up=new Vector3().crossVectors(view,right)
  const zoom=s*Math.min(626/(l*0.90+w*0.54),298/(h+0.23*w+0.109*l))
  const ox=(344+688*(i%2))*s,oy=(168+326*Math.floor(i/2))*s
  function sample(j:number) {
    const p=new Vector3().fromBufferAttribute(a,j)
    return {x:ox+p.dot(right)*zoom,y:oy-p.dot(up)*zoom,z:p.dot(view)}
  }
  for (let k=0;k<idx.count;k+=3) {
    const j=idx.getX(k)
    const A=sample(j),B=sample(idx.getX(k+1)),C=sample(idx.getX(k+2))
    const ab=B.x-A.x, ac=C.x-A.x, bb=B.y-A.y, bc=C.y-A.y
    const area=ab*bc-bb*ac
    if (area>=-0.000001) continue
    const normal=new Vector3().fromBufferAttribute(n,j)
    const color=new Color(col.getX(j),col.getY(j),col.getZ(j))
    const f=col.getW(j)
    if (f>=16 && (f>=32?key!=='patrol'&&key!=='ambulance':key!=='taxi')) continue
    if (f===1) color.multiply(cc)
    color.multiplyScalar(0.43+Math.max(0,normal.dot(sun))*0.94+normal.y*0.21)
    if (f===2) color.addScalar(0.047+0.166*Math.max(0,normal.y))
    if (f===4) color.addScalar(0.53)
    color.convertLinearToSRGB()
    for(let y=Math.max(0,Math.floor(Math.min(A.y,B.y,C.y)));y<=Math.min(height-1,Math.ceil(Math.max(A.y,B.y,C.y)));y++) {
      for(let x=Math.max(0,Math.floor(Math.min(A.x,B.x,C.x)));x<=Math.min(width-1,Math.ceil(Math.max(A.x,B.x,C.x)));x++) {
        const u=((x-A.x)*bc-(y-A.y)*ac)/area
        const v=((y-A.y)*ab-(x-A.x)*bb)/area
        if (u<0||v<0||u+v>1) continue
        const z=A.z+(B.z-A.z)*u+(C.z-A.z)*v, h=x+y*width
        if (z<depth[h]) continue
        depth[h]=z
        rgb[3*h]=Math.min(255,Math.round(color.r*255))
        rgb[3*h+1]=Math.min(255,Math.round(color.g*255))
        rgb[3*h+2]=Math.min(255,Math.round(color.b*255))
      }
    }
  }
  mesh.dispose()
}
mkdirSync('artifacts/traffic',{recursive:true})
await sharp(rgb,{raw:{width,height,channels:3}}).resize(width/s).png().toFile('artifacts/traffic/geometry-'+detail+'.png')
