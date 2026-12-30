import {CanvasTexture} from 'three'
import {clamp,hash,rng} from './math'
import type {City,Context,MapSurround} from './types'

/** Fold perpendicular streets together. The angle is in map XZ coordinates. */
export function streetAngle(city:City){
  let u=0,v=0
  for(const road of city.map.roads){
    if(road.width<5)continue
    for(let i=1;i<road.path.length;i++){
      const [x,z]=road.path[i-1],dx=road.path[i][0]-x,dz=road.path[i][1]-z
      const a=Math.atan2(dz,dx)*4,weight=Math.min(280,Math.hypot(dx,dz))*Math.min(14,road.width)
      u+=Math.cos(a)*weight;v+=Math.sin(a)*weight
    }
  }
  return Math.atan2(v,u)*.25
}

// A light road map under the skyline, with water holes exposing the same
// ocean as the playable district. Roads use a separate pass to span channels.
function survey(p:CanvasRenderingContext2D,f:MapSurround){
  const [x,z,x1,z1]=f.bounds
  p.save()
  const colors=['','#fff','#596540','#b5a383','#817974','#5b5652','#918c81','#a09789']
  p.lineCap='round';p.lineJoin='round'
  function pass(data:Int16Array,mode:'water'|'ground'|'road'){
    let at=0
    while(at<data.length){
      const style=data[at++],rings=data[at++]
      const draw=mode==='road'||(mode==='water')===(style===1)
      if(draw)p.beginPath()
      for(let j=0;j<rings;j++){
        const count=data[at++]
        if(!draw){at+=count*2;continue}
        p.moveTo(data[at],data[at+1]);at+=2
        for(let i=1;i<count;i++){p.lineTo(data[at],data[at+1]);at+=2}
        if(mode!=='road')p.closePath()
      }
      if(!draw)continue
      if(mode==='road'){
        p.lineWidth=style+2.5;p.strokeStyle=style>9?'#474443':'#635f59'
        p.stroke()
      }else{
        p.fillStyle=colors[style];p.fill('evenodd')
      }
    }
  }
  if(f.background){
    // Draw only outside the detailed map tiles so their parks, road cuts
    // and water holes win at the shared boundary.
    p.save()
    p.beginPath();p.rect(-8200,-8200,16400,16400);p.rect(x,z,x1-x,z1-z);p.clip('evenodd')
    p.scale(2,2)
    pass(f.background,'ground')
    p.globalCompositeOperation='destination-out'
    pass(f.background,'water')
    p.restore()
  }
  p.beginPath();p.rect(x,z,x1-x,z1-z);p.clip()
  pass(f.land,'ground')
  p.globalCompositeOperation='destination-out'
  pass(f.land,'water')
  p.globalCompositeOperation='source-over'
  pass(f.roads,'road')
  // A contact skirt around the first few thousand footprints makes small
  // groups read as a continuous street wall at a distance.
  const v=f.records
  p.strokeStyle='rgba(34,28,24,.39)';p.lineWidth=11
  for(let i=0,at=8;i<Math.min(6200,f.count);i++){
    const n=v.getUint8(at),custom=v.getUint8(at+1)&128
    at+=10
    if(i%120===0)p.beginPath()
    p.moveTo(v.getInt16(at,true)*.25,v.getInt16(at+2,true)*.25)
    for(let j=1;j<n;j++)p.lineTo(v.getInt16(at+4*j,true)*.25,v.getInt16(at+4*j+2,true)*.25)
    at+=4*n+(custom?3*(n-2):0)
    p.closePath()
    if(i%120===119||i===Math.min(6200,f.count)-1)p.stroke()
  }
  p.restore()
}

