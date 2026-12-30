import type {CityInfo} from '../../core/types'
import {Surround} from './surround'
import {area} from './clip'
import {cover,decodeTile,districtGrid} from './tiles'

// At most four overview tiles, even at high latitude. No work at the poles
// or when the browser asks sites to conserve bandwidth. District tiles have
// priority over the small extra layer, and offline maps never enter here.
const extent=8200
export function contextGrid(info:CityInfo,template:string){
  const width=2*Math.PI*6378137*Math.cos(info.lat*Math.PI/180)
  const level=Math.max(8,Math.min(11,Math.floor(Math.log2(width/(extent*2+8)))))
  return districtGrid({...info,radius:extent},template,level)
}
export async function backdrop(info:CityInfo,template:string,primary:number,options:RequestInit){
  const connection=(globalThis.navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}|undefined)?.connection
  const grid=contextGrid(info,template)
  if(primary+grid.tiles.length>25||grid.tiles.length>4||connection?.saveData||connection?.effectiveType?.includes('2g'))
    return
  // Independent of the playable tiles. A slow background never blocks entry.
  const signal=AbortSignal.any([options.signal!,AbortSignal.timeout(7000)])
  async function read(){
    const scenery=new Surround(0,grid)
    let bytes=0
    // Prefer complete water edges if there are a lot of land-cover rings.
    const dry:ReturnType<typeof cover>=[]
    for(const tile of grid.tiles){
      const r=await fetch(tile.url,{...options,signal,priority:'low'})
      if(!r.ok||r.status===204)throw Error('No overview')
      const body=new Uint8Array(await r.arrayBuffer())
      bytes+=body.length
      if(!body.length||bytes>3300000)throw Error('Overview download limit')
      const layers=decodeTile(body)
      for(const patch of cover(layers,grid,tile)){
        const {kind,rings}=patch
        if(kind!=='water'&&kind!=='park'&&kind!=='sand')continue
        if(area(rings[0])<(kind==='water'?1500:12000))continue
        let above=true,below=true,left=true,right=true
        for(const [x,z] of rings[0]){
          if(x>=-extent)left=false
          if(x<=extent)right=false
          if(z>=-extent)above=false
          if(z<=extent)below=false
        }
        if(above||below||left||right)continue
        // Two metres per integer accommodates the buffer around a coarse
        // vector tile without wrapping coordinates in signed 16-bit space.
        for(const ring of rings)for(const p of ring){p[0]*=.5;p[1]*=.5}
        if(kind==='water')scenery.area(kind,rings)
        else dry.push(patch)
      }
    }
    for(const {kind,rings} of dry)scenery.area(kind,rings)
    return scenery.terrain
  }
  return read().catch(()=>undefined)
}
