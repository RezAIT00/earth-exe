// Run from the repo root with node tools/roofs/finishes.mjs.
// CC0 sources and artists are listed in docs/credits-roofs.txt.
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
const cache = 'artifacts/roofs/ref'
await mkdir(cache, { recursive: true })
await mkdir('public/roofs', { recursive: true })
const clamp = (n, l=0, h=1) => Math.min(h,Math.max(l,n))
const frac = x=>x-Math.floor(x)
const edge = x=>.5-Math.abs(frac(x)-.5)
const noise = (x,y) => {
  let n=Math.imul(x,0x1f123bb5)^Math.imul(y,0x5f356495)
  n=Math.imul(n^(n>>>16),0x45d9f3b)
  return ((n^(n>>>15))>>>0)/4294967296-.5
}
async function source(name) {
  const file=cache+'/'+name+'.jpg'
  if (!existsSync(file)) {
    const res=await fetch('https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'+name+'/'+name+'_diff_1k.jpg')
    if(!res.ok) throw Error(name+' '+res.status)
    await writeFile(file, new Uint8Array(await res.arrayBuffer()))
  }
  const bytes=await sharp(file).resize(1024).removeAlpha().raw().toBuffer()
  return (u,v,k=1) => bytes[3*(Math.floor(frac(u)*1024)+1024*Math.floor(frac(v)*1024))+k]/255
}
const wood=await source('wood_planks_grey')
const rust=await source('rusty_painted_metal')
const steel=await source('corrugated_iron')
const brick=await source('red_bricks_04')
const size=384, gutter=9, width=size*4
const diffuse=Buffer.alloc(width*width*3)
const relief=Buffer.alloc(width*width*3)
const elevation=new Float32Array(width*width)
// Store linear multipliers for the sRGB instance tints. Independent tiles use
// backed-up edge texels so the first mip levels cannot bleed into each other.
for(let j=0;j<width;j++) for(let i=0;i<width;i++){
  const t=Math.floor(i/size)+Math.floor(j/size)*4
  const u=clamp((i%size-gutter+.5)/(size-2*gutter)),v=clamp((j%size-gutter+.5)/(size-2*gutter))
  const x=u-.5,y=v-.5, rim=.5-Math.max(Math.abs(x),Math.abs(y))
  const grain=noise(i,j)
  const weather=steel(u,1-v)-.71
  const oxide=clamp((.31-rust(u,1-v,1))*4.5)
  const streak=oxide*(.13+.46*clamp((.47-v)*2)+.3*clamp((v-.91)*8))
  let color=.84+weather*.83+grain*.046, rough=.56+oxide*.25, h=weather*.34, red=1,blue=1
  color*=1-streak*.58
  red+=streak*.47
  blue-=streak*.57
  const bolt=(a,b,scale=.008)=>{
    const radius=Math.hypot(a,b)/scale
    if(radius>1.65)return
    color=radius<1 ? .92-radius*.34 : .23+streak*.3
    h=radius<1 ? .98 : -.23
    rough=.32
  }
  switch(t){
    case 0: // lacquer and paint
      color*=.54+.46*clamp(v*9)
      break
    case 1: {
      const row=Math.floor(v*11), joint=edge(u*3+noise(row,7))
      const panel=noise(row,Math.floor(u*3+noise(row,7)))
      color+=panel*.19+grain*.2
      if(joint<.009||edge(v*11)<.044){color*=.65;h=.35}
      color*=.4+.6*clamp(rim*14)
      rough=.84+panel*.14
      break
    }
    case 2: // folded duct jackets with fasteners
      rough=.39+oxide*.17
      if(edge(u*4)<.028){color*=.52;h=-.42}
      if(edge(u*4+.04)<.013){color=.95;h=.4}
      if(edge(v)<.024){color*=.69;h=.4}
      bolt(edge(u*4-.087)*.25,edge(v*3-.19)/3,.006)
      break
    case 3: { // louver, backed by a recessed coil
      const post=edge(u*3)
      if(rim>.064 && post>.026){
        const f=frac(v*21)
        color*=.056+.33*f*f
        color*=.45+.55*clamp((post-.026)*15)
        rough=.65;h=f*1.28
      }else if(rim<.018||Math.abs(rim-.064)<.008){color*=.42;h=-.56}
      else bolt((post-.033)/3,edge(v*4-.18)/4)
      break
    }
    case 4:{
      // Fan depth, pitched blades, spiral guard, four spring clips.
      const r=Math.hypot(x,y),a=Math.atan2(y,x)
      rough=.47
      if(r<.469){
        const blade=frac(a*7/(Math.PI*2)+r*1.57)
        color=blade<.56?.025+blade*.18:.012;h=-.45*blade
        if(r<.075){color=.42;h=.5}
        if(edge(r*23)<.063||Math.abs(Math.sin(a*5))*r<.019){color=.36;h=.61}
        if(r>.423){color=r>.448?.38:.12;h=r>.448?.86:-.68}
        if(r<.053){color=.2;h=.76}
      }else bolt(Math.abs(x)-.437,Math.abs(y)-.437,.012)
      break
    }
    case 5:{
      // The sampled image spans five boards. Repeat it around the vessel,
      // shifting each course vertically to break up nail and grain repeats.
      const stave=Math.floor(u*70),a=u*14,b=(1-v)*1.75+noise(stave,271)
      const fibre=wood(a,b)-.30
      const age=noise(stave,41)
      const skirt=1-clamp(v*4), run=rust(u*2,1-v,0)
      color=.63+age*.33+fibre*1.92+(run-.49)*.32
      color*=.68+.32*clamp((1-v)*11)
      color*=1-.48*skirt-.26*streak
      red=1+age*.09;blue=.97-age*.1
      h=fibre*.94+age*.16
      if(edge(u*70)<.084){color*=.49;h=-.57}
      for(const band of [.039,.126,.237,.371,.527,.712,.927]){
        const delta=v-band
        if(delta<.004&&delta>-.013) color*=.54
        if(Math.abs(delta)<.004){color=.13;h=.8}
      }
      rough=.86+grain*.07
      break
    }
    case 6: case 13:{
      if(rim<.035||edge(u*(t===6?7:5))<.045||edge(v*2)<.025){color*=.31;rough=.5;h=.9}
      else {color*=.54+.4*v+.13*noise(Math.floor(u*7),9);red=.7;blue=1.18;rough=.18+grain*.04;h=0}
      break
    }
    case 7:
      color+=.21*noise(Math.floor(v*30),23)+1.45*(wood(v*6,u*3)-.30)
      if(edge(v*30)<.07||edge(u*3+noise(Math.floor(v*30),2))<.009){color*=.25;h=-.54}
      rough=.79
      break
    case 8:
      if(edge(u*19)>.112&&edge(v*14)>.08){color*=.094;h=-.96}
      break
    case 9:
      color*=rim<.057||v<.075?.17:.92
      if(rim<.05) h=1.2
      if(v>.69&&v<.85&&Math.abs(x)<.28){color=edge(v*64)<.21?.36:.068;h=frac(v*64)}
      if(Math.abs(u-.81)<.075&&Math.abs(v-.47)<.012){color=1;h=1}
      if(v>.53&&v<.602&&Math.abs(x)<.15){color=.9;blue=.22;red=1.18;if(edge(v*70)<.22&&Math.abs(x)<.09)color=.11}
      if(u>.056&&u<.094&&edge(3*v-.4)<.075){color=.34;h=.9}
      break
    case 10:{
      const a=brick(u,1-v,0),b=brick(u,1-v,1)
      color=(a*1.32+b*.48)*(.51+.49*clamp(Math.min(v,1-v)*9))*(1-.62*streak)
      red=1+(a-b-.21)*.49;blue=.96-(a-b-.21)*.9
      h=(a-b)*2.24;rough=.86
      break
    }
    case 11:
      if(edge(u*13)<.024||edge(v)<.11){color*=.49;h=-.55}
      break
    case 12: {
      const seam=edge(u*4)
      if(rim<.025||seam<.023){color*=.38;h=-.76}
      else if(seam<.055||rim<.042){h=.4}
      if(edge(u*2-.055)<.021&&Math.abs(y)<.109){color*=.29;h=.64}
      bolt((seam-.074)*.25,edge(v*3-.21)/3,.006)
      rough=.45+streak*.52
      break
    }
    case 14:
      color*=edge(u*23)<.09?.98:.15+.54*frac(u*23)
      h=frac(u*23)*1.11
      if(edge(v*4)<.025){color*=.34;h=-.58}
      break
    case 15:
      color*=.54+clamp(v*6)*.3+weather+rust(u*2,1-v,1)*.5
      if(edge(u*16)<.037){color*=.34;h=1}
      if(edge(u*16+.044)<.021){color=.96;h=.53}
      bolt(edge(u*16-.17)/16,v-.086,.008)
      break
  }
  const o=j*width+i
  diffuse[3*o]=255*clamp(color*red)
  diffuse[3*o+1]=255*clamp(color)
  diffuse[3*o+2]=255*clamp(color*blue)
  relief[3*o+2]=255*clamp(rough)
  elevation[o]=h
}
for(let j=1;j<width-1;j++) for(let i=1;i<width-1;i++){
  const o=j*width+i
  relief[3*o]=255*clamp(.5+.28*(elevation[o-1]-elevation[o+1]))
  relief[3*o+1]=255*clamp(.5+.28*(elevation[o-width]-elevation[o+width]))
}
for(const [name,bytes] of [['coatings',diffuse],['microstructure',relief]]){
  const result=await sharp(bytes,{raw:{width,height:width,channels:3}}).webp({quality:85,effort:5}).toFile('public/roofs/'+name+'.webp')
  console.log(name,result.size)
}
