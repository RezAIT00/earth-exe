import { CanvasTexture, SRGBColorSpace, Texture, Vector2 } from 'three'
import { rng } from '../../core/math'

// Six identities per trade. The ink, paper and cloth colours also drive the
// painted joinery, awnings and metal trim outside the atlas.
export const trades = [
  ['Fig & Ferry', 'VALE PRODUCE', 'Orchard Row', 'NINTH BASKET', 'Elm St. Grocer', 'Lido Market'],
  ['roan coffee', 'KETTLE & RYE', 'Honeybell', 'MARLOW BREAD', 'Sparrow Mill', 'Oak & Ember'],
  ['Bar Lerivo', 'SAFFRON TABLE', 'osteria lino', 'THE RED FINCH', 'SALT HOUSE', 'La Finestra'],
  ['LANTERN BANK', 'Quarry Trust', 'MERIDIAN UNION', 'Fieldstone', 'ANCHOR MUTUAL', 'Pier & Ledger'],
  ['Margin Notes', 'SECOND LEAF', 'Still & Quill', 'THE FOLIO', 'Crosscut Books', 'Bound Matter'],
  ['THE WELDON', 'No.  147', 'LINDEN COURT', 'Mariner House', '26   ALDER', 'THE HOLLIS'],
  ['Wild Aster', 'STEM & SOIL', 'Fleur du Matin', 'FERN HOUSE', 'Sweet Cicely', 'Field Parcel'],
  ['BELLINI BROS.', 'Dunn’s Deli', 'RYE & BRINE', 'Casale & Sons', 'THE LUNCH BOX', 'Goldie’s'],
]
const taglines = [
  'FRESH   •   LOCAL   •   DAILY', 'COFFEE    /    BAKERY', 'KITCHEN     &     WINE',
  'PERSONAL   BANKING', 'BOOKS    &    PRINTS', 'PRIVATE   RESIDENCES', 'FLOWERS    /    PLANTS', 'DELI    •    GROCERY',
]
const swatches = [
  [0x25483c, 0xf1dfb4, 0x386347], [0x61362f, 0xf3dec1, 0x85362b],
  [0x26333a, 0xefd9a6, 0x3b4749], [0x213950, 0xe1e7df, 0x31546b],
  [0x3d3a30, 0xedd2a2, 0x996342], [0x262d2c, 0xc7b081, 0x354240],
  [0x3a4940, 0xe9e4cc, 0x707e65], [0x722e26, 0xf3e1bf, 0x933632],
]
export function livery(id: number) {
  const trade = Math.floor(id / 6), variant = id % 6
  const palette = swatches[(trade + [0, 0, 2, 0, 5, 1][variant]) % 8]
  // Residential names share the dark bronze plate above the vestibule.
  const invert = (variant === 2 || variant === 4) && trade !== 5
  return { trade, variant, ink: palette[invert ? 0 : 1], paint: palette[invert ? 1 : 0], cloth: palette[2] }
}

type Brush = CanvasRenderingContext2D
const css = (hex: number) => '#' + hex.toString(16).padStart(6, '0')
function rect(g: Brush, color: string | CanvasGradient, x: number, y: number, w: number, h: number) {
  g.fillStyle = color
  g.fillRect(x, y, w, h)
}
function oval(g: Brush, color: string, x: number, y: number, w: number, h = w) {
  g.fillStyle = color
  g.beginPath()
  g.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
  g.fill()
}
function text(g: Brush, value: string, font: string, color: string, x: number, y: number, width: number) {
  g.fillStyle = color
  g.font = font
  g.textBaseline = 'middle'
  g.textAlign = 'center'
  g.fillText(value, x, y, width)
}
function grad(g: Brush, x: number, y: number, w: number, h: number, ...colors: string[]) {
  const gradient = g.createLinearGradient(x, y, x + w, y + h)
  colors.forEach((c, i) => gradient.addColorStop(i / (colors.length - 1), c))
  return gradient
}
// The sign atlas stores the raised lettering and its tiny cast shadow over
// transparency. The shader supplies the continuous material under the letters.
function sign(g: Brush, id: number) {
  const {trade, variant, ink} = livery(id)
  const name = trades[trade][variant]
  const formal = trade === 3 || trade === 5
  const stacked = variant === 1 || (variant === 4 && !formal)
  const serif = variant % 2 === 0 || trade === 5 || trade === 2
  const family = serif ? 'Georgia,serif' : 'Arial,sans-serif'
  const weight = variant === 2 ? 'italic' : variant === 5 || formal ? '500' : 'bold'
  const center = stacked ? 23 : 33
  const width = formal || variant === 3 ? 376 : 426
  // Responsive tracking keeps short names airy and long ones within the rails.
  const size = stacked ? 33 : variant === 2 ? 46 : formal ? 36 : 40
  const font = weight + ' ' + size + 'px ' + family
  g.letterSpacing = formal ? '4px' : variant === 3 ? '2px' : '.5px'
  text(g, name, font, '#0d0806cc', 257.5, center + 2.5, width)
  text(g, name, font, '#705331', 256, center + 1.5, width)
  text(g, name, font, css(ink), 256, center, width)
  g.letterSpacing = '1.5px'
  if (stacked) text(g, taglines[trade], 'bold 10px Arial,sans-serif', css(ink), 256, 49, 418)
  if (variant === 3 || formal) {
    for (const x of [30, 482]) {
      if (formal) {
        // Repetition of the vertical flutes in a Deco pilaster.
        for (let i = -2; i <= 2; ++i) {
          const h = 24 - Math.abs(i) * 6
          rect(g, css(ink), x + i * 4, 32 - h / 2, 2.5, h)
        }
      } else {
        for (const y of [29, 35]) rect(g, css(ink), x - 18, y, 36, 1)
        oval(g, css(ink), x, 32, 5)
      }
    }
  }
}