export function regional(ctx:Context,edge:number){
  const {city}=ctx,{radius:r,fringe}=city.map
  const low=ctx.mobile||ctx.tier==='low',rand=rng(hash(city.map.id))
  const canvas=document.createElement('canvas'),n=low?1024:2048,k=n/(2*edge)
  canvas.width=canvas.height=n
  const p=canvas.getContext('2d',{willReadFrequently:true})!
  p.setTransform(k,0,0,k,n/2,n/2)
  const [west,north,east,south]=fringe?.bounds??[-r,-r,r,r]
  const core=p.createImageData(512,512)
  for(let j=0,i=0;j<core.data.length;j+=4,i++){
    const g=118+Math.floor(rand()*25)+Math.round(Math.sin(i*.052)*3+Math.sin((i>>9)*.069)*6)
    core.data[j]=g+3;core.data[j+1]=g;core.data[j+2]=g-7;core.data[j+3]=255
  }
  const paper=document.createElement('canvas')
  paper.width=paper.height=512
  paper.getContext('2d')!.putImageData(core,0,0)
  p.drawImage(paper,-edge,-edge,edge*2,edge*2)
  if(fringe)survey(p,fringe)

  // When the low-resolution backdrop isn't available, continue each bay.
  // Only wide bodies of water continue. Short rivers and roads at the
  // cutline must not turn into alternating radial wedges out to infinity.
  const spokes=fringe?.background?0:1536,shore=new Uint8Array(spokes),raw=new Uint8Array(spokes)
  const image=fringe?p.getImageData(0,0,n,n).data:undefined
  for(let i=0;i<spokes;i++){
    const a=i/spokes*Math.PI*2,dx=Math.sin(a),dz=Math.cos(a)
    const m=Math.min((dx<0?west:east)/dx,(dz<0?north:south)/dz)-12
    const x=dx*m,z=dz*m
    const index=(Math.floor(x*k+n/2)+Math.floor(z*k+n/2)*n)*4+3
    raw[i]=image?Number(image[index]<128):Number(city.waterAt(x,z))
  }
  for(let i=0;i<spokes;i++){
    let sum=0
    for(let j=-11;j<=11;j++)sum+=raw[(i+j+spokes)%spokes]
    shore[i]=Number(sum>10)
  }
  const water=(x:number,z:number)=>{
    if(spokes)return !!shore[Math.round((Math.atan2(x,z)/(2*Math.PI)+1)*spokes)%spokes]
    const i=(Math.floor(x*k+n/2)+Math.floor(z*k+n/2)*n)*4
    return image![i+3]<192||image![i+1]-image![i]>6
  }
  p.save()
  p.beginPath();p.rect(-edge,-edge,2*edge,2*edge);p.rect(west,north,east-west,south-north)
  p.clip('evenodd')
  p.globalCompositeOperation='destination-out'
  p.beginPath()
  for(let i=0;i<spokes;i++){
    if(!shore[i])continue
    const a=(i-.5)/spokes*Math.PI*2,b=(i+.5)/spokes*Math.PI*2
    p.moveTo(0,0);p.lineTo(Math.sin(a)*edge*2,Math.cos(a)*edge*2)
    p.lineTo(Math.sin(b)*edge*2,Math.cos(b)*edge*2);p.closePath()
  }
  p.fill()
  p.globalCompositeOperation='source-atop'
  const angle=streetAngle(city),c=Math.cos(angle),s=Math.sin(angle)
  const h=clamp(city.buildings.reduce((sum,b)=>sum+Math.min(180,b.height),0)/Math.max(1,city.buildings.length),8,66)
  const density=clamp(city.buildings.length/(4*r*r)*1450,.14,.99)
  const blocks:number[]=[],far=low?3840:5720
  // Streets bend together across a neighborhood, then the next district
  // changes bearing. Keep landings clear wherever actual map data exists.
  p.beginPath()
  for(let i=-far;i<=far;i+=156){
    for(let j=-far;j<=far;j+=115){
      if(i*i+j*j>far*far)continue
      const dx=i+Math.sin(j*.0026)*42,dz=j+Math.sin(i*.0022)*40
      const x=c*dx-s*dz,z=s*dx+c*dz
      if(x>west-9&&x<east+9&&z>north-9&&z<south+9||water(x,z))continue
      const a=angle+.108*Math.cos(i*.0022)-.1*Math.cos(j*.0026),u=Math.cos(a),v=Math.sin(a)
      const scale=rand()*.5+.53+Math.max(0,Math.sin(i*.0032)*Math.cos(j*.0027))*.94
      p.moveTo(x-83*u+55*v,z-83*v-55*u);p.lineTo(x+83*u+55*v,z+83*v-55*u)
      p.lineTo(x+83*u-55*v,z+83*v+55*u)
      if(rand()>.18+density*.84)continue
      const cols=rand()>.25?3:2
      for(let row=-1;row<=1;row+=2)for(let col=0;col<cols;col++){
        if(rand()<.16)continue
        const un=((col+.5)/cols-.5)*142,vn=row*(23+rand()*5)
        const bx=x+u*un-v*vn,bz=z+v*un+u*vn
        if(bx>west-36&&bx<east+36&&bz>north-36&&bz<south+36||water(bx,bz))continue
        const rise=5+h*scale*(.17+rand()**3*1.67)
        blocks.push(Math.round(bx),Math.round(bz),Math.round((.57+rand()*.37)*142/cols),Math.round(21+rand()*21),Math.round(rise),Math.round(-a*1000))
      }
    }
  }
  p.lineWidth=14;p.strokeStyle='#5b5854';p.stroke();p.restore()
  return {ground:new CanvasTexture(canvas),blocks:new Int16Array(blocks)}
}
