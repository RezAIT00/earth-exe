// Orthographically render leaf scans and forked wood into a hemispherical
// impostor. Each frame stores projected normals, leaf irradiance and
// coverage. No scene captures or external artwork are used as geometry.
import sharp from 'sharp'
import fs from 'node:fs'

const C=128, SS=3, W=C*SS, R=W*.446
const atlas=Buffer.alloc(C*C*4*200)
const tufts=Buffer.alloc(C*C*4*8)
const sites=[]
const cache='artifacts/canopy/scans/'
const clamp=(x,l=0,h=1)=>Math.max(l,Math.min(h,x))
const unit=(x,y,z)=>{
  const s=1/Math.max(1e-7,Math.hypot(x,y,z))
  return [x*s,y*s,z*s]
}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const blend=(a,b,t)=>a.map((n,i)=>n+(b[i]-n)*t)
const jitter=(p,v,r)=>p.map((x,k)=>x+v[k]*r)

async function scans(){
  const out=[]
  for(const [name,rows] of [['LeafSet016',2],['LeafSet027',3]]){
    const base=cache+name
    const alpha=await sharp(base+'_Opacity.jpg').greyscale().raw().toBuffer()
    const color=await sharp(base+'_Color.jpg').removeAlpha().raw().toBuffer()
    const normal=await sharp(base+'_NormalGL.jpg').removeAlpha().raw().toBuffer()
    const group=[]
    for(let y=0;y<rows;y++)for(let x=0;x<3;x++){
      const data=[]
      for(let j=0;j<16;j++)for(let i=0;i<16;i++){
        const u=Math.floor((x+(i+.5)/16)*1024/3)
        const v=Math.floor((y+(j+.5)/16)*1024/rows)
        const k=v*1024+u
        data.push(alpha[k]<120?0:clamp((color[k*3]+color[k*3+1])*0.0025+
          (normal[k*3+1]-128)*.0042+.22,.29,1.27))
      }
      group.push(data)
    }
    out.push(group)
  }
  return out
}

const leaves=await scans()
const bark=await sharp(cache+'bark_willow_02_diff_1k.jpg').resize(128).greyscale().raw().toBuffer()
const ridges=await sharp(cache+'bark_willow_02_nor_gl_1k.jpg').resize(128).removeAlpha().raw().toBuffer()

// Generate sprays that all views will share. Clusters grow from the same
// lobe centres as the ground shadow and local voxel visibility estimate.
function grow(key,wood,branches,rand){
  const field=(x,y,z)=>{
    const ox=(key&1)*40,oy=((key>>1)&1)*40,oz=(key>>2)*40
    const i=clamp(Math.floor((x+1)*20),0,39),j=clamp(Math.floor((y+1)*20),0,39),k=clamp(Math.floor((z+1)*20),0,39)
    return wood[ox+i+80*(oy+j+80*(oz+k))]
  }
  const randomUnit=()=>{
    const y=rand()*2-1,a=rand()*6.2831853,r=Math.sqrt(1-y*y)
    return [Math.cos(a)*r,y,Math.sin(a)*r]
  }
  const forms=[],sprays=leaves[key%2]
  function limb(a,b,r0,r1,depth=0){
    const len=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
    if(depth<3&&len>.175){
      const split=jitter(blend(a,b,.5),randomUnit(),len*(.045+.076*rand()))
      const r=(r0+r1)*.5
      limb(a,split,r0,r,depth+1)
      limb(split,b,r,r1,depth+1)
      return
    }
    const steps=Math.ceil(len/.005)
    for(let s=0;s<steps;s++){
      const t=s/steps,p=blend(a,b,t)
      forms.push({p,r:r0+t*(r1-r0),v:.035,n:[0,1,0]})
    }
  }
  const joints=[[0,-1.09,0],[.031,-.76,-.023],[-.027,-.43,-.02],[.025,-.18,.035],[.048,.22,.023],[.03,.49,.03]]
  for(let j=1;j<joints.length;j++)limb(joints[j-1],joints[j],.059-.009*j,.057-.009*j)
  for(const {base,tips} of branches){
    const root=joints[clamp(Math.floor((base[1]+.71)*2.23),1,4)]
    const elbow=blend(root,base,.49)
    elbow[1]-=.068
    limb(root,elbow,.034,.021)
    limb(elbow,base,.021,.011)
    for(const {p,r} of tips){
      limb(base,p,.011,.004)
      const local=field(...p)&7
      const sprayCount=8+Math.floor(10*rand())
      for(let a=0;a<sprayCount;a++){
        const direction=randomUnit()
        const q=jitter(p,direction,r*(.59+.81*rand()))
        const N=unit(...q.map((x,j)=>x*.46+direction[j]*.75))
        const open=[.095,.225,.383,.51].reduce((o,dy)=>o+Number(q[1]+dy>.99||
          field(q[0],q[1]+dy,q[2])>=128),0)
        if(a%3===0)limb(p,q,.004,.0019)
        const twig=unit(...cross(N,randomUnit()))
        const count=6+Math.floor(rand()*7)
        const light=(.31+.078*open+.056*local)*(.45+.79*rand())
        for(let t=0;t<count;t++){
          const off=randomUnit()
          const blade=jitter(jitter(q,off,r*.43),twig,(t/count-.5)*r*.86)
          if(Math.hypot(...blade)>.983)continue
          const n=unit(...N.map((v,j)=>.86*v+.91*off[j]+(j===1?.14:0)))
          const angle=rand()*6.283
          forms.push({p:blade,r:.008+.014*rand(),n,v:light*(.73+.67*rand()),
            leaf:sprays[Math.floor(rand()*sprays.length)],c:Math.cos(angle),s:Math.sin(angle)})
        }
      }
    }
  }
  return forms
}