function decal(g: Brush, index: number) {
  if (index === 7) {
    const rand = rng(333)
    rect(g, '#dad7d3', 0, 0, 256, 256)
    for (let i = 0; i < 2100; ++i) {
      const x = rand() * 256, y = rand() * 256
      rect(g, i % 2 ? '#27161019' : '#ffffff44', x, y, 1 + rand() * 2, 1 + rand() * (i % 9 ? 2 : 39))
    }
    return
  }
  if (index === 6) {
    rect(g, grad(g, 0, 0, 256, 0, '#685343', '#c3b399', '#796958'), 0, 0, 256, 256)
    for (let i = 0; i < 7; ++i) rect(g, '#40392e', 39, 18 + i * 8, 178, 4)
    for (let i = 0; i < 12; ++i) {
      const x = 60 + i % 3 * 68, y = 100 + 39 * Math.floor(i / 3)
      oval(g, '#413932', x, y, 15)
      text(g, '123456789*0#'[i], 'bold 18px Arial', '#e0d6bd', x, y, 25)
    }
    return
  }
  const paper = ['#233731', '#23435a', '#343631', '#e6e5de', '#a84d32', '#d6ba89'][index]
  const ink = ['#f1e5c7', '#e8e3d8', '#f0e4c8', '#335979', '#ecd6a5', '#583021'][index]
  rect(g, paper, 0, 0, 256, 256)
  g.lineWidth = 3
  g.strokeStyle = ink
  g.strokeRect(11, 11, 234, 234)
  const lines = [
    ['OPEN', 'MON – FRI', '7 am – 8 pm', 'SAT – SUN   9 – 6'],
    ['ATM', '24 HOUR', 'Self Service', 'Card access'],
    ['Specials', 'SOUP     6.50', 'QUICHE     8', 'COFFEE    3.50'],
    ['A', 'SANITARY', 'INSPECTION', 'FOOD SERVICE'],
    ['Read', 'IN THE SHOP', 'FRIDAY AT 6', 'ALL WELCOME'],
    ['Daily', 'FRESH BAKED', 'SOURDOUGH', 'Picked up here'],
  ][index]
  text(g, lines[0], index === 3 ? 'bold 124px Arial' : 'bold 57px Georgia', ink, 128, 75, 211)
  for (let i = 1; i < 4; ++i) text(g, lines[i], 'bold 21px Arial', ink, 128, 119 + i * 31, 209)
}

// The extra strip holds address plaques, tiny push plates and stationery.
function plaque(g: Brush, index: number) {
  const dark = index % 3 !== 1
  const ink = dark ? '#eddec2' : '#221d19'
  rect(g, dark ? '#252626' : '#c1ac8c', 0, 0, 128, 96)
  g.strokeStyle = ink
  g.lineWidth = 1.5
  g.strokeRect(7, 7, 114, 82)
  if (index === 15) {
    text(g, 'PULL', 'bold 31px Arial,sans-serif', ink, 64, 48, 96)
  } else {
    const value = String(41 + (index * 37) % 279)
    text(g, value, 'bold 44px Georgia,serif', ink, 64, 44, 96)
    text(g, 'E N T R A N C E', '10px Arial', ink, 64, 73, 94)
  }
}

/** The generated retail interiors are separate from this transparent lettering. */
export function paintAtlas(g: Brush) {
  const tile = (x: number, y: number, w: number, h: number, draw: () => void) => {
    g.save()
    g.translate(x, y)
    g.beginPath()
    g.rect(0, 0, w, h)
    g.clip()
    draw()
    g.restore()
  }
  for (let i = 0; i < 48; ++i) tile(i % 4 * 512, (i >> 2) * 64, 512, 64, () => sign(g, i))
  for (let i = 0; i < 8; ++i) tile(i * 256, 768, 256, 256, () => decal(g, i))
  for (let i = 0; i < 16; ++i) tile(i * 128, 1024, 128, 96, () => plaque(g, i))
}

