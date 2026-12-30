import { CanvasTexture, SRGBColorSpace, Texture } from 'three'

// One locally drawn atlas. UVs are stored in the otherwise unused axle field
// of printed vertices. The top strip has four vehicle plate variants.
export function markings(district:string) {
  if(typeof document==='undefined')return new Texture()
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=1024
  const c=canvas.getContext('2d')!
  c.textAlign='center'
  c.textBaseline='middle'
  function text(label:string,x:number,y:number,size:number,color:string,width:number,weight=800){
    c.fillStyle=color
    c.font=weight+' '+size+'px Arial,sans-serif'
    c.fillText(label,x,y,width)
  }
  const navy='#122639'
  const ny=district==='nyc',sf=district==='sf',chi=district==='chicago'
  const state=ny?'NEW YORK':sf?'CALIFORNIA':chi?'ILLINOIS':''
  const slogan=ny?'EMPIRE STATE':sf?'GOLDEN STATE':chi?'LAND OF LINCOLN':''
  for (const [i,plate] of ['K27 031','AB4 456','GS7 912','D67 155'].entries()){
    const x=i*256
    const grad=c.createLinearGradient(0,0,0,128)
    grad.addColorStop(0,ny?'#db9823':chi?'#98c4dc':'#ced4df')
    grad.addColorStop(.55,ny?'#ffcd49':'#f9f9fa')
    grad.addColorStop(1,ny?'#df9220':'#dadde5')
    c.fillStyle=grad
    c.beginPath();c.roundRect(x+3,3,250,122,11);c.fill()
    c.fillStyle=navy
    if(ny)c.fillRect(x+7,9,242,25)
    text(state,x+128,22,19,ny?'#ffd24f':'#c5342b',123)
    text(plate,x+128,70,74,navy,222)
    text(slogan,x+128,113,14,navy,133)
    c.fillStyle='#766a4f'
    for(const k of [48,208]) {
      c.beginPath();c.arc(x+k,22,4,0,Math.PI*2);c.fill()
    }
  }
  text('TAXI',512,194,161,'#131619',754,900)
  text(ny?'NYC':sf?'SF':chi?'CHI':'CAB',512,324,146,'#16181b',851,900)
  text('4K81   •   HYBRID',512,451,116,'#131619',925,800)
  text('POLICE',512,580,148,'#f4f6fa',890,900)
  text('METRO CARGO',512,710,138,'#193655',959,900)
  text('AMBULANCE',512,835,138,'#f9f8f2',932,900)
  text('CITY TRANSIT',512,967,131,'#edf3f8',964)
  const texture=new CanvasTexture(canvas)
  texture.colorSpace=SRGBColorSpace
  texture.name='Original fleet markings'
  texture.anisotropy=4
  return texture
}
