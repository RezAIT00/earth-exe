import { CanvasTexture, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, Texture } from 'three'
import type { City, Tier, XZ } from '../../core/types'
import { styleKey } from './geometry'
import { maskGlazing, packLayer } from './layout'

interface Source {pixels: Uint8Array; masonry: Uint8Array; stone:Uint8Array;grain:HTMLImageElement}
const sources:Partial<Record<Tier,Source>>={}
const width=(tier:Tier)=>tier==='high'?512:256
async function read(path:string,folder='materials') {
  const el=new Image()
  el.src=import.meta.env.BASE_URL+folder+'/'+path+'.webp'
  await el.decode()
  return el
}
export async function loadArchitecture(tier:Tier){
  if(sources[tier])return
  const side=width(tier)
  const [atlas,roof,debris,grain,relief,rooms]=await Promise.all([read('panels-'+side),read('roof'),read('concrete_debris-diff'),read('concrete_debris-nor'),read('masonry','facades'),
    tier==='high'?read('rooms','facades'):undefined])
  const canvas=document.createElement('canvas')
  canvas.width=side;canvas.height=side*8
  const g=canvas.getContext('2d',{willReadFrequently:true})!
  g.drawImage(atlas,0,0)
  const pixels=new Uint8Array(g.getImageData(0,0,side,side*8).data.buffer)
  maskGlazing(pixels,side)
  g.drawImage(relief,0,0,side,side*4)
  if(rooms)g.drawImage(rooms,0,side*4,side,side*2)
  const masonry=new Uint8Array(g.getImageData(0,0,side,side*(rooms?6:4)).data.buffer)
  // Both colour maps use the same dimensions, mip policy and repeat
  // wrapping. Store them as two layers in one sampler. DataArrayTexture
  // uploads rows verbatim, so apply the old Texture.flipY per layer here.
  canvas.width=1024;canvas.height=2048
  g.setTransform(1,0,0,-1,0,1024)
  g.drawImage(roof,0,0,1024,1024)
  g.setTransform(1,0,0,-1,0,2048)
  g.drawImage(debris,0,0,1024,1024)
  const stone=new Uint8Array(g.getImageData(0,0,1024,2048).data.buffer)
  sources[tier]={pixels,masonry,stone,grain}
  canvas.width=canvas.height=1
}
export function architecture(city:City|undefined,tier:Tier) {
  const src=sources[tier],size=width(tier)
  const atlas=src?new DataArrayTexture(src.pixels,size,size,8):new DataArrayTexture(new Uint8Array(32).fill(128),1,1,8)
  const masonry=src?new DataArrayTexture(src.masonry,size,size,tier==='high'?6:4):new DataArrayTexture(new Uint8Array(16).fill(128),1,1,4)
  const stone=src?new DataArrayTexture(src.stone,1024,1024,2):new DataArrayTexture(new Uint8Array(8).fill(128),1,1,2)
  stone.name='Facades / roof and broken masonry'
  const grain=src?new Texture(src.grain):new Texture()
  for(const t of [atlas,stone,grain,masonry]){
    if(t!==grain&&t!==masonry)t.colorSpace=SRGBColorSpace
    t.wrapS=t.wrapT=RepeatWrapping
    t.magFilter=LinearFilter
    t.minFilter=LinearMipmapLinearFilter
    t.anisotropy=tier==='high'?8:2
    t.generateMipmaps=true
    t.needsUpdate=true
  }
  // A local height field for skylight visibility and glass reflections. The top
  // of each continuous slab is drawn over its podium in ascending height order.
  const n=tier==='high'?2048:1024
  const span=(city?.map.radius??1400)*2
  const surface=typeof document!=='undefined'?document.createElement('canvas'):null
  const field=surface?new CanvasTexture(surface):new Texture()
  field.flipY=false
  field.generateMipmaps=false
  field.minFilter=field.magFilter=LinearFilter
  const g=surface?.getContext('2d',{alpha:false})
  if(g&&city&&surface){
    surface.width=surface.height=n
    g.setTransform(n/span,0,0,n/span,n/2,n/2)
  }
  const draw=(ring:XZ[],h:number,color:number,kind:number)=>{
    if(!g||!ring.length)return
    g.beginPath();g.moveTo(ring[0][0],ring[0][1])
    for(let j=1;j<ring.length;j++)g.lineTo(ring[j][0],ring[j][1])
    g.closePath()
    g.fillStyle='rgb('+Math.min(255,Math.round(h*.5))+','+color+','+kind+')'
    g.fill()
  }
  function reset(){
    if(!g||!city)return
    g.clearRect(-span*.5,-span*.5,span,span)
    const top=city.sections.filter(s=>{const b=city.buildings[s.buildingId];return b.sections[s.index+1]?.plan!==s.plan||s.index===b.sections.length-1})
    top.sort((a,b)=>a.y1-b.y1)
    for(const s of top){
      const b=city.buildings[s.buildingId]
      draw(s.plan??b.outline,s.y1,b.seed&255,Math.floor(packLayer(styleKey(b))/16)*32)
    }
    field.needsUpdate=true
  }
  reset()
  const dirty=new Set<number>()
  let last=0
  return {
    uniforms:{fMasonry:{value:masonry},fAtlas:{value:atlas},fStoneLayers:{value:stone},fGravel:{value:grain},fCity:{value:field},fSpan:{value:span},fSheets:{value:src?1:0}},
    mark(id:number){dirty.add(id)},
    reset(){dirty.clear();last=0;reset()},
    update(now:number){
      if(!dirty.size||now-last<.52||!city)return
      for(const id of dirty){
        const b=city.buildings[id]
        draw(b.outline,0,0,0)
        for(const s of b.sections)if(s.phase==='intact')draw(s.plan??b.outline,s.y1,b.seed&255,Math.floor(packLayer(styleKey(b))/16)*32)
      }
      last=now
      dirty.clear()
      field.needsUpdate=true
    },
    dispose(){field.dispose();stone.dispose();atlas.dispose();masonry.dispose();grain.dispose();if(surface)surface.width=1}
  }
}
