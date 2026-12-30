/** Glass boundaries measured on each of the project's bottom-up 512 px
 * cladding layers. Keep the artist's irregular spacing on both tiers. */
const openings = [
  [[23,85,128,189,231,294,336,397,437,496], [31,146,201,317,371,486]],
  [[23,75,123,175,231,283,334,386,434,486], [15,105,143,233,271,361,399,489]],
  [[16,76,104,163,190,246,275,329,356,416,438,496], [11,108,149,239,276,365,403,489]],
  [[17,65,105,155,194,243,278,326,363,411,447,496], [12,103,149,236,277,358,402,487]],
  [[1,62,65,127,130,190,194,255,259,319,323,383,388,451,454,511], [41,120,154,239,272,362,404,509]],
  [[15,62,87,135,160,208,234,282,308,357,383,432,457,502], [43,141,193,314,367,491]],
  [[6,58,69,123,134,188,198,252,262,316,327,381,391,443,455,508], [36,121,158,245,281,367,404,491]],
  [[1,58,62,122,126,190,194,253,257,322,326,392,397,461,465,511], [35,112,166,247,296,377,425,508]],
]

const widths = [3.17,2.69,3.17,2.51,2.12,2.04,2.02,3.17]
const fract = (x: number) => x - Math.floor(x)

export function layerFor(style: number, seed: number) {
  const a = fract(seed * 573.11)
  switch (style) {
    case 0: return a < .86 ? 4 : 7
    case 1: return a < .53 ? 0 : a < .77 ? 2 : 5
    case 2: return a < .78 ? 1 : 3
    case 3: return a < .52 ? 5 : 7
    case 4: return 6
    case 5: return a < .27 ? 1 : a < .55 ? 3 : a < .8 ? 2 : 0
    default: return 5
  }
}

// Sixteen leaves room for pitch variation and retains the layer in the integer quotient.
export function packLayer(styleKey: number) {
  const seed = fract(styleKey), layer = layerFor(Math.floor(styleKey),seed)
  return Math.fround(layer * 16 + widths[layer] * (.91 + .21 * fract(seed * 84.72)))
}

export function bayCount(width: number, packed: number) {
  return Math.max(1, Math.round(Math.fround(Math.round(width * 32) / 32 / (packed % 16))))
}

export function interval(layer: number, axis: number, cell: number) {
  const bounds = openings[layer][axis], count = bounds.length / 2
  const i = (cell + count) % count
  const start = bounds[2 * i] * count / 512 - i
  const end = bounds[2 * i + 1] * count / 512 - i
  return { start, end, center: (start + end) / 2, size: end - start }
}

export const measured = openings.map((row, layer) => row.map((bounds, axis) =>
  Array.from({length: bounds.length / 2}, (_,i) => interval(layer, axis, i))))

// These lower sashes already carry a through-window air conditioner in
// the brick atlas. Keep their glass masks and real casings in register.
const units = [9,2,17,9]
export function hasCondenser(row:number,col:number){
  return (units[row%4] & (1<<(col%5)))!==0
}

/** Store the clear part of each opening in the panel's unused linear alpha.
 * The GPU then integrates the irregular openings in the same anisotropic
 * footprint as the photo, even when columns vanish well before floors do.
 * Dimensions below are fractions of one photographed opening. Thin sash
 * bars stay in the colour image and the near analytically shaded frame. */
export function maskGlazing(pixels:Uint8Array, side:number) {
  const scale=side/512
  for(let layer=0;layer<openings.length;layer++){
    const [columns,rows]=openings[layer]
    const base=layer*side*side*4+3
    for(let i=base;i<base+side*side*4;i+=4)pixels[i]=0
    for(let row=0;row<rows.length;row+=2){
      const bottom=rows[row]*scale,top=rows[row+1]*scale
      for(let col=0;col<columns.length;col+=2){
        const left=columns[col]*scale,right=columns[col+1]*scale
        const unit=layer===1&&hasCondenser(row/2,col/2)
        for(let x=Math.floor(left);x<right;x++){
          const offset=(x+.5-left)/(right-left)-.5
          const coverage=Math.min(x+1-left,right-x,1)*255
          const sill=unit&&Math.abs(offset)<.327?bottom+.255*(top-bottom):bottom
          const head=layer===2?top-Math.max(0,.77*offset*offset-.074)*(top-bottom)/2.5:top
          for(let y=Math.floor(sill);y<head;y++){
            pixels[base+(side*y+x)*4]=Math.round(coverage*Math.min(y+1-sill,head-y,1))
          }
        }
      }
    }
  }
}
export const layoutShader = /* glsl */ `
  const int fCondensers[4] = int[4](${units.join(',')});
  const vec4 fBounds[64] = vec4[64](
    ${measured.flatMap(([x,y]) => Array.from({length:8},(_,i) => {
      const a=x[i % x.length], b=y[i % y.length]
      return 'vec4(' + [a.center,a.size,b.center,b.size].map(n=>n.toFixed(6)).join(',') + ')'
    })).join(',\n    ')}
  );
`