function render(key,forms,i,j,sprig=false){
  const raw=sprig?tufts:atlas
  // Inverse of the shader's hemisphere mapping. Straight up is a single
  // shared vertex and the square's entire perimeter lies on the horizon.
  const x=(i+j-4)*.25,z=(i-j)*.25
  const eye=unit(x,1-Math.abs(x)-Math.abs(z),z)
  const side=(x||z)?unit(z,0,-x):[1,0,0],up=cross(eye,side)
  const depth=new Float32Array(W*W).fill(-3)
  const rgb=new Float32Array(W*W*3)
  for(const f of forms){
    const a=dot(f.p,side)*R+W*.5,b=dot(f.p,up)*R+W*.5
    const d=dot(f.p,eye)
    const r=Math.max(f.leaf?1.35:.56,f.r*R)
    const c=f.c,s=f.s
    const sx=dot(f.n,side),sy=dot(f.n,up)
    const x0=Math.max(0,Math.floor(a-r)),x1=Math.min(W,Math.ceil(a+r))
    const y0=Math.max(0,Math.floor(b-r)),y1=Math.min(W,Math.ceil(b+r))
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const k=y*W+x
      if(depth[k]>=d)continue
      const u=(x+.5-a)/r,v=(y+.5-b)/r
      let value=f.v,nx=sx,ny=sy
      if(f.leaf){
        const i=Math.floor(8+8*(c*u+s*v)),j=Math.floor(8+8*(s*u-c*v))
        if(i<0||j<0||i>=16||j>=16)continue
        const scan=f.leaf[i+j*16]
        if(scan===0)continue
        value=clamp(value*scan,.12,1)
        nx=nx*.86+u*.14
        ny=ny*.86+v*.14
      }else{
        if(u*u+v*v>1)continue
        const cell=x%128+(y%128)*128
        value=.012+bark[cell]*.00027
        nx=u*.71+(ridges[cell*3]-128)*.0023
        ny=v*.71+(ridges[cell*3+1]-128)*.0023
      }
      depth[k]=d
      rgb[k*3]=.5+nx*.47
      rgb[k*3+1]=.5+ny*.47
      rgb[k*3+2]=value
    }
  }
  const tileX=sprig?key%4:(key%4)*5+i,tileY=sprig?key>>2:(key>>2)*5+j
  for(let y=0;y<C;y++)for(let x=0;x<C;x++){
    let total=0,r=0,g=0,b=0
    for(let u=0;u<SS;u++)for(let v=0;v<SS;v++){
      const p=x*SS+u+(y*SS+v)*W
      if(depth[p]<-2)continue
      r+=rgb[p*3];g+=rgb[p*3+1];b+=rgb[p*3+2];total++
    }
    if(!total)continue
    const p=4*(x+C*tileX+(y+C*tileY)*(sprig?4:20)*C)
    // Premultiply for correct subpixel averaging. Alpha stores coverage.
    raw[p]=Math.round(r*255/(SS*SS))
    raw[p+1]=Math.round(g*255/(SS*SS))
    raw[p+2]=Math.round(b*255/(SS*SS))
    raw[p+3]=Math.round(255*total/(SS*SS))
  }
}

export function bakeFrames(key,wood,branches){
  let seed=9643+key*479
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const geometry=grow(key,wood,branches,rand)
  console.log('Tree',key,geometry.filter(f=>f.leaf).length,'scanned leaves')
  for(let j=0;j<5;j++)for(let i=0;i<5;i++)render(key,geometry,i,j)
  // Retain exposed shoot sites on the actual limbs. These move in true
  // world space in front of and between the coarser crown projections.
  const tips=branches.flatMap(b=>b.tips).sort((a,b)=>
    Math.hypot(...b.p)+.22*b.p[1]-Math.hypot(...a.p)-.22*a.p[1])
  const choice=[]
  for(const tip of tips){
    const far=choice.every(t=>Math.hypot(...t.p.map((v,j)=>v-tip.p[j]))>.285)
    if(far||choice.length<2)choice.push(tip)
    if(choice.length===18)break
  }
  if(choice.length!==18)throw Error('Too few exposed tips')
  sites.push(choice.flatMap(t=>[...t.p.map(v=>Math.round(v*100)),Math.round(t.r*200)]))
  const anchor=choice.find(t=>t.r>.092)??choice[0]
  const tuft=[]
  for(const f of geometry){
    if(!f.leaf)continue
    const p=f.p.map((v,j)=>(v-anchor.p[j])*4.35)
    if(Math.hypot(...p)<.93)tuft.push({...f,p,r:f.r*4.35})
  }
  render(key,tuft,4,0,true)
}

export async function saveFrames(){
  const comment='// Generated by tools/outskirts/canopy.mjs. Local XYZ in hundredths, radius in 1/200ths.\n'
  fs.writeFileSync('src/systems/outskirts/tips.ts',comment+'export const tips=[\n  '+sites.map(x=>JSON.stringify(x)).join(',\n  ')+'\n]\n')
  await sharp(tufts,{raw:{width:4*C,height:2*C,channels:4}}).webp({quality:94,effort:5})
    .toFile('public/outskirts/sprays.webp')
  const frames=sharp(atlas,{raw:{width:C*20,height:C*10,channels:4}})
  const info=await frames.webp({quality:94,alphaQuality:97,effort:5,smartSubsample:true}).toFile('public/outskirts/canopy.webp')
  console.log('Tree projections',info.size,'bytes')
}

