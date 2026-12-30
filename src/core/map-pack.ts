import type {CityInfo,MapData,MapSurround} from './types'

// Each district is editable JSON. The browser handles any HTTP content encoding.
export async function decodePack(response:Response,place:CityInfo,signal:AbortSignal):Promise<MapData>{
  signal.throwIfAborted()
  if(!response.ok)throw Error('The built-in map could not be loaded. Try reloading the game.')
  type Fringe=Omit<MapSurround,'records'|'land'|'roads'|'background'>&{
    records:number[];land:number[];roads:number[];background?:number[]
  }
  const parsed=await response.json() as Omit<MapData,'fringe'>&{fringe:Fringe}
  signal.throwIfAborted()
  const {fringe:f,...map}=parsed
  if(map.id!==place.id||map.lat!==place.lat||map.lon!==place.lon||map.radius!==place.radius||
    !Array.isArray(f?.records)||!Array.isArray(f.land)||!Array.isArray(f.roads)){
    throw Error('The local map does not match the selected district.')
  }
  const records=new DataView(Uint8Array.from(f.records).buffer)
  if(records.byteLength<8||records.getUint32(0)!==0x4f534b31||records.getUint32(4,true)!==f.count)
    throw Error('The district skyline could not be read.')
  return {...map,fringe:{bounds:f.bounds,count:f.count,records,
    land:Int16Array.from(f.land),roads:Int16Array.from(f.roads),
    background:f.background?Int16Array.from(f.background):undefined}}
}
