import cells from './cover.json'

// Ten-metre estimates from the USDA orthophoto. Sample around pixel centres,
// including the parcels across the street that shade both sides of a road.
const n=cells.length
const values=Float32Array.from(cells.join(''),ch=>parseInt(ch,16)/15)
const read=(i:number,j:number)=>i<0||j<0||i>=n||j>=n?0:values[j*n+i]
export function density(x:number,z:number){
  const u=x*.1+(n-1)*.5, v=z*.1+(n-1)*.5
  const i=Math.floor(u), j=Math.floor(v), s=u-i, t=v-j
  return ((1-s)*read(i,j)+s*read(i+1,j))*(1-t)+((1-s)*read(i,j+1)+s*read(i+1,j+1))*t
}