export function makeAtlas(low: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = low ? 1024 : 2048
  canvas.height = low ? 816 : 1632
  const g = canvas.getContext('2d')!
  if (low) g.scale(.5, .5)
  paintAtlas(g)
  const texture = new CanvasTexture(canvas)
  texture.name = 'Shops / raised lettering and decals'
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = low ? 1 : 4
  return texture
}

// Keep the tiny price slips readable even from the closest walk position.
function mountGoods(g: Brush, goods: HTMLImageElement) {
  g.save()
  g.translate(0,1120)
  g.drawImage(goods, 0, 0, 2048, 512)
  for (const [x,y,angle,label,price] of [
    [115,44,-.216,'ORANGES','$2.90 / lb'],[399,43,-.129,'APPLES','$3.20 / lb'],
  ] as const) {
    g.save()
    g.translate(x,y)
    g.rotate(angle)
    rect(g,'#68472b',-36,-25,73,52)
    rect(g,'#dfc29c',-36,-26,72,51)
    text(g,label,'bold 12px Georgia','#482b18',0,-9,64)
    text(g,price,'italic 15px Georgia','#482b18',0,9,66)
    g.restore()
  }
  const price = (x: number, y: number, value: number) => {
    rect(g,'#654836',x-17,y-9,35,19)
    rect(g,'#e7cfaa',x-17,y-10,35,18)
    text(g,'$' + value.toFixed(2),'bold 11px Arial','#492910',x,y-1,32)
  }
  const upper = [1626,1771,1879,1975], lower = [1605,1679,1788,1853,1914,1975]
  upper.forEach((x,i)=>price(x,381,[8.95,3.50,4.95,5.25][i]))
  lower.forEach((x,i)=>price(x,478,[6.95,5.90,4.50,6.90,5.90,4.80][i]))
  g.restore()
}

/** Stream local WebP sheets during city assembly. Missing assets leave
 * tinted windows and untextured surfaces with the usual physical lighting. */
export function loadPhotos(low: boolean, atlas: CanvasTexture, detail?:Promise<void>, upload?:(texture:Texture)=>void) {
  const rooms = new Texture(), finish = new Texture(), ready = new Vector2()
  const pending = new Set<HTMLImageElement>()
  const resident = new Set<ImageBitmap>()
  rooms.colorSpace = SRGBColorSpace
  let disposed = false
  function load(name: string, onReady: (image: HTMLImageElement) => void) {
    if (typeof Image === 'undefined') return
    const image = new Image()
    pending.add(image)
    image.decoding = 'async'
    const release = () => {
      pending.delete(image)
      image.onload = image.onerror = null
    }
    image.onerror = release
    image.onload = () => {
      release()
      if (disposed) return
      onReady(image)
    }
    image.src = (import.meta.env?.BASE_URL ?? '/') + 'shops/' + name + '.webp'
  }
  function sheet(texture: Texture, name: string, axis: 'x' | 'y') {
    texture.name = 'Shops / ' + name
    texture.anisotropy = low ? 1 : 4
    load(name, async image => {
      // Decode away from the first close-up draw. Uploading the original
      // HTML image there can stall a camera cut for several hundred ms.
      // WebGL ignores UNPACK_FLIP_Y for a bitmap so flip it during decode.
      if(typeof createImageBitmap==='function'){
        try{
          const bitmap=await createImageBitmap(image,{
            imageOrientation:'flipY',premultiplyAlpha:'none',colorSpaceConversion:'none',
            ...(low?{resizeWidth:image.width>>1,resizeHeight:image.height>>1,resizeQuality:'high' as const}:{})
          })
          if(disposed){bitmap.close();return}
          resident.add(bitmap)
          texture.flipY=false
          texture.image=bitmap
          texture.needsUpdate=true
          ready[axis]=1
          upload?.(texture)
          return
        }catch{
          if(disposed)return
          // Older WebKit versions may reject bitmap transform options.
        }
      }
      if (low) {
        const small = document.createElement('canvas')
        small.width = image.width / 2
        small.height = image.height / 2
        small.getContext('2d')!.drawImage(image, 0, 0, small.width, small.height)
        texture.image = small
      } else texture.image = image
      texture.needsUpdate = true
      ready[axis] = 1
    })
  }
  let started=false
  // Simple signs use the painted canvas at boot. A nearby storefront can
  // demand the photographs before the detail queue opens.
  function open(){
    if(disposed||started)return
    started=true
    sheet(rooms, 'rooms', 'x')
    sheet(finish, 'finish', 'y')
    load('goods', image => {
      mountGoods((atlas.image as HTMLCanvasElement).getContext('2d')!, image)
      atlas.needsUpdate = true
    })
  }
  if(detail)void detail.then(open)
  else open()
  return {
    rooms, finish, ready, open,
    dispose() {
      disposed = true
      for (const image of pending) image.onload = image.onerror = null
      pending.clear()
      for(const bitmap of resident)bitmap.close()
      resident.clear()
      rooms.dispose()
      finish.dispose()
    },
  }
}
