import {
  ClampToEdgeWrapping, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping,
} from 'three'

export const sheets = {
  finishes: {size:768, layers:9},
  relief: {size:512, layers:12},
  views: {size:1024, layers:6},
}
type Sheet = keyof typeof sheets

function texture(id:Sheet, bytes:Uint8Array, width:number, height:number, low:boolean) {
  const tex=new DataArrayTexture(bytes,width,height,sheets[id].layers)
  tex.name='Homes / '+id
  // These are numeric multipliers, slopes and custom compressed radiance.
  // Even the RGB channels are deliberately left in NoColorSpace.
  tex.wrapS=RepeatWrapping
  tex.wrapT=id==='views'?ClampToEdgeWrapping:RepeatWrapping
  tex.magFilter=LinearFilter
  tex.minFilter=LinearMipmapLinearFilter
  tex.anisotropy=low?1:4
  tex.generateMipmaps=true
  tex.needsUpdate=true
  return tex
}

function placeholder(id:Sheet, low:boolean) {
  const bytes=new Uint8Array(sheets[id].layers*4)
  for (let i=0;i<sheets[id].layers;i++)
    bytes.set(id==='views'?[90,98,106,255]:id==='relief'?(i<9?[128,128,196,255]:[128,81,128,255]):[128,i===2?0:128,128,255],i*4)
  return texture(id,bytes,1,1,low)
}

// Extract each tile individually. Mip generation and repeated sampling on the
// GPU then never blend a distant clapboard with the next material on the sheet.
async function decode(id:Sheet, low:boolean, signal:AbortSignal) {
  const url=import.meta.env.BASE_URL+'homeshader/'+id+'.webp'
  const res=await fetch(url,{signal})
  if (!res.ok) throw new Error('Home texture '+id+' HTTP '+res.status)
  const img=await createImageBitmap(await res.blob(),{colorSpaceConversion:'none'})
  try {
    signal.throwIfAborted()
    const {size,layers}=sheets[id]
    const height=id==='views'?size/2:size
    if (img.width!==3*size || img.height!==height*layers/3) throw new Error('Invalid home texture '+id)
    const canvas=document.createElement('canvas')
    const w=canvas.width=low?size/2:size, h=canvas.height=low?height/2:height
    const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
    if (!ctx) throw new Error('Home material decode failed')
    const pixels=new Uint8Array(w*h*layers*4)
    for (let i=0; i<layers; i++) {
      ctx.drawImage(img,(i%3)*size,Math.floor(i/3)*height,size,height,0,0,w,h)
      pixels.set(ctx.getImageData(0,0,w,h).data,i*w*h*4)
    }
    canvas.width=canvas.height=1
    return texture(id,pixels,w,h,low)
  } finally {
    img.close()
  }
}

export function maps(low:boolean) {
  const controller=new AbortController()
  const slots={
    finishes:{value:placeholder('finishes',low)},
    relief:{value:placeholder('relief',low)},
    views:{value:placeholder('views',low)},
  }
  const keys=Object.keys(slots) as Sheet[]
  const ready=Promise.all(keys.map(async id=>{
    if (typeof document==='undefined') return
    try {
      const map=await decode(id,low,controller.signal)
      if (controller.signal.aborted) {map.dispose();return}
      slots[id].value.dispose()
      slots[id].value=map
    } catch (err) {
      if (!controller.signal.aborted) console.warn('Using neutral home '+id,err)
    }
  }))
  return {
    slots,ready,
    dispose() {
      if (controller.signal.aborted) return
      controller.abort()
      for (const id of keys) slots[id].value.dispose()
    },
  }
}

